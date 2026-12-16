import { expect, test } from 'bun:test'
import { CHANGE, DEFAULTS, WALK, WALL, addBorderCut, crop, grow, indexOf, rescue, snap, votePockets, type World } from './grow'

/** Floors drawn as rows of text: `.` walk, `#` wall, `S` floor change. */
function world(...floors: string[][]): World {
  const h = floors[0]!.length
  const w = floors[0]![0]!.length
  const tiles = new Uint8Array(w * h * floors.length)
  floors.forEach((rows, z) =>
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => (tiles[z * w * h + y * w + x] = c === '#' ? WALL : c === 'S' ? CHANGE : WALK)),
    ),
  )
  return { x0: 100, y0: 200, w, h, floors: floors.length, tiles }
}

test('splits a corridor halfway between two seeds', () => {
  const wd = world(['..........'])
  const { label } = grow(wd, [
    { sub: 1, i: indexOf(wd, 100, 200, 0) },
    { sub: 2, i: indexOf(wd, 109, 200, 0) },
  ])
  expect([...label]).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2])
})

test('walls block, and floors connect only through facing floor changes', () => {
  // Floor 0: seed 1 on the left, a wall, then seed 2's side with a staircase down at x 105.
  // Floor 1: a cave under the staircase (its own at x 104), and a closed room at x 100 under seed 1
  // whose ladder faces nothing on floor 0.
  const wd = world(['..#..S', '..#...'], ['S#..S.', '##...#'])
  const { label } = grow(wd, [
    { sub: 1, i: indexOf(wd, 100, 200, 0) },
    { sub: 2, i: indexOf(wd, 104, 200, 0) },
  ])
  const at = (x: number, y: number, z: number) => label[indexOf(wd, x, y, z)]
  expect(at(101, 201, 0)).toBe(1)
  expect(at(102, 200, 0)).toBe(0)
  expect(at(104, 201, 1)).toBe(2)
  expect(at(100, 200, 1)).toBe(0)
})

test('snap finds the nearest walkable tile; crop keeps coordinates', () => {
  const wd = world(['###.', '####'])
  expect(snap(wd, 100, 201, 0, 1)).toBe(-1)
  expect(snap(wd, 101, 201, 0, 2)).toBe(indexOf(wd, 103, 200, 0))
  const c = crop(wd, 102, 200, 150, 201)
  expect(c.w).toBe(2)
  expect(c.tiles[indexOf(c, 103, 200, 0)]).toBe(WALK)
})

test('a head start makes weaker seeds claim only what is clearly theirs', () => {
  const wd = world(['..........'])
  const { label } = grow(wd, [
    { sub: 1, i: 0 },
    { sub: 2, i: 9, head: 8 },
  ])
  expect([...label]).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 2, 2])
})

test('a pocket goes wholly to its majority, unless two subareas start in it', () => {
  const wd = world(['.....#..'])
  const label = new Uint16Array([1, 1, 1, 2, 2, 0, 2, 3])
  expect(votePockets(wd, label, [])).toBe(3)
  expect([...label]).toEqual([1, 1, 1, 1, 1, 0, 2, 2])
  const kept = new Uint16Array([1, 1, 1, 2, 2, 0, 2, 3])
  votePockets(wd, kept, [{ sub: 1, i: 0 }, { sub: 2, i: 4 }])
  expect([...kept].slice(0, 5)).toEqual([1, 1, 1, 2, 2])
})

test('teleports carry a walk one way', () => {
  const wd = world(['..#..'])
  const jumps = new Map([[1, [4]]])
  const { label } = grow(wd, [{ sub: 1, i: 0 }, { sub: 2, i: 3, head: 50 }], { ...DEFAULTS, jumps })
  expect([...label]).toEqual([1, 1, 0, 1, 1])
})

test('a wall cost lets a near start claim a pocket through rock (marked so), and walls stay unlabelled', () => {
  // A closed pocket (x 104–105) one wall from seed 1, far by walk from seed 2 (none).
  const wd = world(['...#..', '...###'])
  const o = { ...DEFAULTS, wallCost: 20 }
  const { label, rock } = grow(wd, [{ sub: 1, i: indexOf(wd, 100, 200, 0) }], o)
  expect(label[indexOf(wd, 104, 200, 0)]).toBe(1)
  expect(label[indexOf(wd, 103, 200, 0)]).toBe(0)
  // The pocket is marked as reached only through rock; the walk side isn't.
  expect([rock[indexOf(wd, 102, 200, 0)], rock[indexOf(wd, 105, 200, 0)]]).toEqual([0, 1])
  // Without it the pocket is unreached.
  expect(grow(wd, [{ sub: 1, i: indexOf(wd, 100, 200, 0) }]).label[indexOf(wd, 104, 200, 0)]).toBe(0)
})

