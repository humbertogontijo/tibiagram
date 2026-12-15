/**
 * The list every map tool groups by (bestiary, bosses, NPCs, Echo Wardens): one row per subarea, the
 * same in every tool (its name and area, today's tags, a value on the right, a few looks), the
 * selected subarea pinned first and open, and "show more" paging. No line of details: a row stays
 * one line and its looks. What an open row shows is the tool's (usually `MonsterGroups`).
 */
import { useState, type ReactNode } from 'react'
import { useCatalogState } from '../../data/CatalogProvider'
import { monsterOf } from '../../data/catalog'
import { MonsterArt } from '../LookSprite'
import { useT } from '../../i18n'

/** A row that isn't a subarea, opened on its own. */
export type ExtraRow = { row: SubareaRow; open: boolean; onPick: () => void; body: ReactNode }

export type SubareaRow = {
  id: number
  name: string
  /** The area listing it (Thais, Edron, …). */
  area: string
  /** Tags after the name (today's boosted creature, a world change). */
  tags?: ReactNode
  /** The figure on the right ("+1,240"), and a muted note under it. */
  value?: ReactNode
  note?: ReactNode
  /** Monsters to preview, by catalog key (the first few show). */
  looks?: string[]
  /** Or any other preview (NPC looks). */
  preview?: ReactNode
}

const PAGE = 40
/** Looks shown on a row before "+n": one line of 64px looks in the side panel. */
const LOOKS = 3

export function SubareaList({
  rows,
  selected,
  pinned,
  selectedName,
  onPick,
  renderOpen,
  empty,
  top,
  last,
}: {
  rows: SubareaRow[]
  /** The subarea selected on the map (0: none). */
  selected: number
  /** Its row, whatever the filters (null: it has nothing for this tool). */
  pinned: SubareaRow | null
  selectedName?: string
  /** A row was clicked: select it (or clear it, when it is the selected one). */
  onPick: (id: number) => void
  /** What an open row shows. */
  renderOpen: (id: number) => ReactNode
  /** Shown when no row is left. */
  empty: ReactNode
  /** A row pinned above everything that isn't a subarea (the travelling traders), opened by its
   * own `open` and `onPick`. */
  top?: ExtraRow
  /** A row after the subareas that isn't one (the bosses with no known place). */
  last?: ExtraRow
}) {
  const t = useT()
  const [limit, setLimit] = useState(PAGE)
  const rest = rows.filter((r) => r.id !== selected)
  return (
    <>
      {top && (
        <ul className="sub-rows">
          <Row row={top.row} open={top.open} onPick={top.onPick} renderOpen={() => top.body} />
        </ul>
      )}
      {selected > 0 &&
        (pinned ? (
          <ul className="sub-rows">
            <Row row={pinned} open onPick={onPick} renderOpen={renderOpen} />
          </ul>
        ) : (
          <p className="muted small">{t('map.nothingIn', { name: selectedName ?? '' })}</p>
        ))}
      <ul className="sub-rows">
        {rest.slice(0, limit).map((r) => (
          <Row key={r.id} row={r} open={false} onPick={onPick} renderOpen={renderOpen} />
        ))}
      </ul>
      {rest.length > limit && (
        <button type="button" className="btn btn-sm" onClick={() => setLimit((l) => l + PAGE)}>
          {t('map.showMore', { n: rest.length - limit })}
        </button>
      )}
      {last && (
        <ul className="sub-rows">
          <Row row={last.row} open={last.open} onPick={last.onPick} renderOpen={() => last.body} />
        </ul>
      )}
      {!rows.length && !pinned && !top && !last && <p className="muted small">{empty}</p>}
    </>
  )
}

function Row({ row: r, open, onPick, renderOpen }: { row: SubareaRow; open: boolean; onPick: (id: number) => void; renderOpen: (id: number) => ReactNode }) {
  const { catalog } = useCatalogState()
  return (
    <li className={`sub-item${open ? ' open' : ''}`}>
      <button type="button" className="sub-item-head" onClick={() => onPick(r.id)} aria-expanded={open}>
        <span className="grow">
          <b>{r.name}</b>
          {r.area && <span className="muted small"> · {r.area}</span>}
          {r.tags && <> {r.tags}</>}
        </span>
        {(r.value != null || r.note != null) && (
          <span className="num sub-item-value">
            {r.value}
            {r.note != null && <span className="muted small">{r.note}</span>}
          </span>
        )}
        {/* Under the name and the value, the row's full width: room for a line of 64px looks. */}
        {!open && r.preview}
        {!open && !r.preview && r.looks && r.looks.length > 0 && catalog && (
          <LookStrip
            total={r.looks.length}
            looks={r.looks.slice(0, LOOKS).flatMap((k) => {
              const c = monsterOf(catalog, k)
              return c ? [{ key: k, name: c.entry.name, art: <MonsterArt metric={c.metric} entry={c.entry} still /> }] : []
            })}
          />
        )}
      </button>
      {open && <div className="sub-item-body">{renderOpen(r.id)}</div>}
    </li>
  )
}

/** A row of small looks, with "+n" for the ones left out of `total`. */
export function LookStrip({ looks, total = looks.length }: { looks: { key: string | number; name: string; art: ReactNode }[]; total?: number }) {
  return (
    <span className="map-spot-looks">
      {looks.map((l) => (
        <span key={l.key} className="map-spot-look" title={l.name}>
          {l.art}
        </span>
      ))}
      {total > looks.length && <span className="muted small">+{total - looks.length}</span>}
    </span>
  )
}
