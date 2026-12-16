/**
 * TibiaWiki's "Cyclopedia/Map Areas" table: every official area and subarea name, each linked to
 * the wiki page the wiki keeps for it ("[[Bloodfire Gorge|Isle of Ada - Bloodfire Gorge]]"), with a
 * description column that may link related pages (a quest, a spoiler section).
 */
import { linkTargets } from './fetch/wikiPages'

export const MAP_AREAS_PAGE = 'Cyclopedia/Map Areas'

export type MapAreaRow = {
  /** The area cell above the row ("Quirefang"). */
  area: string
  /** The official subarea name as the table shows it. */
  name: string
  /** The wiki page the name links to, if it is a link. */
  link?: string
  /** Pages linked from the description column. */
  related: string[]
  /** The description column as written. */
  description: string
}

/** "[[Target|Text]]<sup>1</sup>" → { text, link }; plain text has no link. */
function cell(raw: string): { text: string; link?: string } {
  const s = raw.replace(/<sup>.*?<\/sup>/g, '').trim()
  const m = s.match(/^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]$/)
  if (!m) return { text: s }
  const link = m[1]!.trim().replace(/_/g, ' ')
  return { text: (m[2] ?? m[1]!).trim(), link }
}

/** The table's subarea rows, in page order. */
export function mapAreaRows(text: string): MapAreaRow[] {
  const out: MapAreaRow[] = []
  let area = ''
  for (const line of text.split('\n')) {
    const a = line.match(/^\|\s*rowspan\s*=\s*"?\d+"?\s*\|(.*)$/)
    if (a) {
      area = cell(a[1]!).text
      continue
    }
    if (!line.startsWith('|') || line.startsWith('|-') || line.startsWith('|}') || !line.includes('||')) continue
    const [first, ...rest] = line.slice(1).split('||')
    const { text: name, link } = cell(first!)
    if (!name) continue
    const description = rest.join('||').trim()
    out.push({ area, name, ...(link ? { link } : {}), related: linkTargets(description).map((t) => t.replace(/_/g, ' ')), description })
  }
  return out
}

/** Lowercase letters and digits only, so "Ab'Dendriel" and "Abdendriel" meet. */
export function key(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/**
 * The row for each subarea: the row with its name (or alias) in its area, else anywhere, else
 * a row in its area whose name differs only by a trailing "s" ("Ancestorial Ground").
 */
export function rowsBySubarea<S extends { id: number; name: string; alias?: string; area: number }>(
  rows: MapAreaRow[],
  subs: S[],
  areaName: (id: number) => string | undefined,
): Map<number, MapAreaRow> {
  const out = new Map<number, MapAreaRow>()
  const plural = (k: string) => k.replace(/s$/, '')
  for (const s of subs) {
    const names = [s.name, s.alias].filter((n): n is string => !!n).map(key)
    const area = key(areaName(s.area) ?? '')
    const inArea = rows.filter((r) => key(r.area) === area)
    const row =
      inArea.find((r) => names.includes(key(r.name))) ??
      rows.find((r) => names.includes(key(r.name))) ??
      inArea.find((r) => names.map(plural).includes(plural(key(r.name))))
    if (row) out.set(s.id, row)
  }
  return out
}

/** Words that make a description fragment a sentence about the place, not a name for it. */
const PROSE = /\b(quest|area|areas|entrance|refers|likely|possibly|unknown|part|path|hub|seal|raids?|mission|added)\b/i

/**
 * The popular names a description gives a subarea ("Old Masonry", "Orc Camp", "Robson's Isle"),
 * as wiki page titles: a fragment (split at commas and "and") that is one link is its target; a
 * plain short name is itself. Sentences, quests and seals are left out.
 */
export function popularNames(description: string): string[] {
  const out: string[] = []
  for (const raw of description.split(/,|\band\b/)) {
    const f = raw.replace(/\([^)]*\)/g, '').trim().replace(/\.$/, '')
    if (!f || PROSE.test(f)) continue
    const one = f.match(/^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/)
    if (one) out.push(one[1]!.trim().replace(/_/g, ' '))
    else if (!f.includes('[[') && /^[A-Z][\w']*(?: (?:of|the|[A-Z][\w']*))*$/.test(f) && f.split(' ').length <= 4) out.push(f)
  }
  return out
}
