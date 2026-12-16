import { expect, test } from 'bun:test'
import { WALK, WALL } from './grow'
import { encodeRuns, forEachEncoded, shapeFloor, summarize } from './shapes'

const grid = (rows: string[]) => {
  const w = rows[0]!.length
  return { w, h: rows.length, cells: rows.join('').split('') }
}

test('a shape takes the rock around its walkable tiles, not the next walkable tiles', () => {
  // 1 and 2 are labelled walkable tiles; . is walkable unlabelled; # is rock.
  const { w, h, cells } = grid(['#####', '#1#.#', '#####', '###2#'])
  const label = cells.map((c) => (c === '1' ? 1 : c === '2' ? 2 : 0))
  const tiles = cells.map((c) => (c === '#' ? WALL : WALK))
  const out = shapeFloor(label, tiles, w, h, 1)
  const at = (x: number, y: number) => out[y * w + x]
  expect(at(1, 1)).toBe(1)
  expect(at(1, 0)).toBe(1)
  expect(at(2, 1)).toBe(1)
  expect(at(3, 1)).toBe(0) // walkable, nobody's: stays out
  expect(at(3, 2)).toBe(2)
  expect(at(0, 0)).toBe(0) // diagonal, beyond one step
})

test('a mask wins over what grew on its tiles', () => {
  const out = shapeFloor([1, 1, 0], [WALK, WALK, WALL], 3, 1, 0, [0, 5, 5])
  expect([...out]).toEqual([1, 5, 5])
})

test('runs round-trip', () => {
  const w = 6
  const h = 4
  const g = [0, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 4, 4, 0, 0, 0, 1]
  const runs = encodeRuns(g, w, h)
  const back = new Array(w * h).fill(0)
  forEachEncoded(runs, (x, y, len, id) => back.fill(id, y * w + x, y * w + x + len))
  expect(back).toEqual(g)
})

test('a name goes on the largest piece, on one of its tiles', () => {
  const { w, h, cells } = grid(['11.....', '.......', '..11111', '..11111'])
  const g = cells.map((c) => (c === '1' ? 1 : 0))
  const s = summarize(g, w, h).get(1)!
  expect(s.tiles).toBe(12)
  expect(s.box).toEqual([0, 0, 6, 3])
  expect(g[s.label[1] * w + s.label[0]]).toBe(1)
  expect(s.label[1]).toBeGreaterThanOrEqual(2)
})

test('a distant outlier piece does not drag the framing box across the map', () => {
  const w = 300
  const h = 4
  const g = new Uint16Array(w * h)
  // Main cluster: 4x4 at x=10..13 and a nearby 2x2 piece at x=20..21.
  for (let y = 0; y < 4; y++) for (let x = 10; x <= 13; x++) g[y * w + x] = 1
  for (let y = 0; y < 2; y++) for (let x = 20; x <= 21; x++) g[y * w + x] = 1
  // Distant portal island: 2x2 at x=280..281 (> CLUSTER_GAP away).
  for (let y = 0; y < 2; y++) for (let x = 280; x <= 281; x++) g[y * w + x] = 1
  const s = summarize(g, w, h).get(1)!
  expect(s.tiles).toBe(24)
  expect(s.box).toEqual([10, 0, 21, 3])
})
