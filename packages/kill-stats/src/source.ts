/**
 * Where kill statistics come from. Everything else reads them through {@link KillStatsSource}, so
 * moving to another source means writing another one of these.
 *
 * Days are file days: the statistics of day D count the kills of D − 1 (tibia.com publishes the
 * day's statistics after server save).
 */

/** Race (as the kill statistics write it) → creatures of it killed that day. */
export type DayKills = Record<string, number>

export interface KillStatsSource {
  /** The newest day the source has for `world` (YYYY-MM-DD), or null when it doesn't have the world. */
  latest(world: string): Promise<string | null>
  /** One day of `world`, or null when the source has no statistics for that day (yet). */
  day(world: string, date: string): Promise<DayKills | null>
}

export type Fetcher = (url: string) => Promise<Response>

/** github.com/tibiamaps/tibia-kill-stats: one file per world per day, `data/<world>/<YYYY-MM-DD>.json`. */
export const TIBIAMAPS_REPO = 'https://github.com/tibiamaps/tibia-kill-stats.git'
/** The same files over HTTP; raw.githubusercontent.com answers any origin, so the browser can read them. */
export const TIBIAMAPS_RAW = 'https://raw.githubusercontent.com/tibiamaps/tibia-kill-stats/main/data'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The moment tibia.com has a day's kill statistics out: around 03:00–03:15 Berlin time, so 03:30 to
 * be sure. tibiamaps gets them from TibiaData, which answers from a cache: a file TibiaData took
 * before this on its own date still holds the day before's statistics.
 */
export function publishedBefore(date: string): number {
  const asUtc = new Date(`${date}T03:30:00Z`)
  const zone = (timeZone: string) => Date.parse(`${asUtc.toLocaleString('sv-SE', { timeZone }).replace(' ', 'T')}Z`)
  return asUtc.getTime() - (zone('Europe/Berlin') - zone('UTC'))
}

/**
 * One tibiamaps day file: its world, the races killed that day and in the 7 days to it, and when
 * TibiaData took it from tibia.com (`taken`, ms; null if the file doesn't say). Null when it isn't one.
 */
export function parseTibiamapsDay(json: unknown): { world: string; kills: DayKills; week: DayKills; taken: number | null } | null {
  const file = json as { killstatistics?: { world?: unknown; entries?: unknown }; information?: { timestamp?: unknown } } | null
  const stats = file?.killstatistics
  if (!stats || typeof stats.world !== 'string' || !Array.isArray(stats.entries)) return null
  const stamp = file?.information?.timestamp
  const taken = typeof stamp === 'string' && !Number.isNaN(Date.parse(stamp)) ? Date.parse(stamp) : null
  const kills: DayKills = {}
  const week: DayKills = {}
  for (const e of stats.entries as { race?: unknown; last_day_killed?: unknown; last_week_killed?: unknown }[]) {
    if (typeof e?.race !== 'string') continue
    if (typeof e.last_day_killed === 'number' && e.last_day_killed > 0) kills[e.race] = e.last_day_killed
    if (typeof e.last_week_killed === 'number' && e.last_week_killed > 0) week[e.race] = e.last_week_killed
  }
  return { world: stats.world, kills, week, taken }
}

/**
 * A day missing (or a copy of the day before) rebuilt from the next one: its 7 days are the day
 * missing, the 5 before it and itself, so a race's kills on the missing day are the next day's week
 * less those 6 days. `before`: the 5 days before, oldest first. Exact for 99.8% of a year's boss
 * kills; off around a clock change (a day an hour short or long), so a count below zero is dropped.
 */
export function dayFromNextWeek(before: readonly DayKills[], next: { kills: DayKills; week: DayKills }): DayKills {
  const out: DayKills = {}
  for (const [race, week] of Object.entries(next.week)) {
    const n = week - (next.kills[race] ?? 0) - before.reduce((s, d) => s + (d[race] ?? 0), 0)
    if (n > 0) out[race] = n
  }
  return out
}

/** Two days with the same kills, creature by creature (a few hundred creatures die every day, so two real days never match). */
export function sameKills(a: DayKills, b: DayKills): boolean {
  const ka = Object.keys(a)
  if (!ka.length || ka.length !== Object.keys(b).length) return false
  return ka.every((race) => a[race] === b[race])
}

export function tibiamapsSource(get: Fetcher = (url) => fetch(url)): KillStatsSource {
  const folder = (world: string) => `${TIBIAMAPS_RAW}/${encodeURIComponent(world.toLowerCase())}`
  return {
    async latest(world) {
      const res = await get(`${folder(world)}/latest.json`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`${world} latest.json: HTTP ${res.status}`)
      const date = (await res.text()).trim().replace(/\.json$/, '')
      if (!DATE.test(date)) throw new Error(`${world} latest.json: ${date}`)
      return date
    },
    async day(world, date) {
      const res = await get(`${folder(world)}/${date}.json`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`${world} ${date}: HTTP ${res.status}`)
      const day = parseTibiamapsDay(await res.json())
      if (!day) throw new Error(`${world} ${date}: not a kill statistics file`)
      // Taken before the day's statistics were out: the day before's, so not this day yet.
      if (day.taken != null && day.taken < publishedBefore(date)) return null
      return day.kills
    },
  }
}
