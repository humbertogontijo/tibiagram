import { describe, expect, test } from 'bun:test'
import { serverDay } from './day'
import { dayCodec, type DayShare } from './kinds/day'
import { checkMarket, decodeMarket, encodeMarket, type MarketReading } from './kinds/market'
import { mergeDay } from '../nostr/publishing'

// 2026-12-10, winter: server save at 09:00 UTC. Readings at 14:00, "now" at 15:00.
const NOW = Date.UTC(2026, 11, 10, 15, 0)
const DAY = serverDay(NOW)
const READ = new Date(Date.UTC(2026, 11, 10, 14, 0)).toISOString()
const EMPTY: DayShare = { world: 'Antica', day: DAY, guide: [], miniWorldChanges: [], raidAnnouncements: [], events: [] }
const COINS: MarketReading = { item: 22118, at: READ, buy: [6034, 44750, 43350, 122], sell: [3905, 45976, 44566, 38210] }

describe('checkMarket', () => {
  test('takes a reading as the game shows it', () => {
    expect(checkMarket('22118', COINS, DAY, NOW)).toEqual(COINS)
  })

  test('a side with no trades is null; a reading with neither is none', () => {
    expect(checkMarket(22118, { ...COINS, buy: [0, 0, 0, 0] }, DAY, NOW)?.buy).toBeNull()
    expect(checkMarket(22118, { ...COINS, buy: null, sell: null }, DAY, NOW)).toBeNull()
  })

  test('refuses prices out of order, fractions, another day, or later than the post', () => {
    expect(checkMarket(22118, { ...COINS, sell: [1, 10, 20, 5] }, DAY, NOW)).toBeNull()
    expect(checkMarket(22118, { ...COINS, sell: [1.5, 10, 8, 5] }, DAY, NOW)).toBeNull()
    expect(checkMarket(22118, { ...COINS, at: new Date(Date.UTC(2026, 11, 10, 8, 0)).toISOString() }, DAY, NOW)).toBeNull()
    expect(checkMarket(22118, COINS, DAY, Date.UTC(2026, 11, 10, 13, 0))).toBeNull()
    expect(checkMarket('x', COINS, DAY, NOW)).toBeNull()
  })
})

test('encodeMarket keeps each item once, its newest', () => {
  const later = { ...COINS, at: new Date(Date.UTC(2026, 11, 10, 14, 30)).toISOString() }
  expect(encodeMarket([later, COINS])).toEqual({ 22118: { at: later.at, buy: COINS.buy, sell: COINS.sell } })
  expect(decodeMarket(encodeMarket([COINS]), DAY, NOW)).toEqual([COINS])
})

describe('the day post', () => {
  test('carries readings and reads them back', () => {
    const e = dayCodec.toEvent({ ...EMPTY, market: [COINS] }, NOW)
    expect(JSON.parse(e.content).market).toEqual({ 22118: { at: READ, buy: COINS.buy, sell: COINS.sell } })
    expect(dayCodec.fromEvent({ ...e, id: 'x', pubkey: 'p', sig: 's' }, NOW)?.market).toEqual([COINS])
  })

  test('a day without readings reads as it always did', () => {
    const e = dayCodec.toEvent(EMPTY, NOW)
    expect('market' in JSON.parse(e.content)).toBe(false)
    expect(dayCodec.fromEvent({ ...e, id: 'x', pubkey: 'p', sig: 's' }, NOW)).not.toHaveProperty('market')
  })

  test('mergeDay keeps each item’s newest reading', () => {
    const later: MarketReading = { ...COINS, at: new Date(Date.UTC(2026, 11, 10, 14, 30)).toISOString(), sell: [1, 50000, 50000, 50000] }
    const day = mergeDay(mergeDay(EMPTY, { market: [later] }), { market: [COINS] })
    expect(day.market).toEqual([later])
  })
})
