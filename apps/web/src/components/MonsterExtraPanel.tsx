import { useMemo } from 'react'
import { monsterEchoPoints, monsterSoulseals } from '@tibiagram/shared/completion'
import { animusPct, echoPct, type BestiaryEntry, type Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { hasEcho } from '../lib/progress'
import { gameOrder } from '../lib/gameOrder'
import { useOpenEntry } from './OpenEntry'
import { ListBar } from './ListControls'
import { ListRow } from './ListRow'
import { EntryArt } from './Slot'
import { RarityCell } from './ui'
import { EntryCheck } from './EntryControls'
import type { EntryEdit } from '../lib/entryEdit'
import { rarityFilter, useListView, type ListSort } from './useListView'
import { labels, useT } from '../i18n'

type Row = {
  key: string
  entry: BestiaryEntry
  name: string
  on: boolean
  cls: string
  /** Charm points its Echo Warden gives (Echo Wardens only). */
  points: number
  /** Soulseals its Animus Mastery costs (null: a Soul Core only). Animus Masteries only. */
  seals: number | null
  meta: string
  pct: number | null
  count: number | null
}

const byName = (a: Row, b: Row) => a.name.localeCompare(b.name)
const PAGE = 120

const SORT_LABEL = labels({
  game: 'filter.game',
  rarest: 'filter.rarest',
  common: 'filter.common',
  name: 'filter.az',
  points: 'sort.prize',
})

/**
 * Echo Wardens or Animus Masteries as their own list, rated by their own Char Bazaar rarity
 * (`echoPct` / `animusPct`) rather than bestiary completion rarity. On Explore a rarity ranking; on
 * a character's page what's left, ticked on and off while editing.
 */
export function MonsterExtraPanel({
  catalog,
  kind,
  character,
  explore = false,
  saved,
  editable = false,
  onEdit,
}: {
  catalog: Catalog
  kind: 'echo' | 'animus'
  character?: Character
  /** Explore: a rarity ranking (the character, if any, only highlights). */
  explore?: boolean
  /** While editing: the character as saved, so changed rows say so. */
  saved?: Character
  editable?: boolean
  /** While editing: one change to the character's Echo Warden / Animus Mastery (see `applyEdit`). */
  onEdit?: (key: string, e: EntryEdit) => void
}) {
  const t = useT()
  const openEntry = useOpenEntry()
  const owned = useMemo(() => new Set(character?.[kind] ?? []), [character, kind])
  const savedOwned = useMemo(
    () => (saved && saved !== character ? new Set(saved[kind] ?? []) : null),
    [saved, character, kind],
  )
  const planning = !!character && !explore

  const rows: Row[] = useMemo(() => {
    const entries = kind === 'echo' ? catalog.bestiary.filter(hasEcho) : catalog.bestiary
    return entries.map((e) => {
      const pct = kind === 'echo' ? echoPct(catalog, e) : animusPct(catalog, e)
      const count = kind === 'echo' ? (e.echo ?? null) : (e.animus ?? null)
      const points = kind === 'echo' ? monsterEchoPoints(e) : 0
      const seals = kind === 'animus' ? monsterSoulseals(e) : null
      const parts = [
        e.class,
        kind === 'echo' ? `${points} echo` : e.difficulty,
        kind === 'animus' && (seals != null ? t('cat.soulseals', { n: seals }) : t('cat.soulCoreOnly')),
      ].filter(Boolean)
      return {
        key: e.key,
        entry: e,
        name: e.name,
        on: owned.has(e.key),
        cls: e.class ?? '',
        points,
        seals,
        meta: parts.join(' · '),
        pct,
        count,
      }
    })
  }, [catalog, kind, owned, t])

  const classes = useMemo(() => [...new Set(rows.map((r) => r.cls).filter(Boolean))].sort(), [rows])

  const rarer = (a: Row, b: Row) => (a.pct ?? 0) - (b.pct ?? 0)
  const bestiaryOrder = useMemo(() => gameOrder('bestiary', character?.sex ?? 'male'), [character?.sex])
  const game: ListSort<Row> = {
    label: SORT_LABEL.game,
    compare: (a, b) => bestiaryOrder({ entry: a.entry, owned: a.on }, { entry: b.entry, owned: b.on }),
    dir: 'asc',
  }
  const name: ListSort<Row> = { label: SORT_LABEL.name, compare: byName, dir: 'asc' }
  const points: ListSort<Row> = { label: SORT_LABEL.points, compare: (a, b) => a.points - b.points, dir: 'desc' }
  // Cheapest first; what only a Soul Core opens stays at the end either way.
  const seals: ListSort<Row> = {
    label: t('sort.soulseals'),
    compare: (a, b) => (a.seals ?? 0) - (b.seals ?? 0),
    dir: 'asc',
    last: { when: (r) => r.seals == null, compare: rarer },
  }
  // On a character's page the easiest first (the commonest), as every category opens; Echo
  // Wardens can also go by the charm points they give.
  const sorts: Record<string, ListSort<Row>> = planning
    ? {
        common: { label: t('sort.difficulty'), compare: rarer, dir: 'desc' },
        rarest: { label: t('sort.rarity'), compare: rarer, dir: 'asc' },
        ...(kind === 'echo' && { points }),
        ...(kind === 'animus' && { seals }),
        game,
        name,
      }
    : {
        rarest: { label: t('sort.rarity'), compare: rarer, dir: 'asc' },
        game,
        name,
        common: { label: SORT_LABEL.common, compare: rarer, dir: 'desc' },
        ...(kind === 'animus' && { seals }),
      }

  const list = useListView(rows, {
    scope: `${planning ? 'char' : 'explore'}.${kind}`,
    sorts,
    defaultSort: planning ? 'common' : 'rarest',
    primary: 3,
    tieBreak: byName,
    search: (r) => [r.name, r.cls],
    page: PAGE,
    filters: {
      ...(character && {
        show: {
          kind: 'show',
          label: t('filter.show'),
          // A character's page opens on what's left.
          initial: planning ? 'missing' : 'all',
          options: [
            { value: 'all', label: t('filter.all') },
            { value: 'have', label: (n: number) => t('filter.have', { n }) },
            { value: 'missing', label: (n: number) => t('filter.missing', { n }) },
          ],
          match: (r: Row, v: string) => v === 'all' || (v === 'have') === r.on,
        },
      }),
      rarity: rarityFilter(t('filter.rarity'), (r: Row) => r.pct),
      cls: {
        kind: 'choice',
        label: t('facet.class'),
        anyLabel: t('filter.all'),
        options: classes.map((c) => ({ value: c, label: c })),
        match: (r: Row, v: string) => r.cls === v,
      },
    },
  })

  const ranked = !planning && (list.sort.value === 'rarest' || list.sort.value === 'common')

  return (
    <div className="stack gap-4">
      <ListBar
        list={list}
        search={{ label: t('cat.search', { n: rows.length, what: '' }), placeholder: t('cat.search', { n: rows.length, what: '' }) }}
        count={(n) => `${n}`}
      />
      <ul className="plan-list card">
        {list.shown.map((r, i) => (
          <ListRow
            key={r.key}
            rank={ranked ? i + 1 : undefined}
            lead={
              planning && editable && onEdit ? (
                <EntryCheck
                  name={r.name}
                  progress={{ owned: r.on }}
                  onEdit={(e) => e.kind === 'has' && onEdit(r.key, { kind: 'flag', field: kind, on: e.on })}
                />
              ) : undefined
            }
            art={<EntryArt metric="bestiary" entry={r.entry} />}
            pct={r.pct}
            rated
            owned={character ? (r.on ? (editable ? undefined : true) : false) : undefined}
            name={r.name}
            changed={savedOwned != null && savedOwned.has(r.key) !== r.on}
            meta={
              savedOwned != null && savedOwned.has(r.key) !== r.on ? (
                <>
                  <b className="row-change">{r.on ? t('row.added') : t('row.removed')}</b> · {r.meta}
                </>
              ) : (
                r.meta || undefined
              )
            }
            right={<RarityCell pct={r.pct} count={r.count} />}
            onOpen={() => openEntry?.({ metric: 'bestiary', key: r.key })}
          />
        ))}
        {!list.items.length && <li className="plan-row muted">{t('filter.nothingMatches')}</li>}
      </ul>
      {list.more > 0 && (
        <button type="button" className="btn btn-sm self-center" onClick={list.showMore}>
          {t('planner.showMore', { n: list.more })}
        </button>
      )}
    </div>
  )
}
