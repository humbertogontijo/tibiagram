/**
 * What an imbuement costs at a shrine: the gold fee plus its materials, bought on the Market or, for
 * the three imbuements Yana trades, with Gold Tokens. Prices come in from the Market page's
 * `pickPrice` (`lib/market.ts`), so they're the player's, shared or TibiaMarket's, whichever is newest.
 *
 * Facts from TibiaWiki ("Imbuing", and the Summer Update 2017, 11.40): they've held since, so
 * they're written here by hand.
 */
import type { MarketImbuement } from '@tibiagram/shared/siteData'

/** The shrine's gold fee per tier (TibiaWiki "Imbuing", Gold Fees). */
export const IMBUING_FEE: Record<MarketImbuement['tier'], number> = { Basic: 7_500, Intricate: 60_000, Powerful: 250_000 }

/** The imbuements whose materials Yana trades for Gold Tokens (Summer Update 2017). */
export const TOKEN_TYPES: ReadonlySet<string> = new Set(['Strike', 'Vampirism', 'Void'])

/** Gold Tokens Yana takes for a tier's materials. */
export const TOKENS_PER_TIER: Record<MarketImbuement['tier'], number> = { Basic: 2, Intricate: 4, Powerful: 6 }

/** A price to buy with: what one costs (the Market's sell offers average) and when it was read. */
export type UnitPrice = { gold: number; at: number }

/** One way to get the materials: its gold, the oldest price it took, and what had no price. */
export type MaterialsWay = { gold: number | null; oldest: number | null; missing: number[] }

export type ImbuementCost = {
  fee: number
  /** Materials bought on the Market. */
  market: MaterialsWay
  /** Materials from Yana for Gold Tokens bought on the Market; null when she doesn't trade them. */
  tokens: (MaterialsWay & { count: number }) | null
  /** The cheaper way, when both have a price. */
  cheaper: 'market' | 'tokens' | null
  /** Fee plus the cheapest priced way; null when neither has a price. */
  total: number | null
}

function way(parts: readonly (readonly [id: number, count: number])[], priceOf: (id: number) => UnitPrice | null): MaterialsWay {
  let gold = 0
  let oldest: number | null = null
  const missing: number[] = []
  for (const [id, count] of parts) {
    const p = priceOf(id)
    if (!p) {
      missing.push(id)
      continue
    }
    gold += p.gold * count
    oldest = oldest == null ? p.at : Math.min(oldest, p.at)
  }
  return { gold: missing.length ? null : gold, oldest, missing }
}

/** What `imb` costs with materials at `priceOf` (null: no price for that item). */
export function imbuementCost(imb: MarketImbuement, priceOf: (id: number) => UnitPrice | null, goldTokenId: number | null): ImbuementCost {
  const fee = IMBUING_FEE[imb.tier]
  const market = way(imb.materials, priceOf)
  const count = TOKENS_PER_TIER[imb.tier]
  const tokens = TOKEN_TYPES.has(imb.type) && goldTokenId != null ? { ...way([[goldTokenId, count]], priceOf), count } : null
  const cheaper = market.gold != null && tokens?.gold != null ? (tokens.gold < market.gold ? 'tokens' : 'market') : null
  const best = cheaper === 'tokens' ? tokens!.gold : (market.gold ?? tokens?.gold ?? null)
  return { fee, market, tokens, cheaper, total: best == null ? null : fee + best }
}

/**
 * Each imbuement type's first icon in the client's imbuing strip (`public/imbuing/imbuement-icons.png`,
 * 64 px cells), the server's `iconid` for its Basic tier; Intricate and Powerful follow it. The order
 * is the client's too, so it sorts the imbuing window's grid.
 */
export const IMBUEMENT_ICONS: Readonly<Record<string, number>> = {
  Strike: 1,
  Reap: 4,
  Venom: 7,
  Electrify: 10,
  Scorch: 13,
  Frost: 19,
  'Lich Shroud': 25,
  'Snake Skin': 28,
  'Cloud Fabric': 31,
  'Dragon Hide': 34,
  'Demon Presence': 37,
  'Quara Scale': 40,
  Vampirism: 46,
  Void: 49,
  Chop: 52,
  Bash: 55,
  Precision: 58,
  Punch: 61,
  Epiphany: 64,
  Blockade: 67,
  Slash: 70,
  Swiftness: 73,
  Featherweight: 76,
  Vibrancy: 79,
}

const TIER_STEP: Record<MarketImbuement['tier'], number> = { Basic: 0, Intricate: 1, Powerful: 2 }

/** The imbuement's icon in the client's strip; 0 (the empty slot) for a type it doesn't know. */
export function imbuementIcon(imb: Pick<MarketImbuement, 'type' | 'tier'>): number {
  const base = IMBUEMENT_ICONS[imb.type]
  return base == null ? 0 : base + TIER_STEP[imb.tier]
}
