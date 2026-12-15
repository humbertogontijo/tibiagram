/**
 * The Cyclopedia's items (`cyclopedia/items.json`, from the game client's appearances by
 * `scripts/cyclopedia-items.py`): every item the client lists, by Market category, with its upgrade
 * classification, the client's description and the NPCs that sell or buy it. Each category's
 * pictures are an atlas of their own (`cyclopedia/items-<category>.webp`). Loaded the first time the
 * items tool opens.
 */
import { useEffect, useState } from 'react'
import { assetUrl } from '../lib/paths'

/** An NPC's offer: its index in `npcs`, the price, and the currency's item id (0: gold). */
export type NpcOffer = [npc: number, price: number, currency: number]

/** `[id, name, category, classification, description, cell, sells, buys]`. */
export type CyclopediaItemRow = [id: number, name: string, category: number, classification: number, description: string, cell: number, sells: NpcOffer[], buys: NpcOffer[]]

export type CyclopediaItems = {
  /** Atlas cell size and cells per row. */
  size: number
  cols: number
  /** `[name, place]`. */
  npcs: [string, string][]
  /** Currency item id → its name. */
  currencies: Record<string, string>
  items: CyclopediaItemRow[]
}

/** The client's Market categories (`ITEM_CATEGORY`), 1..27. */
export const ITEM_CATEGORIES = Array.from({ length: 27 }, (_, i) => i + 1)

export const cyclopediaAtlasUrl = (category: number) => assetUrl(`cyclopedia/items-${category}.webp`)

let pending: Promise<CyclopediaItems> | null = null
let loaded: CyclopediaItems | null = null

function load(): Promise<CyclopediaItems> {
  pending ??= fetch(assetUrl('cyclopedia/items.json'), { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`cyclopedia/items.json: HTTP ${res.status}`)
      return res.json() as Promise<CyclopediaItems>
    })
    .then((d) => (loaded = d))
  pending.catch(() => {
    pending = null
  })
  return pending
}

/** The items, once loaded; `failed` when they couldn't be. Pass `false` to wait (site search warms on first open). */
export function useCyclopediaItems(enabled = true): { data: CyclopediaItems | null; failed: boolean } {
  const [data, setData] = useState<CyclopediaItems | null>(loaded)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!enabled || data) return
    let live = true
    load()
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [data, enabled])
  return { data, failed }
}
