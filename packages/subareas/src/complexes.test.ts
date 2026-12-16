import { describe, expect, test } from 'bun:test'
import {
  SURFACE,
  classifyComplexes,
  fillUnlabelled,
  isEventSubarea,
  mayBeAboveGround,
  subareaBoxes,
  voteAboveGround,
} from './complexes'
import { CHANGE, WALK, WALL, indexOf, type World } from './grow'

/** Builds a 16-floor world with specified floors populated (`z -> rows`). */
function makeWorld(w: number, h: number, floorsMap: Record<number, string[]>): World {
  const floors = 16
  const tiles = new Uint8Array(w * h * floors)
  for (const [zs, rows] of Object.entries(floorsMap)) {
    const z = Number(zs)
    rows.forEach((row, y) => {
      ;[...row].forEach((c, x) => {
        tiles[z * w * h + y * w + x] = c === '#' ? WALL : c === 'S' ? CHANGE : WALK
      })
    })
  }
  return { x0: 100, y0: 200, w, h, floors, tiles }
}

describe('isEventSubarea & mayBeAboveGround', () => {
  test('identifies event/placeholder subareas', () => {
    expect(isEventSubarea('azzilon - events')).toBe(true)
    expect(isEventSubarea('Podzilla Challenges')).toBe(true)
    expect(isEventSubarea('Water')).toBe(true)
    expect(isEventSubarea('Castle Catacombs')).toBe(false)
    expect(isEventSubarea('Water Elemental Caverns')).toBe(false)
  })
  test('keeps underground dungeons below surface unless evidence says otherwise', () => {
    expect(mayBeAboveGround('Isle of Ada - Bloodfire Gorge', null, [], [[100, 200, 8]])).toBe(false)
    expect(mayBeAboveGround('Vandura Mountains', null, [], [])).toBe(true)
    expect(mayBeAboveGround('Secret Tower Cave', [100, 200, 5], [], [])).toBe(true)
  })
})

describe('subareaBoxes', () => {
  test('scopes a subarea with its own pin to that pin, and prefixes an unplaced sibling to its host mask', () => {
    const subs = [
      { id: 1, name: 'Issavi', area: 10, origin: [100, 200, 7] as [number, number, number], runs: [[0, 0, 20]] as [number, number, number][], label: null },
      { id: 2, name: 'Issavi Sewers', area: 10, origin: null, runs: [], label: null },
      { id: 3, name: 'Remote Dungeon', area: 10, origin: null, runs: [], label: null },
      { id: 4, name: 'Pinned Cave', area: 10, origin: null, runs: [], label: null },
    ]
    const fallback = new Map<number, [number, number, number, number][]>([[10, [[0, 0, 1000, 1000]]]])
    const ownPins = new Map<number, [number, number, number][]>([[4, [[500, 500, 8]]]])
    const boxes = subareaBoxes(subs, [], ownPins, fallback, 64, 128)
    // Pinned Cave uses only its own pin ±128, not the 0..1000 area box.
    expect(boxes.get(4)).toEqual([[372, 372, 628, 628]])
    // Issavi Sewers anchors tightly to Issavi's mask ±16.
    expect(boxes.get(2)).toEqual([[84, 184, 136, 216]])
    // Remote Dungeon has neither pin nor prefix match → falls back to area box.
    expect(boxes.get(3)).toEqual([[0, 0, 1000, 1000]])
  })
})

describe('voteAboveGround', () => {
  test('preserves growth split across a z6 plateau spanning two floor-7 masks', () => {
    const wd = makeWorld(10, 1, { 6: ['..........'] })
    const mask = new Uint16Array(10)
    mask.fill(1, 0, 5)
    mask.fill(2, 5, 10)
    const label = new Uint16Array(wd.tiles.length)
    for (let x = 0; x < 7; x++) label[6 * 10 + x] = 1
    for (let x = 7; x < 10; x++) label[6 * 10 + x] = 2
    expect(voteAboveGround(wd, label, [], mask)).toBe(0)
    expect(label[6 * 10 + 9]).toBe(2)
  })
})

