/**
 * How to get around Crystal Server's world map, as static data: `generated/links.json`
 * (`LinksFile`), from the same commit as `@tibiagram/data/crystal-server/spawns`.
 *
 * - `floor`: stairs, ramps and holes (items.xml `floorchange`), with the engine's destinations.
 * - `ladder`: ladders and rope spots, up one floor and one tile south.
 * - `teleport`: items with a teleport destination, in the map or (magic forcefields) in a startup
 *   table row's `destination`.
 * - `script`: action / unique ids that quest scripts move players from (levers, magic walls,
 *   scripted teleports), and rows naming a place and its destination (`{ position = Position(…),
 *   destination = Position(…) }`, mine wagons), read from the Lua with patterns. The ids sit on items in the map, or (on
 *   Canary servers like Crystal) in startup tables that set them by position.
 * - `travel`: NPC travel (boats, carpets) from the NPC's spot to each destination.
 * - `tool`: closed passages a tool opens (a shovel on a stone pile, a closed trapdoor), where the
 *   floor change they open to leads (items.xml: the hole that decays back into them).
 * - `doors`: tiles holding a door, which a minimap may draw closed.
 *
 * Crystal is a community rebuild of the real map: the links are evidence, not truth.
 *
 * Usage: `bun run build` (keeps a sparse checkout in `.cache/crystalserver`).
 */
import mapdata from '@tibiagram/data/tibia-client/mapdata'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseItems } from '../src/items'
import { OTBM_BLOCKED, OTBM_EXISTS, levitateLinks } from '../src/levitate'
import { floorChangeDestination, key, upstairs, type Pos } from '../src/links'
import { readTiles, type MapItem } from '../src/otbm'
import { checkout, commit, files as filesOf, repo } from '../src/checkout'
import { readScript, readStartupTable, readTravel, type IdKind } from '../src/scripts'
import { KINDS, type Kind, type LinksFile } from '../src/types'

const OUT = join(import.meta.dir, '..', '..', '..', 'data', 'crystal-server', 'links.json')

const at = checkout()
const items = parseItems(readFileSync(at('data/items/items.xml'), 'utf8'))
const ropeSpots = new Set(
  [...readFileSync(at('data/global.lua'), 'utf8').matchAll(/^\s*(?:specialR|r)opeSpots\s*=\s*\{([^}]*)\}/gm)].flatMap((m) => m[1]!.split(',').map(Number)),
)

let otbm = new Uint8Array(readFileSync(at('data-global/world/world.otbm')))
// Crystal ships the map gzipped.
if (otbm[0] === 0x1f && otbm[1] === 0x8b) otbm = Bun.gunzipSync(otbm)

// Optional walkable world grid (`world-*.bin` from `@tibiagram/subareas`) for exact `levitate`
// (`exani hur up/down`) edge detection against `world.otbm` ceilings and house/floorchange tiles.
const [[bx0, by0], [bx1, by1]] = mapdata.bounds as [number[], number[]]
const bw = bx1! - bx0! + 1
const bh = by1! - by0! + 1
const bplane = bw * bh
const subareasCache = join(import.meta.dir, '..', '..', '..', 'packages', 'subareas', '.cache')
const worldBin =
  process.env.WORLD_BIN ??
  (existsSync(subareasCache)
    ? readdirSync(subareasCache)
        .filter((f) => /^world-.*\.bin$/.test(f))
        .map((f) => join(subareasCache, f))[0]
    : undefined)
const otbmFlags = worldBin && existsSync(worldBin) ? new Uint8Array(bw * bh * 16) : null

// One pass over the map: floor-change flags per tile, and the tiles holding anything else of use.
const flags = new Map<number, number>()
/** Closed passages (stone piles a shovel opens, closed trapdoors): tile → the floor change they open to. */
const closed = new Map<number, number>()
const special: { x: number; y: number; z: number; items: MapItem[] }[] = []
const doors: Pos[] = []
let tiles = 0
readTiles(otbm, (t) => {
  tiles++
  let f = 0
  let keep = false
  let door = false
  let opens = 0
  let blocked = false
  for (const it of t.items) {
    f |= items.floorChange.get(it.id) ?? 0
    opens |= items.opens.get(it.id) ?? 0
    const type = items.types.get(it.id)
    if (type === 'door') door = true
    if (items.blocking.has(it.id)) blocked = true
    if (it.dest || it.aid || it.uid || type === 'ladder' || ropeSpots.has(it.id)) keep = true
  }
  if (otbmFlags && t.z >= 0 && t.z < 16) {
    const lx = t.x - bx0!
    const ly = t.y - by0!
    if (lx >= 0 && ly >= 0 && lx < bw && ly < bh) {
      otbmFlags[t.z * bplane + ly * bw + lx] = OTBM_EXISTS | (t.house || f || door || blocked ? OTBM_BLOCKED : 0)
    }
  }
  if (f) flags.set(key(t.x, t.y, t.z), f)
  if (opens && !f) closed.set(key(t.x, t.y, t.z), opens)
  if (keep) special.push(t)
  if (door) doors.push([t.x, t.y, t.z])
})

const links: [number, number, number, number, number, number, number][] = []
const counts = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>
const link = (from: Pos, to: Pos, kind: Kind) => {
  if (from[0] === to[0] && from[1] === to[1] && from[2] === to[2]) return
  links.push([...from, ...to, KINDS.indexOf(kind)])
  counts[kind]++
}

