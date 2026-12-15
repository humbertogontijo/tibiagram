/**
 * How the Market tool shows prices: gold the way players write it ("542k", "11.85kk"), and how old
 * a price is. TibiaMarket's worlds go weeks or months between reads, so age is shown on every price.
 */

import type { MarketSide, MarketValue } from '@tibiagram/tibiamarket'
import type { SharedStamp } from '@tibiagram/tibia-observer'
import type { MarketReading, MarketSideReading } from '../share/kinds/market'

/** A value older than this is shown as stale. */
export const STALE_MS = 7 * 86_400_000

export const isStale = (at: number, now: number) => now - at > STALE_MS

/** Gold as players write it: exact below 10k, then "k" and "kk" (millions), with up to two decimals. */
export function goldShort(n: number, locale?: string): string {
  const num = (x: number, digits: number) => x.toLocaleString(locale, { maximumFractionDigits: digits })
  if (Math.abs(n) < 10_000) return num(n, 0)
  if (Math.abs(n) < 1_000_000) return `${num(n / 1000, n < 100_000 ? 1 : 0)}k`
  return `${num(n / 1_000_000, 2)}kk`
}

/** "3 hours ago", "32 days ago", "just now". */
export function ageText(at: number, now: number, locale?: string): string {
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const min = Math.round((at - now) / 60_000)
  if (Math.abs(min) < 60) return fmt.format(min, 'minute')
  const hours = Math.round(min / 60)
  if (Math.abs(hours) < 36) return fmt.format(hours, 'hour')
  return fmt.format(Math.round(hours / 24), 'day')
}

// ---- one price from every source -------------------------------------------------------------

/** Where a shown price comes from: the player's own reading, another player's, or TibiaMarket. */
export type PriceSource = 'mine' | 'shared' | 'tibiamarket'

export type ShownPrice = {
  /** When it was read (ms). */
  at: number
  buy: MarketSide
  sell: MarketSide
  source: PriceSource
  /** A shared reading: who read it, and how many other players read the item. */
  by?: SharedStamp
  others?: number
}

const NO_SIDE: MarketSide = { count: 0, avg: null, hi: null, lo: null }

export const sideOf = (r: MarketSideReading | null): MarketSide => (r ? { count: r[0], hi: r[1], avg: r[2], lo: r[3] } : NO_SIDE)

const fromReading = (r: MarketReading, source: PriceSource, extra: Partial<ShownPrice> = {}): ShownPrice => ({
  at: Date.parse(r.at),
  buy: sideOf(r.buy),
  sell: sideOf(r.sell),
  source,
  ...extra,
})

/** How far (either way) a shared average may be from the NPC prices and from TibiaMarket's before it's left out. */
const OFF_BY = 10

/**
 * Whether a shared price is believable for `item`: each side's average no lower than a tenth of what
 * NPCs pay, no higher than ten times what NPCs charge, and within ten times TibiaMarket's.
 */
export function believable(p: ShownPrice, item: { npcBuy: number | null; npcSell: number | null }, ref: MarketValue | null): boolean {
  for (const side of ['buy', 'sell'] as const) {
    const avg = p[side].avg
    if (avg == null) continue
    if (item.npcBuy != null && avg * OFF_BY < item.npcBuy) return false
    if (item.npcSell != null && avg > item.npcSell * OFF_BY) return false
    const r = ref?.[side].avg
    if (r != null && (avg > r * OFF_BY || avg * OFF_BY < r)) return false
  }
  return true
}

const RANK: Record<PriceSource, number> = { mine: 0, shared: 1, tibiamarket: 2 }

/**
 * The price to show for an item: the newest of the player's reading, the shared one (when
 * believable) and TibiaMarket's; on the same moment, the player's own, then shared, then TibiaMarket.
 */
export function pickPrice(
  item: { npcBuy: number | null; npcSell: number | null },
  from: { mine?: MarketReading; shared?: { reading: MarketReading; by: SharedStamp; others: number }; market?: MarketValue | null },
): ShownPrice | null {
  const list: ShownPrice[] = []
  if (from.mine) list.push(fromReading(from.mine, 'mine'))
  if (from.shared) {
    const p = fromReading(from.shared.reading, 'shared', { by: from.shared.by, others: from.shared.others })
    if (believable(p, item, from.market ?? null)) list.push(p)
  }
  if (from.market) list.push({ at: from.market.at, buy: from.market.buy, sell: from.market.sell, source: 'tibiamarket' })
  list.sort((a, b) => b.at - a.at || RANK[a.source] - RANK[b.source])
  return list[0] ?? null
}

// ---- typed in from the game ------------------------------------------------------------------

/** One side of the Market's statistics as typed: transactions, highest, average, lowest. */
export type SideFields = [count: string, hi: string, avg: string, lo: string]

/** "12,345", "12.345", "12 345" → 12345; empty → null; anything else → NaN. */
export function parseGold(text: string): number | null {
  const s = text.replace(/[\s.,']/g, '')
  if (!s) return null
  return /^\d+$/.test(s) ? Number(s) : NaN
}

/**
 * One side as typed: `{ side: null }` when left empty or with no trades, `{ side }` when it's a
 * reading, or the i18n key of what's wrong.
 */
export function readSide(f: SideFields): { side: MarketSideReading | null } | { error: 'market.inIncomplete' | 'market.inOrder' } {
  const n = f.map(parseGold)
  if (n.every((x) => x == null)) return { side: null }
  if (n.some((x) => x == null || Number.isNaN(x))) return { error: 'market.inIncomplete' }
  const [count, hi, avg, lo] = n as [number, number, number, number]
  if (count === 0) return { side: null }
  if (!(lo <= avg && avg <= hi) || lo === 0) return { error: 'market.inOrder' }
  return { side: [count, hi, avg, lo] }
}
