import { describe, expect, test } from 'bun:test'
import { gemsFromParam, gemsToParam } from './usePlan'
import { reshapeCost, SUPREME_MOD_COUNT, supremeModForVocation } from '../../lib/wheel/model'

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
