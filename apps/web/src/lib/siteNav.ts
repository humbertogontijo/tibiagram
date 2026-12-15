/**
 * The site's map: the pages in the sidebar, the Explore categories and the tools under them. The
 * sidebar, the page header's breadcrumbs and the search all read it, so they name things alike.
 */
import { PART_LABEL, PARTS, type PartKey } from './completion'

/** The tools, each a page at /tools/<id> (label: an i18n key). */
export const TOOLS = [
  { id: 'map', label: 'nav.map' },
  { id: 'charms', label: 'charms.title' },
  { id: 'workshop', label: 'workshop.title' },
  { id: 'spawn-chances', label: 'tools.spawnChances' },
  { id: 'creature-checker', label: 'tools.checker' },
  { id: 'market', label: 'tools.market' },
  { id: 'imbuements', label: 'tools.imbuements' },
  { id: 'exercise', label: 'tools.exercise' },
  { id: 'finder', label: 'tools.finder' },
  { id: 'party', label: 'tools.party' },
] as const

export type ToolId = (typeof TOOLS)[number]['id']

/** Each Explore category's name in `?cat=`: its label's (the bestiary tab's key is `charm`). */
const PART_SLUG: Partial<Record<PartKey, string>> = { charm: 'bestiary', boss: 'bosstiary' }
export const partSlug = (k: PartKey): string => PART_SLUG[k] ?? k

/** Reads a `?cat=` / `?tab=` value: the category it names, else the fallback. */
export function parsePart(v: string | null, fallback: PartKey): PartKey {
  return PARTS.find((k) => partSlug(k) === v) ?? fallback
}

export const exploreHref = (k: PartKey) => `/explore?cat=${partSlug(k)}`

/** The Explore categories, in the score's order, with their links. */
export const EXPLORE = PARTS.map((k) => ({ key: k, href: exploreHref(k), label: () => PART_LABEL[k] }))
