/**
 * An item's details, as the Cyclopedia's item tab shows them: its picture, category and
 * classification, the client's description, the NPCs that sell or buy it and the monsters that drop
 * it. The tab (`ItemsCyclopedia`) shows them beside its list. Elsewhere on the site they open in a
 * dialog: `ItemDetailsProvider` holds it, `ItemDetailsHost` draws it and `useOpenItem` opens it (an `ItemSlot` does this when
 * clicked).
 */
import { createContext, useContext, useId, useMemo, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { AnyEntry } from '../data/catalog'
import { useCatalogState } from '../data/CatalogProvider'
import { cyclopediaAtlasUrl, useCyclopediaItems, type CyclopediaItemRow, type CyclopediaItems, type NpcOffer } from '../data/cyclopediaItems'
import { useMonsterStats } from '../data/monsters'
import { fmt, useT, type MessageKey } from '../i18n'
import { ItemSprite } from './ItemSprite'
import { MonsterArt } from './LookSprite'
import { Slot } from './Slot'
import { useOpenEntry } from './OpenEntry'
import { Dialog } from './ui'
import { useDetailsFrame, type DialogStack } from './DetailsStack'
import { useDetailsTabs } from './DetailsTabs'
import './cyclopedia/cyclopedia.css'

export const catLabel = (c: number) => `cyc.cat.${c}` as MessageKey

/** An item to show: its client id when known (exact), else its name (TibiaWiki's or the client's). */
export type ItemTarget = { name: string; id?: number }

/** Drops a trailing "(…)" TibiaWiki adds to tell same-named pages apart. */
const bareName = (name: string) => name.toLowerCase().replace(/\s*\([^)]*\)$/, '')

/** The Cyclopedia's row for an item: by id, else by name (the first of same-named items). */
export function findItem(data: CyclopediaItems, target: ItemTarget): CyclopediaItemRow | null {
  if (target.id != null) {
    const row = data.items.find((r) => r[0] === target.id)
    if (row) return row
  }
  const key = target.name.toLowerCase()
  const bare = bareName(target.name)
  return data.items.find((r) => r[1] === key) ?? data.items.find((r) => r[1] === bare) ?? null
}

/** An item's picture, from its category's atlas. */
export function ItemPicture({ row, data, large }: { row: CyclopediaItemRow; data: CyclopediaItems; large?: boolean }) {
  const [, name, category, , , cell] = row
  const style = {
    backgroundImage: `url(${cyclopediaAtlasUrl(category)})`,
    backgroundPosition: `${-(cell % data.cols) * data.size}px ${-Math.floor(cell / data.cols) * data.size}px`,
  } as CSSProperties
  return (
    <span className={`cyc-slot${large ? ' cyc-slot-lg' : ''}`}>
      <span className="cyc-sprite" role="img" aria-label={name} style={style} />
    </span>
  )
}

/** What the item is: its picture, category and classification, best NPC offer and description. */
function ItemHead({ row, data }: { row: CyclopediaItemRow; data: CyclopediaItems }) {
  const t = useT()
  const [id, name, category, classification, description, , , buys] = row
  const bestBuy = buys.filter(([, , c]) => !c).reduce<NpcOffer | null>((best, o) => (!best || o[1] > best[1] ? o : best), null)
  return (
    <div className="cyc-detail">
      <div className="cyc-head">
        <ItemPicture row={row} data={data} large />
        <div>
          <strong className="cyc-name">{name}</strong>
          <div className="muted small">
            {t(catLabel(category))}
            {classification > 0 && ` · ${t('cyc.classN', { n: classification })}`}
            {` · ${t('cyc.id', { id })}`}
          </div>
          {bestBuy && (
            <div className="small">
              {t('cyc.npcValue')}: <b>{fmt(bestBuy[1])}</b> <span className="muted">({data.npcs[bestBuy[0]]![0]})</span>
            </div>
          )}
        </div>
      </div>
      {description && <p className="cyc-desc">{description}</p>}
    </div>
  )
}

/** The NPCs that sell it and those that buy it. */
function ItemTrades({ row, data }: { row: CyclopediaItemRow; data: CyclopediaItems }) {
  const t = useT()
  const [, , , , , , sells, buys] = row
  return (
    <div className="cyc-trades">
      <Offers title={t('cyc.soldBy')} offers={sells} data={data} cheapestFirst />
      <Offers title={t('cyc.boughtBy')} offers={buys} data={data} />
    </div>
  )
}

/** The Cyclopedia tab's item: everything, one after the other. */
export function ItemDetails({ row, data }: { row: CyclopediaItemRow; data: CyclopediaItems }) {
  return (
    <div className="cyc-detail">
      <ItemHead row={row} data={data} />
      <ItemTrades row={row} data={data} />
      <DroppedBy name={row[1]} />
    </div>
  )
}

