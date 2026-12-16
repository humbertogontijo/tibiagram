/**
 * The map's Bosstiary tool: the bosses by subarea, as the other map tools list theirs (the same rows,
 * `SubareaList`), filtered by name, class and the map view. A boss is under each subarea that lists
 * it or holds one of its pins (`spawns.json`'s `bosses`, see the site data's `bossPins`); one with
 * neither is under "Other places". Picking a subarea selects it on the map and opens its bosses;
 * picking a boss shows only its pins and centres the map on one; picking it again shows every boss.
 */
import { EntryInfoButton } from '../OpenEntry'
import { useMemo, useState, type ReactNode } from 'react'
import type { BosstiaryEntry, Catalog } from '../../data/catalog'
import { areaNameOf, inBox, subareaById, type AreasFile, type TileBox } from '../../data/areas'
import type { BossPin, SpawnsFile } from '../../data/spawns'
import { MonsterArt } from '../LookSprite'
import { MonsterStatus, useProgress } from './MonsterGroups'
import { SubareaList, type SubareaRow } from './SubareaList'
import { ToolBar, type ToolToggle } from './ToolBar'
import { useListView, type ListSort } from '../useListView'
import { IconSearch } from '../icons'
import { useT } from '../../i18n'

type Sort = 'name' | 'class'
const CLASSES = ['Bane', 'Archfoe', 'Nemesis']
const byName = (a: BosstiaryEntry, b: BosstiaryEntry) => a.name.localeCompare(b.name)
/** The "Other places" row's id (no subarea has it). */
const ELSEWHERE = -2

