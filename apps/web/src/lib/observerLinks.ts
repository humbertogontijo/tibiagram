/**
 * Ties what Observer reports (a raid, a mini world change, an event) to catalog entries, so a
 * character page can say "this is your chance at X". Two ways in:
 *
 * - the notification mentions an entry by name ("Ferumbras", "Dragon Lord", an achievement), or
 * - the thing itself (an event or mini world change title, e.g. "Bewitched") shows up in an
 *   entry's own text: an achievement's description or how-to, or the places a monster lives.
 *
 * Mini world changes don't go through either: they offer exactly what their hand-written list
 * (`catalog.mwc`, from TibiaWiki) says, and nothing when it isn't one we know. Guessing from names
 * offered unrelated things (the Nightmare outfit for "Nightmare River", desert monsters for "Nomads").
 */
import type { WorldActivity } from '@tibiagram/tibia-observer'
import { METRICS, type AnyEntry, type Catalog, type Metric } from '../data/catalog'
import type { MiniWorldChangeEntry, RaidEntry } from '@tibiagram/shared/siteData'
import { hasComplete, type Character } from '../data/characters'
import { eventRuns } from './eventCalendar'

export type RelatedEntry = { metric: Metric; key: string; name: string }
/** What an activity offers, and whether the character already has it (always false without one). */
export type Offer = RelatedEntry & {
  owned: boolean
  /** Half there: an outfit the character has without all its addons. */
  partial?: 'addons'
}

/** Names shorter than this are too common to count as a mention ("Rat", "Orc"). */
const MIN_NAME = 4
const MIN_TOPIC = 5
/** Most interesting first. */
const ORDER: Metric[] = ['bosstiary', 'achievement', 'outfit', 'mount', 'quest', 'bestiary']

const norm = (s: string) =>
  ` ${s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `

type Indexed = { metric: Metric; key: string; name: string; needle: string; about: string }

const cache = new WeakMap<Catalog, Indexed[]>()

function aboutText(metric: Metric, e: AnyEntry): string {
  const parts: (string | undefined)[] = []
  if (metric === 'achievement' && 'spoiler' in e) parts.push(e.description, e.spoiler)
  if ((metric === 'bestiary' || metric === 'bosstiary') && 'loc' in e) parts.push(...(e.loc ?? []))
  return norm(parts.filter(Boolean).join(' '))
}

function index(catalog: Catalog): Indexed[] {
  let list = cache.get(catalog)
  if (list) return list
  list = []
  for (const metric of METRICS) {
    for (const e of catalog[metric] as AnyEntry[]) {
      const needle = norm(e.name)
      list.push({ metric, key: e.key, name: e.name, needle: needle.trim().length >= MIN_NAME ? needle : '', about: aboutText(metric, e) })
    }
  }
  cache.set(catalog, list)
  return list
}

/**
 * The catalog's mini world change a notification is about. Observer may name it, a variant of it
 * ("Nightmare River") or its area ("Hunter Camp"), or carry the town crier's message.
 */
export function miniWorldChange(catalog: Catalog, item: Pick<WorldActivity, 'text' | 'topic'>): MiniWorldChangeEntry | null {
  const list = catalog.mwc ?? []
  const title = item.topic ? norm(item.topic).trim() : ''
  const names = (m: MiniWorldChangeEntry) => [m.name, ...(m.aliases ?? [])].map((n) => norm(n).trim())
  if (title) {
    const exact = list.find((m) => names(m).includes(title))
    if (exact) return exact
    const near = list.find((m) => names(m).some((n) => n.length >= 5 && (title.includes(n) || n.includes(title))))
    if (near) return near
  }
  const text = norm(item.text)
  return list.find((m) => (m.messages ?? []).some((msg) => text.includes(norm(msg).slice(0, 48)))) ?? null
}

/** Everything `item` is a chance at, missing first (then most interesting first), with ownership. */
export function activityOffers(
  catalog: Catalog,
  item: Pick<WorldActivity, 'text' | 'topic' | 'kind'> & Partial<Pick<WorldActivity, 'area' | 'subarea' | 'message'>>,
  character?: Character,
): Offer[] {
  const out = new Map<string, Offer>()
  const add = (metric: Metric, key: string, name: string) => {
    const id = `${metric}:${key}`
    if (!out.has(id)) out.set(id, { metric, key, name, owned: character ? hasComplete(character, metric, key) : false })
  }
  if (item.kind === 'miniWorldChange') {
    // Its list, and only that; one we don't know offers nothing rather than a guess.
    const m = miniWorldChange(catalog, item)
    for (const metric of METRICS)
      for (const key of m?.[metric] ?? []) {
        const e = (catalog.index[metric] as Map<string, AnyEntry>).get(key)
        if (e) add(metric, key, e.name)
      }
  } else {
    // A raid's text is only its area, so a name it mentions ("Vampire Crypts") is a guess: used
    // only when nothing is known to raid there.
    const raid = item.kind === 'raid' ? raidCandidates(catalog, item) : []
    for (const x of raid.length ? raid : matches(catalog, item)) add(x.metric, x.key, x.name)
  }
  return [...out.values()].sort(
    (a, b) => Number(a.owned) - Number(b.owned) || ORDER.indexOf(a.metric) - ORDER.indexOf(b.metric) || a.name.localeCompare(b.name),
  )
}