test('a dear wall loses to a walk', () => {
  // x 103 is one wall from seed 1 and three steps from seed 2.
  const wd = world(['..#....'])
  const { label } = grow(
    wd,
    [
      { sub: 1, i: indexOf(wd, 101, 200, 0) },
      { sub: 2, i: indexOf(wd, 106, 200, 0) },
    ],
    { ...DEFAULTS, wallCost: 200 },
  )
  expect(label[indexOf(wd, 103, 200, 0)]).toBe(2)
  expect(label[indexOf(wd, 102, 200, 0)]).toBe(0)
})

test('rescue regrows a subarea whose head-started starts kept nothing', () => {
  // Subarea 2's only start sits next to subarea 1's, 150 behind: it loses every tile.
  const wd = world(['......'])
  const starts = [
    { sub: 1, i: indexOf(wd, 100, 200, 0) },
    { sub: 2, i: indexOf(wd, 105, 200, 0), head: 150 },
  ]
  const first = grow(wd, starts).label
  expect([...first].includes(2)).toBe(false)
  const { label, rescued } = rescue(wd, starts, DEFAULTS, first, () => {})
  expect(rescued).toEqual([2])
  expect(label[indexOf(wd, 105, 200, 0)]).toBe(2)
})

test('a link costs a subarea at least its own floor cost', () => {
  // Floor 0: subarea 1 at x 100 with a link from x 101 down to the cave's x 101 on floor 1;
  // subarea 2 starts at the cave's far end (x 109, 16 away). The link at 10 makes the cave's mouth
  // 1's; with a floor cost of 200 for subarea 1 it is no shortcut, and the cave is 2's.
  const wd = world(['..########'], ['#.........'])
  const jumps = new Map([[indexOf(wd, 101, 200, 0), [indexOf(wd, 101, 200, 1)]]])
  const starts = [
    { sub: 1, i: indexOf(wd, 100, 200, 0) },
    { sub: 2, i: indexOf(wd, 109, 200, 1) },
  ]
  const at = (label: Uint16Array) => label[indexOf(wd, 101, 200, 1)]
  const cheap = grow(wd, starts, { ...DEFAULTS, floorCost: 10, jumps }).label
  expect(at(cheap)).toBe(1)
  const floorCostOf = new Uint32Array(3).fill(10)
  floorCostOf[1] = 200
  const dear = grow(wd, starts, { ...DEFAULTS, floorCost: 10, jumps, floorCostOf }).label
  expect(at(dear)).toBe(2)
})

test('a cheaper floor-cost subarea arriving later at a stair still wins on the next floor', () => {
  // Floor 0: subarea 1 (floorCost 200) at stair S (d=0); subarea 2 (floorCost 40) one step away
  // with head 150 (arrives at S at d=152). Floor 1: subarea 2 reaches S at 152+40=192 < 0+200=200.
  const wd = world(['S.'], ['S.'])
  const floorCostOf = new Uint32Array(3).fill(40)
  floorCostOf[1] = 200
  const { label, dist } = grow(
    wd,
    [
      { sub: 1, i: indexOf(wd, 100, 200, 0) },
      { sub: 2, i: indexOf(wd, 101, 200, 0), head: 150 },
    ],
    { ...DEFAULTS, floorCost: 40, floorCostOf },
  )
  expect(label[indexOf(wd, 100, 200, 0)]).toBe(1)
  expect(label[indexOf(wd, 100, 200, 1)]).toBe(2)
  expect(dist[indexOf(wd, 100, 200, 1)]).toBe(192)
})

