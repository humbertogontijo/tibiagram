/**
 * The game client's satellite view of the surface (floors 0-7), drawn over TibiaMaps' floor image
 * where the client has a picture: 512 px tiles at three zooms (`scripts/client-map.py`), the one
 * closest to the zoom shown, and only the tiles in view. Underground there is none: the client too
 * shows the minimap there.
 *
 * Coordinates are fields; the layer it sits in is one field to a CSS pixel from `origin`, scaled.
 */
import { memo, useEffect, useState } from 'react'
import { assetUrl } from '../../lib/paths'
import { useStoredChoice } from '../../data/prefs'
import './satellite.css'

/** `{"<scale>": {fields, tiles: {"<z>": [[x, y]]}}}`: what `client-map.py` wrote. */
type SatelliteIndex = Record<string, { fields: number; tiles: Record<string, [number, number][]> }>

let pending: Promise<SatelliteIndex> | null = null
let loaded: SatelliteIndex | null = null

function load(): Promise<SatelliteIndex> {
  pending ??= fetch(assetUrl('map/satellite/index.json'))
    .then((res) => {
      if (!res.ok) throw new Error(`satellite index: HTTP ${res.status}`)
      return res.json() as Promise<SatelliteIndex>
    })
    .then((d) => (loaded = d))
  pending.catch(() => (pending = null))
  return pending
}

function useSatelliteIndex(): SatelliteIndex | null {
  const [index, setIndex] = useState(loaded)
  useEffect(() => {
    if (index) return
    let live = true
    load().then((d) => live && setIndex(d), () => {})
    return () => {
      live = false
    }
  }, [index])
  return index
}

export type MapLook = 'satellite' | 'minimap'
const LOOKS: readonly MapLook[] = ['satellite', 'minimap']

/** The map's look, kept for the site: the client's satellite view or the minimap. */
export function useMapLook() {
  return useStoredChoice<MapLook>('tibiagram.map.look', LOOKS, 'satellite')
}

/** The client's satellite floors. */
export const hasSatellite = (z: number) => z >= 0 && z <= 7

/** The zoom whose pixels come closest to the screen's: scale 16 is 2 px a field, 32 one, 64 half. */
function scaleFor(s: number): string {
  return s > 1.2 ? '16' : s > 0.6 ? '32' : '64'
}

/** The fields in view: `[x0, y0, x1, y1]`. */
export type FieldBox = [number, number, number, number]

/** The satellite tiles of floor `z` that touch `box`, at the zoom for screen scale `s`. */
export const SatelliteLayer = memo(function SatelliteLayer({ z, s, box, origin }: { z: number; s: number; box: FieldBox; origin: { x: number; y: number } }) {
  const index = useSatelliteIndex()
  if (!index || !hasSatellite(z)) return null
  // The zoom for this scale, else any the floor has.
  const scale = [scaleFor(s), '32', '64', '16'].find((k) => index[k]?.tiles[z]?.length)
  if (!scale) return null
  const { fields, tiles } = index[scale]!
  const [x0, y0, x1, y1] = box
  return (
    <>
      {tiles[z]!.map(([x, y]) =>
        x + fields > x0 && x < x1 && y + fields > y0 && y < y1 ? (
          <img
            key={`${scale}:${x}:${y}`}
            className="map-sat"
            src={assetUrl(`map/satellite/${scale}/${z}/${x}-${y}.webp`)}
            alt=""
            draggable={false}
            style={{ left: x - origin.x, top: y - origin.y, width: fields, height: fields }}
          />
        ) : null,
      )}
    </>
  )
})
