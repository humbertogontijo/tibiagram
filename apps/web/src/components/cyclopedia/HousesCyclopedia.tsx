/**
 * The Cyclopedia's houses, laid out like the client's houses window: the filters on top (town,
 * state, kind, order), the house picked on the left (where it is on the map, its size, beds and
 * rent, and who rents it or its auction) and the town's houses on the right, each with its state.
 *
 * The houses are the client's (`data/houses.ts`); their state is TibiaData's for the site's world
 * (`useActiveWorld`). The house picked and the filters are in the link.
 */
import { useEffect, useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useActiveWorld } from '../../data/characters'
import { auctionSortKey, GUILDHALL, houseDetails, SHOP, townStates, useHouses, useLoaded, type HouseRow, type HouseState } from '../../data/houses'
import { fmt, fmtDate, useT } from '../../i18n'
import { ClientPanel } from '../ClientPanel'
import { mapHref } from '../map/mapLinks'
import { HouseFollow } from '../../observer/HouseFollow'
import { HouseMap } from './HouseMap'
import './cyclopedia.css'

type StateFilter = 'all' | 'auction' | 'rented' | 'free'
type Kind = 'all' | 'houses' | 'guildhalls'
type Sort = 'name' | 'size' | 'rent' | 'beds' | 'auction'
const STATES: StateFilter[] = ['all', 'auction', 'rented', 'free']
const KINDS: Kind[] = ['all', 'houses', 'guildhalls']
const SORTS: Sort[] = ['name', 'size', 'rent', 'beds', 'auction']
const pick = <T extends string>(list: T[], v: string | null): T => (list.includes(v as T) ? (v as T) : list[0]!)

const isFree = (s: HouseState) => !s.rented && !s.auctioned

