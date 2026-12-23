/**
 * An "All …" list grouped by area, then subarea. The list scrolls in a box of its own; the tile
 * opened shows below that box, so it stays in view however long the list is. The headings say where
 * each is, so no tile repeats it; the opened one shows its full location.
 */
import { useMemo, useState } from 'react'
import type { Catalog } from '../data/catalog'
import { useAreas } from '../data/areas'
import { byPlace, placeIndex, type Place } from '../lib/places'
import { OfferGrid, type PlainTile } from '../observer/WorldNow'
import { Group, Panel, Tile, Tiles } from './ds'
import { IconMapPin } from './icons'
import { OfferCount } from './OfferCount'
import { useT } from '../i18n'
import './placeTiles.css'

export type PlaceTile = PlainTile & {
  /** The area and subarea it is filed under. */
  place: Place
}

/** A lookup from a free-text location to its Cyclopedia area and subarea; null while the map loads. */
export function usePlaceIndex() {
  const areas = useAreas()
  return useMemo(() => (areas ? placeIndex(areas) : null), [areas])
}

/** The place of a free-text location; an unknown one is filed under the location itself. */
export function placeOf(index: (location: string | null | undefined) => Place | null, location: string | null | undefined): Place {
  return index(location) ?? { area: location?.trim() ?? '', subarea: null }
}

export function PlaceTiles({ catalog, tiles, name }: { catalog: Catalog; tiles: PlaceTile[]; name: string }) {
  const t = useT()
  const [shown, setShown] = useState<string | null>(null)
  const areas = useMemo(
    () =>
      byPlace(
        tiles,
        (x) => x.place,
        (x) => x.title,
      ),
    [tiles],
  )
  const open = tiles.find((x) => x.key === shown)
  const where = open && (open.line || [open.place.area, open.place.subarea].filter(Boolean).join(' · '))
  return (
    <div className="all-raids">
      <div className="all-raids-list stack gap-4">
        {areas.map((a) => (
          <section key={a.area} className="stack gap-3">
            <h3 className="all-raids-area">{a.area}</h3>
            {a.subareas.map((s) => (
              <Group key={s.subarea || a.area} label={s.subarea || undefined}>
                <Tiles>
                  {s.items.map((x) => (
                    <Tile
                      as="button"
                      type="button"
                      key={x.key}
                      title={x.title}
                      muted={!x.offers.some((o) => !o.owned)}
                      expanded={open?.key === x.key}
                      aside={<OfferCount offers={x.offers} />}
                      onClick={() => setShown((k) => (k === x.key ? null : x.key))}
                    />
                  ))}
                </Tiles>
              </Group>
            ))}
          </section>
        ))}
      </div>
      {open && (
        <div className="all-raids-open">
          <Panel>
            <h4 className="world-now-panel-title">{open.title}</h4>
            {where && (
              <p className="world-now-about">
                <IconMapPin /> {where}
              </p>
            )}
            {open.about}
            {open.offers.length ? (
              <OfferGrid catalog={catalog} offers={open.offers} name={name} />
            ) : (
              <p className="world-now-about muted">{t('world.nothingListedLong')}</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}
