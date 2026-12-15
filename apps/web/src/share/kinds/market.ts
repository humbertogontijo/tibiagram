/**
 * Market readings in a player's day post (`day.ts`): what the game's Market window showed for an
 * item, its statistics over the last 30 days, for buy offers and for sell offers. In the post's
 * content as `market: { "<item id>": { at, buy, sell } }`, each side
 * `[transactions, highest, average, lowest]`, or null for a side with no trades.
 *
 * The codec checks the shape only: whole numbers, lowest ≤ average ≤ highest, read on the post's day
 * and not after it. Which items count, and whether a price is believable, is the Market page's to
 * decide (`lib/market.ts`): it has the item list, the codec doesn't.
 */
import { serverDay } from '../day'

/** One side of the statistics: transactions, highest, average and lowest price. */
export type MarketSideReading = [count: number, hi: number, avg: number, lo: number]

export type MarketReading = {
  /** The item (the game's object type, TibiaMarket's id). */
  item: number
  /** When it was read (ISO). */
  at: string
  buy: MarketSideReading | null
  sell: MarketSideReading | null
}

/** Above any price or count the Market takes. */
const MAX = 1e10
const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < MAX

function checkSide(raw: unknown): MarketSideReading | null | undefined {
  if (raw == null) return null
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every(whole)) return undefined
  const [count, hi, avg, lo] = raw as number[]
  if (count === 0) return null
  if (!(lo! <= avg! && avg! <= hi!) || lo === 0) return undefined
  return [count!, hi!, avg!, lo!]
}

/** One reading as the game shows it, read on `day` and not after `latestMs`; null when it isn't one. */
export function checkMarket(item: unknown, raw: unknown, day: string, latestMs: number): MarketReading | null {
  const id = typeof item === 'string' && /^\d{1,7}$/.test(item) ? Number(item) : item
  if (!whole(id) || id === 0 || !raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN
  if (!Number.isFinite(at) || serverDay(at) !== day || at > latestMs) return null
  const buy = checkSide(r.buy)
  const sell = checkSide(r.sell)
  if (buy === undefined || sell === undefined || (!buy && !sell)) return null
  return { item: id, at: new Date(at).toISOString(), buy, sell }
}

/** The readings as the content's `market` object, each item once (its newest). */
export function encodeMarket(list: readonly MarketReading[]): Record<string, { at: string; buy: MarketSideReading | null; sell: MarketSideReading | null }> {
  const out: Record<string, { at: string; buy: MarketSideReading | null; sell: MarketSideReading | null }> = {}
  for (const r of [...list].sort((a, b) => a.item - b.item)) {
    const had = out[r.item]
    if (!had || had.at <= r.at) out[r.item] = { at: r.at, buy: r.buy, sell: r.sell }
  }
  return out
}

/** The content's `market` object, checked; anything that isn't a reading is dropped. */
export function decodeMarket(raw: unknown, day: string, latestMs: number): MarketReading[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  const out: MarketReading[] = []
  for (const [item, value] of Object.entries(raw as Record<string, unknown>)) {
    const r = checkMarket(item, value, day, latestMs)
    if (r) out.push(r)
  }
  return out
}
