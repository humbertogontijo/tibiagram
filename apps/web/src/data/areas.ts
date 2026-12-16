/**
 * The Cyclopedia map's areas, subareas and NPCs (`areas.json`: the client's `map.dat`; see the data
 * pipeline's `site/write.ts`), and the lookups the map draws with. Loaded by the map only.
 *
 * Subareas have a shape on every floor they reach (grown by `packages/subareas`): `areas.json`
 * sums each floor up (box, name spot); the tiles are in `subareas-<z>.json`, loaded per floor
 * (`useSubareaFloor`).
 */
import { useEffect, useState } from 'react'
import { assetUrl } from '../lib/paths'
import { decodeSubareaFloor, forEachRunOf, subareaAt, type SubareaFloor } from '@tibiagram/shared/subareaFloor'

import type { AreasFile, MapArea, MapNpc, MapSubarea, MapSubareaFloor, MapTile, MapTraveler, SubareaBasis, SubareaFloorFile } from '@tibiagram/shared/siteData'

export type { AreasFile, MapArea, MapNpc, MapSubarea, MapSubareaFloor, MapTile, MapTraveler, SubareaBasis, SubareaFloor }
export { forEachRunOf, subareaAt }

/** The floor map.dat's masks (and labels) are drawn on. */
export const SURFACE = 7

let pending: Promise<AreasFile> | null = null

function loadAreas(): Promise<AreasFile> {
  pending ??= fetch(assetUrl('data/areas.json'), { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`areas.json: HTTP ${res.status}`)
    return res.json() as Promise<AreasFile>
  })
  pending.catch(() => {
    pending = null
  })
  return pending
}

export function useAreas(): AreasFile | null {
  const [areas, setAreas] = useState<AreasFile | null>(null)
  useEffect(() => {
    let live = true
    loadAreas().then(
      (a) => live && setAreas(a),
      () => {},
    )
    return () => {
      live = false
    }
  }, [])
  return areas
}

const floorFiles = new Map<number, Promise<SubareaFloor>>()

function loadFloor(z: number): Promise<SubareaFloor> {
  let p = floorFiles.get(z)
  if (!p) {
    p = fetch(assetUrl(`data/subareas-${z}.json`), { cache: 'no-cache' }).then((res) => {
      if (!res.ok) throw new Error(`subareas-${z}.json: HTTP ${res.status}`)
      return (res.json() as Promise<SubareaFloorFile>).then(decodeSubareaFloor)
    })
    p.catch(() => floorFiles.delete(z))
    floorFiles.set(z, p)
  }
  return p
}

/** Floor `z`'s subareas, tile by tile (null while loading or when it fails). */
export function useSubareaFloor(z: number): SubareaFloor | null {
  const [floor, setFloor] = useState<SubareaFloor | null>(null)
  useEffect(() => {
    let live = true
    setFloor(null)
    loadFloor(z).then(
      (f) => live && setFloor(f),
      () => {},
    )
    return () => {
      live = false
    }
  }, [z])
  return floor?.z === z ? floor : null
}

/** A subarea's shape on floor `z`, if it has one there. */
export const floorOf = (s: MapSubarea, z: number): MapSubareaFloor | undefined => s.floors.find((f) => f.z === z)

/** The floor to show a subarea on: floor 7 when it has a shape there, else its largest. */
export function homeFloor(s: MapSubarea): MapSubareaFloor | undefined {
  return floorOf(s, SURFACE) ?? s.floors.reduce<MapSubareaFloor | undefined>((a, b) => (!a || b.tiles > a.tiles ? b : a), undefined)
}

/** The tiles a subarea's shape spans on floor `z` (inclusive), or null for none there. */
export function boundsOf(s: MapSubarea, z: number): { x0: number; y0: number; x1: number; y1: number } | null {
  const f = floorOf(s, z)
  return f ? { x0: f.box[0], y0: f.box[1], x1: f.box[2], y1: f.box[3] } : null
}

/** A box of tiles, [x0, x1) × [y0, y1). */
export type TileBox = { x0: number; y0: number; x1: number; y1: number }

export const inBox = (b: TileBox, x: number, y: number): boolean => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1

