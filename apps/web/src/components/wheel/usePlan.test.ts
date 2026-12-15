import { describe, expect, test } from 'bun:test'
import { gemsFromParam, gemsToParam, planFor } from './usePlan'
import { emptyGrades, emptyWheel, reshapeCost, SUPREME_MOD_COUNT, supremeModForVocation } from '../../lib/wheel/model'

const SORCERER_SUPREME = Array.from({ length: SUPREME_MOD_COUNT }, (_, m) => m).find((m) => supremeModForVocation(m, 2))!

describe('the plan link', () => {
  test('gems outside the vessels round-trip', () => {
    const gems = [
      { quality: 0 as const, domain: 0, basic1: 12, basic2: 0, supreme: 0 },
      { quality: 1 as const, domain: 0, basic1: 5, basic2: 7, supreme: 0 },
      { quality: 2 as const, domain: 0, basic1: 4, basic2: 6, supreme: SORCERER_SUPREME },
    ]
    expect(gemsToParam(gems)).toBe(`0.12_1.5.7_2.4.6.${SORCERER_SUPREME}`)
    expect(gemsFromParam(gemsToParam(gems), 2)).toEqual(gems)
  })

  test('gems a link can not hold are dropped', () => {
    expect(gemsFromParam('3.1_0.999_1.5_x', 2)).toEqual([])
    expect(gemsFromParam(null, 0)).toEqual([])
  })

  test('reshaping costs the client prices', () => {
    expect([0, 1, 2].map(reshapeCost)).toEqual([
      { gold: 125_000, fragments: 1 },
      { gold: 1_000_000, fragments: 2 },
      { gold: 5_000_000, fragments: 3 },
    ])
  })
})

describe('planFor: the plan for the selected character', () => {
  const plan = { wheel: emptyWheel(0), grades: emptyGrades(), level: 300, extra: 5, gems: [] }
  test('same vocation and level: the same plan', () => {
    expect(planFor(plan, 0, 300, null)).toBe(plan)
    expect(planFor(plan, 0, null, null)).toBe(plan)
  })
  test('same vocation: only the level follows', () => {
    expect(planFor(plan, 0, 512, null)).toEqual({ ...plan, level: 512 })
  })
  test("another vocation: its remembered plan at the character's level, else an empty wheel", () => {
    const druid = { ...plan, wheel: emptyWheel(3), level: 100, extra: 9 }
    expect(planFor(plan, 3, 700, druid)).toEqual({ ...druid, level: 700 })
    expect(planFor(plan, 3, 700, null)).toEqual({ ...plan, wheel: emptyWheel(3), gems: [], level: 700 })
  })
})
