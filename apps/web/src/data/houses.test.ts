import { describe, expect, test } from 'bun:test'
import { auctionSortKey, auctionTimeLeftMs, type HouseState } from './houses'

const state = (partial: Partial<HouseState>): HouseState => ({
  rented: false,
  auctioned: false,
  bid: 0,
  timeLeft: '',
  ...partial,
})

describe('auctionTimeLeftMs', () => {
  test('parses TibiaData time_left strings', () => {
    expect(auctionTimeLeftMs('1 day')).toBe(86_400_000)
    expect(auctionTimeLeftMs('5 days')).toBe(5 * 86_400_000)
    expect(auctionTimeLeftMs('11 hours')).toBe(11 * 3_600_000)
    expect(auctionTimeLeftMs('1 hour')).toBe(3_600_000)
    expect(auctionTimeLeftMs('45 minutes')).toBe(45 * 60_000)
    expect(auctionTimeLeftMs('2 days and 3 hours')).toBe(2 * 86_400_000 + 3 * 3_600_000)
    expect(auctionTimeLeftMs('less than one minute')).toBe(30_000)
  })

  test('returns null when there is no end yet', () => {
    expect(auctionTimeLeftMs('')).toBeNull()
    expect(auctionTimeLeftMs('  ')).toBeNull()
    expect(auctionTimeLeftMs('soon')).toBeNull()
  })
})

describe('auctionSortKey', () => {
  test('orders soonest auction first, then unknown end, then non-auction', () => {
    const soon = auctionSortKey(state({ auctioned: true, timeLeft: '1 day' }))
    const later = auctionSortKey(state({ auctioned: true, timeLeft: '5 days' }))
    const noEnd = auctionSortKey(state({ auctioned: true, timeLeft: '' }))
    const rented = auctionSortKey(state({ rented: true }))
    expect(soon).toBeLessThan(later)
    expect(later).toBeLessThan(noEnd)
    expect(noEnd).toBeLessThan(rented)
  })
})
