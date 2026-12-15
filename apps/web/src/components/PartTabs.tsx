import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { animusPct, echoPct, holderPct, titlePct, type AnyEntry, type Catalog, type Metric, type OutfitEntry } from '../data/catalog'
import {
  AXES,
  AXIS_PARTS,
  PART_LABEL,
  TABS,
  tileCounted,
  tileShare,
  type Axis,
  type Completion,
  type PartKey,
} from '../lib/completion'
import { hasEcho } from '../lib/progress'
import { outfitFullPct } from '../lib/insights'
import { TIER_MAX_PCT } from '../lib/rarity'
import { fmt, tr, useT } from '../i18n'

/** The catalog list behind each category (titles, Animus Masteries and Echo Wardens have their own lists). */
export const PART_METRIC: Partial<Record<PartKey, Metric>> = {
  charm: 'bestiary',
  boss: 'bosstiary',
  achievements: 'achievement',
  quests: 'quest',
  outfits: 'outfit',
  mounts: 'mount',
}

import { parsePart, partSlug } from '../lib/siteNav'
export { parsePart, partSlug }

/**
 * A page's category, the last segment of its path (`/explore/<slug>`, `/character/<slug>`). Without
 * one (or with one the page doesn't know, or an old link's `?<param>=`), the path is set to the one
 * shown, so the sidebar marks it. `current`: the path already names it.
 */
export function usePartPath(param: string, fallback: PartKey) {
  const { [param]: raw } = useParams()
  const [params] = useSearchParams()
  const { pathname, hash } = useLocation()
  const navigate = useNavigate()
  const part = parsePart(raw ?? params.get(param), fallback)
  const base = raw != null ? pathname.replace(/\/[^/]*\/?$/, '') : pathname.replace(/\/$/, '')
  const pathOf = (k: PartKey, drop: string[] = []) => {
    const p = new URLSearchParams(params)
    for (const d of [param, ...drop]) p.delete(d)
    const q = p.toString()
    return `${base}/${partSlug(k)}${q ? `?${q}` : ''}${hash}`
  }
  const current = raw === partSlug(part) && !params.has(param)
  const want = pathOf(part)
  useEffect(() => {
    if (!current) navigate(want, { replace: true })
  }, [current, want, navigate])
  return { part, current, go: (k: PartKey, drop?: string[]) => navigate(pathOf(k, drop), { replace: true }) }
}

/** How many entries in the category are held by under 1% of characters (or nobody seen). */
function rareCount(catalog: Catalog, part: PartKey): number {
  const rare = (pct: number | null) => pct == null || pct < TIER_MAX_PCT.epic
  if (part === 'titles') return catalog.title.filter((t) => rare(titlePct(catalog, t))).length
  if (part === 'animus') return catalog.bestiary.filter((e) => rare(animusPct(catalog, e))).length
  if (part === 'echo') return catalog.bestiary.filter((e) => hasEcho(e) && rare(echoPct(catalog, e))).length
  const m = PART_METRIC[part]!
  return (catalog[m] as AnyEntry[]).filter((e) =>
    rare(m === 'outfit' ? outfitFullPct(catalog, e as OutfitEntry) : holderPct(catalog, m, e)),
  ).length
}

/** Number of entries listed under a category. */
export function partSize(catalog: Catalog, part: PartKey): number {
  if (part === 'titles') return catalog.title.length
  if (part === 'animus') return catalog.bestiary.length
  if (part === 'echo') return catalog.bestiary.filter(hasEcho).length
  return catalog[PART_METRIC[part]!].length
}

/**
 * One tab per completion category, shared by the character page (what's left in each) and Explore
 * (how big each is and how much of it is rare).
 */
export function PartTabs({
  catalog,
  selected,
  onSelect,
  completion,
  tabs = TABS,
  className,
}: {
  catalog: Catalog
  selected: PartKey
  onSelect: (k: PartKey) => void
  /** With a character's completion, each tab says what's left; without one, the category's size. */
  completion?: Completion
  tabs?: PartKey[]
  className?: string
}) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  // On phones the tabs are one swipeable row: keep the selected one in view.
  useEffect(() => {
    const row = ref.current
    const tab = row?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return
    const left = tab.offsetLeft - row.offsetLeft
    if (left - 16 < row.scrollLeft || left + tab.offsetWidth + 16 > row.scrollLeft + row.clientWidth)
      row.scrollTo({ left: left - 16, behavior: 'smooth' })
  }, [selected])

  return (
    <div ref={ref} className={className ? `tabs tabs-detail ${className}` : 'tabs tabs-detail'} role="tablist" aria-label={t('tabs.categories')}>
      {tabs.map((k) => (
        <PartTab key={k} k={k} catalog={catalog} completion={completion} selected={selected === k} onSelect={onSelect} />
      ))}
    </div>
  )
}

/** One category tab: its name, and what's left (with a character) or its size. */
function PartTab({
  k,
  catalog,
  completion,
  selected,
  onSelect,
}: {
  k: PartKey
  catalog: Catalog
  completion?: Completion
  selected: boolean
  onSelect: (k: PartKey) => void
}) {
  const t = useT()
  let sub: ReactNode
  let off = false
  if (completion) {
    off = !tileCounted(completion, k)
    const pct = Math.floor(1000 * tileShare(completion, k)) / 10
    sub = off ? t('tabs.notCounted') : pct >= 100 ? t('tabs.complete') : t('tabs.pctDone', { pct })
  } else {
    sub = tr('tabs.sizeRare', { size: fmt(partSize(catalog, k)), rare: <b className="rare">{rareCount(catalog, k)}</b> })
  }
  return (
    <button
      type="button"
      role="tab"
      className={off ? 'part-tab-off' : undefined}
      aria-selected={selected}
      onClick={() => onSelect(k)}
    >
      <span>{PART_LABEL[k]}</span>
      <small>{sub}</small>
    </button>
  )
}

/** The tabs in each score area. */
export const AXIS_TABS: Record<Axis, PartKey[]> = Object.fromEntries(
  AXES.map((a) => [a, AXIS_PARTS[a].filter((k) => TABS.includes(k))]),
) as Record<Axis, PartKey[]>

export const axisOfTab = (k: PartKey): Axis => AXES.find((a) => AXIS_TABS[a].includes(k))!

/**
 * The character page's category picker: the score card picks the area; this shows that area's
 * categories (nothing when the area is a single category). From `lg` up the sidebar lists them instead.
 */
export function CategoryNav({
  catalog,
  completion,
  selected,
  onSelect,
}: {
  catalog: Catalog
  completion: Completion
  selected: PartKey
  onSelect: (k: PartKey) => void
}) {
  const t = useT()
  const tabs = AXIS_TABS[axisOfTab(selected)]
  if (tabs.length < 2) return null
  return (
    <div className="tabs tabs-detail lg:hidden" role="tablist" aria-label={t('tabs.categories')}>
      {tabs.map((k) => (
        <PartTab key={k} k={k} catalog={catalog} completion={completion} selected={selected === k} onSelect={onSelect} />
      ))}
    </div>
  )
}