type Lookups = { byId: Map<number, MapSubarea>; areaName: Map<number, string>; anchor: Map<number, MapTile> }
const lookups = new WeakMap<AreasFile, Lookups>()
function lookupsOf(areas: AreasFile): Lookups {
  let l = lookups.get(areas)
  if (!l) {
    const anchor = new Map<number, MapTile>()
    for (const [, x, y, z, sub] of areas.npcs) if (!anchor.has(sub)) anchor.set(sub, [x, y, z])
    for (const s of areas.subareas) {
      const at = labelOf(s)
      if (at) anchor.set(s.id, at)
    }
    l = { byId: new Map(areas.subareas.map((s) => [s.id, s])), areaName: new Map(areas.areas.map((a) => [a.id, a.name])), anchor }
    lookups.set(areas, l)
  }
  return l
}

/** A subarea by id (built once per file). */
export const subareaById = (areas: AreasFile, id: number): MapSubarea | undefined => lookupsOf(areas).byId.get(id)

/** The name of the area listing a subarea ('' when unknown). */
export const areaNameOf = (areas: AreasFile, areaId: number): string => lookupsOf(areas).areaName.get(areaId) ?? ''

/** Hint text for a subarea in search suggestions: its official CipSoft alias (when any) and area. */
export function subareaHint(areas: AreasFile, s: MapSubarea): string {
  const area = areaNameOf(areas, s.area)
  return s.alias ? (area ? `${s.alias} · ${area}` : s.alias) : area
}

/** Where a subarea is: its label (`labelOf`), else where its first NPC stands (subareas with no
 * shape); null when neither. */
export const anchorOf = (areas: AreasFile, id: number): MapTile | null => lookupsOf(areas).anchor.get(id) ?? null

/** Tiles a subarea's shapes cover, every floor. */
const tilesOf = (s: MapSubarea): number => s.floors.reduce((n, f) => n + f.tiles, 0)

/** Below this many tiles, a subarea without map.dat's label is a leftover patch (a few tiles of
 * "Venore" around the city's subareas): the map neither names nor offers it. */
const MIN_UNLABELED_TILES = 500
/** Below this many tiles on a floor, the map doesn't name a subarea there (a stair's landing). */
const MIN_FLOOR_TILES = 60

/** The subarea is a place to name and offer: it has a shape and map.dat labels it or it is large. */
export function isPlace(s: MapSubarea): boolean {
  return s.floors.length > 0 && (!!s.label || tilesOf(s) >= MIN_UNLABELED_TILES)
}

/** Where to name a subarea on floor `z` (null: not there, or too little of it to name). */
export function labelOnFloor(s: MapSubarea, z: number): MapTile | null {
  const f = floorOf(s, z)
  return f && (f.tiles >= MIN_FLOOR_TILES || (z === SURFACE && s.label)) ? [f.label[0], f.label[1], z] : null
}

/**
 * A place by name: a subarea (also "<name> City", as TibiaWiki says "Port Hope" for the map's "Port
 * Hope City"), else an area. Names joined with " · " (a raid's "area · subarea") are tried from the
 * last. Null when nothing matches.
 */
export function findPlace(areas: AreasFile, name: string): { subarea: MapSubarea | null; at: MapTile } | null {
  for (const part of name.split(' · ').reverse()) {
    const n = part.trim().toLowerCase()
    if (!n) continue
    for (const candidate of [n, `${n} city`]) {
      const sub = areas.subareas.find(
        (s) => isPlace(s) && (s.name.toLowerCase() === candidate || s.alias?.toLowerCase() === candidate),
      )
      const at = sub && labelOf(sub)
      if (sub && at) return { subarea: sub, at }
    }
    const area = areas.areas.find((a) => a.name.toLowerCase() === n)
    if (area?.label) return { subarea: null, at: area.label }
  }
  return null
}

/** Where a subarea is: its name's spot on its home floor (`homeFloor`), else map.dat's label. */
export function labelOf(s: MapSubarea): MapTile | null {
  const f = homeFloor(s)
  if (f) return f.z === SURFACE && s.label ? s.label : [f.label[0], f.label[1], f.z]
  return s.label
}
