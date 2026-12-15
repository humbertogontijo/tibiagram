/**
 * The site's map: the pages in the sidebar, the Explore categories and the tools under them. The
 * sidebar, the page header's breadcrumbs and the search all read it, so they name things alike.
 */
import { AXES, AXIS_LABEL, AXIS_PARTS, PART_LABEL, PARTS, type PartKey } from './completion'
import { t, type MessageKey } from '../i18n'

/** The tools, each a page at /tools/<id> (label: an i18n key), in their groups' order. */
export const TOOLS = [
  { id: 'finder', label: 'tools.finder' },
  { id: 'party', label: 'tools.party' },
  { id: 'spawn-chances', label: 'tools.spawnChances' },
  { id: 'creature-checker', label: 'tools.checker' },
  { id: 'wheel', label: 'wheel.tab.wheel' },
  { id: 'gem-atelier', label: 'wheel.tab.atelier' },
  { id: 'fragment-workshop', label: 'wheel.tab.workshop' },
  { id: 'imbuements', label: 'tools.imbuements' },
  { id: 'exercise', label: 'tools.exercise' },
  { id: 'items', label: 'tools.cyclopediaItems' },
  { id: 'charms', label: 'tools.charms' },
  { id: 'map', label: 'nav.map' },
  { id: 'houses', label: 'tools.houses' },
  { id: 'market', label: 'tools.market' },
] as const

export type ToolId = (typeof TOOLS)[number]['id']

/** Each category's name in a path (`/explore/<slug>`, `/character/<slug>`): its label's (the bestiary tab's key is `charm`). */
const PART_SLUG: Partial<Record<PartKey, string>> = { charm: 'bestiary', boss: 'bosstiary' }
export const partSlug = (k: PartKey): string => PART_SLUG[k] ?? k

/** Reads a category's slug (a path segment, or an old link's `?cat=` / `?tab=`): the category it names, else the fallback. */
export function parsePart(v: string | null, fallback: PartKey): PartKey {
  return PARTS.find((k) => partSlug(k) === v) ?? fallback
}

export const exploreHref = (k: PartKey) => `/explore/${partSlug(k)}`

/** The Explore categories, in the score's order, with their links. */
export const EXPLORE = PARTS.map((k) => ({ key: k, href: exploreHref(k), label: () => PART_LABEL[k] }))

export const characterHref = (k: PartKey) => `/character/${partSlug(k)}`

/** A page's categories grouped by score area, each area opening on its first category. */
const areas = (href: (k: PartKey) => string) =>
  AXES.map((a) => ({
    key: a,
    href: href(AXIS_PARTS[a][0]),
    label: () => AXIS_LABEL[a],
    parts: AXIS_PARTS[a].map((k) => ({ key: k, href: href(k), label: () => PART_LABEL[k] })),
  }))

/** A group in the sidebar's tree: opens on its first page; lists its pages while you're on one. */
export type NavArea = {
  key: string
  href: string
  label: () => string
  parts: { key: string; href: string; label: () => string }[]
}

/** The character page's and Explore's categories, by area (the sidebar's tree). */
export const CHARACTER_AREAS: NavArea[] = areas(characterHref)
export const EXPLORE_AREAS: NavArea[] = areas(exploreHref)

const toolHref = (id: ToolId) => `/tools/${id}`
const TOOL_GROUPS: { key: string; label: MessageKey; tools: ToolId[] }[] = [
  { key: 'hunting', label: 'tools.group.hunting', tools: ['finder', 'party'] },
  { key: 'bosses', label: 'tools.group.bosses', tools: ['spawn-chances', 'creature-checker'] },
  { key: 'wheel', label: 'tools.group.wheel', tools: ['wheel', 'gem-atelier', 'fragment-workshop'] },
  { key: 'build', label: 'tools.group.build', tools: ['imbuements', 'exercise'] },
  { key: 'cyclopedia', label: 'tools.group.cyclopedia', tools: ['items', 'charms', 'map', 'houses'] },
  { key: 'market', label: 'tools.market', tools: ['market'] },
]

/** The tools by what they're for. */
export const TOOL_AREAS: NavArea[] = TOOL_GROUPS.map((g) => ({
  key: g.key,
  href: toolHref(g.tools[0]),
  label: () => t(g.label),
  parts: g.tools.map((id) => ({ key: id, href: toolHref(id), label: () => t(TOOLS.find((x) => x.id === id)!.label) })),
}))

const SLUGS = new Set(PARTS.map(partSlug))

/** The page a path shows, without the category it's open on (switching categories stays on the page). */
export function pagePath(pathname: string): string {
  const m = /^(.+)\/([^/]+)\/?$/.exec(pathname)
  return m && SLUGS.has(m[2]) ? m[1] : pathname
}
