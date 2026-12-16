/** TibiaWiki pages through the MediaWiki API (tibia.fandom.com): wikitext by title, redirects followed. */

const API = 'https://tibia.fandom.com/api.php'
const UA = 'tibiagram-catalog-builder'

/**
 * Coordinates from `{{Mapper Coords|125.63|125.182|7|...}}` templates (named arguments may come
 * first) and legacy `Mapper?coords=126.106,122.139,7` / `Mapper?coords=128.247-126.130-11` URLs.
 */
export function mapperCoords(text: string): [number, number, number][] {
  const out: [number, number, number][] = []
  const seen = new Set<string>()
  const push = (x: number, y: number, z: number) => {
    if (z < 0 || z > 15) return
    const k = `${x},${y},${z}`
    if (seen.has(k)) return
    seen.add(k)
    out.push([x, y, z])
  }
  for (const m of text.matchAll(/\{\{\s*Mapper Coords\s*\|([^{}]*)\}\}/gi)) {
    const [x, y, z] = m[1]!.split('|').map((a) => a.trim()).filter((a) => !a.includes('='))
    const xm = x?.match(/^(\d+)\.(\d+)$/)
    const ym = y?.match(/^(\d+)\.(\d+)$/)
    if (xm && ym && z && /^\d+$/.test(z)) push(Number(xm[1]) * 256 + Number(xm[2]), Number(ym[1]) * 256 + Number(ym[2]), Number(z))
  }
  for (const m of text.matchAll(/Mapper\?coords(?:=|\{\{=\}\})(\d+)\.(\d+)[,-](\d+)\.(\d+)[,-](\d+)/gi)) {
    push(Number(m[1]) * 256 + Number(m[2]), Number(m[3]) * 256 + Number(m[4]), Number(m[5]))
  }
  return out
}

/** Extracts the body of a MediaWiki section heading (`== Heading ==`) up to the next peer/higher heading. */
export function sectionText(text: string, heading: string): string | null {
  const normH = (s: string) => s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  const want = normH(heading)
  const lines = text.split('\n')
  let start = -1
  let level = 0
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i]!.match(/^(=+)\s*(.*?)\s*=+\s*$/)
    if (!m) continue
    if (start >= 0) {
      if (m[1]!.length <= level) return lines.slice(start, i).join('\n')
    } else if (normH(m[2]!) === want) {
      start = i + 1
      level = m[1]!.length
    }
  }
  return start >= 0 ? lines.slice(start).join('\n') : null
}

export type Page = { title: string; text: string; fragment?: string }

/** Pages by requested title (after normalisation and redirects); missing titles are absent. */
export async function pages(titles: string[]): Promise<Map<string, Page>> {
  const out = new Map<string, Page>()
  for (let k = 0; k < titles.length; k += 50) {
    const batch = titles.slice(k, k + 50)
    const clean = batch.map((t) => t.split('#')[0]!)
    const url = `${API}?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&titles=${encodeURIComponent(clean.join('|'))}`
    const res = await fetch(url, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`wiki: HTTP ${res.status}`)
    const q = ((await res.json()) as { query: WikiQuery }).query
    const hop = new Map<string, { to: string; fragment?: string }>()
    for (const n of q.normalized ?? []) hop.set(n.from, { to: n.to })
    for (const r of q.redirects ?? []) hop.set(r.from, { to: r.to, ...(r.tofragment ? { fragment: r.tofragment } : {}) })
    const byTitle = new Map<string, { title: string; text: string }>()
    for (const p of Object.values(q.pages)) {
      const text = p.revisions?.[0]?.slots.main['*']
      if (text) byTitle.set(p.title, { title: p.title, text })
    }
    for (const t of batch) {
      const [base, reqFrag] = t.split('#')
      let at = base!
      let fragment = reqFrag
      for (let i = 0; i < 3 && hop.has(at); i++) {
        const h = hop.get(at)!
        if (h.fragment) fragment = h.fragment
        at = h.to
      }
      const p = byTitle.get(at)
      if (p) out.set(t, fragment ? { ...p, fragment } : p)
    }
    await Bun.sleep(300)
  }
  return out
}
type WikiQuery = {
  normalized?: { from: string; to: string }[]
  redirects?: { from: string; to: string; tofragment?: string }[]
  pages: Record<string, { title: string; revisions?: { slots: { main: { '*': string } } }[] }>
}

/** `[[Target]]` / `[[Target|text]]` link targets in wikitext. */
export function linkTargets(text: string): string[] {
  return [...text.matchAll(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g)].map((m) => m[1]!.trim())
}

/** Each title's canonical page title (after normalisation and redirects). */
export async function canonical(titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let k = 0; k < titles.length; k += 50) {
    const batch = titles.slice(k, k + 50)
    const url = `${API}?action=query&redirects=1&format=json&titles=${encodeURIComponent(batch.join('|'))}`
    const res = await fetch(url, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`wiki: HTTP ${res.status}`)
    const q = ((await res.json()) as { query: WikiQuery }).query
    const hop = new Map<string, string>()
    for (const n of q.normalized ?? []) hop.set(n.from, n.to)
    for (const r of q.redirects ?? []) hop.set(r.from, r.to)
    for (const t of batch) {
      let at = t
      for (let i = 0; i < 3 && hop.has(at); i++) at = hop.get(at)!
      out.set(t, at)
    }
    await Bun.sleep(300)
  }
  return out
}