describe('fillUnlabelled', () => {
  test('fills an unlabelled underground pocket from the floor directly above it', () => {
    const wd = makeWorld(4, 1, { 8: ['....'], 9: ['....'] })
    const mask = new Uint16Array(4)
    const label = new Uint16Array(wd.tiles.length)
    for (let x = 0; x < 4; x++) label[8 * 4 + x] = 42
    expect(fillUnlabelled(wd, label, mask)).toBe(4)
    expect([...label.subarray(9 * 4, 9 * 4 + 4)]).toEqual([42, 42, 42, 42])
  })
})

describe('classifyComplexes', () => {
  test('inside-cave wiki evidence beats a surface mask that walked down stairs', () => {
    const wd = makeWorld(6, 1, { 7: ['S.....'], 8: ['S.....'], 9: ['S.....'] })
    const mask = new Uint16Array(6).fill(1)
    const label = new Uint16Array(wd.tiles.length)
    // Surface subarea 1 spilled onto floors 8 and 9.
    for (let z = 7; z <= 9; z++) for (let x = 0; x < 6; x++) label[z * 6 + x] = 1
    const subs = [
      { id: 1, name: 'Surface Island', area: 1, origin: [100, 200, 7] },
      { id: 2, name: 'Hidden Cave', area: 1, origin: null },
    ]
    const changed = classifyComplexes(label, {
      world: wd,
      mask,
      subs,
      starts: [
        { sub: 1, i: indexOf(wd, 100, 200, SURFACE) },
        { sub: 2, i: indexOf(wd, 103, 200, 8), head: 150 },
      ],
      spawns: [],
      creaturesBySub: new Map(),
      boxesBySub: new Map(),
    })
    expect(changed).toBe(10) // 5 WALK tiles on z8 + 5 WALK tiles on z9
    expect(label[indexOf(wd, 103, 200, 8)]).toBe(2)
    expect(label[indexOf(wd, 103, 200, 9)]).toBe(2)
  })

  test('unplaced underground sibling takes caves under its surface host, never above ground', () => {
    const wd = makeWorld(4, 1, { 6: ['....'], 8: ['....'] })
    const mask = new Uint16Array(4).fill(1)
    const label = new Uint16Array(wd.tiles.length)
    for (let x = 0; x < 4; x++) {
      label[6 * 4 + x] = 1
      label[8 * 4 + x] = 1
    }
    const subs = [
      { id: 1, name: 'Dawnport Centre', area: 1, origin: [100, 200, 7] },
      { id: 2, name: 'Dawnport Underground Dungeons', area: 1, origin: null },
    ]
    classifyComplexes(label, {
      world: wd,
      mask,
      subs,
      starts: [],
      spawns: [],
      creaturesBySub: new Map(),
      boxesBySub: new Map(),
    })
    expect(label[indexOf(wd, 101, 200, 6)]).toBe(1) // above ground untouched
    expect(label[indexOf(wd, 101, 200, 8)]).toBe(2) // underground goes to sibling
  })

  test('event subareas yield underground pockets without official starts to real subareas in the complex', () => {
    const wd = makeWorld(6, 1, { 8: ['S.....'], 9: ['S.....'] })
    const mask = new Uint16Array(6)
    const label = new Uint16Array(wd.tiles.length)
    for (let x = 0; x < 6; x++) {
      label[8 * 6 + x] = 502 // event subarea spilled onto z8
      label[9 * 6 + x] = 503 // real subarea on z9
    }
    const subs = [
      { id: 502, name: 'azzilon - events', area: 1, origin: null },
      { id: 503, name: 'Castle Catacombs', area: 1, origin: null },
    ]
    classifyComplexes(label, {
      world: wd,
      mask,
      subs,
      starts: [{ sub: 503, i: indexOf(wd, 103, 200, 9), head: 150 }],
      spawns: [],
      creaturesBySub: new Map(),
      boxesBySub: new Map(),
    })
    expect(label[indexOf(wd, 103, 200, 8)]).toBe(503)
  })
})
