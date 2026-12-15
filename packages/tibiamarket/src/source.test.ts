import { describe, expect, test } from 'bun:test'
import { marketValuesUrl, readItemMetadata, readMarketValues, readWorldData, spaced } from './source'

const ROW = {
  id: 22118,
  time: 1789477125.386514,
  buy_offer: 43715,
  sell_offer: 45646,
  month_average_sell: 44566,
  month_average_buy: 43350,
  month_sold: 3905,
  month_bought: 6034,
  month_highest_sell: 45976,
  month_lowest_buy: 122,
  month_lowest_sell: 38210,
  month_highest_buy: 44750,
}

describe('readMarketValues', () => {
  test('reads a row', () => {
    expect(readMarketValues([ROW])).toEqual([
      {
        id: 22118,
        at: 1789477125387,
        buyOffer: 43715,
        sellOffer: 45646,
        buy: { count: 6034, avg: 43350, hi: 44750, lo: 122 },
        sell: { count: 3905, avg: 44566, hi: 45976, lo: 38210 },
      },
    ])
  })

  test('a side with no trades has no prices; no offer is null', () => {
    const [v] = readMarketValues([{ ...ROW, buy_offer: -1, month_bought: 0, month_average_buy: 0 }])
    expect(v.buyOffer).toBeNull()
    expect(v.buy).toEqual({ count: 0, avg: null, hi: null, lo: null })
  })

  test('drops rows without an id or time', () => {
    expect(readMarketValues([{ ...ROW, time: undefined }, { foo: 1 }])).toEqual([])
  })
})

describe('readItemMetadata', () => {
  test('wiki name first, gold NPC prices only', () => {
    const items = readItemMetadata([
      {
        id: 9691,
        category: 'Creature Products',
        name: "lion's mane",
        wiki_name: "Lion's Mane",
        npc_buy: [
          { price: 60, currency_object_type_id: 0 },
          { price: 70, currency_object_type_id: 0 },
          { price: 5, currency_object_type_id: 22721 },
        ],
        npc_sell: [],
      },
      { id: 1, name: 'sliver', wiki_name: null, npc_buy: [], npc_sell: [{ price: 900, currency_object_type_id: 0 }] },
    ])
    expect(items).toEqual([
      { id: 9691, name: "Lion's Mane", category: 'Creature Products', npcBuy: 70, npcSell: null },
      { id: 1, name: 'sliver', category: '', npcBuy: null, npcSell: 900 },
    ])
  })
})

test('marketValuesUrl asks for every id at once', () => {
  expect(marketValuesUrl('Mont Real', [1, 2])).toBe(
    'https://api.tibiamarket.top:8001/market_values?server=Mont%20Real&item_ids=1,2&limit=2',
  )
})

describe('spaced', () => {
  test('keeps calls apart and retries a 429 once', async () => {
    const calls: number[] = []
    let clock = 0
    const realNow = Date.now
    Date.now = () => clock
    try {
      const statuses = [429, 200, 200]
      const get = spaced(
        async () => {
          calls.push(clock)
          return new Response('[]', { status: statuses.shift() })
        },
        5000,
        async (ms) => {
          clock += ms
        },
      )
      const [a, b] = await Promise.all([get('x'), get('y')])
      expect([a.status, b.status]).toEqual([200, 200])
      expect(calls).toEqual([0, 5000, 10000])
    } finally {
      Date.now = realNow
    }
  })
})

test('readWorldData reads its zone-less times as UTC', () => {
  expect(readWorldData([{ name: 'Antica', last_update: '2026-11-13T10:06:48.402478' }, { name: 'Bad' }])).toEqual({
    Antica: Date.UTC(2026, 10, 13, 10, 6, 48, 402),
  })
})
