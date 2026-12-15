/**
 * TibiaMarket (tibiamarket.top): each world's Market as its scanner last read it, and every
 * item's id, name and NPC prices. Free, no key, and it answers any origin, so the browser reads it
 * directly; it allows one request per 5 seconds ({@link spaced}). How fresh a world is varies a lot
 * (weeks to months), so every value carries when it was read.
 *
 * API: https://api.tibiamarket.top:8001/docs
 */

export type Fetcher = (url: string) => Promise<Response>

export const TIBIAMARKET_API = 'https://api.tibiamarket.top:8001'
/** The site, for credit links. */
export const TIBIAMARKET_SITE = 'https://tibiamarket.top'
/** TibiaMarket allows one request per this many milliseconds. */
export const MIN_GAP_MS = 5_000

/** One side of the Market's statistics over the last 30 days: trades, and their average, highest and lowest price. Prices are null with no trades. */
export type MarketSide = { count: number; avg: number | null; hi: number | null; lo: number | null }

/** One item on one world, as TibiaMarket last read it. */
export type MarketValue = {
  id: number
  /** When TibiaMarket read it, ms since the epoch. */
  at: number
  /** The highest buy offer and the lowest sell offer on the Market then (null: none). */
  buyOffer: number | null
  sellOffer: number | null
  /** The last 30 days: what buy offers and sell offers traded at. */
  buy: MarketSide
  sell: MarketSide
}

/** An item TibiaMarket knows, with what NPCs pay for it and charge for it, in gold. */
export type MarketItem = {
  id: number
  /** TibiaWiki's name ("Lion's Mane"), else the game's. */
  name: string
  category: string
  /** The most an NPC pays for it (null: no NPC buys it for gold). */
  npcBuy: number | null
  /** The least an NPC sells it for (null: no NPC sells it for gold). */
  npcSell: number | null
}

const price = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : null)
const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0)

function side(row: Record<string, unknown>, which: 'buy' | 'sell'): MarketSide {
  const n = count(row[which === 'buy' ? 'month_bought' : 'month_sold'])
  if (!n) return { count: 0, avg: null, hi: null, lo: null }
  return {
    count: n,
    avg: price(row[`month_average_${which}`]),
    hi: price(row[`month_highest_${which}`]),
    lo: price(row[`month_lowest_${which}`]),
  }
}

export const marketValuesUrl = (world: string, ids: readonly number[]) =>
  `${TIBIAMARKET_API}/market_values?server=${encodeURIComponent(world)}&item_ids=${ids.join(',')}&limit=${Math.max(ids.length, 1)}`

/** `market_values`' answer, one value per item; rows without an id or a time are dropped. */
export function readMarketValues(json: unknown): MarketValue[] {
  if (!Array.isArray(json)) throw new Error('market_values: not a list')
  const out: MarketValue[] = []
  for (const row of json as Record<string, unknown>[]) {
    if (typeof row?.id !== 'number' || typeof row.time !== 'number') continue
    out.push({
      id: row.id,
      at: Math.round(row.time * 1000),
      buyOffer: price(row.buy_offer),
      sellOffer: price(row.sell_offer),
      buy: side(row, 'buy'),
      sell: side(row, 'sell'),
    })
  }
  return out
}

export const itemMetadataUrl = () => `${TIBIAMARKET_API}/item_metadata`
export const worldDataUrl = () => `${TIBIAMARKET_API}/world_data`

/**
 * `world_data`' answer: the worlds TibiaMarket reads, each with when it last did (ms). A world it
 * doesn't read answers `market_values` with a 500 that carries no CORS headers, so a browser sees only
 * a failed fetch: check this list first.
 */
export function readWorldData(json: unknown): Record<string, number> {
  if (!Array.isArray(json)) throw new Error('world_data: not a list')
  const out: Record<string, number> = {}
  for (const row of json as Record<string, unknown>[]) {
    if (typeof row?.name !== 'string' || typeof row.last_update !== 'string') continue
    // The time has no zone; it is UTC (it matches `market_values`' epoch times).
    const at = Date.parse(/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(row.last_update) ? row.last_update : `${row.last_update}Z`)
    if (Number.isFinite(at)) out[row.name] = at
  }
  return out
}

type NpcOffer = { price?: unknown; currency_object_type_id?: unknown }

/** Gold prices only (currency 0); other currencies are tokens or quest items. */
function goldPrices(offers: unknown): number[] {
  if (!Array.isArray(offers)) return []
  return (offers as NpcOffer[]).filter((o) => o?.currency_object_type_id === 0).flatMap((o) => price(o.price) ?? [])
}

/** `item_metadata`' answer. */
export function readItemMetadata(json: unknown): MarketItem[] {
  if (!Array.isArray(json)) throw new Error('item_metadata: not a list')
  const out: MarketItem[] = []
  for (const row of json as Record<string, unknown>[]) {
    if (typeof row?.id !== 'number') continue
    const name = (typeof row.wiki_name === 'string' && row.wiki_name.trim()) || (typeof row.name === 'string' ? row.name.trim() : '')
    if (!name) continue
    const buys = goldPrices(row.npc_buy)
    const sells = goldPrices(row.npc_sell)
    out.push({
      id: row.id,
      name,
      category: typeof row.category === 'string' ? row.category : '',
      npcBuy: buys.length ? Math.max(...buys) : null,
      npcSell: sells.length ? Math.min(...sells) : null,
    })
  }
  return out
}

/**
 * `get` with its calls at least `gap` apart, one at a time; a 429 waits `gap` and tries once more.
 * Keeps one caller (a tab, a scraper run) within TibiaMarket's limit.
 */
export function spaced(get: Fetcher = (url) => fetch(url), gap = MIN_GAP_MS, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Fetcher {
  let last = -Infinity
  let queue: Promise<unknown> = Promise.resolve()
  const call = async (url: string) => {
    const wait = last + gap - Date.now()
    if (wait > 0) await sleep(wait)
    last = Date.now()
    return get(url)
  }
  return (url) => {
    const job = queue.then(async () => {
      const res = await call(url)
      return res.status === 429 ? call(url) : res
    })
    queue = job.catch(() => {})
    return job
  }
}

/** One world's values for `ids`, through `get` (give it a {@link spaced} fetcher). */
export async function fetchMarketValues(get: Fetcher, world: string, ids: readonly number[]): Promise<MarketValue[]> {
  const res = await get(marketValuesUrl(world, ids))
  if (!res.ok) throw new Error(`TibiaMarket ${world}: HTTP ${res.status}`)
  return readMarketValues(await res.json())
}

export async function fetchWorldData(get: Fetcher): Promise<Record<string, number>> {
  const res = await get(worldDataUrl())
  if (!res.ok) throw new Error(`TibiaMarket world_data: HTTP ${res.status}`)
  return readWorldData(await res.json())
}

export async function fetchItemMetadata(get: Fetcher): Promise<MarketItem[]> {
  const res = await get(itemMetadataUrl())
  if (!res.ok) throw new Error(`TibiaMarket item_metadata: HTTP ${res.status}`)
  return readItemMetadata(await res.json())
}