type Placed = { key: string; name: string; class?: string | null; loc?: string[]; raid?: string[] }

/** How much of a broadcast has to match: Observer's and the wiki's copies differ in punctuation at most. */
const MESSAGE_PREFIX = 40

/**
 * The raid a started one is, by its number (Observer's `raidTypeId`), else, for a number we don't
 * know, from its first broadcast (`startMessage`), matched against TibiaWiki's raid messages; one in
 * the raid's own area wins a tie. Null before it starts, even where
 * the wiki lists one raid for its place: the wiki may be behind a game update.
 */
export function raidOf(catalog: Catalog, raid: { raidTypeId?: number; message?: string; area?: string }): RaidEntry | null {
  const numbered = raid.raidTypeId ? (catalog.raid ?? []).find((r) => r.typeIds?.includes(raid.raidTypeId!)) : undefined
  if (numbered) return numbered
  if (!raid.message) return null
  const msg = norm(raid.message).trim().slice(0, MESSAGE_PREFIX)
  if (msg.length < 12) return null
  const found = (catalog.raid ?? []).filter((r) => (r.messages ?? []).some((m) => norm(m).trim().slice(0, MESSAGE_PREFIX) === msg))
  const area = norm(raid.area ?? '').trim()
  return found.find((r) => norm(r.area).trim() === area) ?? found[0] ?? null
}

/**
 * The TibiaWiki raid an observed raid is, for linking it to the spawn chances: by its broadcast once
 * it started (`raidOf`), else the one raid the wiki lists in its subarea, when there is only one.
 */
export function linkedRaid(catalog: Catalog, raid: { raidTypeId?: number; message?: string; area?: string; subarea?: string }, nowMs = Date.now()): RaidEntry | null {
  const known = raidOf(catalog, raid)
  if (known || raid.message) return known
  const sub = norm(raid.subarea ?? '').trim()
  if (!sub) return null
  const area = norm(raid.area ?? '').trim()
  const there = (catalog.raid ?? []).filter(
    (r) => norm(r.subarea ?? '').trim() === sub && (!area || norm(r.area).trim() === area) && raidInSeason(catalog, r, nowMs),
  )
  return there.length === 1 ? there[0]! : null
}

/** A raid seen today on a world, as the spawn chances link to it. */
export type SeenRaid = { raid: RaidEntry; item: WorldActivity; spawned: boolean; at: string | null }

/**
 * Today's raids Observer saw on a world, by the creatures each brings. `spawned`: the raid has
 * started (or is over); otherwise it is announced and still to come.
 */
export function seenRaids(catalog: Catalog, activity: readonly WorldActivity[], nowMs = Date.now()): Map<string, SeenRaid> {
  const out = new Map<string, SeenRaid>()
  for (const item of activity) {
    if (item.kind !== 'raid') continue
    const raid = linkedRaid(catalog, item, nowMs)
    if (!raid) continue
    const spawned = item.stage === 'started' || item.stage === 'over' || (!item.startsAt && !!item.start)
    for (const key of [...(raid.bosstiary ?? []), ...(raid.bestiary ?? [])]) {
      const had = out.get(key)
      const at = item.start && Number.isFinite(Date.parse(item.start)) ? item.start : null
      if (!had || (spawned && !had.spawned)) out.set(key, { raid, item, spawned, at })
    }
  }
  return out
}

/** How a raid reads in a list: the TibiaWiki raid once known, else where it is. */
export function raidLabel(catalog: Catalog, item: Pick<WorldActivity, 'title' | 'detail'> & Partial<Pick<WorldActivity, 'area' | 'raidTypeId' | 'message'>>): string {
  return raidOf(catalog, item)?.name || item.detail || item.title
}

/**
 * Whether a raid can happen at `nowMs`: always, unless it belongs to an event; then only on its own
 * dates (`event.windows`), else while that event is on, and never for one the catalog doesn't list (a past anniversary).
 */
export function raidInSeason(catalog: Catalog, raid: Pick<RaidEntry, 'event'>, nowMs: number): boolean {
  if (!raid.event) return true
  const windows = raid.event.windows ?? catalog.event.find((e) => e.key === raid.event!.key)?.windows
  return !!windows && eventRuns({ windows }, nowMs).run != null
}

