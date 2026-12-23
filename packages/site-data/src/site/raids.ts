/**
 * The catalog's raids: TibiaWiki's raid pages (`data/tibia-wiki/v1/raids.ts`) with each monster
 * resolved to its bosstiary or bestiary key. A monster the catalog doesn't list is dropped (and
 * logged), and so is a raid left with none, unless Observer's number names it (`kept/raidTypes.ts`). A seasonal raid names its event (see `RaidEntry.event`).
 */
import raidsWiki from '@tibiagram/data/tibia-wiki/raids'
import type { RaidEntry, SiteCatalog } from '@tibiagram/shared/siteData'
import { creatureKey } from '@tibiagram/tibia-bazaar/canon'
import { RAID_PLACES } from '../kept/raidPlaces'
import { KEPT_RAIDS } from '../kept/raids'
import { RAID_SEASONS } from '../kept/raidSeasons'
import { RAID_TYPES, RAID_TYPES_BY_HAND } from '../kept/raidTypes'

/** A broadcast without its punctuation, all Observer's and the wiki's copies differ in. All of it: the Grynch raids' differ only in the town. */
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Each raid's Observer types (slug → ids): by hand, else the only raid whose first broadcast is the type's. */
export function raidTypeIds(raids: readonly { slug: string; messages: readonly string[] }[], types: Record<number, string>, byHand: Record<number, string>): Map<string, number[]> {
  const out = new Map<string, number[]>()
  const add = (slug: string, id: string) => out.set(slug, [...(out.get(slug) ?? []), Number(id)])
  for (const [id, text] of Object.entries(types)) {
    if (byHand[Number(id)]) continue
    const same = raids.filter((r) => r.messages[0] && words(r.messages[0]) === words(text))
    if (same.length === 1) add(same[0]!.slug, id)
  }
  for (const [id, slug] of Object.entries(byHand)) {
    if (!raids.some((r) => r.slug === slug)) throw new Error(`raid type ${id}: no raid "${slug}"`)
    add(slug, id)
  }
  return out
}

/** The wiki's raids and the kept ones, each with Observer's area and subarea where we know them. */
export function placedRaids() {
  const raids = [...raidsWiki, ...KEPT_RAIDS]
  for (const slug of Object.keys(RAID_PLACES)) if (!raids.some((r) => r.slug === slug)) throw new Error(`raid place: no raid "${slug}"`)
  // The wiki's own subarea wins once it gives one.
  return raids.map((r) => (r.subarea ? r : { ...r, ...RAID_PLACES[r.slug] }))
}

export function siteRaids(c: Pick<SiteCatalog, 'bestiary' | 'bosstiary' | 'event'>): RaidEntry[] {
  const eventKey = new Map(c.event.map((e) => [e.name.toLowerCase(), e.key]))
  const boss = new Set(c.bosstiary.map((e) => e.key))
  const best = new Set(c.bestiary.map((e) => e.key))
  const raids = placedRaids()
  const typeIds = raidTypeIds(raids, RAID_TYPES, RAID_TYPES_BY_HAND)
  const missing: string[] = []
  const out: RaidEntry[] = []
  for (const r of raids) {
    const entry: RaidEntry = { key: r.slug, name: r.name, area: r.area }
    if (r.subarea) entry.subarea = r.subarea
    if (typeIds.has(r.slug)) entry.typeIds = typeIds.get(r.slug)
    if (r.messages.length) {
      entry.messages = r.messages
      if (r.messageAt.some((s) => s != null)) entry.messageAt = r.messageAt
    }
    if (r.event) {
      const key = eventKey.get(r.event.toLowerCase())
      const windows = r.creatures.map((name) => RAID_SEASONS[name]).find(Boolean)
      entry.event = { name: r.event, ...(key ? { key } : {}), ...(windows ? { windows } : {}) }
    }
    for (const name of r.creatures) {
      // "Monk (Creature)" is the catalog's `monk`; "Nomad (Basic)" stays `nomadbasic`.
      const key = [creatureKey(name), creatureKey(name.replace(/\s*\((?:creature|npc)\)$/i, ''))].find((k) => boss.has(k) || best.has(k))
      if (!key) missing.push(`${r.name}: ${name}`)
      else if (boss.has(key)) (entry.bosstiary ??= []).push(key)
      else (entry.bestiary ??= []).push(key)
    }
    if (entry.bosstiary || entry.bestiary || entry.typeIds) out.push(entry)
  }
  if (missing.length) console.log(`raids: ${missing.length} monsters not in the catalog: ${missing.slice(0, 12).join('; ')}`)
  return out
}
