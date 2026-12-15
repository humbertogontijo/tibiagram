/**
 * Imbuements from TibiaWiki: one entry per tier page ("Powerful Vampirism"), read from its
 * `{{Infobox Imbuement}}`. The materials (`astralsources`) are what the Market prices; the rest is
 * for the imbuement costs page.
 */
import { stripWikiMarkup } from './titles'

export const IMBUEMENT_TIERS = ['Basic', 'Intricate', 'Powerful'] as const
export type ImbuementTier = (typeof IMBUEMENT_TIERS)[number]

export type WikiImbuement = {
  /** The tier page's name ("Powerful Vampirism"). */
  name: string
  tier: ImbuementTier
  /** The imbuement across its tiers ("Vampirism"). */
  type: string
  /** What it does, in the wiki's words ("Hit Points Leech"). */
  category: string
  /** The parameters of `{{Imbuement Effect/<type>|…}}` ("25%", "100%"); empty when the wiki has none. */
  effect: string[]
  /** Where it goes ("axes", "armors"). */
  slots: string[]
  /** Item name and count, in the wiki's order. A tier lists every material it takes, the lower tiers' too. */
  materials: [string, number][]
}

const EMBEDDED_URL =
  'https://tibia.fandom.com/api.php?action=query&list=embeddedin&eititle=Template:Infobox_Imbuement&einamespace=0&eilimit=500&format=json'
const HEADERS = { Accept: 'application/json', 'User-Agent': 'tibiagram-catalog-builder' }

/** The `| key = value` fields of the first `{{Infobox Imbuement …}}` in `wikitext` (first line of each value). */
export function infoboxFields(wikitext: string): Map<string, string> {
  const out = new Map<string, string>()
  const start = wikitext.search(/\{\{\s*Infobox Imbuement/i)
  if (start < 0) return out
  for (const line of wikitext.slice(start).split('\n')) {
    const m = /^\s*\|\s*([a-z]+)\s*=\s*(.*)$/i.exec(line)
    if (m) out.set(m[1].toLowerCase(), m[2].trim())
    if (/^\s*\}\}\s*$/.test(line)) break
  }
  return out
}

/** "Vampire Teeth: 25, [[Bloody Pincers]]: 15" → [["Vampire Teeth", 25], ["Bloody Pincers", 15]]. */
export function parseMaterials(raw: string): [string, number][] {
  const out: [string, number][] = []
  for (const part of raw.split(',')) {
    const m = /^(.+?)\s*:\s*(\d+)\s*$/.exec(stripWikiMarkup(part))
    if (m) out.push([m[1].trim(), Number(m[2])])
  }
  return out
}

/** One tier page's imbuement, or null when the page isn't a tier (no known `prefix`) or has no materials. */
export function parseImbuementPage(title: string, wikitext: string): WikiImbuement | null {
  const f = infoboxFields(wikitext)
  const tier = IMBUEMENT_TIERS.find((t) => t === f.get('prefix'))
  const type = stripWikiMarkup(f.get('type') ?? '')
  const materials = parseMaterials(f.get('astralsources') ?? '')
  if (!tier || !type || !materials.length) return null
  const effect = /\{\{\s*Imbuement Effect\/[^|}]*((?:\|[^|}]*)*)\}\}/i.exec(f.get('effect') ?? '')
  return {
    name: stripWikiMarkup(f.get('name') ?? '') || title,
    tier,
    type,
    category: stripWikiMarkup(f.get('category') ?? ''),
    effect: effect ? effect[1].split('|').slice(1).map((s) => s.trim()) : [],
    slots: (f.get('slots') ?? '').split(',').map((s) => stripWikiMarkup(s)).filter(Boolean),
    materials,
  }
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.json()
}

type RevisionsAnswer = {
  query?: { pages?: Record<string, { title: string; revisions?: { slots?: { main?: { '*'?: string } } }[] }> }
}

export async function fetchImbuements(): Promise<WikiImbuement[]> {
  const list = (await getJson(EMBEDDED_URL)) as { query?: { embeddedin?: { title: string }[] } }
  const titles = (list.query?.embeddedin ?? []).map((p) => p.title)
  if (!titles.length) throw new Error('Template:Infobox Imbuement: no pages')
  const out: WikiImbuement[] = []
  // The API takes 50 titles a query.
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50).map(encodeURIComponent).join('|')
    const url = `https://tibia.fandom.com/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&titles=${batch}`
    const pages = Object.values(((await getJson(url)) as RevisionsAnswer).query?.pages ?? {})
    for (const p of pages) {
      const text = p.revisions?.[0]?.slots?.main?.['*']
      const imb = text && parseImbuementPage(p.title, text)
      if (imb) out.push(imb)
    }
  }
  if (out.length < 60) throw new Error(`imbuements: only ${out.length} parsed (the pages changed shape)`)
  const order = (x: WikiImbuement) => IMBUEMENT_TIERS.indexOf(x.tier)
  return out.sort((a, b) => a.type.localeCompare(b.type) || order(a) - order(b))
}
