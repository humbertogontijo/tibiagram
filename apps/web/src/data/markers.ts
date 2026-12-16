/**
 * The minimap's markers (`markers.json`: an icon and often a note per tile, from a minimap export;
 * see `scrapers/tibia-client`'s `markers`). Loaded by the map once markers are shown.
 */
import { useEffect, useState } from 'react'
import { assetUrl } from '../lib/paths'

import type { MapMarker, MapMarkersFile } from '@tibiagram/shared/siteData'

export type { MapMarker }

let pending: Promise<MapMarker[]> | null = null

function loadMarkers(): Promise<MapMarker[]> {
  pending ??= fetch(assetUrl('data/markers.json'), { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`markers.json: HTTP ${res.status}`)
    return (res.json() as Promise<MapMarkersFile>).then((f) => f.markers)
  })
  pending.catch(() => {
    pending = null
  })
  return pending
}

/** Every marker, once loaded (null until then, or when `on` is false and they never were). */
export function useMarkers(on: boolean): MapMarker[] | null {
  const [markers, setMarkers] = useState<MapMarker[] | null>(null)
  useEffect(() => {
    if (!on || markers) return
    let live = true
    loadMarkers().then(
      (m) => live && setMarkers(m),
      () => {},
    )
    return () => {
      live = false
    }
  }, [on, markers])
  return markers
}
