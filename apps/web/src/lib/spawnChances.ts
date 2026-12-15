/**
 * The chance a world-spawning boss spawns today on a world, from how it spawns (`spawn-chances.json`:
 * its spawn interval, in days or months, and how often each world kills a spawn) and what the kill
 * statistics showed on the world since its last kill (`@tibiagram/kill-stats`' spawn model).
 *
 * No kill since the usual interval means a spawn nobody killed, more likely on a world that often
 * leaves it: the chance moves on to the next interval rather than sitting "overdue". Where the count
 * starts: the last kill; on a new world with none, the world's start (its first spawn comes any day
 * up to the end of the usual interval); on another world with none, the start of the statistics.
 *
 * Days: the kill statistics file of day D counts the kills of the day before, so a boss in file D
 * was killed on D − 1. The site bakes in the last kills as of its build; the browser reads the days
 * since (`@tibiagram/kill-stats`), used when it has every day since the build.
 */
import type { SpawnChancesFile, SpawnRespawn } from '@tibiagram/shared/siteData'
import { equilibrium, spawnOutlook, uniformTo, type RecentKills } from '@tibiagram/kill-stats'

const DAY = 86_400_000
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY)
const dateOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)

/** Days ahead each boss is worked out for: today and the six after. */
export const AHEAD = 7

export type SpawnChance = {
  key: string
  respawn: SpawnRespawn
  /** The server day of the last kill (null: none recorded). */
  lastKill: string | null
  /** With no kill recorded on a new world: the server day it started, counted from instead. */
  opened: string | null
  /** Days from the last kill (or the world's start) to today (null when neither is known). */
  daysSince: number | null
  /** The share of its spawns killed on this world. */
  kill: number
  /** Chance it spawns today. */
  chance: number
  /** Today and the days after (`AHEAD`): the chance it spawns that day, and that it has by then. */
  days: { chance: number; within: number }[]
  /**
   * `window`: due (today's chance is high for it); `first`: a new world waiting for its first spawn,
   * within its first interval; `unknown`: never killed on this world in the statistics; `early`: not
   * expected today.
   */
  phase: 'early' | 'window' | 'first' | 'unknown'
}

/** Server-day helpers for a boss's steps: days, or its day of each month. */
function clock(r: SpawnRespawn) {
  if (r.unit === 'day') return { steps: (from: number, to: number) => Math.max(0, to - from), isStep: () => true }
  const dom = r.dom ?? 1
  const anchorOf = (n: number) => {
    const d = new Date(n * DAY)
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
    return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), Math.min(dom, last)) / DAY)
  }
  const monthIndex = (n: number) => {
    const d = new Date(n * DAY)
    return d.getUTCFullYear() * 12 + d.getUTCMonth()
  }
  // Its days in (from, to]: whole months between, adjusted for where each end falls in its month.
  const upTo = (n: number) => monthIndex(n) - (n < anchorOf(n) ? 1 : 0)
  return { steps: (from: number, to: number) => Math.max(0, upTo(to) - upTo(from)), isStep: (n: number) => n === anchorOf(n) }
}

/** A month-unit kill a day off its day of the month (killed over server save) counts on its day. */
function snap(r: SpawnRespawn, day: number): number {
  if (r.unit !== 'month') return day
  const c = clock(r)
  for (const o of [0, -1, 1]) if (c.isStep(day + o)) return day + o
  return day
}

/** Due: today's chance at least half of an even day in its usual interval. */
const dueBar = (r: SpawnRespawn) => 0.5 / (r.window[2] - r.window[0] + 1)

/**
 * One boss on one world. `at`: the file day of its last kill; `opened`: a new world's first file day;
 * `start`: the statistics' first file day; `upTo`: the last file day known; `today`: the server day.
 */
function chanceFor(
  key: string,
  r: SpawnRespawn,
  kill: number,
  at: number | undefined,
  opened: number | undefined,
  start: number,
  upTo: number,
  today: number,
): SpawnChance {
  const c = clock(r)
  // Server days: the origin, the last one the statistics cover, and the first one still to come
  // (early in the server day the statistics may already cover today: then it's tomorrow's chance).
  const from = at != null ? snap(r, at - 1) : (opened ?? start) - 2
  const seen = upTo - 1
  const first = Math.max(today, seen + 1)
  const wait = at != null ? r.interval : opened != null ? uniformTo(r.window[2]) : equilibrium(r.interval)
  const known = c.steps(from, seen)
  const out = spawnOutlook(r, kill, wait, known, Math.max(1, c.steps(from, first + AHEAD - 1) - known))
  const days = Array.from({ length: AHEAD }, (_, i) => {
    const s = c.steps(from, first + i) - known
    return {
      chance: s >= 1 && c.isStep(first + i) ? (out.chance[s - 1] ?? 0) : 0,
      within: s >= 1 ? (out.within[s - 1] ?? 0) : 0,
    }
  })
  const chance = days[0]!.chance
  // Waiting for a new world's first spawn while still inside its first interval; past it, a spawn
  // nobody killed is likelier.
  const firstWait = at == null && opened != null && c.steps(from, first) <= r.window[2]
  return {
    key,
    respawn: r,
    lastKill: at != null ? dateOf(at - 1) : null,
    opened: at == null && opened != null ? dateOf(opened - 1) : null,
    daysSince: at != null || opened != null ? first - from : null,
    kill,
    chance,
    days,
    phase: chance >= dueBar(r) ? 'window' : firstWait ? 'first' : at == null && opened == null ? 'unknown' : 'early',
  }
}

