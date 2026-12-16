/**
 * The site's map: what a player does (bestiary, bosses, quests, collect, tools, trade), each holding the
 * categories they complete and the tools that help with them. The sidebar, the page header's
 * breadcrumbs and the search all read it, so they name things alike.
 *
 * Every category and tool is a page at the top level (`/bestiary`, `/charms`, `/map`), so a page can
 * move between groups without breaking links. A category page shows the selected character's
 * progress, or the whole list by rarity without one (`pages/Character.tsx`).
 */
import { AXES, AXIS_PARTS, PART_LABEL, PARTS, type Axis, type PartKey } from './completion'
import { t, type MessageKey } from '../i18n'

/** The tools, each a page at /<id> (label: an i18n key). */
export const TOOLS = [
  { id: 'spawn-chances', label: 'tools.spawnChances' },
  { id: 'creature-checker', label: 'tools.checker' },
  { id: 'wheel', label: 'wheel.tab.wheel' },
  { id: 'gem-atelier', label: 'wheel.tab.atelier' },
  { id: 'fragment-workshop', label: 'wheel.tab.workshop' },
  { id: 'imbuements', label: 'tools.imbuements' },
  { id: 'exercise', label: 'tools.exercise' },
  { id: 'party', label: 'tools.party' },
  { id: 'items', label: 'tools.cyclopediaItems' },
  { id: 'charms', label: 'tools.charms' },
  { id: 'map', label: 'nav.map' },
  { id: 'houses', label: 'tools.houses' },
  { id: 'market', label: 'tools.market' },
] as const

export type ToolId = (typeof TOOLS)[number]['id']

/** The character overview: the score card and collections of the character selected in the account menu. */
export const CHARACTER_PATH = '/character'

/** Each category's name in a path (`/<slug>`): its label's (the bestiary's key is `charm`). */
const PART_SLUG: Partial<Record<PartKey, string>> = { charm: 'bestiary', boss: 'bosstiary' }
export const partSlug = (k: PartKey): string => PART_SLUG[k] ?? k

/** Reads a category's slug (a path segment, or an old link's `?cat=` / `?tab=`): the category it names, else the fallback. */
export function parsePart(v: string | null, fallback: PartKey): PartKey {
  return PARTS.find((k) => partSlug(k) === v) ?? fallback
}

/** A category's page. */
export const partHref = (k: PartKey) => `/${partSlug(k)}`
/** A tool's page. */
export const toolHref = (id: ToolId) => `/${id}`
export const toolLabel = (id: ToolId) => t(TOOLS.find((x) => x.id === id)!.label)

/** What a top-level path segment shows: a category, a tool, or nothing the site knows. */
export type SitePage = { kind: 'part'; part: PartKey } | { kind: 'tool'; tool: ToolId }
export function sitePageOf(slug: string | undefined): SitePage | null {
  const part = PARTS.find((k) => partSlug(k) === slug)
  if (part) return { kind: 'part', part }
  const tool = TOOLS.find((x) => x.id === slug)
  return tool ? { kind: 'tool', tool: tool.id } : null
}

/**
 * A row in a sidebar group: opens on its first page, and is the current row on any of its pages (the
 * Wheel of Destiny's tabs are pages of their own, switched by the page's tabs, not listed here).
 */
export type NavArea = {
  key: string
  href: string
  label: () => string
  parts: { key: string; href: string; label: () => string }[]
}

const part = (k: PartKey) => ({ key: k, href: partHref(k), label: () => PART_LABEL[k] })
const tool = (id: ToolId) => ({ key: id, href: toolHref(id), label: () => toolLabel(id) })
const one = (p: NavArea['parts'][number]): NavArea => ({ ...p, parts: [p] })
/** A row standing for several pages (the Wheel of Destiny's three tabs). */
const many = (key: string, label: () => string, parts: NavArea['parts']): NavArea => ({ key, href: parts[0]!.href, label, parts })

