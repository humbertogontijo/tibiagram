/**
 * Why hunt a creature today: it's the boosted creature (TibiaData), or an active mini world change
 * on the character's world brings it (Observer). The bestiary list tags and filters on these.
 */
import { useMemo } from 'react'
import { worldActivity } from '@tibiagram/tibia-observer'
import { miniWorldChange } from '../lib/observerLinks'
import { useObserverLive } from '../observer/useObserver'
import { normalizeLookup, type Catalog } from './catalog'
import { useBoosted } from './boosted'

export type NowReason = 'boosted' | 'worldChange'

/** Bestiary keys with today's reasons to hunt them; `world` '' leaves out world changes. */
export function useBestiaryNow(catalog: Catalog, world: string): Map<string, NowReason[]> {
  const boosted = useBoosted()
  const { all } = useObserverLive()
  return useMemo(() => {
    const out = new Map<string, NowReason[]>()
    const add = (key: string, why: NowReason) => out.set(key, [...new Set([...(out.get(key) ?? []), why])])
    const b = boosted?.creature ? catalog.byName.bestiary.get(normalizeLookup(boosted.creature)) : undefined
    if (b) add(b, 'boosted')
    if (world.trim())
      for (const item of worldActivity(all, world.trim()))
        if (item.kind === 'miniWorldChange') for (const key of miniWorldChange(catalog, item)?.bestiary ?? []) add(key, 'worldChange')
    return out
  }, [boosted, all, world, catalog])
}
