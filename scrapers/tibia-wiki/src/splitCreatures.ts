import { creatureDisplayNameToSlug } from '@tibiagram/shared/creatureSlug'
import { MONSTER_ELEMENTS, type MonsterElement, type MonsterStats } from '@tibiagram/shared/siteData'
import type { BestiaryCatalogEntry, BosstiaryCatalogEntry } from './types'

function strField(raw: Record<string, unknown>, key: string): string | null {
  const v = raw[key]
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

function intField(raw: Record<string, unknown>, key: string): number | null {
  const n = Number(strField(raw, key))
  return Number.isInteger(n) && n > 0 ? n : null
}

/**
 * A plain number from an infobox field ("1000", "1.56", "120%"); null for "?", "--", ranges.
 * `unsure`: a number the wiki marks as a guess ("750000?") counts too.
 */
function numField(raw: Record<string, unknown>, key: string, unsure = false): number | null {
  let s = strField(raw, key)?.replace(/%$/, '').replace(/,/g, '')
  if (unsure) s = s?.replace(/\s*\?$/, '')
  if (!s || !/^\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}

/** The wiki's infobox field for each element's damage modifier. */
const ELEMENT_FIELD: Record<MonsterElement, string> = {
  physical: 'physicalDmgMod',
  fire: 'fireDmgMod',
  earth: 'earthDmgMod',
  energy: 'energyDmgMod',
  ice: 'iceDmgMod',
  holy: 'holyDmgMod',
  death: 'deathDmgMod',
  lifedrain: 'hpDrainDmgMod',
  drown: 'drownDmgMod',
}

/** HP, experience, armour, speed, mitigation, element modifiers and loot, where the wiki says. */
export function creatureStats(raw: Record<string, unknown>): MonsterStats {
  const out: MonsterStats = {}
  // Hit points and experience the wiki only estimates ("750000?") are kept: a boss's size matters
  // more than its exact figure (world bosses are told by it, see the site data's `world.ts`).
  for (const [k, f] of [['hp', 'hp'], ['exp', 'exp'], ['armor', 'armor'], ['speed', 'speed'], ['mitigation', 'mitigation']] as const) {
    const n = numField(raw, f, k === 'hp' || k === 'exp')
    if (n != null) out[k] = n
  }
  const res: NonNullable<MonsterStats['res']> = {}
  for (const el of MONSTER_ELEMENTS) {
    const n = numField(raw, ELEMENT_FIELD[el])
    if (n != null) res[el] = n
  }
  if (Object.keys(res).length) out.res = res
  if (Array.isArray(raw.loot)) {
    const loot: [string, string | null][] = []
    for (const l of raw.loot) {
      const name = l && typeof l === 'object' ? String((l as { itemName?: unknown }).itemName ?? '').trim() : ''
      if (!name) continue
      const rarity = String((l as { rarity?: unknown }).rarity ?? '').trim().toLowerCase()
      loot.push([name, rarity || null])
    }
    if (loot.length) out.loot = loot
  }
  return out
}

/**
 * Maps TibiaWiki expanded `creatures` API rows into bestiary / bosstiary catalog rows.
 *
 * - Bestiary row: non-empty `bestiaryclass` (slug/name from creature; includes `bestiarylevel` when present).
 * - Bosstiary row: non-empty `bosstiaryclass`.
 * - A creature may appear in both lists when both fields are set.
 */
export function splitExpandedCreatures(creaturesRaw: unknown): {
  bestiary: BestiaryCatalogEntry[]
  bosstiary: BosstiaryCatalogEntry[]
} {
  if (!Array.isArray(creaturesRaw)) {
    throw new Error('creatures expand JSON must be an array')
  }

  const bestiary: BestiaryCatalogEntry[] = []
  const bosstiary: BosstiaryCatalogEntry[] = []

  // A creature's in-game name → the most hit points any of its pages gives. The wiki sometimes puts
  // them only on a variant's page ("Feroxa (Killable Werewolf)", actual name "Feroxa").
  const hpByActual = new Map<string, number>()
  for (const row of creaturesRaw) {
    if (!row || typeof row !== 'object') continue
    const raw = row as Record<string, unknown>
    const actual = String(raw.actualname ?? raw.name ?? '').trim()
    const hp = creatureStats(raw).hp
    if (actual && hp != null && hp > (hpByActual.get(actual) ?? 0)) hpByActual.set(actual, hp)
  }

  for (const row of creaturesRaw) {
    if (!row || typeof row !== 'object') continue
    const raw = row as Record<string, unknown>
    if (raw.templateType !== 'Creature') continue

    const displayName = String(raw.name ?? raw.actualname ?? '').trim()
    if (!displayName) continue

    const slug = creatureDisplayNameToSlug(displayName)
    if (!slug) continue

    const bestiaryClass = strField(raw, 'bestiaryclass')
    const bosstiaryClass = strField(raw, 'bosstiaryclass')
    const creatureclass = strField(raw, 'creatureclass')
    const location = strField(raw, 'location')
    const raceId = intField(raw, 'race_id')
    const implemented = strField(raw, 'implemented') ?? strField(raw, 'implementation')
    const stats = creatureStats(raw)
    stats.hp ??= hpByActual.get(String(raw.actualname ?? displayName).trim())
    if (stats.hp == null) delete stats.hp

    if (bestiaryClass) {
      bestiary.push({
        slug,
        name: displayName,
        bestiaryClass,
        bestiaryLevel: strField(raw, 'bestiarylevel'),
        occurrence: strField(raw, 'occurrence'),
        creatureclass,
        location,
        raceId,
        implemented,
        ...stats,
      })
    }

    if (bosstiaryClass) {
      bosstiary.push({
        slug,
        name: displayName,
        bosstiaryClass,
        creatureclass,
        location,
        raceId,
        implemented,
        ...stats,
      })
    }
  }

  return { bestiary, bosstiary }
}
