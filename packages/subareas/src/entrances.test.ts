import { expect, test } from 'bun:test'
import { CHANGE, WALK, WALL, indexOf, type World } from './grow'
import { extractEntrances, mainlandDistances } from './entrances'

function world(...floors: string[][]): World {
  const h = floors[0]!.length
  const w = floors[0]![0]!.length
  const tiles = new Uint8Array(w * h * floors.length)
  floors.forEach((rows, z) =>
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => {
        tiles[z * w * h + y * w + x] = c === '#' ? WALL : c === 'S' ? CHANGE : WALK
      }),
    ),
  )
  return { x0: 100, y0: 200, w, h, floors: floors.length, tiles }
}

test('collapses contiguous walk borders into one seam with width, and detects stair & travel entrances', () => {
  // Floor 0: subarea 1 on left (cols 0..2), subarea 2 on right (cols 3..5) sharing a 3-tile vertical walk border.
  // Stair S at (101, 201, 0) leads down to floor 1 (subarea 3).
  // Subarea 4 is a disconnected island on floor 0 (rows 0..2, cols 7..8) reachable via travel link from (100,200,0).
  const wd = world(
    ['......#..', '.S....#..', '......#..'],
    ['#S....###', '#.....###', '#########'],
  )
  const label = new Uint16Array(wd.tiles.length)
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) label[indexOf(wd, 100 + x, 200 + y, 0)] = 1
    for (let x = 3; x < 6; x++) label[indexOf(wd, 100 + x, 200 + y, 0)] = 2
    for (let x = 7; x < 9; x++) label[indexOf(wd, 100 + x, 200 + y, 0)] = 4
  }
  for (let y = 0; y < 2; y++) {
    for (let x = 1; x < 6; x++) label[indexOf(wd, 100 + x, 200 + y, 1)] = 3
  }
  const travel = new Map([[indexOf(wd, 100, 200, 0), [indexOf(wd, 107, 200, 0)]]])
  const transitions = [{ kind: 'travel' as const, map: travel }]
  const dist = mainlandDistances(wd, indexOf(wd, 100, 200, 0), transitions)
  const { bySub, mainland } = extractEntrances(wd, label, transitions, dist)

  expect([...mainland].sort()).toEqual([1, 2, 3, 4])

  // Subarea 2 has 1 collapsed walk seam of width 3 from subarea 1.
  const e2 = bySub.get(2)!
  expect(e2).toHaveLength(1)
  expect(e2[0]).toMatchObject({ fromSub: 1, kind: 'walk', width: 3, mainland: true })
  expect(e2[0]!.to).toEqual([103, 201, 0])

  // Subarea 3 has 1 floor entrance from subarea 1 via the facing stair S.
  const e3 = bySub.get(3)!
  expect(e3).toHaveLength(1)
  expect(e3[0]).toMatchObject({ from: [101, 201, 0], to: [101, 200, 1], fromSub: 1, kind: 'floor', mainland: true })

  // Subarea 4 has 1 travel entrance from subarea 1.
  const e4 = bySub.get(4)!
  expect(e4).toHaveLength(1)
  expect(e4[0]).toMatchObject({ from: [100, 200, 0], to: [107, 200, 0], fromSub: 1, kind: 'travel', mainland: true, dist: 1 })
})

test('marks non-Mainland components with mainland: false while still extracting their internal entrances', () => {
  // Island A (sub 10, cols 0..1) and Island B (sub 11, cols 2..3) disconnected from Venore (sub 1, cols 5..6).
  const wd = world(['....#..'])
  const label = new Uint16Array(wd.tiles.length)
  label[indexOf(wd, 100, 200, 0)] = 10
  label[indexOf(wd, 101, 200, 0)] = 10
  label[indexOf(wd, 102, 200, 0)] = 11
  label[indexOf(wd, 103, 200, 0)] = 11
  label[indexOf(wd, 105, 200, 0)] = 1
  label[indexOf(wd, 106, 200, 0)] = 1

  const dist = mainlandDistances(wd, indexOf(wd, 105, 200, 0), [])
  const { bySub, mainland } = extractEntrances(wd, label, [], dist)

  expect(mainland.has(1)).toBe(true)
  expect(mainland.has(10)).toBe(false)
  expect(mainland.has(11)).toBe(false)
  expect(bySub.get(11)).toEqual([{ from: [101, 200, 0], to: [102, 200, 0], fromSub: 10, kind: 'walk', mainland: false, width: 1 }])
})
