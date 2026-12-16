/**
 * The game client's satellite view of the surface (floors 0-7): 512 px tiles at three zooms
 * (`scripts/client-map.py`), which `FloorCanvas` draws over the minimap where the client has a
 * picture, the zoom closest to the one shown. Underground there is none: the client too shows the
 * minimap there.
 */
import { useEffect, useState } from 'react'
import { assetUrl } from '../../lib/paths'
import { useStoredChoice } from '../../data/prefs'
import './satellite.css'

/** `{"<scale>": {fields, tiles: {"<z>": [[x, y]]}}}`: what `client-map.py` wrote. */
export type SatelliteIndex = Record<string, { fields: number; tiles: Record<string, [number, number][]> }>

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

export function useSatelliteIndex(): SatelliteIndex | null {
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

/** Screen pixels a field takes in each zoom's own images. */
const NATIVE: Record<string, number> = { '16': 2, '32': 1, '64': 0.5 }

/** The satellite tiles to draw floor `z` with at scale `s` (device pixels a field): the
 * closest zoom, else any the floor has; null when it has none. */
export function satelliteScale(
  index: SatelliteIndex,
  z: number,
  s: number,
): { key: string; fields: number; native: number; tiles: [number, number][] } | null {
  const key = [scaleFor(s), '32', '64', '16'].find((k) => index[k]?.tiles[z]?.length)
  if (!key) return null
  return { key, fields: index[key]!.fields, native: NATIVE[key] ?? 1, tiles: index[key]!.tiles[z]! }
}
