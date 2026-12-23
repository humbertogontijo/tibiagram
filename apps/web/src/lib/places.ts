/**
 * Where a free-text location is on the Cyclopedia map: its area and subarea, for the "All …" lists
 * whose entries only name a place in words.
 */
import type { AreasFile } from '@tibiagram/shared/siteData'

export type Place = { area: string; subarea: string | null }

type Known = { phrase: string; area: string; subarea: string | null }

/** Places the Cyclopedia names differently, or that sit inside a larger Cyclopedia area. */
const ALIASES: [string, string, string | null][] = [
  ['Ankrahmun', 'Southern Darama', 'Ankrahmun'],
  ['Darashia', 'Northern Darama', 'Darashia'],
  ['Liberty Bay', 'Vandura', 'Liberty Bay'],
  ['Svargrond', 'Hrodmir', 'Svargrond'],
  ['Fiehonja', 'Feyrist', 'Fiehonja'],
  ['Hero Cave', 'Edron', 'Hero Cave'],
  ['Horestis Tomb', 'Southern Darama', 'Horestis Tomb'],
  ['Lake Equivocolao', 'Tiquanda', 'Lake Equivocolao'],
  ['Chyllfroest', 'Hrodmir', 'Chyllfroest'],
  ['Fury Dungeon', 'Edron', 'Fury Dungeon'],
  ["Kha'labal", 'Southern Darama', "Kha'labal"],
  ['Poacher Caves', 'Kazordoon', 'Poacher Caves'],
  ['Spirit Grounds', 'Northern Darama', 'Spirit Grounds'],
  ['Mad Mage Dungeon', 'Edron', 'Mad Mage Dungeon'],
  ['Hunter Camp', 'Tiquanda', 'Hunter Camp'],
  ['Dworc Camp', 'Tiquanda', 'Dworc Camp'],
  ['Hive Outpost', 'Vandura', 'Hive Outpost'],
]

const norm = (s: string) => s.toLowerCase().replace(/[’`]/g, "'").trim()

const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch)

/** The places a location names, in the order it names them. */
function clauses(location: string): string[] {
  return location
    .split(/\s*(?:[,;/]|\bor\b|\band\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean)
}

export type PlaceIndex = (location: string | null | undefined) => Place | null

/** Looks a location up in the Cyclopedia's areas and subareas. */
export function placeIndex(file: AreasFile, extra: Place[] = []): PlaceIndex {
  const areas = new Map(file.areas.map((a) => [a.id, a.name]))
  const known: Known[] = []
  const add = (phrase: string, area: string, subarea: string | null) => {
    known.push({ phrase: norm(phrase), area, subarea: subarea && norm(subarea) !== norm(area) ? subarea : null })
  }
  for (const a of file.areas) add(a.name, a.name, null)
  for (const s of file.subareas) {
    const area = areas.get(s.area)
    if (area) add(s.name, area, s.name)
  }
  for (const [phrase, area, subarea] of ALIASES) add(phrase, area, subarea)
  for (const p of extra) {
    add(p.area, p.area, null)
    if (p.subarea) add(p.subarea, p.area, p.subarea)
  }
  // Longer phrases first, so a later shorter one at the same spot does not win.
  known.sort((a, b) => b.phrase.length - a.phrase.length)

  const match = (clause: string): (Known & { at: number }) | null => {
    const text = norm(clause)
    let best: (Known & { at: number }) | null = null
    for (const k of known) {
      let at = text.indexOf(k.phrase)
      while (at >= 0) {
        if (!isWord(text[at - 1]) && !isWord(text[at + k.phrase.length])) {
          if (!best || at < best.at || (at === best.at && k.phrase.length > best.phrase.length)) best = { ...k, at }
          break
        }
        at = text.indexOf(k.phrase, at + 1)
      }
    }
    return best
  }

  return (location) => {
    const text = location?.trim()
    if (!text) return null
    for (const clause of clauses(text)) {
      const hit = match(clause)
      if (!hit) continue
      if (hit.subarea) return { area: hit.area, subarea: hit.subarea }
      // "East of Thais": the area is Thais, and the rest of the phrase is the subarea.
      const rest = clause.replace(/\([^)]*\)/g, '').trim()
      if (norm(rest) === norm(hit.area)) return { area: hit.area, subarea: null }
      const subarea = rest.replace(/^(close to|near)\s+/i, '').trim()
      return { area: hit.area, subarea: norm(subarea) === norm(hit.area) ? null : subarea }
    }
    return null
  }
}

export type Placed<T> = { area: string; subareas: { subarea: string; items: T[] }[] }

/** Items by area, then by subarea (items with no subarea last in their area), then by name. */
export function byPlace<T>(items: readonly T[], place: (item: T) => Place, name: (item: T) => string, unknownArea = ''): Placed<T>[] {
  const areaOf = (item: T) => place(item).area || unknownArea
  const sorted = [...items].sort((a, b) => {
    const pa = place(a)
    const pb = place(b)
    const aa = areaOf(a)
    const ab = areaOf(b)
    return (
      Number(aa === unknownArea) - Number(ab === unknownArea) ||
      aa.localeCompare(ab) ||
      Number(!pa.subarea) - Number(!pb.subarea) ||
      (pa.subarea ?? '').localeCompare(pb.subarea ?? '') ||
      name(a).localeCompare(name(b))
    )
  })
  const areas: Placed<T>[] = []
  for (const item of sorted) {
    const area = areaOf(item)
    let group = areas.at(-1)
    if (!group || group.area !== area) areas.push((group = { area, subareas: [] }))
    const subarea = place(item).subarea ?? ''
    let sub = group.subareas.at(-1)
    if (!sub || sub.subarea !== subarea) group.subareas.push((sub = { subarea, items: [] }))
    sub.items.push(item)
  }
  return areas
}

/** Whether `location` says more than the area and subarea it was filed under. */
export function locationSaysMore(location: string | null | undefined, place: Place): boolean {
  const text = norm(location ?? '')
  if (!text) return false
  const known = new Set([norm(place.area), norm(place.subarea ?? '')])
  return clauses(text).some((clause) => {
    const rest = norm(clause.replace(/\([^)]*\)/g, ''))
    return !!rest && !known.has(rest)
  })
}