export function HousesCyclopedia() {
  const t = useT()
  const { data, failed } = useHouses()
  const world = useActiveWorld()
  const [params, setParams] = useSearchParams()
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '') next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  const byId = useMemo(() => new Map((data?.houses ?? []).map((h) => [h[0], h])), [data])
  const selected = byId.get(Number(params.get('house'))) ?? null
  const towns = useMemo(() => [...new Set((data?.houses ?? []).map((h) => h[2]))].sort(), [data])
  const town = selected?.[2] ?? (towns.includes(params.get('town') ?? '') ? params.get('town')! : 'Thais')
  const state = pick(STATES, params.get('state'))
  const kind = pick(KINDS, params.get('kind'))
  const sort = pick(SORTS, params.get('sort'))

  const states = useLoaded(world && town ? `${world}:${town}` : '', () => townStates(world, town))

  const rows = useMemo(() => {
    const list = (data?.houses ?? []).filter((h) => {
      if (h[2] !== town) return false
      if (kind === 'houses' && h[6] & GUILDHALL) return false
      if (kind === 'guildhalls' && !(h[6] & GUILDHALL)) return false
      if (state === 'all') return true
      const s = states.value?.get(h[0])
      if (!s) return false
      return state === 'auction' ? s.auctioned : state === 'rented' ? s.rented : isFree(s)
    })
    const by: Record<Sort, (a: HouseRow, b: HouseRow) => number> = {
      name: (a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }),
      size: (a, b) => b[5] - a[5],
      rent: (a, b) => b[3] - a[3],
      beds: (a, b) => b[4] - a[4],
      auction: (a, b) => auctionSortKey(states.value?.get(a[0])) - auctionSortKey(states.value?.get(b[0])),
    }
    return list.sort((a, b) => by[sort](a, b) || by.name(a, b))
  }, [data, town, kind, state, sort, states.value])

  // The picked row in view inside the list, as when a link opens on it.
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

  const open = (h: HouseRow) => {
    set({ house: String(h[0]), town: h[2] })
    if (window.matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  if (failed) return <p className="muted">{t('houses.failed')}</p>
  if (!data) return <p className="muted">{t('common.loading')}</p>

  return (
    <div className="stack gap-3">
      <ClientPanel title={t('tools.houses')}>
        <div className="houses-filters">
          <label className="filter-select">
            <span>{t('houses.town')}</span>
            <select className="select" value={town} onChange={(e) => set({ town: e.target.value, house: null })}>
              {towns.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-select">
            <span>{t('houses.state')}</span>
            <select className="select" value={state} onChange={(e) => set({ state: e.target.value === 'all' ? null : e.target.value })}>
              {STATES.map((x) => (
                <option key={x} value={x}>
                  {t(`houses.state.${x}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-select">
            <span>{t('houses.kind')}</span>
            <select className="select" value={kind} onChange={(e) => set({ kind: e.target.value === 'all' ? null : e.target.value })}>
              {KINDS.map((x) => (
                <option key={x} value={x}>
                  {t(`houses.kind.${x}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-select">
            <span>{t('houses.sort')}</span>
            <select className="select" value={sort} onChange={(e) => set({ sort: e.target.value === 'name' ? null : e.target.value })}>
              {SORTS.map((x) => (
                <option key={x} value={x}>
                  {t(`houses.sort.${x}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </ClientPanel>

      <div className="houses">
        <div ref={detailRef} className="houses-detail cyc-detail-anchor">
          <ClientPanel title={selected?.[1] ?? t('houses.house')}>
            {selected ? (
              <HouseDetailsView house={selected} floors={data.areas[selected[0]] ?? []} world={world} />
            ) : (
              <p className="muted">{t('houses.pick')}</p>
            )}
          </ClientPanel>
        </div>

        <div className="houses-list-col">
          <ClientPanel title={t('houses.inTown', { town, world })}>
            {states.failed && <p className="small charm-warn">{t('houses.stateFailed')}</p>}
            <ul ref={listRef} className="houses-list" hidden={!rows.length}>
              {rows.map((h) => (
                <li key={h[0]}>
                  <button type="button" className="house-row" aria-pressed={h[0] === selectedId} onClick={() => open(h)}>
                    <span className="house-row-name">
                      {h[1]}
                      {h[6] & GUILDHALL ? <span className="tag">{t('houses.guildhall')}</span> : null}
                      {h[6] & SHOP ? <span className="tag">{t('houses.shop')}</span> : null}
                    </span>
                    <span className="house-row-facts small muted">
                      <span>{t('houses.sqm', { n: fmt(h[5]) })}</span>
                      <span>{t('houses.bedsN', { n: h[4] })}</span>
                      <span>{t('houses.rentN', { n: fmt(h[3]) })}</span>
                    </span>
                    <StateLine state={states.value?.get(h[0])} loading={!states.value && !states.failed} />
                  </button>
                </li>
              ))}
            </ul>
            {!rows.length && <p className="muted small">{state !== 'all' && !states.value ? t('common.loading') : t('filter.nothingMatches')}</p>}
            <p className="muted small">{t('houses.countN', { n: rows.length })}</p>
          </ClientPanel>
        </div>
      </div>
    </div>
  )
}

/** A house's state in the list: rented, its auction's bid and time left, or free. */
function StateLine({ state, loading }: { state: HouseState | undefined; loading: boolean }) {
  const t = useT()
  if (!state) return <span className="small muted">{loading ? t('common.loading') : ' '}</span>
  if (state.auctioned)
    return (
      <span className="small house-state house-state-auction">
        {state.bid ? t('houses.bidLeft', { bid: fmt(state.bid), left: state.timeLeft }) : t('houses.noBid')}
      </span>
    )
  if (state.rented) return <span className="small house-state">{t('houses.state.rented')}</span>
  return <span className="small house-state house-state-free">{t('houses.state.free')}</span>
}

const dateTime = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** The house picked: the map, its facts, and its state on the world in full. */
function HouseDetailsView({ house, floors, world }: { house: HouseRow; floors: number[][]; world: string }) {
  const t = useT()
  const [id, name, town, rent, beds, size, flags, x, y, z] = house
  const details = useLoaded(world ? `${world}:${id}` : '', () => houseDetails(world, id))
  const d = details.value
  const entrance = useMemo(() => [x, y, z] as [number, number, number], [x, y, z])
  return (
    <div className="stack gap-3">
      <HouseMap floors={floors} entrance={entrance} />
      <div className="house-links">
        <Link className="btn btn-sm" to={mapHref({ at: `${x},${y}`, z })}>
          {t('houses.showOnMap')}
        </Link>
        <a className="btn btn-sm" href={`https://www.tibia.com/community/?subtopic=houses&page=view&world=${encodeURIComponent(world)}&houseid=${id}`} target="_blank" rel="noreferrer">
          Tibia.com
        </a>
        <HouseFollow key={`${world}:${id}`} houseId={id} name={name} town={town} world={world} />
      </div>
      <dl className="house-facts">
        <dt>{t('houses.town')}</dt>
        <dd>{town}</dd>
        <dt>{t('houses.size')}</dt>
        <dd>{t('houses.sqm', { n: fmt(size) })}</dd>
        <dt>{t('houses.beds')}</dt>
        <dd>{beds}</dd>
        <dt>{t('houses.rent')}</dt>
        <dd>{t('houses.rentN', { n: fmt(rent) })}</dd>
        <dt>{t('houses.entrance')}</dt>
        <dd className="house-coords">{`${x}, ${y}, ${z}`}</dd>
        {flags ? (
          <>
            <dt>{t('houses.kind')}</dt>
            <dd>{[flags & GUILDHALL ? t('houses.guildhall') : '', flags & SHOP ? t('houses.shop') : ''].filter(Boolean).join(' · ')}</dd>
          </>
        ) : null}
      </dl>
      <h4 className="cyc-h">{t('houses.onWorld', { world })}</h4>
      {details.failed ? (
        <p className="small charm-warn">{t('houses.stateFailed')}</p>
      ) : !d ? (
        <p className="small muted">{t('common.loading')}</p>
      ) : d.auctioned ? (
        <dl className="house-facts">
          <dt>{t('houses.state')}</dt>
          <dd>{t('houses.state.auction')}</dd>
          <dt>{t('houses.highestBid')}</dt>
          <dd>{d.bid ? t('houses.rentN', { n: fmt(d.bid) }) : t('houses.noBid')}</dd>
          {d.bidder && (
            <>
              <dt>{t('houses.bidder')}</dt>
              <dd>{d.bidder}</dd>
            </>
          )}
          {d.auctionEnd && (
            <>
              <dt>{t('houses.ends')}</dt>
              <dd>{dateTime(d.auctionEnd)}</dd>
            </>
          )}
        </dl>
      ) : d.rented ? (
        <dl className="house-facts">
          <dt>{t('houses.owner')}</dt>
          <dd>{d.owner}</dd>
          {d.paidUntil && (
            <>
              <dt>{t('houses.paidUntil')}</dt>
              <dd>{dateTime(d.paidUntil)}</dd>
            </>
          )}
          {d.movingDate && (
            <>
              <dt>{t('houses.movingOut')}</dt>
              <dd>{dateTime(d.movingDate)}</dd>
            </>
          )}
          {d.transferTo && (
            <>
              <dt>{t('houses.transferTo')}</dt>
              <dd>{t('houses.transfer', { name: d.transferTo, n: fmt(d.transferPrice) })}</dd>
            </>
          )}
        </dl>
      ) : (
        <p className="small">{t('houses.unoccupied')}</p>
      )}
    </div>
  )
}
