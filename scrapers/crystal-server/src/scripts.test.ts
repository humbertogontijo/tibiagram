import { expect, test } from 'bun:test'
import { readScript, readStartupTable, readTravel } from './scripts'

test('reads registered ids, keyed destinations and teleports', () => {
  const lua = `local config = {
  [25018] = { position = Position(32498, 31622, 6) },
  [25019] = { position = {x = 32665, y = 32735, z = 6} },
}
function a.onStepIn(c) c:teleportTo(config[item.actionid].position) end
a:aid(25018, 25019)`
  const s = readScript(lua)
  expect(s.ids).toEqual({ aid: [25018, 25019], uid: [] })
  expect([...s.keyed.aid]).toEqual([[25018, [[32498, 31622, 6]]], [25019, [[32665, 32735, 6]]]])
  expect(s.keyed.uid.size).toBe(0)
  expect(s.teleports).toBe(true)
})

test('reads NPC travel, skipping comments', () => {
  const lua = `local internalNpcName = "Captain Bluebear"
addTravelKeyword("carlin", 110, Position(32387, 31820, 6))
--addTravelKeyword("tibia", 0, Position(32235, 31674, 7))`
  expect(readTravel(lua)).toEqual({ name: 'Captain Bluebear', to: [[32387, 31820, 6]] })
})

test('reads startup tables: id → item positions, skipping comments', () => {
  const lua = `TeleportAction = {
	-- Adventurer's guild exit {x = 11111, y = 22222, z = 7}
	[4253] = {
		itemId = 1949,
		itemPos = {
			{ x = 32209, y = 32292, z = 6 },
			{ x = 32210, y = 32292, z = 6 },
		},
	},
	[5517] = { itemId = 1949, itemPos = { { x = 33459, y = 32267, z = 10 } } },
}`
  expect([...readStartupTable(lua).aid]).toEqual([
    [4253, [[32209, 32292, 6], [32210, 32292, 6]]],
    [5517, [[33459, 32267, 10]]],
  ])
})

test('reads startup tables: a destination apart from the item positions', () => {
  const lua = `TeleportAction = {
	-- Deeper fibula quest teleport
	[38001] = {
		itemId = 1949,
		itemPos = { x = 32208, y = 32433, z = 10 },
		destination = { x = 32167, y = 32438, z = 9 },
	},
}`
  const t = readStartupTable(lua)
  expect([...t.aid]).toEqual([[38001, [[32208, 32433, 10]]]])
  expect([...t.to.aid]).toEqual([[38001, [[32167, 32438, 9]]]])
})

test('reads position pairs: a place and where it sends you, on one row', () => {
  const lua = `local teleports = {
	[1] = { position = Position(33110, 32385, 7), destination = Position(32958, 32320, 8), storage = 1 },
	{ wagon = Position(32570, 31508, 9), destination = Position(32580, 31487, 9), destination2 = Position(32578, 31507, 9) }, -- bridge
	{ fromPos = Position(32943, 32303, 8), toPos = Position(32960, 32315, 8) },
	{ position = Position(32965, 32310, 9), value = 1 },
}
function t.onStepIn(c) c:teleportTo(x) end`
  expect(readScript(lua).pairs).toEqual([
    [[33110, 32385, 7], [32958, 32320, 8]],
    [[32570, 31508, 9], [32580, 31487, 9]],
    [[32570, 31508, 9], [32578, 31507, 9]],
  ])
})

test('reads an id check followed by a teleport to a written position', () => {
  const lua = `function teleport.onStepIn(player, item, position, fromPosition)
	if item.uid == 35022 then
		player:teleportTo(Position(32615, 32482, 9))
		return true
	elseif item.actionid == 4001 then
		player:teleportTo(fromPosition)
	end
end`
  const { keyed } = readScript(lua)
  expect([...keyed.uid]).toEqual([[35022, [[32615, 32482, 9]]]])
  expect(keyed.aid.size).toBe(0)
})

test('keeps action ids and unique ids apart', () => {
  const tables = `QuestDoorAction = {
	[50085] = { itemId = 1, itemPos = { x = 32001, y = 32001, z = 7 } },
}
QuestDoorUnique = {
	[50085] = { itemId = 6898, itemPos = { x = 32058, y = 32266, z = 7 } },
}
SignTable = {
	[50085] = { itemPos = { x = 32002, y = 32002, z = 7 } },
}`
  const t = readStartupTable(tables)
  expect([...t.aid]).toEqual([[50085, [[32001, 32001, 7]]]])
  expect([...t.uid]).toEqual([[50085, [[32058, 32266, 7]]]])
  // A script keyed by ids it registers with :aid (in a loop, by variable) is about action ids.
  const lua = `local setting = {
	[50085] = Position(32892, 32632, 11),
}
for index, value in pairs(setting) do s:aid(index) end
function s.onStepIn(c) c:teleportTo(x) end`
  const { keyed } = readScript(lua)
  expect([...keyed.aid]).toEqual([[50085, [[32892, 32632, 11]]]])
  expect(keyed.uid.size).toBe(0)
})

