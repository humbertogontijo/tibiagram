/**
 * Where TibiaWiki redirects each intibia location name (and parent name), for the answer key's
 * `wiki` mapping: intibia's "Orc Fortress" is the wiki's "Ulderek's Rock", not Zao Orc Fortress,
 * which a loose name match would pick. Reference only, like the zones: `.cache/intibia-redirects.json`.
 *
 * Usage: `bun run scripts/intibia-redirects.ts` (after `scripts/intibia.ts`; asks the wiki once).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { depthOf, type IntibiaZonesFile } from '../src/intibia'
import { ZONES } from './intibia'

export const REDIRECTS = join(import.meta.dir, '..', '.cache', 'intibia-redirects.json')
const API = 'https://tibia.fandom.com/api.php'
const UA = 'tibiagram-catalog-builder'

type Query = { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[] }

if (import.meta.main) {
  const { zones } = JSON.parse(readFileSync(ZONES, 'utf8')) as IntibiaZonesFile
  const names = new Set<string>()
  for (const z of zones) for (const p of [z.location, z.parent]) if (p) names.add(depthOf(p.name).base.trim())
  const titles = [...names].filter(Boolean).sort()
  const out: Record<string, string> = {}
  for (let k = 0; k < titles.length; k += 50) {
    const batch = titles.slice(k, k + 50)
    const res = await fetch(`${API}?action=query&redirects=1&format=json&titles=${encodeURIComponent(batch.join('|'))}`, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`wiki: HTTP ${res.status}`)
    const q = ((await res.json()) as { query: Query }).query
    const hop = new Map<string, string>()
    for (const n of q.normalized ?? []) hop.set(n.from, n.to)
    for (const r of q.redirects ?? []) hop.set(r.from, r.to)
    for (const t of batch) {
      let at = t
      for (let i = 0; i < 3 && hop.has(at); i++) at = hop.get(at)!
      if (at !== t) out[t] = at
    }
    await Bun.sleep(300)
  }
  writeFileSync(REDIRECTS, JSON.stringify(out, null, 1) + '\n')
  console.log(`${REDIRECTS}: ${Object.keys(out).length} of ${titles.length} names redirect`)
}
