/**
 * TibiaData (api.tibiadata.com), the readable copy of tibia.com's public pages: where each answer
 * is and how it reads. It answers any origin, so the site, the Worker and scripts all use it the
 * same way; each passes its own `get` (headers, timeouts).
 */

export const TIBIADATA_API = 'https://api.tibiadata.com'

export const TIBIADATA_WORLDS_URL = `${TIBIADATA_API}/v5/worlds`
export const tibiadataWorldUrl = (name: string) => `${TIBIADATA_API}/v5/world/${encodeURIComponent(name)}`
export const tibiadataCharacterUrl = (name: string) => `${TIBIADATA_API}/v5/character/${encodeURIComponent(name.trim())}`
export const TIBIADATA_CREATURES_URL = `${TIBIADATA_API}/v4/creatures`
export const TIBIADATA_BOOSTABLE_BOSSES_URL = `${TIBIADATA_API}/v4/boostablebosses`

export type Fetcher = (url: string) => Promise<Response>
const defaultGet: Fetcher = (url) => fetch(url)

async function json(get: Fetcher, url: string): Promise<unknown> {
  const res = await get(url)
  if (!res.ok) throw new Error(`TibiaData HTTP ${res.status}`)
  return res.json()
}

// ---- worlds ------------------------------------------------------------------------------------

/** The game's current world names from `/worlds`, sorted; empty when it isn't that answer. */
export function parseWorldNames(body: unknown): string[] {
  const worlds = (body as { worlds?: { regular_worlds?: unknown; tournament_worlds?: unknown } } | null)?.worlds
  const list = [...(Array.isArray(worlds?.regular_worlds) ? worlds.regular_worlds : []), ...(Array.isArray(worlds?.tournament_worlds) ? worlds.tournament_worlds : [])]
  const names = list.flatMap((w) => {
    const name = (w as { name?: unknown } | null)?.name
    return typeof name === 'string' && name ? [name] : []
  })
  return [...new Set(names)].sort()
}

/** The game's current worlds. Throws when TibiaData can't be read or lists none. */
export async function fetchWorldNames(get: Fetcher = defaultGet): Promise<string[]> {
  const worlds = parseWorldNames(await json(get, TIBIADATA_WORLDS_URL))
  if (!worlds.length) throw new Error('TibiaData listed no worlds')
  return worlds
}

// ---- boosted -----------------------------------------------------------------------------------

export type Boosted = { creature: string | null; boss: string | null }

const boostedName = (body: unknown, list: string): string | null => {
  const name = ((body as Record<string, { boosted?: { name?: unknown } } | undefined> | null)?.[list])?.boosted?.name
  return typeof name === 'string' && name ? name : null
}

/** Today's boosted creature and boss; either is null when its list can't be read. */
export async function fetchBoosted(get: Fetcher = defaultGet): Promise<Boosted> {
  const [creatures, bosses] = await Promise.allSettled([json(get, TIBIADATA_CREATURES_URL), json(get, TIBIADATA_BOOSTABLE_BOSSES_URL)])
  return {
    creature: creatures.status === 'fulfilled' ? boostedName(creatures.value, 'creatures') : null,
    boss: bosses.status === 'fulfilled' ? boostedName(bosses.value, 'boostable_bosses') : null,
  }
}

// ---- characters --------------------------------------------------------------------------------

export type TibiaDataCharacter = {
  name: string
  world: string
  vocation: string
  level: number
  sex: 'male' | 'female'
  achievementPoints: number | null
  /** How many titles the character has unlocked (tibia.com shows the count, not which ones). */
  unlockedTitles: number | null
  /** The comment its owner wrote on tibia.com ('' when none): where a player proves a character is theirs (the site's Nostr verification). */
  comment: string
}

/** A character's public profile from `/character/<name>`; null when it isn't one. */
export function parseCharacter(body: unknown): TibiaDataCharacter | null {
  const c = (
    body as {
      character?: {
        character?: { name?: string; world?: string; vocation?: string; level?: number; sex?: string; achievement_points?: number; unlocked_titles?: number; comment?: string }
      }
    } | null
  )?.character?.character
  if (!c?.name) return null
  return {
    name: c.name,
    world: c.world ?? '',
    vocation: c.vocation ?? '',
    level: c.level ?? 0,
    sex: c.sex === 'female' ? 'female' : 'male',
    achievementPoints: c.achievement_points ?? null,
    unlockedTitles: typeof c.unlocked_titles === 'number' ? c.unlocked_titles : null,
    comment: typeof c.comment === 'string' ? c.comment : '',
  }
}

/** A character's public profile. Throws when TibiaData can't be read; null when the name doesn't exist. */
export async function fetchCharacter(name: string, get: Fetcher = defaultGet): Promise<TibiaDataCharacter | null> {
  const res = await get(tibiadataCharacterUrl(name))
  // v5 answers an unknown name with HTTP 404 (`information.status.error` 20001).
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`TibiaData HTTP ${res.status}`)
  return parseCharacter(await res.json())
}

// ---- who's online, guilds ----------------------------------------------------------------------

export const tibiadataGuildUrl = (name: string) => `${TIBIADATA_API}/v5/guild/${encodeURIComponent(name.trim())}`

/** A player online on a world, as `/world/<name>` lists them. */
export type OnlinePlayer = { name: string; level: number; vocation: string }

/** The players `/world/<name>` lists online; empty when it isn't that answer. */
export function parseOnlinePlayers(body: unknown): OnlinePlayer[] {
  const list = (body as { world?: { online_players?: unknown } } | null)?.world?.online_players
  if (!Array.isArray(list)) return []
  return list.flatMap((p) => {
    const { name, level, vocation } = (p ?? {}) as Record<string, unknown>
    return typeof name === 'string' && name && typeof level === 'number' ? [{ name, level, vocation: typeof vocation === 'string' ? vocation : '' }] : []
  })
}

/** Who is online on `world` now. Throws when TibiaData can't be read. */
export async function fetchOnlinePlayers(world: string, get: Fetcher = defaultGet): Promise<OnlinePlayer[]> {
  return parseOnlinePlayers(await json(get, tibiadataWorldUrl(world)))
}

/** A guild's name (as the game spells it) and its members' names; null when there's no such guild. */
export function parseGuild(body: unknown): { name: string; world: string; members: string[] } | null {
  const g = (body as { guild?: { name?: unknown; world?: unknown; members?: unknown } } | null)?.guild
  if (!g || typeof g.name !== 'string' || !g.name) return null
  const members = Array.isArray(g.members)
    ? g.members.flatMap((m) => (typeof (m as { name?: unknown })?.name === 'string' ? [(m as { name: string }).name] : []))
    : []
  return { name: g.name, world: typeof g.world === 'string' ? g.world : '', members }
}

/** A guild and its members; null when there's no such guild. Throws when TibiaData can't be read. */
export async function fetchGuild(name: string, get: Fetcher = defaultGet): Promise<{ name: string; world: string; members: string[] } | null> {
  return parseGuild(await json(get, tibiadataGuildUrl(name)))
}
