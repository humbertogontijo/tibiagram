/**
 * intibia.com's zones (`.cache/intibia-zones.json`, see `intibia.ts`) as an answer key in our
 * subarea ids, for `bun run evaluate --experiment intibia`.
 *
 * Each intibia location maps to a subarea, first match wins:
 * 1. `mask`: on floor 7 its tiles are a CipSoft mask (IoU ≥ 50%; their floor-7 zones are the
 *    client's masks, sometimes renamed). Its pieces on other floors follow.
 * 2. `name`: its name without the depth suffix ("Hellgate -4" → "Hellgate") is a subarea's name.
 *    Or, `wiki` by redirect: TibiaWiki redirects its name to the one subarea's page ("Orc Fortress"
 *    → Ulderek's Rock, not Zao Orc Fortress; `.cache/intibia-redirects.json`, see
 *    `intibia-redirects.ts`).
 *    Or, `fuzzy`: one name holds the other and is at least 60% of its length ("Sunken Quarter" →
 *    "Yalahar Sunken Quarter", "Edron Cyclopolis" → "Cyclopolis"), when only one subarea fits.
 *    Or, `wiki`: its name is the title of the one subarea's TibiaWiki page, or of a page the wiki's
 *    "Cyclopedia/Map Areas" table gives as its popular name ("Abandoned Sewers" → Oramond
 *    Catacombs, "Haunted Tomb" → Haunted Nexus, "Warzone 1" → Gnomegate Fungus Dungeon).
 * 3. `parent`: its parent (a dungeon) is mapped by 1 or 2, or is named like a subarea.
 * 4. `overlap`: most of its walkable tiles are grown into one subarea (≥ 50%). This leans on our own
 *    growth, so the mapping is frozen in `.cache/intibia-key.json` the first time (`--remap` redoes
 *    it), and scores are also given without these.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { WALL, indexOf, type World } from '../src/grow'
import { depthOf, forEachTile, norm, type IntibiaZonesFile } from '../src/intibia'

const ZONES = join(import.meta.dir, '..', '.cache', 'intibia-zones.json')
const KEY = join(import.meta.dir, '..', '.cache', 'intibia-key.json')
const WIKI = join(import.meta.dir, '..', '..', '..', 'data', 'tibia-wiki', 'subarea-pins.json')
const REDIRECTS = join(import.meta.dir, '..', '.cache', 'intibia-redirects.json')
const SURFACE = 7

export type How = 'mask' | 'name' | 'fuzzy' | 'wiki' | 'parent' | 'overlap'
type Sub = { id: number; name: string; origin: unknown }
export type Key = {
  /** Subarea per tile (walkable tiles only; 0 = no zone). */
  truth: Uint16Array
  /** Per tile: 1 if the winning zone covering this tile was mapped without our growth. */
  tileIndep: Uint8Array
  /** Per `sub * 16 + z`: whether every zone behind it was mapped without our growth. */
  independent: Map<number, boolean>
  /** Per location: what it mapped to. */
  locations: { id: string; name: string; kind: string; parent: string | null; floors: number[]; tiles: number; sub: number; how: How | null }[]
}

