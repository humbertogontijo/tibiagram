/**
 * TibiaWiki pins and creatures for subareas: for each subarea, the first of these wiki pages that
 * places it:
 * - the page the wiki's own "Cyclopedia/Map Areas" table links its official name to
 *   ("Isle of Ada - Bloodfire Gorge" → "Bloodfire Gorge");
 * - a page named like it (its name, its alias, either with numbers as digits, without the area's
 *   name in front, or with a masked sibling's prefix substituted: "Castle Catacombs" + "Azzilon
 *   Castle" → "Azzilon Catacombs");
 * - the pages the table's description links (a quest's spoiler).
 *
 * Redirects and section fragments are followed (`Lower Glooth Factory West` →
 * `Oramond Factory Raids#West Raid - Wild Life`). When multiple subareas share one page
 * (`Secret Library`), matching `== Section ==` headings and bestiary location qualifiers keep each
 * section's creatures apart. Pages without `{{Infobox` (like `Poacher Caves`, `The Void`) are kept
 * when they are not disambiguation or creature/boss/NPC/item pages, and subareas with no page of
 * their own (`Podzilla Bottom`) still take creatures whose bestiary location links them directly.
 *
 * Written to `data/tibia-wiki/subarea-pins.json`:
 * `{ [subarea id]: { title, pins: [x, y, z][], creatures: string[], hint?: { pages, pins } } }`.
 *
 * Usage: `bun run subarea-pins`
 */
import mapdata from '@tibiagram/data/tibia-client/mapdata'
import bestiary from '@tibiagram/data/tibia-wiki/bestiary'
import bosstiary from '@tibiagram/data/tibia-wiki/bosstiary'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical, linkTargets, mapperCoords, pages, sectionText, type Page } from '../src/fetch/wikiPages'
import { MAP_AREAS_PAGE, mapAreaRows, popularNames, rowsBySubarea, type MapAreaRow } from '../src/mapAreas'

const OUT = join(import.meta.dir, '..', '..', '..', 'data', 'tibia-wiki', 'subarea-pins.json')

type Sub = { id: number; name: string; alias?: string; area: number; origin?: unknown }
const subs = mapdata.subarea as Sub[]
const areaName = new Map((mapdata.area as { id: number; name: string }[]).map((a) => [a.id, a.name]))

const NUMBERS: Record<string, string> = { One: '1', Two: '2', Three: '3', Four: '4', Five: '5', Six: '6', Seven: '7', Eight: '8', Nine: '9', Ten: '10' }

function candidates(s: Sub, row: MapAreaRow | undefined, siblings: Sub[]): string[] {
  const names = [s.name, s.alias].filter((n): n is string => !!n)
  // The client spells numbers out where the wiki uses digits ("Warzone Four" → "Warzone 4").
  for (const n of [...names]) {
    const digits = n.replace(/\b(One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten)\b/g, (w) => NUMBERS[w]!)
    if (digits !== n) names.push(digits)
  }
  const area = areaName.get(s.area)
  const out = new Set<string>(row?.link ? [row.link] : [])
  for (const n of names) {
    out.add(n)
    if (area && n.startsWith(`${area} `)) out.add(n.slice(area.length + 1))
  }
  // Sibling-prefix substitution: e.g. "Castle Catacombs" + masked sibling "Azzilon Castle" → "Azzilon Catacombs".
  const words = s.name.split(' ')
  if (!s.origin && words.length >= 2) {
    const head = words[0]!
    const tail = words.slice(1).join(' ')
    for (const sib of siblings) {
      if (!sib.origin || sib.id === s.id) continue
      const sw = sib.name.split(' ')
      if (sw.length >= 2 && sw[sw.length - 1]!.toLowerCase() === head.toLowerCase()) {
        out.add(`${sw.slice(0, -1).join(' ')} ${tail}`)
      }
    }
  }
  for (const r of row?.related ?? []) out.add(r)
  return [...out].filter((t) => t.length > 3)
}

/** Creature names in a page's `{{CreatureList|…}}` templates. */
export function creatureList(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/\{\{\s*CreatureList\s*\|([^}]*)\}\}/gi)) {
    for (const part of m[1]!.split('|')) {
      const name = part.trim()
      if (name && !name.includes('=')) out.push(name)
    }
  }
  return out
}