test('a position check, then a teleport to a position held in a variable', () => {
  const lua = `
function warzoneEntrance.onStepIn(creature, item, position, fromPosition)
	local warzoneV = Position(33208, 32119, 15)
	if item:getPosition() == Position(33777, 32192, 14) then
		if ok then
			player:teleportTo(warzoneV)
		end
	end
end`
  expect(readScript(lua).pairs).toEqual([[[33777, 32192, 14], [33208, 32119, 15]]])
})

test('reads [Position] = Position maps, multi-line rows, teleportPos, and :position() registrations', () => {
  const mapLua = `local positionsTable = {
	[Position(33615, 31422, 10)] = Position(34009, 31014, 9),
}
function ev.onStepIn(c) c:teleportTo(dest) end`
  expect(readScript(mapLua).pairs).toEqual([[[33615, 31422, 10], [34009, 31014, 9]]])

  const multiLua = `local setting = {
	{
		sledPosition = Position(32367, 31058, 7),
		destination = Position(32407, 31067, 7),
	},
	{ teleportPos = { x = 31943, y = 31046, z = 7 }, destination = Position(31943, 31045, 2) },
	{
		itemPosition = Position(33618, 32546, 13),
		toPosition = Position(32723, 32270, 8),
	},
}
function ev.onStepIn(c) c:teleportTo(x) end`
  expect(readScript(multiLua).pairs).toEqual([
    [[32367, 31058, 7], [32407, 31067, 7]],
    [[31943, 31046, 7], [31943, 31045, 2]],
    [[33618, 32546, 13], [32723, 32270, 8]],
  ])

  const regPosLua = `function castle.onStepIn(c)
	c:teleportTo(Position(32953, 31483, 6))
end
castle:position(Position(32953, 31486, 6))`
  expect(readScript(regPosLua).pairs).toEqual([[[32953, 31486, 6], [32953, 31483, 6]]])

  const fromToLua = `local teleports = {
	[1] = { fromPos = Position(32871, 32510, 7), toPos = Position(32881, 32471, 9) },
}
function ev.onStepIn(c) c:teleportTo(tab[i].toPos) end`
  expect(readScript(fromToLua).pairs).toEqual([[[32871, 32510, 7], [32881, 32471, 9]]])
})

test('reads multi-line [id] = { newPos, backPos } skipping backPos, and NPC teleportTo calls', () => {
  const lua = `local destination = {
	[1067] = {
		newPos = Position(32903, 31630, 14),
		backPos = Position(32915, 31639, 14),
	},
}
challenger:uid(1067)
function challenger.onStepIn(c) c:teleportTo(destination[item.uid].newPos) end`
  expect([...readScript(lua).keyed.uid]).toEqual([[1067, [[32903, 31630, 14]]]])

  const npc = `local internalNpcName = "Anna"
local TARGUNA = Position(31938, 31928, 7)
player:teleportTo(TARGUNA)`
  expect(readTravel(npc)).toEqual({ name: 'Anna', to: [[31938, 31928, 7]] })
})

test('reads SimpleTeleport, getActionId(), multi-source teleportsPosition arrays, createNpcType, multi-line StdModule.travel, and doTeleportThing', () => {
  const lua = `local teleports = {
	{
		teleportsPosition = {
			{ x = 32628, y = 31863, z = 11 },
			{ x = 32330, y = 32173, z = 9 },
		},
		destination = Position(32801, 31766, 9),
	},
}
function ev.onUse(player, item)
	if item:getActionId() == 59602 then
		player:teleportTo({ x = 32423, y = 32448, z = 7 })
	end
end
SimpleTeleport(Position(32475, 32497, 7), Position(32475, 32496, 6), nil, true)`
  const s = readScript(lua)
  expect(s.pairs).toEqual([
    [[32475, 32497, 7], [32475, 32496, 6]],
    [[32628, 31863, 11], [32801, 31766, 9]],
    [[32330, 32173, 9], [32801, 31766, 9]],
  ])
  expect([...s.keyed.aid]).toEqual([[59602, [[32423, 32448, 7]]]])

  const multiNpc = `local internalNpcName = "Sebastian"
local npcType = Game.createNpcType("Sebastian (Nargor)")
travelNode:addChildKeyword({ "yes" }, StdModule.travel, {
	destination = Position(32190, 31957, 6),
})
doTeleportThing(creature, Position(32734, 31668, 6))`
  expect(readTravel(multiNpc)).toEqual({
    name: 'Sebastian (Nargor)',
    to: [
      [32190, 31957, 6],
      [32734, 31668, 6],
    ],
  })
})
