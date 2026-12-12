/**
 * Planning pieces the category lists share: rough trip durations and today's boosted monster and
 * boss (each card opens the monster's details, which has the map).
 */
import { normalizeLookup, STEP_LABEL, type Catalog } from '../data/catalog'
import { useBoosted } from '../data/boosted'
import type { Character } from '../data/characters'
import { bestiaryPlan, bossPlan } from '../lib/planner'
import { Tile, Tiles } from './ds'
import { MonsterArt } from './LookSprite'
import { openRowProps, useOpenEntry } from './OpenEntry'
import { useT } from '../i18n'

export { formatHours } from '../lib/planner'

/** Today's boosted monster and boss, and what each is worth to this character. */
export function BoostedToday({
  catalog,
  character,
}: {
  catalog: Catalog
  character?: Character
}) {
  const fetched = useBoosted()
  const t = useT()
  const openEntry = useOpenEntry()
  const boosted = fetched
  if (!boosted || (!boosted.creature && !boosted.boss)) return null
  const monsterKey = boosted.creature ? catalog.byName.bestiary.get(normalizeLookup(boosted.creature)) : undefined
  const bossKey = boosted.boss ? catalog.byName.bosstiary.get(normalizeLookup(boosted.boss)) : undefined
  const monster = monsterKey ? catalog.index.bestiary.get(monsterKey) : undefined
  const boss = bossKey ? catalog.index.bosstiary.get(bossKey) : undefined
  const monsterItem = character && monster ? bestiaryPlan(catalog, character).find((i) => i.key === monster.key) : undefined
  const bossItem = character && boss ? bossPlan(catalog, character).find((i) => i.key === boss.key) : undefined

  return (
    <Tiles feature aria-label={t('boosted.today')}>
      {boosted.creature && (
        <Tile
          art={monster ? <MonsterArt metric="bestiary" entry={monster} /> : null}
          eyebrow={t('boosted.monster')}
          title={boosted.creature}
          sub={
            !character
              ? t('boosted.monsterAny')
              : monsterItem
                ? t('boosted.monsterWorth', { n: monsterItem.gain, effort: monsterItem.effort })
                : monster
                  ? t('boosted.monsterDone')
                  : t('boosted.notBestiary')
          }
          {...openRowProps(openEntry && monster ? () => openEntry({ metric: 'bestiary', key: monster.key }) : null)}
        />
      )}
      {boosted.boss && (
        <Tile
          art={boss ? <MonsterArt metric="bosstiary" entry={boss} /> : null}
          eyebrow={t('boosted.boss')}
          title={boosted.boss}
          sub={
            !character
              ? t('boosted.bossAny')
              : bossItem
                ? t('boosted.bossWorth', { n: bossItem.gain, step: STEP_LABEL.bosstiary[bossItem.to ?? 1]! })
                : boss
                  ? t('boosted.bossDone')
                  : t('boosted.bossAny')
          }
          {...openRowProps(openEntry && boss ? () => openEntry({ metric: 'bosstiary', key: boss.key }) : null)}
        />
      )}
    </Tiles>
  )
}