/**
 * `hint`: the other popular names the Map Areas table's description gives the subarea that are
 * wiki pages of their own (Haunted Nexus: "Haunted Cellar (Rippers), Haunted Temple (Gazers),
 * Haunted Tomb (Bursters)"; the first is its page), with their pins.
 */
export type WikiSubarea = {
  title: string
  pins: [number, number, number][]
  creatures: string[]
  /** Wiki page title of the place this subarea explicitly lies beneath ("under [[Bounac]]", "below the [[Stag Bastion]]"). */
  under?: string
  hint?: { pages: string[]; pins: [number, number, number][] }
}

/** Extracts the linked host place from prose like "under [[Bounac]]" or "below the [[Stag Bastion]]". */
function underPlace(text: string): string | undefined {
  const m = text.match(/\b(?:under|below|beneath)\s+(?:the\s+)?\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/i)
  return m ? m[1]!.trim().replace(/_/g, ' ') : undefined
}

/** A page's pins: the coords in its infobox `location` (multiline), else the page's first coord. */
function pinsOf(text: string): [number, number, number][] {
  const location = text.match(/^\s*\|\s*location\s*=([\s\S]*?)(?=\n\s*\||\n\}\}|$)/m)?.[1] ?? ''
  const inLoc = mapperCoords(location)
  return inLoc.length ? inLoc : mapperCoords(text).slice(0, 1)
}

