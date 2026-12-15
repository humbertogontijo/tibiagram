/**
 * Each priced item's price on a world, from every source (`pickPrice`): the player's readings, other
 * players' shared ones and TibiaMarket's. The Market page and the imbuement costs both show these.
 */
import { useMemo } from 'react'
import type { MarketFile } from '@tibiagram/shared/siteData'
import { pickPrice, type ShownPrice } from '../lib/market'
import { useSharedMarket } from '../nostr/hooks'
import type { SharedMarketReading } from '../nostr/shared'
import { useWorldMarket, type WorldMarket } from './market'
import { useMyMarket } from './marketReadings'

export type MarketPrices = {
  /** By item id; an item without any price is left out. */
  prices: Map<number, ShownPrice>
  /** TibiaMarket's side: loading, failed, untracked. */
  market: WorldMarket
  /** Other players' readings; null when automatic receiving is off. */
  shared: Record<number, SharedMarketReading> | null
}

export function useMarketPrices(world: string, file: MarketFile | null): MarketPrices {
  const market = useWorldMarket(world, file)
  const mine = useMyMarket(world)
  const shared = useSharedMarket(world)
  const prices = useMemo(() => {
    const myById = new Map(mine.map((r) => [r.item, r]))
    const out = new Map<number, ShownPrice>()
    for (const item of file?.items ?? []) {
      const p = pickPrice(item, { mine: myById.get(item.id), shared: shared?.[item.id], market: market.values?.get(item.id) })
      if (p) out.set(item.id, p)
    }
    return out
  }, [file, market.values, mine, shared])
  return { prices, market, shared }
}
