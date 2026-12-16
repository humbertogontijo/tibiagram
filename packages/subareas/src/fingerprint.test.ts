import { expect, test } from 'bun:test'
import { areaBoxes, fingerprint, signatures } from './fingerprint'

// Tiles 0..99 on one row; pockets: 1 = tiles 0-9, 2 = tiles 10-19, 3 = tiles 50-59 (outside the box).
const pocketOf = new Int32Array(100)
for (let i = 0; i < 10; i++) (pocketOf[i] = 1), (pocketOf[10 + i] = 2), (pocketOf[50 + i] = 3)
const xy = (i: number): [number, number] => [i, 0]
const at = (name: string, i: number, n = 1) => Array.from({ length: n }, () => ({ name, i }))

test('a pocket of mostly listed creatures inside the box is matched, not one of mostly others', () => {
  const spawns = [...at('Rotworm', 1, 4), ...at('Carrion Worm', 2), ...at('Rat', 12, 6), ...at('Rotworm', 13), ...at('Rotworm', 51, 9)]
  const lists = [['Rotworm', 'Carrion Worm'], ['Rat'], ['Rat', 'Cave Rat'], ['Dragon']]
  const m = fingerprint([{ sub: 7, creatures: lists[0]!, boxes: [[0, 0, 40, 0]] }], lists, spawns, pocketOf, xy)
  expect(m.map((x) => [x.sub, x.pocket])).toEqual([[7, 1]])
  expect(m[0]!.spawns).toBe(5)
})

test('a pocket two subareas want goes to the better share', () => {
  const spawns = [...at('Larva', 1, 3), ...at('Scarab', 2, 3)]
  const lists = [['Larva', 'Scarab'], ['Larva'], ['Dragon']]
  const m = fingerprint(
    [
      { sub: 1, creatures: lists[0]!, boxes: [[0, 0, 40, 0]] },
      { sub: 2, creatures: lists[1]!, boxes: [[0, 0, 40, 0]] },
    ],
    lists,
    spawns,
    pocketOf,
    xy,
  )
  expect(m.map((x) => x.sub)).toEqual([1])
})

test('a tie goes to the list the pocket covers more of, whatever the order', () => {
  const spawns = [...at('Demon', 1, 3), ...at('Grim Reaper', 2, 3)]
  const long = ['Demon', 'Grim Reaper', 'Hellhound', 'Hellspawn', 'Destroyer', 'Juggernaut']
  const short = ['Demon', 'Grim Reaper', 'The Ravager']
  const lists = [long, short, ['Dragon']]
  const m = fingerprint(
    [
      { sub: 1, creatures: long, boxes: [[0, 0, 40, 0]] },
      { sub: 2, creatures: short, boxes: [[0, 0, 40, 0]] },
    ],
    lists,
    spawns,
    pocketOf,
    xy,
  )
  expect(m.map((x) => x.sub)).toEqual([2])
})

test('a creature only one list names places that subarea at its spawns', () => {
  const lists = new Map([
    [1, ['Rat', 'Unaz the Mean']],
    [2, ['Rat', 'Troll']],
  ])
  const spawns = [
    { name: 'Rat', i: 10 },
    { name: 'Unaz the Mean', i: 20 },
    { name: 'troll', i: 30 },
  ]
  expect(signatures(lists, spawns)).toEqual([
    { sub: 1, i: 20, name: 'Unaz the Mean' },
    { sub: 2, i: 30, name: 'troll' },
  ])
  expect(signatures(lists, spawns, new Set([1]))).toHaveLength(1)
})

test("an area's boxes stay apart: a pocket between two far members is outside", () => {
  const subs = [
    { area: 1, origin: [0, 0, 7] as [number, number, number], runs: [[0, 0, 10]] as [number, number, number][] },
    { area: 1, origin: [1000, 0, 7] as [number, number, number], runs: [[0, 0, 10]] as [number, number, number][] },
  ]
  const boxes = areaBoxes(subs, [{ id: 1, label: null }], 5, [{ area: 1, x: 500, y: 0 }])
  const inside = (x: number) => boxes.get(1)!.some(([x0, , x1]) => x >= x0 && x <= x1)
  expect([inside(3), inside(250), inside(502), inside(1008)]).toEqual([true, false, true, true])
})