export function BossList({
  catalog,
  areas,
  spawns,
  chId,
  active,
  selected,
  z,
  viewport,
  onPick,
  onPickSubarea,
  display,
}: {
  catalog: Catalog
  areas: AreasFile
  spawns: SpawnsFile
  /** The character whose progress to show ('' for none). */
  chId: string
  /** The boss picked ('' for none). */
  active: string
  /** The subarea selected on the map (0: none). */
  selected: number
  /** The floor on the map. */
  z: number
  viewport: TileBox | null
  /** A boss was clicked: show it alone (or, when it is the one shown, all again). */
  onPick: (key: string) => void
  /** A subarea row was clicked (selects it, or clears it when selected). */
  onPickSubarea: (id: number) => void
  display: ToolToggle
}) {
  const t = useT()
  const progress = useProgress(chId)
  const pinsOf = (k: string) => spawns.bosses[k] ?? []
  const all = useMemo(() => [...catalog.index.bosstiary.values()], [catalog])
  const done = (b: BosstiaryEntry) => progress?.of(b.key).status === 'done'
  const classRank = (b: BosstiaryEntry) => (b.class ? CLASSES.indexOf(b.class) : CLASSES.length)

  /** Each boss's subareas: the ones its pins fall in (on their floor), else the ones listing it. */
  const subsOf = useMemo(() => {
    const map = new Map<string, Set<number>>()
    const add = (k: string, id: number) => {
      if (!id || !catalog.index.bosstiary.has(k)) return
      const set = map.get(k) ?? new Set<number>()
      set.add(id)
      map.set(k, set)
    }
    for (const [k, pins] of Object.entries(spawns.bosses)) for (const [, , , sub] of pins) add(k, sub ?? 0)
    for (const s of areas.subareas) for (const [k] of s.monsters) if (!map.has(k)) add(k, s.id)
    return map
  }, [areas, spawns, catalog])

  const sorts: Record<Sort, ListSort<BosstiaryEntry>> = {
    name: { label: t('filter.az'), dir: 'asc', compare: byName },
    class: { label: t('map.bossClass'), dir: 'asc', compare: (a, b) => classRank(a) - classRank(b) },
  }
  const list = useListView(all, {
    scope: 'map.bosses',
    sorts,
    defaultSort: 'name',
    tieBreak: byName,
    search: (b) => [
      b.name,
      ...[...(subsOf.get(b.key) ?? [])].flatMap((id) => {
        const s = subareaById(areas, id)
        return s ? (s.alias ? [s.name, s.alias] : [s.name]) : []
      }),
    ],
    filters: {
      class: {
        kind: 'choice',
        label: t('map.bossClass'),
        options: CLASSES.map((c) => ({ value: c, label: c })),
        match: (b, v) => b.class === v,
      },
      placed: { kind: 'check', label: t('map.bossPlaced'), hint: t('map.bossPlacedHint'), match: (b) => pinsOf(b.key).length > 0 },
      inView: {
        kind: 'check',
        label: t('map.inView'),
        hint: t('map.bossInView'),
        match: (b) => !viewport || pinsOf(b.key).some((p) => p[2] === z && inBox(viewport, p[0], p[1])),
      },
      ...(progress && {
        done: { kind: 'check' as const, label: t('echo.doneChip'), hint: t('map.bossDoneHint'), includes: true, match: (b: BosstiaryEntry) => !done(b) },
      }),
    },
  })

  // The bosses left by the filters, by subarea (in the list's order), and the ones with no place.
  const { bySub, elsewhere } = useMemo(() => {
    const bySub = new Map<number, BosstiaryEntry[]>()
    const elsewhere: BosstiaryEntry[] = []
    for (const b of list.items) {
      const subs = subsOf.get(b.key)
      if (!subs?.size) elsewhere.push(b)
      else for (const id of subs) bySub.set(id, [...(bySub.get(id) ?? []), b])
    }
    return { bySub, elsewhere }
  }, [list.items, subsOf])

  const rowOf = (id: number, bosses: BosstiaryEntry[]): SubareaRow => {
    const s = subareaById(areas, id)
    const left = progress ? bosses.filter((b) => !done(b)) : bosses
    return {
      id,
      name: s?.name ?? '',
      area: s ? areaNameOf(areas, s.area) : '',
      value: progress ? left.length ? <b className="gain-inline">{left.length}</b> : <span className="muted">0</span> : undefined,
      looks: (progress ? left : bosses).map((b) => b.key),
    }
  }
  const rows = [...bySub.entries()]
    .map(([id, bosses]) => rowOf(id, bosses))
    .sort((a, b) => a.name.localeCompare(b.name))
  const selectedBosses = selected ? bySub.get(selected) : undefined
  const [elsewhereOpen, setElsewhereOpen] = useState(false)

  const bossRows = (bosses: BosstiaryEntry[]) => (
    <ul className="map-monsters">
      {bosses.map((b) => (
        <BossRow key={b.key} entry={b} pins={pinsOf(b.key)} on={b.key === active} done={done(b)} onPick={onPick}>
          {progress && <MonsterStatus progress={progress} metric="bosstiary" entry={b} />}
        </BossRow>
      ))}
    </ul>
  )

  return (
    <>
      <ToolBar
        title={t('map.tabBosses')}
        count={t('echo.countShort', { n: rows.length })}
        info={<p>{t('map.bossInfo')}</p>}
        list={list}
        display={display}
      />
      <div className="tool-filter">
        <label className="search">
          <IconSearch />
          <span className="sr-only">{t('map.bossSearch')}</span>
          <input className="input" type="search" placeholder={t('map.bossSearch')} value={list.query} onChange={(e) => list.setQuery(e.target.value)} />
        </label>
      </div>
      <SubareaList
        rows={rows}
        selected={selected}
        pinned={selectedBosses ? rowOf(selected, selectedBosses) : null}
        selectedName={subareaById(areas, selected)?.name}
        onPick={onPickSubarea}
        renderOpen={(id) => bossRows(bySub.get(id) ?? [])}
        empty={t('map.noneHere')}
        last={
          elsewhere.length
            ? {
                row: { id: ELSEWHERE, name: t('map.bossOtherPlaces'), area: '', looks: elsewhere.map((b) => b.key) },
                open: elsewhereOpen,
                onPick: () => setElsewhereOpen((o) => !o),
                body: bossRows(elsewhere),
              }
            : undefined
        }
      />
    </>
  )
}

function BossRow({
  entry,
  pins,
  on,
  done,
  onPick,
  children,
}: {
  entry: BosstiaryEntry
  pins: BossPin[]
  on: boolean
  done: boolean
  onPick: (key: string) => void
  children?: ReactNode
}) {
  const t = useT()
  return (
    <li className="map-row">
      <button
        type="button"
        className={`map-monster${done ? ' done' : ''}`}
        aria-pressed={on}
        onClick={() => onPick(entry.key)}
        title={pins.length ? undefined : t('map.bossNoPins')}
      >
        <span className="plan-sprite small-sprite">
          <MonsterArt metric="bosstiary" entry={entry} still />
        </span>
        <span className="map-monster-name">{entry.name}</span>
        {children}
      </button>
      <EntryInfoButton target={{ metric: 'bosstiary', key: entry.key }} name={entry.name} />
    </li>
  )
}
