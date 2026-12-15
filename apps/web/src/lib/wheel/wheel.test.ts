import { describe, expect, test } from 'bun:test'
import { decodeWheel, encodeWheel } from './code'
import {
  activeMods,
  canDecrease,
  emptyGrades,
  emptyWheel,
  isUnlocked,
  isValid,
  maxPoints,
  revelationPoints,
  revelationStage,
  smallPerkTotals,
  stepSlice,
  unlockedVesselCount,
  workshopBonus,
  type Wheel,
} from './model'
import { augmentationLevels, mediumPerkName, supremeModLines, supremeModName } from './text'

const fill = (w: Wheel, ...slots: number[]) => {
  for (const s of slots) w.points[s] = maxPoints(s)
  return w
}

describe('grid rules', () => {
  test('only the centre slices start open', () => {
    const p = emptyWheel(0).points
    expect([14, 15, 20, 21].every((s) => isUnlocked(p, s))).toBe(true)
    expect(isUnlocked(p, 13)).toBe(false)
    expect(isUnlocked(p, 0)).toBe(false)
  })

  test('a full slice opens its neighbours', () => {
    const w = fill(emptyWheel(0), 14)
    expect(isUnlocked(w.points, 13)).toBe(true)
    expect(isUnlocked(w.points, 8)).toBe(true)
    expect(isUnlocked(w.points, 12)).toBe(false)
  })

  test('a slice with points needs a full path to the centre', () => {
    const w = emptyWheel(0)
    w.points[13] = 1
    expect(isValid(w.points)).toBe(false)
    w.points[14] = maxPoints(14)
    expect(isValid(w.points)).toBe(true)
  })

  test("a full slice others hang on can't be emptied", () => {
    const w = fill(emptyWheel(0), 14)
    w.points[13] = 10
    expect(canDecrease(w.points, 14)).toBe(false)
    expect(canDecrease(w.points, 13)).toBe(true)
    expect(stepSlice(w.points, 14, -1, 0)).toBeNull()
  })

  test('steps stop at the maximum and the points left', () => {
    const p = emptyWheel(0).points
    expect(stepSlice(p, 14, 1000, 5)![14]).toBe(5)
    expect(stepSlice(p, 14, 1000, 1000)![14]).toBe(maxPoints(14))
    expect(stepSlice(p, 0, 1, 10)).toBeNull()
  })
})

describe('perks', () => {
  test('dedication totals follow the vocation', () => {
    const w = emptyWheel(0)
    w.points[14] = 10 // a capacity slice for every vocation
    expect(smallPerkTotals(w.points, 0).capacity).toBe(50)
    expect(smallPerkTotals(w.points, 2).capacity).toBe(20)
  })

  test('Gem Vessel slices open vessels', () => {
    const w = fill(emptyWheel(0), 14)
    expect(unlockedVesselCount(w.points, 0)).toBe(1)
  })

  test('revelation points count the domain and Revelation Mastery slices', () => {
    const w = fill(emptyWheel(0), 14, 13, 12, 8, 7) // 7 is a Revelation Mastery slice
    expect(revelationPoints(w, emptyGrades(), 0)).toBe(50 + 75 + 100 + 75 + 100 + 125)
    expect(revelationStage(revelationPoints(w, emptyGrades(), 0))).toBe(2)
  })
})

describe('gems', () => {
  test('a greater gem in an open greater vessel adds its supreme mod', () => {
    // Fill every Gem Vessel slice so all vessels are open.
    const w = emptyWheel(0)
    for (let s = 0; s < 36; s++) w.points[s] = maxPoints(s)
    expect(unlockedVesselCount(w.points, 0)).toBe(8)
    w.vessels[2] = { quality: 2, domain: 0, basic1: 0, basic2: 1, supreme: 0 }
    const mods = activeMods(w, { basic: {}, supreme: { 0: 3 } })
    expect(mods.supremeStats).toEqual([[0, 0.42]])
    expect(mods.basicStats).toEqual([[0, 1], [1, 1]])
  })

  test('workshop bonus', () => {
    expect(workshopBonus({ basic: { 1: 3, 2: 1 }, supreme: { 5: 3 } })).toEqual({ stats: 35, points: 2 })
  })
})

describe('export code', () => {
  test('round-trips points and gems', () => {
    const w = fill(emptyWheel(4), 14, 13, 15)
    w.points[12] = 7
    w.vessels[0] = { quality: 0, domain: 0, basic1: 3, basic2: 0, supreme: 0 }
    w.vessels[2] = { quality: 2, domain: 0, basic1: 9, basic2: 12, supreme: 80 }
    const code = encodeWheel(w)
    expect(code.startsWith('M1')).toBe(true)
    expect(decodeWheel(code)).toEqual(w)
    expect(decodeWheel(`https://example.org/planner?foo=1&code=${code}`)).toEqual(w)
  })

  test('rejects junk and broken grids', () => {
    expect(decodeWheel('hello')).toBeNull()
    expect(decodeWheel('X1AAAA')).toBeNull()
    const w = emptyWheel(0)
    w.points[0] = 5
    expect(decodeWheel(encodeWheel(w))).toBeNull()
  })
})

describe('text', () => {
  test('names come from the client', () => {
    expect(mediumPerkName(10)).toEqual(['Augmented Fierce Berserk', 'Aug. Fierce Berserk'])
    expect(augmentationLevels(10)).toEqual(['-30 Mana Cost', '+10% Base Damage'])
    expect(supremeModName(0)).toBe('Dodge')
    expect(supremeModLines(0, 3)).toEqual(['+0.42% Dodge'])
  })
})
