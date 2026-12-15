import { describe, expect, test } from 'bun:test'
import { ageText, believable, goldShort, isStale, parseGold, pickPrice, readSide, sideOf, STALE_MS } from './market'
import type { MarketValue } from '@tibiagram/tibiamarket'
import type { MarketReading } from '../share/kinds/market'

describe('goldShort', () => {
  test('exact below 10k, then k and kk', () => {
    expect(goldShort(2339, 'en')).toBe('2,339')
    expect(goldShort(48562, 'en')).toBe('48.6k')
    expect(goldShort(542_000, 'en')).toBe('542k')
    expect(goldShort(11_850_000, 'en')).toBe('11.85kk')
    expect(goldShort(2_000_000, 'en')).toBe('2kk')
  })
})

describe('ageText', () => {
  const now = Date.UTC(2026, 11, 15, 12)
  test('minutes, hours, then days', () => {
    expect(ageText(now - 5 * 60_000, now, 'en')).toBe('5 minutes ago')
    expect(ageText(now - 3 * 3600_000, now, 'en')).toBe('3 hours ago')
    expect(ageText(now - 32 * 86_400_000, now, 'en')).toBe('32 days ago')
  })
})

test('isStale after a week', () => {
  expect(isStale(0, STALE_MS)).toBe(false)
  expect(isStale(0, STALE_MS + 1)).toBe(true)
})

describe('pickPrice', () => {
  const T = Date.UTC(2026, 11, 10, 14)
  const reading = (at: number, avg: number): MarketReading => ({ item: 1, at: new Date(at).toISOString(), buy: [10, avg, avg, avg], sell: [10, avg, avg, avg] })
  const tm = (at: number, avg: number): MarketValue => ({ id: 1, at, buyOffer: null, sellOffer: null, buy: sideOf([10, avg, avg, avg]), sell: sideOf([10, avg, avg, avg]) })
  const npc = { npcBuy: 100, npcSell: null }
  const by = { via: 'nostr' as const, pubkey: 'p', name: 'Knightly' }

  test('the newest wins, whatever its source', () => {
    expect(pickPrice(npc, { market: tm(T - 30 * 86_400_000, 500), shared: { reading: reading(T, 600), by, others: 2 } })).toMatchObject({ source: 'shared', by, others: 2 })
    expect(pickPrice(npc, { mine: reading(T - 3600_000, 550), shared: { reading: reading(T, 600), by, others: 0 } })?.source).toBe('shared')
  })

  test('on the same moment the player’s own comes first', () => {
    expect(pickPrice(npc, { mine: reading(T, 550), shared: { reading: reading(T, 600), by, others: 0 } })?.source).toBe('mine')
  })

  test('an unbelievable shared price is left out', () => {
    expect(pickPrice(npc, { market: tm(T - 86_400_000, 500), shared: { reading: reading(T, 500_000), by, others: 0 } })?.source).toBe('tibiamarket')
    expect(believable({ at: T, buy: sideOf([1, 5, 5, 5]), sell: sideOf(null), source: 'shared' }, npc, null)).toBe(false)
  })

  test('nothing to show', () => {
    expect(pickPrice(npc, {})).toBeNull()
  })
})

describe('readSide', () => {
  test('reads numbers as the game shows them', () => {
    expect(parseGold('12,345')).toBe(12345)
    expect(parseGold(' 1.234.567 ')).toBe(1234567)
    expect(parseGold('')).toBeNull()
    expect(parseGold('12k')).toBeNaN()
    expect(readSide(['3', '1,200', '1,100', '1,000'])).toEqual({ side: [3, 1200, 1100, 1000] })
  })
  test('empty or no trades is no side', () => {
    expect(readSide(['', '', '', ''])).toEqual({ side: null })
    expect(readSide(['0', '0', '0', '0'])).toEqual({ side: null })
  })
  test('half filled or out of order is an error', () => {
    expect(readSide(['3', '1200', '', '1000'])).toEqual({ error: 'market.inIncomplete' })
    expect(readSide(['3', '1000', '1100', '900'])).toEqual({ error: 'market.inOrder' })
    expect(readSide(['3', '1000', '500', '0'])).toEqual({ error: 'market.inOrder' })
  })
})