/**
 * Every world-spawning monster on `world` for the server day `today` (`YYYY-MM-DD`). `keyOf` turns a
 * kill-statistics race name (as `recent` has them) into a catalog key.
 */
export function worldChances(
  file: SpawnChancesFile,
  world: string,
  today: string,
  recent: RecentKills | null,
  keyOf: (name: string) => string | undefined,
): { chances: SpawnChance[]; asOf: string } {
  const built = file.lastKill[world] ?? {}
  // File day of the last kill, per key; `upTo`: the last file day known.
  const last = new Map<string, number>()
  for (const [key, ago] of Object.entries(built)) last.set(key, dayNo(file.asOf) - ago)
  let upTo = dayNo(file.asOf)
  if (recent?.date && recent.from && dayNo(recent.from) <= upTo + 1 && dayNo(recent.date) > upTo) {
    upTo = dayNo(recent.date)
    for (const [name, date] of Object.entries(recent.kills)) {
      const key = keyOf(name)
      const before = key ? last.get(key) : undefined
      // A kill the day after the last one is the same spawn, killed over server save.
      if (key && file.monsters[key] && (before == null || dayNo(date) > before + 1)) last.set(key, dayNo(date))
    }
  }
  const opened = file.opened?.[world]
  const chances = Object.entries(file.monsters).map(([key, r]) =>
    chanceFor(
      key,
      r,
      file.killRate?.[world]?.[key] ?? r.kill,
      last.get(key),
      opened == null ? undefined : dayNo(file.asOf) - opened,
      dayNo(file.asOf) - (file.start ?? 0),
      upTo,
      dayNo(today),
    ),
  )
  return { chances, asOf: dateOf(upTo - 1) }
}

/** One boss on each of `worlds` (the current ones), from the build's kills alone (the days since are read for one world only). */
export function acrossWorlds(file: SpawnChancesFile, key: string, today: string, worlds: readonly string[]): { world: string; chance: SpawnChance }[] {
  const r = file.monsters[key]
  if (!r) return []
  const upTo = dayNo(file.asOf)
  return worlds.map((world) => {
    const ago = file.lastKill[world]?.[key]
    const opened = file.opened?.[world]
    return {
      world,
      chance: chanceFor(
        key,
        r,
        file.killRate?.[world]?.[key] ?? r.kill,
        ago == null ? undefined : upTo - ago,
        opened == null ? undefined : upTo - opened,
        upTo - (file.start ?? 0),
        upTo,
        dayNo(today),
      ),
    }
  })
}

/** The days ahead, from today (`day` 0): the chance it spawns that day, and that it has by the end of it. */
export function forecast(c: SpawnChance, days: number): { day: number; chance: number; within: number }[] {
  return c.days.slice(0, days).map((d, day) => ({ day, ...d }))
}

/** How many a short list shows (Today, its message): the most likely ones. */
export const DUE_SHOWN = 10

/** Only the world bosses among `chances` (`spawn-chances.json`'s `worldBosses`: the ones that take a team). */
export function worldBossesOf(chances: readonly SpawnChance[], worldBosses: readonly string[]): SpawnChance[] {
  const keep = new Set(worldBosses)
  return chances.filter((c) => keep.has(c.key))
}

/** What's due today, the likeliest first, `shown` of them, with how many there are in all. */
export function dueToday(chances: readonly SpawnChance[], shown = DUE_SHOWN): { due: SpawnChance[]; dueTotal: number } {
  const due = chances.filter((c) => c.phase === 'window').sort((a, b) => b.chance - a.chance)
  return { due: due.slice(0, shown), dueTotal: due.length }
}

/** A raid whose boss the spawn model covers, with the chance it comes today: its likeliest boss's. */
export type RaidChance = { raid: { key: string; name: string }; boss: string; chance: number }

/**
 * The raids the spawn model can say something about (those bringing a boss or rare creature it
 * tracks: Ferumbras, Orshabaal, Zulazza…), likeliest first; raids with no chance today left out.
 */
export function raidChances(
  raids: readonly { key: string; name: string; bestiary?: string[]; bosstiary?: string[] }[],
  chances: readonly Pick<SpawnChance, 'key' | 'chance'>[],
): RaidChance[] {
  const byKey = new Map(chances.map((c) => [c.key, c.chance]))
  const out: RaidChance[] = []
  for (const raid of raids) {
    let best: { boss: string; chance: number } | null = null
    for (const k of [...(raid.bosstiary ?? []), ...(raid.bestiary ?? [])]) {
      const c = byKey.get(k)
      if (c != null && c > 0 && (!best || c > best.chance)) best = { boss: k, chance: c }
    }
    if (best) out.push({ raid: { key: raid.key, name: raid.name }, ...best })
  }
  return out.sort((a, b) => b.chance - a.chance || a.raid.name.localeCompare(b.raid.name))
}