export function loadKey(world: World, subs: Sub[], rawSurface: Uint16Array, grown: () => Uint16Array, remap = false): Key {
  if (!existsSync(ZONES)) throw new Error('no intibia zones: see scripts/intibia.ts')
  const { zones } = JSON.parse(readFileSync(ZONES, 'utf8')) as IntibiaZonesFile
  const plane = world.w * world.h
  // Every zone's tiles (walls too, for the floor-7 mask match).
  const pieces = zones.map((zone) => {
    const tiles: number[] = []
    forEachTile(zone, (x, y) => {
      const i = indexOf(world, x, y, zone.z)
      if (i >= 0) tiles.push(i)
    })
    return { zone, tiles }
  })
  const byLoc = new Map<string, typeof pieces>()
  for (const p of pieces) (byLoc.get(p.zone.location.id) ?? byLoc.set(p.zone.location.id, []).get(p.zone.location.id)!).push(p)

  const maskSize = new Map<number, number>()
  for (let i = 0; i < plane; i++) if (rawSurface[i]) maskSize.set(rawSurface[i]!, (maskSize.get(rawSurface[i]!) ?? 0) + 1)
  const byName = new Map<string, number>()
  for (const s of subs) if (!byName.has(norm(s.name))) byName.set(norm(s.name), s.id)
  // Wiki page titles (the subarea's own, and its popular names'), where only one subarea has it.
  const byPage = new Map<string, number>()
  if (existsSync(WIKI)) {
    const wiki = JSON.parse(readFileSync(WIKI, 'utf8')) as Record<string, { title: string; hint?: { pages: string[] } }>
    for (const [id, w] of Object.entries(wiki)) {
      for (const t of [w.title, ...(w.hint?.pages ?? [])].filter(Boolean).map(norm)) byPage.set(t, byPage.has(t) && byPage.get(t) !== Number(id) ? 0 : Number(id))
    }
  }
  const paged = (name: string) => byPage.get(norm(depthOf(name).base)) || byPage.get(norm(name)) || undefined
  const redirects = existsSync(REDIRECTS) ? (JSON.parse(readFileSync(REDIRECTS, 'utf8')) as Record<string, string>) : {}
  const redirected = (name: string) => {
    const to = redirects[depthOf(name).base.trim()]
    return (to && !process.env.NO_REDIRECTS && byPage.get(norm(to))) || undefined
  }

  let frozen: Record<string, { sub: number; how: How | null }> = {}
  if (!remap && existsSync(KEY)) frozen = JSON.parse(readFileSync(KEY, 'utf8')) as typeof frozen
  const map = new Map<string, { sub: number; how: How | null }>()
  // 1. Floor-7 pieces against the masks.
  for (const [id, ps] of byLoc) {
    const count = new Map<number, number>()
    let n = 0
    for (const p of ps) {
      if (p.zone.z !== SURFACE) continue
      for (const i of p.tiles) {
        n++
        const s = rawSurface[i - SURFACE * plane]!
        if (s) count.set(s, (count.get(s) ?? 0) + 1)
      }
    }
    let best = 0
    let iou = 0
    for (const [s, k] of count) {
      const v = k / (n + maskSize.get(s)! - k)
      if (v > iou) (best = s), (iou = v)
    }
    if (iou >= 0.5) map.set(id, { sub: best, how: 'mask' })
  }
  const surfaceOf = new Map(map)
  const named = (name: string) => byName.get(norm(depthOf(name).base)) ?? byName.get(norm(name))
  const plural = (n: string) => n.replace(/s$/, '')
  const fuzzy = (name: string) => {
    const a = plural(norm(depthOf(name).base))
    const fits = [...byName].filter(([n]) => {
      const b = plural(n)
      const [short, long] = a.length < b.length ? [a, b] : [b, a]
      return long.includes(short) && short.length >= 0.6 * long.length
    })
    return fits.length === 1 ? fits[0]![1] : undefined
  }
  for (const [id, ps] of byLoc) {
    if (map.has(id)) continue
    const { location: loc, parent } = ps[0]!.zone
    const n = named(loc.name)
    if (n) map.set(id, { sub: n, how: 'name' })
    else if (redirected(loc.name)) map.set(id, { sub: redirected(loc.name)!, how: 'wiki' })
    else if (fuzzy(loc.name)) map.set(id, { sub: fuzzy(loc.name)!, how: 'fuzzy' })
    else if (paged(loc.name)) map.set(id, { sub: paged(loc.name)!, how: 'wiki' })
    else if (parent && surfaceOf.has(parent.id)) map.set(id, { sub: surfaceOf.get(parent.id)!.sub, how: 'parent' })
    else if (parent && (named(parent.name) ?? redirected(parent.name) ?? fuzzy(parent.name) ?? paged(parent.name)))
      map.set(id, { sub: (named(parent.name) ?? redirected(parent.name) ?? fuzzy(parent.name) ?? paged(parent.name))!, how: 'parent' })
  }
  // 4. The rest by our growth, frozen.
  const rest = [...byLoc.keys()].filter((id) => !map.has(id))
  const needGrowth = rest.some((id) => !(id in frozen))
  const label = needGrowth ? grown() : null
  for (const id of rest) {
    if (!label && frozen[id]) {
      map.set(id, frozen[id]!)
      continue
    }
    const count = new Map<number, number>()
    let n = 0
    for (const p of byLoc.get(id)!) {
      for (const i of p.tiles) {
        if (world.tiles[i] === WALL) continue
        n++
        if (label![i]) count.set(label![i]!, (count.get(label![i]!) ?? 0) + 1)
      }
    }
    let best = 0
    let k = 0
    for (const [s, c] of count) if (c > k) (best = s), (k = c)
    map.set(id, n && k / n >= 0.5 ? { sub: best, how: 'overlap' } : { sub: 0, how: null })
  }
  writeFileSync(KEY, JSON.stringify(Object.fromEntries(map)))

  // The key: larger zones first, so a smaller one inside wins (a spot in its dungeon).
  const truth = new Uint16Array(world.tiles.length)
  const tileIndep = new Uint8Array(world.tiles.length)
  const independent = new Map<number, boolean>()
  for (const p of [...pieces].sort((a, b) => b.tiles.length - a.tiles.length)) {
    const m = map.get(p.zone.location.id)!
    if (!m.sub) continue
    const ind = m.how !== 'overlap' ? 1 : 0
    for (const i of p.tiles) {
      if (world.tiles[i] === WALL) continue
      truth[i] = m.sub
      tileIndep[i] = ind
    }
    const k = m.sub * 16 + p.zone.z
    independent.set(k, (independent.get(k) ?? true) && m.how !== 'overlap')
  }
  const locations = [...byLoc].map(([id, ps]) => {
    const z = ps[0]!.zone
    const m = map.get(id)!
    return {
      id,
      name: z.location.name,
      kind: z.location.kind,
      parent: z.parent?.name ?? null,
      floors: [...new Set(ps.map((p) => p.zone.z))].sort((a, b) => a - b),
      tiles: ps.reduce((n, p) => n + p.tiles.filter((i) => world.tiles[i] !== WALL).length, 0),
      sub: m.sub,
      how: m.how,
    }
  })
  return { truth, tileIndep, independent, locations }
}
