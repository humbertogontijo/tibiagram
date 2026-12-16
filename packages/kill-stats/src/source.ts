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

/** One tibiamaps day file: its world and the races killed that day and in the 7 days to it. Null when it isn't one. */
export function parseTibiamapsDay(json: unknown): { world: string; kills: DayKills; week: DayKills } | null {
  const stats = (json as { killstatistics?: { world?: unknown; entries?: unknown } } | null)?.killstatistics
  if (!stats || typeof stats.world !== 'string' || !Array.isArray(stats.entries)) return null
  const kills: DayKills = {}
  const week: DayKills = {}
  for (const e of stats.entries as { race?: unknown; last_day_killed?: unknown; last_week_killed?: unknown }[]) {
    if (typeof e?.race !== 'string') continue
    if (typeof e.last_day_killed === 'number' && e.last_day_killed > 0) kills[e.race] = e.last_day_killed
    if (typeof e.last_week_killed === 'number' && e.last_week_killed > 0) week[e.race] = e.last_week_killed
  }
  return { world: stats.world, kills, week }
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

/**
 * Whether a day file's 7 days are `before` (the 6 days before it, oldest first) and itself: its week
 * less its own kills is what those 6 days add up to. A file saved a day late (after a missing day,
 * holding that missing day's statistics) fails this against the days before its date and passes it
 * against the days before the missing one. Off by a little around a clock change, so within 1%.
 */
export function weekFits(before: readonly DayKills[], file: { kills: DayKills; week: DayKills }): boolean {
  let total = 0
  let off = 0
  for (const [race, week] of Object.entries(file.week)) {
    total += week
    off += Math.abs(week - (file.kills[race] ?? 0) - before.reduce((s, d) => s + (d[race] ?? 0), 0))
  }
  return total > 0 && off <= total / 100
}

/**
 * Two days with the same kills, creature by creature. A few hundred kinds of creature die every day,
 * so two real days never match: a day the same as the one before is that day again. tibiamaps reads
 * tibia.com through TibiaData, which answers each world from a cache, so a world asked soon after the
 * daily update can still come back with the day before's statistics, saved under the new date.
 */
export function sameKills(a: DayKills, b: DayKills): boolean {
  const ka = Object.keys(a)
  if (!ka.length || ka.length !== Object.keys(b).length) return false
  return ka.every((race) => a[race] === b[race])
}

const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
/** Day files kept by a source, so reading a run of days asks for each file once. */
const KEPT_FILES = 32

export function tibiamapsSource(get: Fetcher = (url) => fetch(url)): KillStatsSource {
  const folder = (world: string) => `${TIBIAMAPS_RAW}/${encodeURIComponent(world.toLowerCase())}`
  const files = new Map<string, Promise<DayKills | null>>()
  const file = (world: string, date: string): Promise<DayKills | null> => {
    const url = `${folder(world)}/${date}.json`
    let kept = files.get(url)
    if (!kept) {
      kept = (async () => {
        const res = await get(url)
        if (res.status === 404) return null
        if (!res.ok) throw new Error(`${world} ${date}: HTTP ${res.status}`)
        const day = parseTibiamapsDay(await res.json())
        if (!day) throw new Error(`${world} ${date}: not a kill statistics file`)
        return day.kills
      })()
      kept.catch(() => files.delete(url))
      files.set(url, kept)
      if (files.size > KEPT_FILES) files.delete(files.keys().next().value!)
    }
    return kept
  }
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
      const [kills, before] = await Promise.all([file(world, date), file(world, dayBefore(date))])
      // The day before's statistics again (see `sameKills`): this day isn't out yet.
      if (kills && before && sameKills(kills, before)) return null
      return kills
    },
  }
}
