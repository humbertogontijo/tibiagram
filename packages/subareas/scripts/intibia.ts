/**
 * intibia.com's location zones, every floor, as a local answer key for `bun run evaluate
 * --experiment intibia`. Reference only: they stay in `.cache/intibia-zones.json`, never in `data/`
 * or the site, and never feed the build.
 *
 * intibia's robots.txt disallows `/api/`, where the zones come from, so this script fetches nothing.
 * It only turns a raw dump already on hand (`{ "z,cx,cy": zones[] }`, or a folder of such files)
 * into `.cache/intibia-zones.json`, deduped by location and polygon:
 * `bun run scripts/intibia.ts --from <file or folder>`.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { IntibiaZone, IntibiaZonesFile } from '../src/intibia'

const CACHE = join(import.meta.dir, '..', '.cache')
export const ZONES = join(CACHE, 'intibia-zones.json')
type Raw = { location_id: string; location: IntibiaZone['location']; parent: IntibiaZone['parent']; z: number; polygon: { outer: [number, number][]; holes: [number, number][][] } }

/** Dedupes raw cell answers (`{ "z,cx,cy": zones[] }`, or any array of zones) by location and polygon. */
function merge(raw: Raw[]): IntibiaZonesFile {
  const seen = new Set<string>()
  const zones: IntibiaZone[] = []
  for (const r of raw) {
    const key = `${r.location_id}|${r.z}|${JSON.stringify(r.polygon)}`
    if (seen.has(key)) continue
    seen.add(key)
    zones.push({ location: r.location, parent: r.parent, z: r.z, outer: r.polygon.outer, holes: r.polygon.holes ?? [] })
  }
  zones.sort((a, b) => a.z - b.z || a.location.name.localeCompare(b.location.name) || a.outer[0]![0] - b.outer[0]![0] || a.outer[0]![1] - b.outer[0]![1])
  return { source: 'https://intibia.com/api/fetch-location-zones (local reference only)', fetched: new Date().toISOString().slice(0, 10), zones }
}

function flatten(json: unknown): Raw[] {
  if (Array.isArray(json)) return json.flatMap(flatten)
  const o = json as Record<string, unknown>
  if (o && typeof o === 'object' && 'location_id' in o) return [o as unknown as Raw]
  if (o && typeof o === 'object' && 'data' in o) return flatten((o.data as { zones: unknown }).zones)
  if (o && typeof o === 'object') return Object.values(o).flatMap(flatten)
  return []
}

function save(file: IntibiaZonesFile) {
  mkdirSync(CACHE, { recursive: true })
  writeFileSync(ZONES, JSON.stringify(file))
  const locations = new Set(file.zones.map((z) => z.location.id))
  const floors = new Map<number, number>()
  for (const z of file.zones) floors.set(z.z, (floors.get(z.z) ?? 0) + 1)
  console.log(`${ZONES}: ${file.zones.length} zone pieces, ${locations.size} locations; by floor ${[...floors].map(([z, n]) => `${z}:${n}`).join(' ')}`)
}

if (import.meta.main) {
  const { values: args } = parseArgs({ options: { from: { type: 'string' } } })
  if (!args.from) throw new Error('usage: bun run scripts/intibia.ts --from <file or folder>')
  // A file, or a folder of files (the cells saved in parts).
  const files = statSync(args.from).isDirectory() ? readdirSync(args.from).filter((f) => f.endsWith('.json')).map((f) => join(args.from!, f)) : [args.from]
  save(merge(files.flatMap((f) => flatten(JSON.parse(readFileSync(f, 'utf8'))))))
}
