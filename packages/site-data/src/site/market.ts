/**
 * `market.json`: the items the Market tool prices (the valuables and every imbuement material on
 * TibiaWiki), each with its TibiaMarket id and NPC prices (`data/tibiamarket/items.json`). An item
 * TibiaMarket doesn't list by that name is left out, and logged.
 */
import imbuementsWiki from '@tibiagram/data/tibia-wiki/imbuements'
import marketItems from '@tibiagram/data/tibiamarket/items'
import type { MarketFile, MarketFileItem } from '@tibiagram/shared/siteData'
import type { WikiImbuement } from '@tibiagram/tibia-wiki/imbuements'

/** Tibia Coins, the tokens and the forge's materials, as TibiaWiki names them. */
export const VALUABLES = ['Tibia Coins', 'Gold Token', 'Silver Token', 'Exalted Core', 'Sliver'] as const

type Imbuement = { type: string; materials: [string, number][] }
type Item = { id: number; name: string; npcBuy: number | null; npcSell: number | null }

export function siteMarket(imbuements: readonly Imbuement[], items: readonly Item[], source: string): MarketFile {
  const byName = new Map(items.map((i) => [i.name.toLowerCase(), i]))
  const usedBy = new Map<string, Set<string>>()
  for (const imb of imbuements)
    for (const [name] of imb.materials) {
      const set = usedBy.get(name) ?? new Set<string>()
      set.add(imb.type)
      usedBy.set(name, set)
    }
  const missing: string[] = []
  const out: MarketFileItem[] = []
  const add = (name: string, entry: (i: Item) => MarketFileItem) => {
    const item = byName.get(name.toLowerCase())
    if (item) out.push(entry(item))
    else missing.push(name)
  }
  for (const name of VALUABLES) add(name, (i) => ({ id: i.id, name, group: 'valuable', npcBuy: i.npcBuy, npcSell: i.npcSell }))
  for (const [name, types] of [...usedBy].sort(([a], [b]) => a.localeCompare(b)))
    add(name, (i) => ({ id: i.id, name, group: 'imbuement', npcBuy: i.npcBuy, npcSell: i.npcSell, imbuements: [...types].sort() }))
  if (missing.length) console.log(`market: ${missing.length} items not on TibiaMarket: ${missing.join(', ')}`)
  return { source, items: out }
}

// The generated module's JSON types the materials as plain arrays; they are `[name, count]`.
export const marketFile = (): MarketFile =>
  siteMarket(imbuementsWiki as unknown as WikiImbuement[], marketItems.items, marketItems.source)
