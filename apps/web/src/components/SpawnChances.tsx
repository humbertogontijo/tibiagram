/**
 * Spawn chances: every boss and rare monster that spawns in the world, with the chance it is killed today on the
 * picked world and when it was last killed there (see `lib/spawnChances.ts`). A row opens the
 * monster's details, the same as the bestiary and bosstiary lists', with how often it usually comes
 * back. With a character on that world, its bosstiary progress too.
 *
 * A sortable list, as everywhere else on the site: the player picks what to go for.
 */
import { useMemo, useState } from 'react'
import type { Catalog } from '../data/catalog'
import { hasComplete, type Character } from '../data/characters'
import { LIST_SCOPE, PREFS_KEY, useRecentKills, useServerDay, useSpawnChances } from '../data/spawnChances'
import { worldChances, type SpawnChance } from '../lib/spawnChances'
import { ListBar } from './ListControls'
import { useToolWorld, WorldSelect } from './WorldSelect'
import { useListView } from './useListView'
import { useOpenEntry } from './OpenEntry'
import { MonsterArt } from './LookSprite'
import { SpawnChanceDialog, monsterMetric, progressOf } from './SpawnChanceDialog'
import { pct, sinceText } from './MonsterSpawn'
import { StepBar } from './ui'
import { InfoTip } from './InfoTip'
import { fmtDate, useT } from '../i18n'

type Sort = 'chance' | 'since' | 'name'

/** `character`: the one picked on the Tools page; its world is the one shown (else the world below). */
export function SpawnChances({ catalog, character }: { catalog: Catalog; character: Character | null }) {
  const t = useT()
  const { file, failed } = useSpawnChances()
  const worldState = useToolWorld(character, PREFS_KEY)
  const { world } = worldState
  const recent = useRecentKills(world, file)

  const today = useServerDay()

  const result = useMemo(() => (file && world ? worldChances(file, world, today, recent, (race) => file.races[race]) : null), [file, world, today, recent])

  const name = (c: SpawnChance) => file?.names[c.key] ?? c.key
  const byName = (a: SpawnChance, b: SpawnChance) => name(a).localeCompare(name(b))
  const list = useListView<SpawnChance, Sort>(result?.chances ?? [], {
    scope: LIST_SCOPE,
    sorts: {
      chance: { label: t('spawnCh.sortChance'), dir: 'desc', compare: (a, b) => a.chance - b.chance },
      since: { label: t('spawnCh.sortSince'), dir: 'desc', compare: (a, b) => (a.daysSince ?? Infinity) - (b.daysSince ?? Infinity) },
      name: { label: t('spawnCh.sortName'), dir: 'asc', compare: byName },
    },
    defaultSort: 'chance',
    // Every sort is a button, so there is no "More" dropdown.
    primary: 3,
    tieBreak: byName,
    search: name,
    filters: {
      ...(file?.groups?.length && {
        group: {
          kind: 'choice' as const,
          label: t('spawnCh.group'),
          anyLabel: t('filter.all'),
          options: file.groups.map((g) => ({ value: g.id, label: t(`spawnCh.group.${g.id}` as 'spawnCh.group.pits') })),
          match: (c: SpawnChance, v: string) => !!file.groups?.find((g) => g.id === v)?.keys.includes(c.key),
        },
      }),
      ...(character && {
        hideDone: {
          kind: 'check' as const,
          label: t('spawnCh.hideDone'),
          // Done: a boss at Mastery, a rare monster's bestiary entry complete.
          match: (c: SpawnChance) => {
            const metric = monsterMetric(catalog, c.key)
            return !metric || !hasComplete(character, metric, c.key)
          },
        },
      }),
    },
  })
  const rows = list.items
  const openEntry = useOpenEntry()
  const questKey = file?.groups?.find((g) => g.id === list.value('group'))?.quest
  const groupQuest = questKey ? catalog.index.quest.get(questKey) : undefined
  // The monster opened in its details (by key: they follow the day and world rolling over).
  const [openKey, setOpenKey] = useState<string | null>(null)

  if (failed) return <p className="muted">{t('spawnCh.failed')}</p>
  if (!file) return <p className="muted">{t('common.loading')}</p>

  const dateText = (d: string) => fmtDate(`${d}T12:00:00Z`, { month: 'short', day: 'numeric' })

  return (
    <section className="card card-pad stack gap-3 spawn-chances">
      <p className="muted small">
        {t('spawnCh.intro')} <InfoTip>{t('spawnCh.introHelp')}</InfoTip>
      </p>
      <div className="row gap-2 wrap">
        <WorldSelect state={worldState} />
      </div>
      <ListBar
        list={list}
        search={{ label: t('spawnCh.search', { n: result?.chances.length ?? 0 }), placeholder: t('spawnCh.search', { n: result?.chances.length ?? 0 }) }}
        count={(n) => t('spawnCh.bossesN', { n })}
      />
      {groupQuest && (
        <p className="muted small">
          {t('spawnCh.groupQuest')}{' '}
          {openEntry ? (
            <button type="button" className="linkish" onClick={() => openEntry({ metric: 'quest', key: groupQuest.key })}>
              {groupQuest.name}
            </button>
          ) : (
            groupQuest.name
          )}
        </p>
      )}
      <table className="boost-table spawn-table">
        <thead>
          <tr>
            <th>{t('spawnCh.monster')}</th>
            <th className="num">{t('spawnCh.chance')}</th>
            <th>{t('spawnCh.lastKill')}</th>
            {character && <th>{t('ui.progress')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            // A bosstiary monster has its bosstiary sprite; a rare bestiary one its bestiary sprite.
            const boss = catalog.index.bosstiary.get(c.key)
            const entry = boss ?? catalog.index.bestiary.get(c.key)
            return (
              <tr key={c.key} className={`spawn-${c.phase} spawn-row`} onClick={() => setOpenKey(c.key)}>
                <td>
                  <span className="boost-cell">
                    <span className="plan-sprite small-sprite">
                      {/* World spawns neither cyclopedia lists still have a look, under their own key. */}
                      <MonsterArt metric={boss || !entry ? 'bosstiary' : 'bestiary'} entry={entry ?? { key: c.key, name: name(c) }} />
                    </span>
                    <button type="button" className="spawn-name" aria-label={t('spawnCh.open', { name: name(c) })}>
                      {name(c)}
                    </button>
                  </span>
                </td>
                <td className="num">
                  <b>{pct(c.chance)}</b>
                </td>
                <td className="small">
                  {sinceText(c, t)}
                </td>
                {character && (
                  <td className="spawn-progress-cell">
                    <ProgressCell catalog={catalog} character={character} monsterKey={c.key} />
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      <SpawnChanceDialog
        monsterKey={openKey}
        name={openKey ? (file.names[openKey] ?? openKey) : ''}
        world={world}
        catalog={catalog}
        character={character}
        onClose={() => setOpenKey(null)}
      />
      {!rows.length && <p className="muted small">{t('filter.nothingMatches')}</p>}
      <p className="muted small">
        {t('spawnCh.asOf', { date: dateText(result!.asOf) })}{' '}
        <span>tibiamaps/tibia-kill-stats</span>
      </p>
    </section>
  )
}

/** The character's step on a monster, in its row. */
function ProgressCell({ catalog, character, monsterKey }: { catalog: Catalog; character: Character; monsterKey: string }) {
  const t = useT()
  const p = progressOf(catalog, character, monsterKey)
  if (!p) return null
  if (p.listed && p.step == null) return <span className="step-unknown">{t('spawnCh.stepUnknown')}</span>
  return <StepBar metric={p.metric} step={p.step} />
}
