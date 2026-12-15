/**
 * The creature/item finder: pick any number of creatures and items, and see where to hunt them all
 * (`lib/finder.ts`): every subarea with one of them, the ones covering the most first, then the most
 * spawns. An item stands for the creatures that drop it (TibiaWiki's loot, with its rarity). A row
 * opens the subarea on the map. The picks are kept in this browser.
 */
import { useMemo, useState } from 'react'
import { areaNameOf, useAreas } from '../data/areas'
import { monsterName, monsterOf, type Catalog } from '../data/catalog'
import { useMonsterStats } from '../data/monsters'
import { droppersByItem, findPlaces, type FinderTarget } from '../lib/finder'
import { MapLink } from './map/MapDialog'
import { MonsterArt } from './LookSprite'
import { SearchCombo, type ComboOption } from './SearchCombo'
import { IconX } from './icons'
import { fmt, useT } from '../i18n'

const KEY = 'tibiagram.finder.v1'
/** Rows shown; the list is sorted, so the rest matter less. */
const SHOWN = 50

type Option = ComboOption & { target: FinderTarget }

const sameTarget = (a: FinderTarget, b: FinderTarget) =>
  a.kind === b.kind && (a.kind === 'creature' ? a.key === (b as typeof a).key : a.name.toLowerCase() === (b as typeof a).name.toLowerCase())

function load(): FinderTarget[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as FinderTarget[]
    return Array.isArray(v) ? v.filter((x) => (x.kind === 'creature' && typeof x.key === 'string') || (x.kind === 'item' && typeof x.name === 'string')) : []
  } catch {
    return []
  }
}

export function Finder({ catalog }: { catalog: Catalog }) {
  const t = useT()
  const areas = useAreas()
  const stats = useMonsterStats(true)
  const [targets, setTargetsState] = useState<FinderTarget[]>(load)
  const [query, setQuery] = useState('')
  const setTargets = (next: FinderTarget[]) => {
    setTargetsState(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      /* kept for this visit */
    }
  }

  const droppers = useMemo(() => droppersByItem(stats ?? {}), [stats])
  const options = useMemo<Option[]>(() => {
    if (!areas) return []
    const creatures = new Set(areas.subareas.flatMap((s) => s.monsters.filter(([, n]) => n > 0).map(([k]) => k)))
    const list: Option[] = [...creatures].map((key) => ({
      id: `c:${key}`,
      label: monsterName(catalog, key),
      target: { kind: 'creature', key },
      tag: t('finder.creature'),
    }))
    const items = new Map<string, string>()
    for (const s of Object.values(stats ?? {})) for (const [item] of s.loot ?? []) items.set(item.toLowerCase(), item)
    for (const [k, name] of items) list.push({ id: `i:${k}`, label: name, target: { kind: 'item', name }, tag: t('finder.item') })
    return list.sort((a, b) => a.label.localeCompare(b.label))
  }, [areas, stats, catalog, t])

  const rows = useMemo(() => (areas && targets.length ? findPlaces(areas.subareas, targets, droppers) : []), [areas, targets, droppers])

  if (!areas) return <p className="muted">{t('common.loading')}</p>

  const label = (x: FinderTarget) => (x.kind === 'creature' ? monsterName(catalog, x.key) : x.name)
  const art = (key: string) => {
    const c = monsterOf(catalog, key)
    return c ? <MonsterArt metric={c.metric} entry={c.entry} still /> : null
  }

  return (
    <section className="card card-pad stack gap-3">
      <p className="muted small">{t('finder.intro')}</p>
      <SearchCombo<Option>
        value={query}
        onInput={setQuery}
        onPick={(o) => {
          setQuery('')
          if (!targets.some((x) => sameTarget(x, o.target))) setTargets([...targets, o.target])
        }}
        onClear={() => setQuery('')}
        options={options}
        icon={(o) => (o.target.kind === 'creature' ? art(o.target.key) : null)}
        placeholder={stats ? t('finder.search') : t('finder.loadingItems')}
        label={t('finder.search')}
        clearLabel={t('map.clear')}
      />
      {targets.length > 0 && (
        <div className="row gap-2 wrap">
          {targets.map((x) => (
            <span key={x.kind === 'creature' ? `c:${x.key}` : `i:${x.name}`} className="tag">
              {label(x)}{' '}
              <button
                type="button"
                className="linkish"
                aria-label={t('finder.remove', { name: label(x) })}
                onClick={() => setTargets(targets.filter((y) => !sameTarget(x, y)))}
              >
                <IconX />
              </button>
            </span>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTargets([])}>
            {t('finder.clear')}
          </button>
        </div>
      )}
      {!targets.length ? (
        <p className="muted small">{t('finder.empty')}</p>
      ) : !rows.length ? (
        <p className="muted small">{t('finder.none')}</p>
      ) : (
        <>
          <p className="muted small">{t('finder.found', { n: rows.length, of: targets.length })}</p>
          <table className="boost-table">
            <thead>
              <tr>
                <th>{t('finder.place')}</th>
                <th>{t('finder.covers')}</th>
                <th className="num">{t('finder.spawns')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, SHOWN).map((r) => {
                const sub = areas.subareas.find((s) => s.id === r.id)!
                return (
                  <tr key={r.id}>
                    <td>
                      <b>{sub.name}</b>
                      <div className="muted small">{areaNameOf(areas, sub.area)}</div>
                    </td>
                    <td className="small">
                      <b>{t('finder.ofN', { n: r.hits.length, of: targets.length })}</b>
                      {r.hits.map((h) => (
                        <div key={h.target.kind === 'creature' ? h.target.key : h.target.name} className="muted">
                          {label(h.target)}
                          {h.target.kind === 'item' &&
                            `: ${h.creatures.map((c) => `${monsterName(catalog, c.key)}${c.rarity ? ` (${c.rarity})` : ''}`).join(', ')}`}
                        </div>
                      ))}
                    </td>
                    <td className="num">{fmt(r.spawns)}</td>
                    <td>
                      <MapLink to={{ a: r.id }} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rows.length > SHOWN && <p className="muted small">{t('finder.more', { n: rows.length - SHOWN })}</p>}
        </>
      )}
      <p className="muted small">{t('finder.source')}</p>
    </section>
  )
}