export type NavGroupKey = 'bestiary' | 'bosses' | 'quests' | 'collect' | 'tools' | 'trade'

/** A sidebar group: what a player does, with its categories and tools. */
export type NavGroup = { key: NavGroupKey; label: MessageKey; href: string; areas: NavArea[] }

const group = (key: NavGroupKey, label: MessageKey, areas: NavArea[]): NavGroup => ({ key, label, href: areas[0]!.href, areas })

export const NAV_GROUPS: NavGroup[] = [
  group('bestiary', 'axis.bestiary', AXIS_PARTS.bestiary.map((k) => one(part(k)))),
  group('bosses', 'nav.group.bosses', [one(part('boss')), one(tool('spawn-chances')), one(tool('creature-checker'))]),
  group('quests', 'nav.group.quests', [one(part('quests')), one(part('achievements')), one(part('titles'))]),
  group('collect', 'nav.group.collect', AXIS_PARTS.collection.map((k) => one(part(k)))),
  group('tools', 'nav.group.tools', [
    many('wheel', () => t('tools.group.wheel'), (['wheel', 'gem-atelier', 'fragment-workshop'] as const).map(tool)),
    one(tool('charms')),
    one(tool('imbuements')),
    one(tool('exercise')),
    one(tool('party')),
  ]),
  group('trade', 'nav.group.trade', [one(tool('market')), one(tool('items')), one(tool('houses'))]),
]

/** The character's pages: its overview first (the section opens on it, as the others open on their first page). */
export const CHARACTER_AREAS: NavArea[] = [
  one({ key: 'character', href: CHARACTER_PATH, label: () => t('nav.character') }),
  one({ key: 'compare', href: '/compare', label: () => t('nav.compare') }),
  one({ key: 'collections', href: '/collections', label: () => t('nav.collections') }),
  one({ key: 'feed', href: '/feed', label: () => t('nav.feed') }),
]

/** Whether a sidebar row's pages include the path (a collection's page is under Collections). */
export const areaHas = (a: NavArea, pathname: string) =>
  a.parts.some((p) => p.href === pathname || pathname.startsWith(`${p.href}/`))

/** The group a top-level page is in, and its row there. */
export function navPlace(pathname: string): { group: NavGroup; area: NavArea } | null {
  for (const g of NAV_GROUPS) for (const a of g.areas) if (areaHas(a, pathname)) return { group: g, area: a }
  return null
}

/** The categories a category page switches between in place (its score area's: the bestiary's three, say). */
export const axisOfPart = (k: PartKey): Axis => AXES.find((a) => AXIS_PARTS[a].includes(k))!

/**
 * The page a path shows, for scrolling to the top on a new one: a category's score area is one
 * page (switching between its categories stays where you are).
 */
export function pagePath(pathname: string): string {
  const page = sitePageOf(pathname.replace(/^\/|\/$/g, ''))
  return page?.kind === 'part' ? `/area/${axisOfPart(page.part)}` : pathname
}

/** Where an old link (`/character/<cat>`, `/explore/<cat>`, `/tools/<id>`) now lives; null when it isn't one. */
export function movedPath(pathname: string): string | null {
  const m = /^\/(character|explore|tools)(?:\/([^/]+))?\/?$/.exec(pathname)
  if (!m) return null
  const [, base, slug] = m
  if (base === 'character') return slug ? partHref(parsePart(slug, 'charm')) : null
  if (base === 'explore') return partHref(parsePart(slug ?? null, 'charm'))
  // Events moved to Today; the gem mod grades are the Wheel of Destiny's Fragment Workshop.
  if (slug === 'events') return '/today'
  if (slug === 'workshop') return toolHref('fragment-workshop')
  // The Tools page itself (or a tool no longer here): the Tools section's first page.
  const id = TOOLS.find((x) => x.id === slug)?.id
  return id ? toolHref(id) : NAV_GROUPS.find((g) => g.key === 'tools')!.href
}
