/**
 * Opening one monster of a spawn list from its row: the same details the bestiary and bosstiary
 * lists open (the site's details dialog, with Back: DetailsStack), with its spawn statistics on the
 * site's world. A world spawn in neither list gets the statistics alone, in `dialog`.
 */
import { useState, type ReactNode } from 'react'
import type { Catalog, MonsterMetric } from '../data/catalog'
import type { Character } from '../data/characters'
import { useT } from '../i18n'
import { MonsterSpawn } from './MonsterSpawn'
import { useOpenEntry } from './OpenEntry'
import { Dialog } from './ui'

export function useSpawnDetails({ catalog, world, nameOf }: { catalog: Catalog; world: string; nameOf: (key: string) => string }): {
  open: (monsterKey: string) => void
  /** The statistics-only dialog, for a monster in neither list (or outside a details provider). */
  dialog: ReactNode
} {
  const t = useT()
  const openEntry = useOpenEntry()
  const [alone, setAlone] = useState<string | null>(null)
  const open = (key: string) => {
    const metric = monsterMetric(catalog, key)
    if (metric && openEntry) openEntry({ metric, key })
    else setAlone(key)
  }
  const dialog = (
    <Dialog open={!!alone} onClose={() => setAlone(null)} title={alone ? nameOf(alone) : ''} subtitle={t('spawnCh.onWorld', { world })} wide={640}>
      {alone && <MonsterSpawn monsterKey={alone} world={world} />}
    </Dialog>
  )
  return { open, dialog }
}

/** Which cyclopedia list a monster is in: the bosstiary first (as the list's sprites). */
export function monsterMetric(catalog: Catalog, key: string): MonsterMetric | null {
  return catalog.index.bosstiary.has(key) ? 'bosstiary' : catalog.index.bestiary.has(key) ? 'bestiary' : null
}

/** A character's progress on a monster: its list, whether it's in it, and its step there (undefined: unknown). */
export function progressOf(catalog: Catalog, character: Character, key: string) {
  const metric = monsterMetric(catalog, key)
  if (!metric) return null
  const listed = character[metric].includes(key)
  return { metric, listed, step: listed ? character.steps?.[metric]?.[key] : undefined }
}
