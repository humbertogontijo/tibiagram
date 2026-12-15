import { describe, expect, test } from 'bun:test'
import type { MarketImbuement } from '@tibiagram/shared/siteData'
import { imbuementCost, imbuementIcon, type UnitPrice } from './imbuements'

const TOKEN = 22721
const imb = (over: Partial<MarketImbuement>): MarketImbuement => ({
  name: 'Intricate Vampirism',
  tier: 'Intricate',
  type: 'Vampirism',
  category: 'Hit Points Leech',
  effect: [],
  slots: [],
  materials: [
    [1, 25],
    [2, 15],
  ],
  ...over,
})
const prices = (map: Record<number, UnitPrice>) => (id: number) => map[id] ?? null

describe('imbuementCost', () => {
  test('fee plus materials; tokens when cheaper', () => {
    const c = imbuementCost(imb({}), prices({ 1: { gold: 1000, at: 5 }, 2: { gold: 2000, at: 3 }, [TOKEN]: { gold: 10_000, at: 9 } }), TOKEN)
    expect(c.fee).toBe(60_000)
    expect(c.market).toEqual({ gold: 55_000, oldest: 3, missing: [] })
    expect(c.tokens).toEqual({ gold: 40_000, oldest: 9, missing: [], count: 4 })
    expect(c.cheaper).toBe('tokens')
    expect(c.total).toBe(100_000)
  })

  test('no token way for imbuements Yana does not trade', () => {
    const c = imbuementCost(imb({ type: 'Bash', tier: 'Basic', materials: [[1, 20]] }), prices({ 1: { gold: 100, at: 1 } }), TOKEN)
    expect(c.tokens).toBeNull()
    expect(c.cheaper).toBeNull()
    expect(c.total).toBe(7_500 + 2_000)
  })

  test('a material without a price leaves the market way unpriced; tokens still count', () => {
    const c = imbuementCost(imb({ tier: 'Powerful' }), prices({ 1: { gold: 1000, at: 5 }, [TOKEN]: { gold: 10_000, at: 9 } }), TOKEN)
    expect(c.market).toEqual({ gold: null, oldest: 5, missing: [2] })
    expect(c.tokens?.gold).toBe(60_000)
    expect(c.cheaper).toBeNull()
    expect(c.total).toBe(250_000 + 60_000)
  })

  test('nothing priced: no total', () => {
    expect(imbuementCost(imb({}), () => null, TOKEN).total).toBeNull()
  })
})

describe('imbuement icons', () => {
  test('the client strip: a type\'s Basic icon, then Intricate and Powerful', () => {
    expect(imbuementIcon({ type: 'Vampirism', tier: 'Basic' })).toBe(46)
    expect(imbuementIcon({ type: 'Vampirism', tier: 'Powerful' })).toBe(48)
    expect(imbuementIcon({ type: 'Vibrancy', tier: 'Intricate' })).toBe(80)
    expect(imbuementIcon({ type: 'Unknown', tier: 'Basic' })).toBe(0)
  })
})