const NOT_PLACE = /\{\{\s*(?:disambig|Infobox[ _](?:Creature|Boss|NPC|Item|Object|Mount|Outfit))\b/i
/** A page about a place (not a creature, boss, NPC, item or quest, used for popular-name hints). */
const strictPlace = (text: string) => !NOT_PLACE.test(text) && /\{\{\s*Infobox/i.test(text) && !/\{\{\s*Infobox[ _]Quest\b/i.test(text)
/** Main candidate pages: allow place pages without an Infobox (`Poacher Caves`, `The Void`) and quest spoilers. */
const validPage = (text: string) => !NOT_PLACE.test(text)

/** Extracts sub-bullet links beneath `* '''Subarea Name'''` on umbrella pages like `The Void`. */
function bulletLinks(text: string, subName: string): string[] {
  const esc = subName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = text.match(new RegExp(`(?:^|\\n)\\*\\s*'''${esc}'''([\\s\\S]*?)(?=\\n\\*\\s*'''|\\n==|$)`, 'i'))
  return m ? linkTargets(m[1]!).map((t) => t.replace(/_/g, ' ')) : []
}

/** Distinguishing words in `subName` that are not part of `pageTitle` (e.g. "Energy Section"). */
function distinguishing(subName: string, pageTitle: string): string {
  const pageWords = new Set(pageTitle.toLowerCase().split(/\s+/))
  return subName
    .split(/\s+/)
    .filter((w) => !pageWords.has(w.toLowerCase()))
    .join(' ')
    .trim()
}

if (import.meta.main) {
  const table = (await pages([MAP_AREAS_PAGE])).get(MAP_AREAS_PAGE)
  if (!table) throw new Error(`wiki: no "${MAP_AREAS_PAGE}" page`)
  const rows = rowsBySubarea(mapAreaRows(table.text), subs, (id) => areaName.get(id))
  console.log(`${MAP_AREAS_PAGE}: ${rows.size} of ${subs.length} subareas listed`)
  const byArea = new Map<number, Sub[]>()
  for (const s of subs) (byArea.get(s.area) ?? byArea.set(s.area, []).get(s.area)!).push(s)
  const wanted = new Map(subs.map((s) => [s.id, candidates(s, rows.get(s.id), byArea.get(s.area) ?? [])]))
  const found = await pages([...new Set([...wanted.values()].flat())])

  // Creatures by both raw link targets (preserving subpages & unredirected names like `Hatchery`,
  // `Drowned Library`, `Podzilla Bottom`, `Poacher Caves/Gloomy`) and canonical page titles.
  const entries = [...bestiary, ...bosstiary].map((c) => ({
    name: c.name,
    location: c.location ?? '',
    links: linkTargets(c.location ?? '').map((l) => l.replace(/_/g, ' ')),
  }))
  const canon = await canonical([...new Set(entries.flatMap((c) => c.links))])
  const livesAt = new Map<string, Set<string>>()
  const livesAtRaw = new Map<string, Set<string>>()
  const addSet = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v)
  for (const c of entries) {
    for (const l of c.links) {
      addSet(livesAtRaw, l.toLowerCase(), c.name)
      const base = l.split('/')[0]!.trim()
      if (base !== l) addSet(livesAtRaw, base.toLowerCase(), c.name)
      const t = canon.get(l) ?? l
      addSet(livesAt, t, c.name)
    }
  }

  // First pass: resolve each subarea's page (keeping section fragments and umbrella-page bullets).
  const matched = new Map<number, { sub: Sub; page: Page; via: string }>()
  const out: Record<number, WikiSubarea> = {}
  for (const s of subs) {
    const titles = wanted.get(s.id)!
    for (const t of titles) {
      const p = found.get(t)
      if (!p || !validPage(p.text)) continue
      // Section redirect (e.g. Lower Glooth Factory West → Oramond Factory Raids#West Raid - Wild Life).
      const sec = p.fragment ? sectionText(p.text, p.fragment) : null
      if (sec) {
        const secPins = mapperCoords(sec)
        const secCreatures = [...new Set(creatureList(sec))].sort()
        if (secPins.length || secCreatures.length) {
          out[s.id] = { title: p.title, pins: secPins.length ? secPins : pinsOf(p.text), creatures: secCreatures }
          matched.set(s.id, { sub: s, page: p, via: t })
          break
        }
      }
      // Umbrella page without an Infobox (e.g. `The Void` → `* '''The Void Underground'''` → `[[Otherworld (Edron)]]`).
      if (!/\{\{\s*Infobox/i.test(p.text)) {
        const bl = bulletLinks(p.text, s.name)
        if (bl.length) {
          const creatures = new Set<string>()
          const pins: [number, number, number][] = []
          for (const link of bl) {
            for (const c of livesAtRaw.get(link.toLowerCase()) ?? []) creatures.add(c)
            for (const e of entries) {
              if (e.links.some((l) => l.toLowerCase() === link.toLowerCase())) {
                for (const pt of mapperCoords(e.location)) pins.push(pt)
              }
            }
          }
          if (pins.length || creatures.size) {
            out[s.id] = { title: p.title, pins, creatures: [...creatures].sort() }
            matched.set(s.id, { sub: s, page: p, via: t })
            break
          }
        }
      }
      const pins = pinsOf(p.text)
      const under = !pins.length ? underPlace(p.text) : undefined
      const rawOwn = livesAtRaw.get(t.toLowerCase()) ?? new Set<string>()
      const rawTitle = livesAtRaw.get(p.title.toLowerCase()) ?? new Set<string>()
      const creatures = [...new Set([...creatureList(p.text), ...(livesAt.get(p.title) ?? []), ...rawOwn, ...rawTitle])].sort()
      if (pins.length || creatures.length || under) {
        out[s.id] = { title: p.title, pins, creatures, ...(under ? { under } : {}) }
        matched.set(s.id, { sub: s, page: p, via: t })
        break
      }
    }
    // No wiki page of its own, yet bestiary entries link directly to its name (e.g. `Podzilla Bottom`).
    if (!out[s.id]) {
      const raw = livesAtRaw.get(s.name.toLowerCase()) ?? (s.alias ? livesAtRaw.get(s.alias.toLowerCase()) : undefined)
      if (raw?.size) out[s.id] = { title: '', pins: [], creatures: [...raw].sort() }
    }
  }

  // Second pass: when multiple subareas share the same canonical wiki page (`Secret Library` ×4,
  // `Fiehonja` ×5, etc.), split by matching `== Section ==` headings and bestiary location qualifiers.
  const byTitle = new Map<string, number[]>()
  for (const [id, w] of Object.entries(out)) {
    if (!w.title) continue
    const lid = Number(id)
    if (matched.get(lid)?.page.fragment) continue
    ;(byTitle.get(w.title) ?? byTitle.set(w.title, []).get(w.title)!).push(lid)
  }
  for (const [title, ids] of byTitle) {
    if (ids.length < 2) continue
    for (const id of ids) {
      const m = matched.get(id)
      if (!m) continue
      const suffix = distinguishing(m.sub.name, title)
      if (!suffix) continue
      const sec = sectionText(m.page.text, suffix)
      if (sec) {
        const creatures = new Set(creatureList(sec))
        const re = new RegExp(suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        for (const e of entries) {
          if (e.links.some((l) => (canon.get(l) ?? l) === title) && re.test(e.location)) creatures.add(e.name)
        }
        if (creatures.size) {
          const secPins = mapperCoords(sec)
          out[id] = { title, pins: secPins.length ? secPins : out[id]!.pins, creatures: [...creatures].sort() }
        }
      }
    }
  }

  // Third pass: general bestiary contextual coordinates for maskless subareas that still have no
  // unique pin of their own (no hardcoded place names).
  const GENERIC_WORDS = new Set([
    'area', 'areas', 'cave', 'caves', 'underground', 'deeper', 'lower', 'upper', 'inner', 'outer',
    'north', 'south', 'east', 'west', 'northern', 'southern', 'eastern', 'western', 'grounds',
    'complex', 'section', 'mission', 'quest', 'ruins', 'tomb', 'lair', 'lairs', 'dungeon',
    'dungeons', 'ancient', 'lost', 'dark', 'deep', 'old', 'new', 'city', 'surroundings', 'island',
    'islands', 'temple', 'hills', 'castle', 'passages', 'pits', 'grotto', 'sewers',
  ])
  const stem = (w: string) => w.toLowerCase().replace(/(?:ing|ies|es|s|us|i|e)$/, '')
  const pinCount = new Map<string, number>()
  for (const w of Object.values(out)) {
    for (const p of w.pins) {
      const k = p.join(',')
      pinCount.set(k, (pinCount.get(k) ?? 0) + 1)
    }
  }
  const hasUniquePin = (w: WikiSubarea | undefined) => !!w && w.pins.some((p) => (pinCount.get(p.join(',')) ?? 0) === 1)
  for (const s of subs) {
    if (s.origin || hasUniquePin(out[s.id])) continue
    const row = rows.get(s.id)
    const area = areaName.get(s.area) ?? ''
    const sharedTitle = out[s.id]?.title ?? ''
    const areaWords = new Set(area.toLowerCase().split(/\W+/))
    const titleWords = new Set(sharedTitle.toLowerCase().split(/\W+/))
    const nameWords = s.name
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w) && !areaWords.has(w) && !titleWords.has(w))
    const nameStems = nameWords.map(stem).filter((st) => st.length >= 3)
    // Distinctive 2-word phrases from Map Areas description (e.g. "Soul Net mission area" → "soul net").
    const descBigrams: string[] = []
    if (row?.description) {
      const stripped = row.description.replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1')
      const ws = stripped.toLowerCase().split(/[^a-z]+/).filter(Boolean)
      for (let i = 0; i + 1 < ws.length; i++) {
        const a = ws[i]!
        const b = ws[i + 1]!
        if (a.length >= 3 && b.length >= 3 && !GENERIC_WORDS.has(a) && !GENERIC_WORDS.has(b)) descBigrams.push(`${a} ${b}`)
      }
    }
    const matchesPhrase = (phrase: string) => {
      const low = phrase.toLowerCase()
      const pWords = low.split(/[^a-z]+/).filter((w) => w.length >= 4)
      if (nameStems.some((st) => pWords.some((pw) => stem(pw) === st && pw.length >= 4))) return true
      if (descBigrams.some((bg) => low.includes(bg))) return true
      return false
    }

    const bestPins: [number, number, number][] = []
    const bestCreatures = new Set<string>()
    const addPin = (pt: [number, number, number]) => {
      if (!bestPins.some((q) => q[0] === pt[0] && q[1] === pt[1] && q[2] === pt[2])) bestPins.push(pt)
    }

    // 1. Entries linking the shared umbrella page: match labeled `{{Mapper Coords|...|text=<label>}}`
    //    or `<phrase> ({{Mapper Coords|...}})` against the subarea's distinctive name/description stems.
    if (sharedTitle && (nameStems.length || descBigrams.length)) {
      for (const e of entries) {
        if (!e.links.some((l) => (canon.get(l) ?? l) === sharedTitle || l.toLowerCase() === s.name.toLowerCase())) continue
        for (const m of e.location.matchAll(/\{\{\s*Mapper Coords\s*\|([^{}]*)\}\}/gi)) {
          const textArg = m[1]!.match(/\btext\s*=\s*([^|}]+)/i)?.[1]?.trim() ?? ''
          if (textArg && textArg.toLowerCase() !== 'here' && matchesPhrase(textArg)) {
            for (const pt of mapperCoords(m[0])) addPin(pt)
          }
        }
        for (const m of e.location.matchAll(/([a-z][a-z\s]{2,24})\(\s*(\{\{\s*Mapper Coords[^{}]*\}\})\s*\)/gi)) {
          if (matchesPhrase(m[1]!)) for (const pt of mapperCoords(m[2]!)) addPin(pt)
        }
      }
    }

    // 2. Unplaced `<Place> <CreatureStem> <Landmark>` subareas (e.g. `Rathleton Fungi Sewers`):
    //    creatures whose name contains `<CreatureStem>` and whose location mentions `[[<Place>]] <Landmark>` + coords.
    const parts = s.name.split(/\s+/)
    if (!out[s.id]?.creatures.length && parts.length >= 3 && nameStems.length) {
      const first = parts[0]!
      const last = parts[parts.length - 1]!
      const locRe = new RegExp(`\\[\\[${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]\\]\\s+${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^;\\n]*?\\{\\{\\s*Mapper Coords[^{}]*\\}\\}`, 'i')
      for (const e of entries) {
        const cStems = e.name.toLowerCase().split(/\W+/).filter((w) => w.length >= 4).map(stem)
        if (!nameStems.some((st) => cStems.includes(st))) continue
        const m = e.location.match(locRe)
        if (m) {
          bestCreatures.add(e.name)
          for (const pt of mapperCoords(m[0])) addPin(pt)
        }
      }
    }

    if (bestPins.length || bestCreatures.size) {
      const prev = out[s.id] ?? { title: '', pins: [], creatures: [] }
      out[s.id] = {
        ...prev,
        pins: bestPins.length ? bestPins : prev.pins,
        creatures: bestCreatures.size ? [...new Set([...prev.creatures, ...bestCreatures])].sort() : prev.creatures,
      }
    }
  }

  // Hints from the table's descriptions (popular names that have their own wiki pages).
  const popular = new Map([...rows].map(([id, row]) => [id, popularNames(row.description)]))
  const hintPages = await pages([...new Set([...popular.values()].flat())])
  let hinted = 0
  for (const id of rows.keys()) {
    const own = out[id]?.title
    const ps = popular.get(id)!.map((t) => hintPages.get(t)).filter((p) => p && p.title !== own && strictPlace(p.text)) as Page[]
    const pins = ps.flatMap((p) => pinsOf(p.text))
    if (!pins.length) continue
    const hintCreatures = ps.flatMap((p) => [...creatureList(p.text), ...(livesAt.get(p.title) ?? [])])
    const hint = { pages: ps.map((p) => p.title), pins }
    const prev = out[id] ?? { title: '', pins: [], creatures: [] }
    out[id] = {
      ...prev,
      creatures: [...new Set([...prev.creatures, ...hintCreatures])].sort(),
      hint,
    }
    hinted++
  }
  console.log(`${hinted} subareas have more pins from the table's popular names`)
  writeFileSync(OUT, JSON.stringify(out))
  const v = Object.values(out).filter((x) => x.title || x.pins.length || x.creatures.length)
  console.log(
    `${v.length} of ${subs.length} subareas have wiki evidence: ${v.filter((x) => x.pins.length).length} with pins, ` +
      `${v.filter((x) => x.creatures.length).length} with creatures → ${OUT}`,
  )
}