for (const [k, f] of flags) {
  const x = k % 65536
  const y = Math.floor(k / 65536) % 65536
  const z = Math.floor(k / 65536 / 65536)
  link([x, y, z], floorChangeDestination(x, y, z, f, flags), 'floor')
}
for (const [k, f] of closed) {
  const x = k % 65536
  const y = Math.floor(k / 65536) % 65536
  const z = Math.floor(k / 65536 / 65536)
  link([x, y, z], floorChangeDestination(x, y, z, f, flags), 'tool')
}

// Scripts: ids → destinations, action ids and unique ids apart (the same number may be both).
const keyed: Record<IdKind, Map<number, Pos[]>> = { aid: new Map(), uid: new Map() }
const registered: Record<IdKind, Map<number, Pos[]>> = { aid: new Map(), uid: new Map() }
const pairs: [Pos, Pos][] = []
for (const f of filesOf(at('data-global/scripts'), '.lua')) {
  const s = readScript(readFileSync(f, 'utf8'))
  for (const kind of ['aid', 'uid'] as IdKind[]) {
    for (const [id, ps] of s.keyed[kind]) keyed[kind].set(id, [...(keyed[kind].get(id) ?? []), ...ps])
    // A script that teleports, registers ids and names only a few places: those are where it sends.
    if (s.teleports && s.all.length && s.all.length <= 3) for (const id of s.ids[kind]) registered[kind].set(id, s.all)
  }
  // Rows naming a place and where it sends you.
  if (s.teleports) for (const [from, to] of s.pairs) pairs.push([from, to])
}
for (const [from, to] of pairs) link(from, to, 'script')
const sendsTo = (kind: IdKind, id: number) => keyed[kind].get(id) ?? registered[kind].get(id) ?? []

// Ids the startup tables set by position.
for (const f of filesOf(at('data-global/startup/tables'), '.lua')) {
  const table = readStartupTable(readFileSync(f, 'utf8'))
  for (const kind of ['aid', 'uid'] as IdKind[]) {
    for (const [id, ps] of table[kind]) {
      for (const from of ps) for (const to of sendsTo(kind, id)) link(from, to, 'script')
      // A magic forcefield whose row says where it sends you.
      for (const from of ps) for (const to of table.to[kind].get(id) ?? []) link(from, to, 'teleport')
    }
  }
}

for (const t of special) {
  const from: Pos = [t.x, t.y, t.z]
  for (const it of t.items) {
    // A teleport with no destination in the map (0, 0, 0) gets it from a script or startup table.
    if (it.dest && (it.dest[0] || it.dest[1])) link(from, it.dest, 'teleport')
    const type = items.types.get(it.id)
    if (type === 'ladder' || ropeSpots.has(it.id)) link(from, upstairs(t.x, t.y, t.z), 'ladder')
    if (it.aid) for (const to of sendsTo('aid', it.aid)) link(from, to, 'script')
    if (it.uid) for (const to of sendsTo('uid', it.uid)) link(from, to, 'script')
  }
}

// NPC travel: from every instance where the NPC stands to each destination.
const npcAt = new Map<string, Pos[]>()
const npcXml = readFileSync(at('data-global/world/world-npc.xml'), 'utf8')
for (const block of npcXml.matchAll(/<npc\s+centerx="(\d+)"\s+centery="(\d+)"\s+centerz="(\d+)"[^>]*>([\s\S]*?)<\/npc>/g)) {
  for (const n of block[4]!.matchAll(/<npc\s+name="([^"]+)"\s+x="(-?\d+)"\s+y="(-?\d+)"\s+z="(\d+)"/g)) {
    const k = n[1]!.toLowerCase()
    const pos: Pos = [Number(block[1]) + Number(n[2]), Number(block[2]) + Number(n[3]), Number(n[4])]
    const list = npcAt.get(k)
    if (list) list.push(pos)
    else npcAt.set(k, [pos])
  }
}
for (const f of filesOf(at('data-global/npc'), '.lua')) {
  const tr = readTravel(readFileSync(f, 'utf8'))
  const spots = tr && npcAt.get(tr.name.toLowerCase())
  if (spots) for (const from of spots) for (const to of tr.to) link(from, to, 'travel')
}

// `exani hur "up"` / `exani hur "down"` (Levitate): bidirectional edges across open-air ledges.
if (otbmFlags && worldBin) {
  const raw = new Uint8Array(readFileSync(worldBin))
  const walkable = new Uint8Array(raw.length)
  // Bit 0 in `world-*.bin` is `GREY` (walkable path pixel), bit 1 is `YELLOW_FLAG` (stairs/change).
  for (let i = 0; i < raw.length; i++) if ((raw[i]! & 1) && !(raw[i]! & 2)) walkable[i] = 1
  for (const [lower, upper] of levitateLinks({ x0: bx0!, y0: by0!, w: bw, h: bh, floors: 16, otbmFlags, walkable })) {
    link(lower, upper, 'levitate')
    link(upper, lower, 'levitate')
  }
}

links.sort((a, b) => a[6] - b[6] || a[2] - b[2] || a[1] - b[1] || a[0] - b[0])
doors.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0])
const out: LinksFile = { source: `${repo}@${commit}`, kinds: [...KINDS], links: links.flat(), doors: doors.flat() }
writeFileSync(OUT, JSON.stringify(out) + '\n')
console.log(`links.json: ${tiles} tiles read; ${JSON.stringify(counts)}; ${doors.length} door tiles`)
