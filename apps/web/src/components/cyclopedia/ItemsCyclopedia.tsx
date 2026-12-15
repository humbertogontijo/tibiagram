/**
 * The Cyclopedia's items, laid out like the client's tab: on the left the item list (a Market
 * category, the upgrade classification, a name search across every category), on the right the
 * item picked: its picture, category and classification, the client's description, the NPCs that
 * sell it and those that buy it (with the best price they pay), and the monsters that drop it
 * (TibiaWiki's loot lists), each opening its details. The item picked is in the link (`?item=`).
 */
import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ITEM_CATEGORIES, useCyclopediaItems, type CyclopediaItemRow } from '../../data/cyclopediaItems'
import { fmt, useT } from '../../i18n'
import { ClientPanel } from '../ClientPanel'
import { catLabel, ItemDetails, ItemPicture } from '../ItemDetails'
import './cyclopedia.css'

/** The most rows a search lists (it reaches across every category). */
const MAX_RESULTS = 200

export function ItemsCyclopedia() {
  const t = useT()
  const { data, failed } = useCyclopediaItems()
  const [params, setParams] = useSearchParams()
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '') next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  const byId = useMemo(() => new Map((data?.items ?? []).map((r) => [r[0], r])), [data])
  const selected = byId.get(Number(params.get('item'))) ?? null
  const category = Number(params.get('cat')) || selected?.[2] || 1
  const classification = Number(params.get('class') ?? -1)
  const search = params.get('q') ?? ''

  const categories = useMemo(() => ITEM_CATEGORIES.map((c) => [c, t(catLabel(c))] as const).sort((a, b) => a[1].localeCompare(b[1])), [t])
  const inCategory = useMemo(() => (data?.items ?? []).filter((r) => r[2] === category), [data, category])
  const classes = useMemo(() => [...new Set(inCategory.map((r) => r[3]).filter(Boolean))].sort(), [inCategory])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (q) return (data?.items ?? []).filter((r) => r[1].toLowerCase().includes(q))
    return inCategory.filter((r) => classification < 0 || r[3] === classification)
  }, [data, inCategory, search, classification])

  // The picked row in view inside the list (not the page), as when a link opens on it.
  const listRef = useRef<HTMLUListElement>(null)
  const detailRef = useRef<HTMLDivElement>(null)
  const selectedId = selected?.[0]
  useEffect(() => {
    const list = listRef.current
    const row = list?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!list || !row) return
    const top = row.offsetTop - list.offsetTop
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2
  }, [selectedId, data])

  const pick = (r: CyclopediaItemRow) => {
    set({ item: String(r[0]), cat: String(r[2]) })
    // Stacked (a phone): the item is under the list, so go to it.
    if (window.matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  if (failed) return <p className="muted">{t('cyc.failed')}</p>
  if (!data) return <p className="muted">{t('common.loading')}</p>

  return (
    <div className="cyc">
      <ClientPanel title={t('cyc.items')}>
        <div className="cyc-filters">
          <select className="input input-sm" value={category} aria-label={t('cyc.category')} onChange={(e) => set({ cat: e.target.value, class: null, q: null })}>
            {categories.map(([c, label]) => (
              <option key={c} value={c}>
                {label}
              </option>
            ))}
          </select>
          {classes.length > 0 && !search && (
            <select className="input input-sm" value={classification} aria-label={t('cyc.classification')} onChange={(e) => set({ class: e.target.value === '-1' ? null : e.target.value })}>
              <option value={-1}>{t('cyc.anyClass')}</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {t('cyc.classN', { n: c })}
                </option>
              ))}
            </select>
          )}
          <input type="search" className="input input-sm" value={search} placeholder={t('cyc.search')} aria-label={t('cyc.search')} onChange={(e) => set({ q: e.target.value })} />
        </div>
        <ul className="cyc-list" ref={listRef} hidden={!rows.length}>
          {rows.slice(0, MAX_RESULTS).map((r) => (
            <li key={r[0]}>
              <button type="button" className="cyc-row" aria-pressed={r[0] === selected?.[0]} onClick={() => pick(r)}>
                <ItemPicture row={r} data={data} />
                <span className="cyc-row-name">{r[1]}</span>
                {search && <span className="muted small">{t(catLabel(r[2]))}</span>}
              </button>
            </li>
          ))}
        </ul>
        {!rows.length && <p className="muted small">{t('filter.nothingMatches')}</p>}
        <p className="muted small">
          {rows.length > MAX_RESULTS ? t('cyc.firstN', { n: MAX_RESULTS, total: fmt(rows.length) }) : t('cyc.countN', { n: fmt(rows.length) })}
        </p>
      </ClientPanel>

      <div ref={detailRef} className="cyc-detail-anchor">
        <ClientPanel title={selected ? selected[1] : t('cyc.items')}>
          {selected ? <ItemDetails row={selected} data={data} /> : <p className="muted">{t('cyc.pick')}</p>}
        </ClientPanel>
      </div>
    </div>
  )
}