/**
 * The TibiaWiki raids a raid not yet known could be: the announced ones in its subarea or, until
 * that's revealed, its area, leaving out seasonal ones outside their event. Empty once it started and
 * its broadcast names it (see {@link raidOf}) or where the wiki lists none.
 */
export function possibleRaids(catalog: Catalog, raid: { area?: string; subarea?: string; raidTypeId?: number; message?: string }, nowMs = Date.now()): RaidEntry[] {
  if (raidOf(catalog, raid)) return []
  const announced = (catalog.raid ?? []).filter((r) => r.messages?.length && raidInSeason(catalog, r, nowMs))
  const same = (a: string | undefined, b: string | undefined) => !!a && !!b && norm(a).trim() === norm(b).trim()
  return raid.subarea ? announced.filter((r) => same(r.subarea, raid.subarea)) : announced.filter((r) => same(r.area, raid.area))
}

/** Where a raid whose subarea isn't revealed could be: the subareas its possible raids are known in, by name. */
export function possibleSubareas(raids: readonly Pick<RaidEntry, 'subarea'>[]): string[] {
  return [...new Set(raids.flatMap((r) => r.subarea ?? []))].sort((a, b) => a.localeCompare(b))
}

function raidEntries(catalog: Catalog, raids: RaidEntry[]): RelatedEntry[] {
  const out: RelatedEntry[] = []
  for (const r of raids)
    for (const metric of ['bosstiary', 'bestiary'] as const)
      for (const key of r[metric] ?? []) {
        const e = (catalog.index[metric] as Map<string, AnyEntry>).get(key)
        if (e && !out.some((o) => o.metric === metric && o.key === key)) out.push({ metric, key, name: e.name })
      }
  return out
}

/**
 * Monsters a raid may bring. Once it started, exactly what that raid brings (see {@link raidOf}).
 * Before, every announced TibiaWiki raid in its subarea (or, until that's revealed, its area); and
 * where the wiki lists none there, the monsters whose wiki location says they raid there and the
 * Nemesis bosses (rare raid and random spawns) that live there.
 */
function raidCandidates(catalog: Catalog, raid: { area?: string; subarea?: string; raidTypeId?: number; message?: string }): RelatedEntry[] {
  const known = raidOf(catalog, raid)
  if (known) return raidEntries(catalog, [known])
  const wiki = possibleRaids(catalog, raid)
  if (wiki.length) return raidEntries(catalog, wiki)
  const at = (place: string | undefined) => {
    const p = place ? norm(place).trim() : ''
    if (!p) return []
    const out: RelatedEntry[] = []
    for (const metric of ['bosstiary', 'bestiary'] as const)
      for (const e of catalog[metric] as Placed[]) {
        const places = [...(e.raid ?? []), ...(metric === 'bosstiary' && e.class === 'Nemesis' ? (e.loc ?? []) : [])]
        if (places.some((x) => norm(x).trim() === p)) out.push({ metric, key: e.key, name: e.name })
      }
    return out
  }
  const sub = at(raid.subarea)
  return sub.length ? sub : at(raid.area)
}

function matches(catalog: Catalog, item: Pick<WorldActivity, 'text' | 'topic'>): Indexed[] {
  const text = norm(item.text)
  const topic = item.topic && item.topic.trim().length >= MIN_TOPIC ? norm(item.topic) : null
  return index(catalog).filter((x) => (x.needle && text.includes(x.needle)) || (topic != null && x.about.includes(topic)))
}

/** Entries related to `item`, most interesting first; with a character, only the ones it's missing. */
export function relatedEntries(catalog: Catalog, item: Pick<WorldActivity, 'text' | 'topic'>, character?: Character, max = 6): RelatedEntry[] {
  const found = matches(catalog, item)
  // The topic itself is often an entry too (the "Bewitched" quest line); it's still related.
  const seen = new Set<string>()
  return found
    .filter((x) => !character || !hasComplete(character, x.metric, x.key))
    .filter((x) => {
      const id = `${x.metric}:${x.key}`
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
    .sort((a, b) => ORDER.indexOf(a.metric) - ORDER.indexOf(b.metric) || a.name.localeCompare(b.name))
    .slice(0, max)
    .map(({ metric, key, name }) => ({ metric, key, name }))
}

/**
 * A raid's broadcasts in order, from TibiaWiki: each with when it comes, in seconds after the first
 * (null where the wiki gives no time; the wiki's timing can be off by minutes).
 */
export function raidBroadcasts(raid: Pick<RaidEntry, 'messages' | 'messageAt'>): { text: string; at: number | null }[] {
  return (raid.messages ?? []).map((text, i) => ({ text, at: raid.messageAt?.[i] ?? null }))
}