/** NPCs and their price, the client's two tables: cheapest first for buying, best first for selling. */
function Offers({ title, offers, data, cheapestFirst }: { title: string; offers: NpcOffer[]; data: CyclopediaItems; cheapestFirst?: boolean }) {
  const t = useT()
  const sorted = [...offers].sort((a, b) => a[2] - b[2] || (cheapestFirst ? a[1] - b[1] : b[1] - a[1]))
  return (
    <section className="cyc-offers">
      <h4 className="cyc-h">{title}</h4>
      {sorted.length ? (
        <div className="cyc-table-scroll">
          <table className="cyc-table">
            <thead>
              <tr>
                <th>{t('cyc.npc')}</th>
                <th>{t('cyc.place')}</th>
                <th className="num">{t('cyc.price')}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(([npc, price, currency], i) => (
                <tr key={i}>
                  <td>{data.npcs[npc]![0]}</td>
                  <td className="muted">{data.npcs[npc]![1]}</td>
                  <td className="num">
                    {fmt(price)}
                    {currency > 0 && <span className="muted"> {data.currencies[currency] ?? currency}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small">{t('cyc.noNpc')}</p>
      )}
    </section>
  )
}

/** The monsters whose TibiaWiki loot lists the item, by name, each in a slot showing its look. */
function DroppedBy({ name }: { name: string }) {
  const t = useT()
  const stats = useMonsterStats()
  const { catalog } = useCatalogState()
  const openEntry = useOpenEntry()
  const monsters = useMemo(() => {
    if (!stats || !catalog) return null
    const key = name.toLowerCase()
    const out: { metric: 'bestiary' | 'bosstiary'; entry: AnyEntry }[] = []
    for (const [k, s] of Object.entries(stats)) {
      if (!s.loot?.some(([n]) => n.toLowerCase() === key || bareName(n) === key)) continue
      const bestiary = catalog.index.bestiary.get(k)
      const boss = bestiary ? null : catalog.index.bosstiary.get(k)
      const entry = bestiary ?? boss
      if (entry) out.push({ metric: bestiary ? 'bestiary' : 'bosstiary', entry })
    }
    return out.sort((a, b) => a.entry.name.localeCompare(b.entry.name))
  }, [stats, catalog, name])

  return (
    <section>
      <h4 className="cyc-h">{t('cyc.droppedBy')}</h4>
      {monsters == null ? (
        <p className="muted small">{t('common.loading')}</p>
      ) : monsters.length ? (
        <ul className="cyc-drops">
          {monsters.map((m) => {
            const art = (
              <Slot rated={false} size={64} className="slot-big">
                <MonsterArt metric={m.metric} entry={m.entry} still />
              </Slot>
            )
            return (
              <li key={`${m.metric}:${m.entry.key}`} title={m.entry.name}>
                {openEntry ? (
                  <button
                    type="button"
                    className="cyc-drop"
                    aria-label={t('details.openFor', { name: m.entry.name })}
                    onClick={() => {
                      openEntry({ metric: m.metric, key: m.entry.key })
                    }}
                  >
                    {art}
                  </button>
                ) : (
                  <span className="cyc-drop" role="img" aria-label={m.entry.name}>
                    {art}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="muted small">{t('cyc.noDrops')}</p>
      )}
    </section>
  )
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** An item's details in a dialog, the Cyclopedia's items loaded on first open. */
export function ItemDetailsDialog({ target, onClose, stack }: { target: ItemTarget; onClose: () => void; stack?: DialogStack }) {
  const t = useT()
  const { data, failed } = useCyclopediaItems()
  const row = data ? findItem(data, target) : null
  const trades = row != null && (row[6].length > 0 || row[7].length > 0)
  const overview =
    failed || !data ? (
      <p className="muted">{failed ? t('cyc.failed') : t('common.loading')}</p>
    ) : row ? (
      <div className="cyc-detail">
        <ItemHead row={row} data={data} />
        <DroppedBy name={row[1]} />
      </div>
    ) : (
      <div className="cyc-detail">
        <div className="cyc-head">
          <span className="cyc-slot cyc-slot-lg">
            <ItemSprite name={target.name} />
          </span>
          <p className="muted">{t('item.notInCyclopedia')}</p>
        </div>
        <DroppedBy name={target.name} />
      </div>
    )
  const { nav, content } = useDetailsTabs(
    [
      { id: 'overview', label: t('details.tabOverview'), content: overview },
      trades && data && { id: 'npcs', label: t('item.tabNpcs'), content: <ItemTrades row={row} data={data} /> },
    ],
    stack,
  )
  return (
    <Dialog
      open
      onClose={onClose}
      stack={stack}
      nav={nav}
      title={capital(target.name)}
      subtitle={t('item.kind')}
      footer={
        row && (
          <Link className="btn btn-sm" to={`/tools/items?item=${row[0]}`} onClick={onClose}>
            {t('item.openCyclopedia')}
          </Link>
        )
      }
    >
      {content}
    </Dialog>
  )
}

type ItemDialogState = {
  open: (t: ItemTarget) => void
  frame: ReturnType<typeof useDetailsFrame<ItemTarget>>
}
const ItemDialog = createContext<ItemDialogState | null>(null)

/** Opens an item's details, when the page has an `ItemDetailsProvider` (null otherwise). */
export const useOpenItem = () => useContext(ItemDialog)?.open ?? null

/**
 * Lets anything under it open an item's details dialog, which `ItemDetailsHost` draws. They are two
 * because the dialogs open each other: the provider goes outside the `EntryDetailsProvider`, so
 * the monster dialog it draws (beside its children) can open items, and the host goes inside it,
 * so the item dialog's "Dropped by" can open monsters. Items open over what's open, with Back
 * (DetailsStack).
 */
export function ItemDetailsProvider({ children }: { children: ReactNode }) {
  const frame = useDetailsFrame<ItemTarget>(useId())
  const value: ItemDialogState = { frame, open: (t) => frame.open(`${t.id ?? ''}:${t.name.toLowerCase()}`, t) }
  return <ItemDialog.Provider value={value}>{children}</ItemDialog.Provider>
}

/** The item dialog of the `ItemDetailsProvider` above it, while an item is on top. */
export function ItemDetailsHost() {
  const frame = useContext(ItemDialog)?.frame
  const target = frame?.data
  if (!frame || !target) return null
  return <ItemDetailsDialog key={frame.frameKey} target={target} onClose={frame.close} stack={frame.stack} />
}