test('downFloorCostOf penalizes stepping down without penalizing stepping up', () => {
  // Subarea 1 starts on floor 1 between stairs up (floor 0) and down (floor 2).
  // Subarea 2 starts with head 100 next to both stairs on floors 0 and 2.
  const wd = world(['S.'], ['S.'], ['S.'])
  const downFloorCostOf = new Uint32Array(3).fill(40)
  downFloorCostOf[1] = 200
  const { label } = grow(
    wd,
    [
      { sub: 1, i: indexOf(wd, 100, 200, 1) },
      { sub: 2, i: indexOf(wd, 101, 200, 0), head: 100 },
      { sub: 2, i: indexOf(wd, 101, 200, 2), head: 100 },
    ],
    { ...DEFAULTS, floorCost: 40, downFloorCostOf },
  )
  expect(label[indexOf(wd, 100, 200, 0)]).toBe(1) // going UP costs 40 < 102
  expect(label[indexOf(wd, 100, 200, 2)]).toBe(2) // going DOWN costs 200 > 102
})

test('rock marks only tiles unreachable by walking, even when a wall hop is cheaper', () => {
  // Row 0: seed at 0, wall at 1, tile at 2. Connected around via a long walkable detour on row 1-2.
  const wd = world(['.#....', '......', '......'])
  // Make the detour longer than wallCost (10) so the wall hop is cheaper to tile (2, 0),
  // yet a walkable path still exists: rock must stay 0!
  const long = world(['.#..........', '.##########.', '............'])
  const { rock, label } = grow(long, [{ sub: 1, i: indexOf(long, 100, 200, 0) }], { ...DEFAULTS, wallCost: 6 })
  expect(label[indexOf(long, 102, 200, 0)]).toBe(1)
  expect(rock[indexOf(long, 102, 200, 0)]).toBe(0)
  void wd
})

test('maxWallSteps caps consecutive wall crossings', () => {
  // 2-wall gap vs 4-wall gap with maxWallSteps: 2.
  const wd = world(['.##..####.'])
  const { label } = grow(wd, [{ sub: 1, i: indexOf(wd, 100, 200, 0) }], { ...DEFAULTS, wallCost: 20, maxWallSteps: 2 })
  expect(label[indexOf(wd, 103, 200, 0)]).toBe(1)
  expect(label[indexOf(wd, 109, 200, 0)]).toBe(0)
})

test('spareJumps pay spareCost so open stairs beat levitate/door/script shortcuts', () => {
  // Floor 0: subarea 1 has an open stair (cost 40) down to floor 1; subarea 2 has a spareJumps
  // link (cost 160) straight to the same tile on floor 1. Subarea 1 must win via stairs.
  const wd = world(['S#...'], ['S....'])
  const spareJumps = new Map([[indexOf(wd, 102, 200, 0), [indexOf(wd, 101, 200, 1)]]])
  const { label } = grow(
    wd,
    [
      { sub: 1, i: indexOf(wd, 100, 200, 0) },
      { sub: 2, i: indexOf(wd, 102, 200, 0) },
    ],
    { ...DEFAULTS, floorCost: 40, spareJumps, spareCost: 160 },
  )
  expect(label[indexOf(wd, 101, 200, 1)]).toBe(1)
})

test('entrance border cuts keep an entrance seed inside its cave without leaking back out', () => {
  // Floor 0 has subarea 1 near stair S; floor 1 has subarea 2 seeded at stair landing S with a border cut.
  const wd = world(['..S..'], ['..S..'])
  const from = indexOf(wd, 102, 200, 0)
  const to = indexOf(wd, 102, 200, 1)
  const cuts = new Map<number, Set<number>>()
  addBorderCut(wd, cuts, from, to)
  const { label } = grow(
    wd,
    [
      { sub: 1, i: indexOf(wd, 100, 200, 0) },
      { sub: 2, i: to },
    ],
    { ...DEFAULTS, cuts },
  )
  // Floor 0 stays wholly subarea 1 (even right on S); floor 1 stays wholly subarea 2.
  expect(label[indexOf(wd, 102, 200, 0)]).toBe(1)
  expect(label[indexOf(wd, 104, 200, 0)]).toBe(1)
  expect(label[indexOf(wd, 100, 200, 1)]).toBe(2)
  expect(label[indexOf(wd, 102, 200, 1)]).toBe(2)
})

test('votePockets syncs CHANGE tiles to their surrounding pocket subarea', () => {
  const wd = world(['...', '.S.', '...'])
  const label = new Uint16Array(wd.tiles.length).fill(1)
  label[indexOf(wd, 101, 201, 0)] = 2
  votePockets(wd, label, [])
  expect(label[indexOf(wd, 101, 201, 0)]).toBe(1)
})
