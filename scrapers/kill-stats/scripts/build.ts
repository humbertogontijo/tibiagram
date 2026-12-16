/**
 * `data/kill-stats/bosses.json`: how each world-spawning creature spawns (its spawn interval, in days or
 * months, and how often each world kills a spawn: `@tibiagram/kill-stats`' spawn model), and the day each
 * world last killed it, from every day in github.com/tibiamaps/tibia-kill-stats (see `src/stats.ts`): about a year since it
 * started over on 2025-12-06, more as it grows (the days before are in an archive repository we don't read). Any creature the statistics count,
 * bosstiary or not (a rare bestiary creature such as Midnight Panther is a world spawn too); the site matches them to the wiki.
 *
 * The repository adds one file per world per day (~8 GB a year unpacked), so it is kept as a bare,
 * shallow clone in `.cache/` (git-ignored, ~450 MB) and read with `git cat-file` without checking
 * anything out. Later runs only fetch the new days.
 *
 *   bun run --cwd scrapers/kill-stats build
 */
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dayFromNextWeek, fitSpawns, intervalCap, parseTibiamapsDay, sameKills, segmentsOf, TIBIAMAPS_REPO as REPO, weekFits, windowOf, type SpawnModel, type StepSeen } from '@tibiagram/kill-stats'
import { daysBetween, gapsOf, isWorldSpawn } from '../src/stats'

const CACHE = process.env.KILL_STATS_REPO ?? join(import.meta.dir, '..', '.cache', 'tibia-kill-stats.git')
const OUT = join(import.meta.dir, '..', '..', '..', 'data', 'kill-stats', 'bosses.json')

export type BossesFile = {
  source: string
  /** First and last day read. */
  from: string
  to: string
  /** By boss name as the kill statistics write it. */
  bosses: Record<string, SpawnModel>
  /** World → boss name → last day it was killed there (bosses not killed in the days read are absent; a spawn killed on two days in a row counts from the first). */
  lastKill: Record<string, Record<string, string>>
  /** World → boss name → the share of its spawns killed there. */
  killRate: Record<string, Record<string, number>>
  /** The first day most worlds have: when the statistics started. */
  start: string
  /**
   * World → its first day in the statistics, for the worlds that started after the statistics did
   * (new worlds; the statistics' start is the first day most worlds have, since a stray earlier day can exist):
   * a boss not killed there since has yet to make its first spawn, which comes any time in its first
   * respawn window rather than a window after a kill.
   */
  opened: Record<string, string>
}

function git(...args: string[]): string {
  const r = Bun.spawnSync(['git', `--git-dir=${CACHE}`, ...args], { stderr: 'inherit' })
  if (r.exitCode !== 0) throw new Error(`git ${args.join(' ')} failed`)
  return r.stdout.toString()
}

if (!existsSync(CACHE)) {
  console.log(`cloning ${REPO} (shallow, ~450 MB) into ${CACHE}`)
  const r = Bun.spawnSync(['git', 'clone', '--bare', '--depth', '1', '--single-branch', REPO, CACHE], { stdout: 'inherit', stderr: 'inherit' })
  if (r.exitCode !== 0) throw new Error('clone failed')
} else {
  git('fetch', '--depth', '1', 'origin', '+refs/heads/main:refs/heads/main')
}
const sha = git('rev-parse', 'HEAD').trim()

// data/<world>/<YYYY-MM-DD>.json, every day.
const all = git('ls-tree', '-r', '--name-only', 'HEAD', 'data')
  .trim()
  .split('\n')
  .filter((f) => /^data\/[^_/][^/]*\/\d{4}-\d{2}-\d{2}\.json$/.test(f))
let to = all.map((f) => f.slice(-15, -5)).reduce((a, b) => (a > b ? a : b))
const files = all
const from = files.map((f) => f.slice(-15, -5)).reduce((a, b) => (a < b ? a : b))

// world → date → race → kills (only the days and races with kills); world → days with a file.
const kills = new Map<string, Map<string, Map<string, number>>>()
const days = new Map<string, string[]>()
/*
 * A file can hold the day before's statistics (TibiaData's cache, see `sameKills`). With the day
 * before read, it has the same kills as the last file kept and is left out (`copies`). With the day before missing, its
 * week shows it: its 7 days end the day before (`weekFits`), so it goes there (`moved`). A single
 * day still missing between two read ones is rebuilt from the next day's week (`dayFromNextWeek`).
 */
const moved: string[] = []
const copies: string[] = []
const rebuilt: string[] = []
// Per world, the kills of its last day kept.
const lastKills = new Map<string, Record<string, number>>()
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

const proc = Bun.spawn(['git', `--git-dir=${CACHE}`, 'cat-file', '--batch'], { stdin: 'pipe', stdout: 'pipe' })
for (const f of files) proc.stdin.write(`HEAD:${f}\n`)
proc.stdin.end()
const reader = proc.stdout.getReader()
let buf = new Uint8Array(0)
const fill = async (n: number) => {
  while (buf.length < n) {
    const { value, done } = await reader.read()
    if (done) throw new Error('git cat-file ended early')
    const next = new Uint8Array(buf.length + value.length)
    next.set(buf)
    next.set(value, buf.length)
    buf = next
  }
}
const text = new TextDecoder()
for (const f of files) {
  let nl: number
  while ((nl = buf.indexOf(10)) < 0) await fill(buf.length + 1)
  const size = Number(text.decode(buf.subarray(0, nl)).split(' ')[2])
  await fill(nl + 1 + size + 1)
  const body = text.decode(buf.subarray(nl + 1, nl + 1 + size))
  buf = buf.slice(nl + 2 + size)
  let parsed: ReturnType<typeof parseTibiamapsDay>
  try {
    parsed = parseTibiamapsDay(JSON.parse(body))
  } catch {
    continue
  }
  if (!parsed) continue
  const world = parsed.world
  const have = days.get(world) ?? []
  const last = have.at(-1)
  let date = f.slice(-15, -5)
  const real = shift(date, -1)
  // (The last file kept, not only the day before: a world can come back with the same old day twice.)
  if (sameKills(lastKills.get(world) ?? {}, parsed.kills)) {
    copies.push(`${world} ${date}`)
    continue
  }
  const sixBefore = [7, 6, 5, 4, 3, 2].map((n) => shift(date, -n))
  const late =
    last === shift(date, -2) &&
    sixBefore.every((d) => have.includes(d)) &&
    weekFits(sixBefore.map((d) => Object.fromEntries(kills.get(world)?.get(d) ?? [])), parsed)
  if (late) {
    moved.push(`${world} ${date}`)
    date = real
  }
  lastKills.set(world, parsed.kills)
  let byDate = kills.get(world)
  if (!byDate) kills.set(world, (byDate = new Map()))
  // The day before this one missing, and the 5 before it read: rebuild it.
  const gap = shift(date, -1)
  const five = [6, 5, 4, 3, 2].map((n) => shift(date, -n))
  if (last === shift(date, -2) && five.every((d) => have.includes(d))) {
    const day = dayFromNextWeek(
      five.map((d) => Object.fromEntries(byDate.get(d) ?? [])),
      parsed,
    )
    have.push(gap)
    if (Object.keys(day).length) byDate.set(gap, new Map(Object.entries(day)))
    rebuilt.push(`${world} ${gap}`)
  }
  days.set(world, [...have, date])
  const races = Object.entries(parsed.kills)
  if (races.length) byDate.set(date, new Map(races))
}
await proc.exited

// A copy with nothing kept after it on its world: that day isn't out there yet. Stop the build the day
// before, so the site reads it again once it is (`catchUp`).
const waiting = (date: string) => copies.filter((c) => c.endsWith(date) && !days.get(c.slice(0, -11))?.some((d) => d >= date))
while (waiting(to).length) {
  const drop = to
  const count = waiting(drop).length
  for (const list of days.values()) if (list.at(-1) === drop) list.pop()
  for (const byDate of kills.values()) byDate.delete(drop)
  to = [...days.values()].flatMap((l) => l.slice(-1)).reduce((a, b) => (a > b ? a : b))
  console.log(`${drop}: ${count} worlds still had the day before's statistics; the build stops at ${to}`)
}
if (moved.length) console.log(`files holding the day before's statistics, moved there: ${moved.join(', ')}`)
if (rebuilt.length) console.log(`days rebuilt from the next day's week: ${rebuilt.length} (${[...new Set(rebuilt.map((r) => r.slice(-10)))].join(', ')})`)
if (copies.length) console.log(`copies of the day before left out: ${copies.filter((c) => c.slice(-10) <= to).join(', ') || 'none'}`)

// Gaps and kills per kill day, per boss over all worlds (the world-spawn check).
const gaps = new Map<string, number[]>()
const perDay = new Map<string, { kills: number; days: number }>()
const killDays = new Map<string, Map<string, string[]>>() // race → world → kill days
for (const [world, byDate] of kills) {
  const dates = [...(days.get(world) ?? [])].sort()
  const mine = new Map<string, string[]>()
  for (const date of dates) {
    for (const [race, n] of byDate.get(date) ?? []) {
      mine.set(race, [...(mine.get(race) ?? []), date])
      const p = perDay.get(race) ?? { kills: 0, days: 0 }
      p.kills += n
      p.days++
      perDay.set(race, p)
    }
  }
  for (const [race, list] of mine) {
    gaps.set(race, [...(gaps.get(race) ?? []), ...gapsOf(dates, list)])
    let w = killDays.get(race)
    if (!w) killDays.set(race, (w = new Map()))
    w.set(world, list)
  }
}

/**
 * World spawns the kills-per-day check would drop: Feroxa comes with each full moon on every world,
 * but the statistics count about two kills on each day she dies.
 */
const ALSO_WORLD_SPAWNS = new Set(['Feroxa'])

// When the statistics started (the first day most worlds have) and the worlds that came later.
const firstDay = new Map([...days].map(([world, list]) => [world, list.reduce((a, b) => (a < b ? a : b))]))
const starts = [...firstDay.values()].sort()
const start = starts[Math.floor(starts.length / 2)]!
const opened: BossesFile['opened'] = {}
for (const [world, first] of [...firstDay].sort(([a], [b]) => a.localeCompare(b))) if (first > start) opened[world] = first

const DAY = 86_400_000
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY)
const dateOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
/** The server day a file's kills were on (a file holds the day before's). */
const serverDay = (file: string) => dateOf(dayNo(file) - 1)

/** A spawn killed on two days in a row (around server save) counts once, from its first day. */
const spawnsOf = (list: string[]) => list.filter((d, i) => i === 0 || daysBetween(list[i - 1]!, d) > 1)

/** A boss that comes back on the same day of the month: this many of its single gaps are whole months. */
const MONTHLY = 0.9
/** The month unit's spawn day in `month` (`YYYY-MM`): `dom`, or the month's last day if shorter. */
const anchor = (month: string, dom: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${month}-${String(Math.min(dom, last)).padStart(2, '0')}`
}
const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

const bosses: BossesFile['bosses'] = {}
const lastKill: BossesFile['lastKill'] = {}
const killRate: BossesFile['killRate'] = {}
for (const [race, g] of [...gaps].sort(([a], [b]) => a.localeCompare(b))) {
  const p = perDay.get(race)!
  if (!isWorldSpawn(g, ALSO_WORLD_SPAWNS.has(race) ? 1 : p.kills / p.days)) continue
  const byWorld = new Map([...killDays.get(race)!].map(([world, list]) => [world, spawnsOf(list)]))

  // Days or months: single gaps (up to where they fall away) that land on the same day of the month.
  const dayGaps = [...byWorld.values()].flatMap((list) => list.slice(1).map((d, i) => daysBetween(list[i]!, d)))
  const dayCap = intervalCap(dayGaps)
  const single = [...byWorld.values()].flatMap((list) =>
    list.slice(1).flatMap((d, i) => (daysBetween(list[i]!, d) <= dayCap ? [[serverDay(list[i]!), serverDay(d)] as const] : [])),
  )
  const monthly = single.length >= 20 && single.filter(([a, b]) => a.slice(8) === b.slice(8)).length >= MONTHLY * single.length
  const doms = new Map<number, number>()
  for (const list of byWorld.values()) for (const d of list) doms.set(Number(serverDay(d).slice(8)), (doms.get(Number(serverDay(d).slice(8))) ?? 0) + 1)
  const dom = [...doms].sort((a, b) => b[1] - a[1])[0]![0]

  // Each world's steps from its first day of statistics to its last.
  const segments = new Map<string, ReturnType<typeof segmentsOf>>()
  const stepGaps: number[] = []
  for (const [world, have] of days) {
    const files = new Set(have)
    const spawns = new Set(byWorld.get(world) ?? [])
    const all = byWorld.get(world) ?? []
    const first = firstDay.get(world)!
    const last = have.reduce((a, b) => (a > b ? a : b))
    const steps: StepSeen[] = []
    if (!monthly) {
      // A spawn's second day of kills says nothing more: unseen.
      const second = new Set(all.map((d) => dateOf(dayNo(d) + 1)))
      for (let n = dayNo(first); n <= dayNo(last); n++) {
        const d = dateOf(n)
        steps.push(spawns.has(d) ? 'kill' : !files.has(d) || second.has(d) ? 'unseen' : 'none')
      }
      for (let i = 1; i < all.length; i++) stepGaps.push(daysBetween(all[i - 1]!, all[i]!))
    } else {
      // One step a month, on its day: killed if a spawn came within a day of it.
      const killed = new Set(all.map((d) => serverDay(d)))
      const near = (day: string) => [-1, 0, 1].some((o) => killed.has(dateOf(dayNo(day) + o)))
      let at = -1
      let step = 0
      for (let m = serverDay(first).slice(0, 7); m <= serverDay(last).slice(0, 7); m = nextMonth(m)) {
        const day = anchor(m, dom)
        if (day < serverDay(first) || day > serverDay(last)) continue
        step++
        const seen: StepSeen = near(day) ? 'kill' : files.has(dateOf(dayNo(day) + 1)) ? 'none' : 'unseen'
        steps.push(seen)
        if (seen === 'kill') {
          if (at >= 0) stepGaps.push(step - at)
          at = step
        }
      }
    }
    segments.set(world, segmentsOf(steps, !(world in opened)))
    const lastSpawn = all.at(-1)
    if (lastSpawn) (lastKill[world] ??= {})[race] = lastSpawn
  }

  const cap = monthly ? intervalCap(stepGaps) : dayCap
  const init = new Array<number>(cap).fill(0)
  for (const x of stepGaps) if (x >= 1 && x <= cap) init[x - 1]!++
  const fit = fitSpawns(segments, init, cap)
  // Trailing steps no interval reaches.
  let end = fit.interval.length
  while (end > 1 && fit.interval[end - 1]! < 1e-5) end--
  const interval = fit.interval.slice(0, end).map((x) => Math.round(x * 1e5) / 1e5)
  bosses[race] = {
    n: [...byWorld.values()].reduce((s, l) => s + l.length, 0),
    unit: monthly ? 'month' : 'day',
    ...(monthly ? { dom } : {}),
    interval,
    window: windowOf(interval),
    kill: Math.round(fit.kill * 1000) / 1000,
  }
  for (const [world, k] of fit.killBy) (killRate[world] ??= {})[race] = Math.round(k * 1000) / 1000
  console.log(`${race}: ${monthly ? `monthly on the ${dom}th` : 'days'}, interval ${bosses[race].window.join('/')}, killed ${(fit.kill * 100).toFixed(0)}%`)
}
const sortedLast = Object.fromEntries(Object.keys(lastKill).sort().map((w) => [w, lastKill[w]!]))
const sortedRate = Object.fromEntries(Object.keys(killRate).sort().map((w) => [w, killRate[w]!]))

const out: BossesFile = { source: `tibiamaps/tibia-kill-stats@${sha}`, from, to, start, bosses, lastKill: sortedLast, killRate: sortedRate, opened }
writeFileSync(OUT, `${JSON.stringify(out)}\n`)
console.log(`${Object.keys(bosses).length} world-spawning bosses, ${Object.keys(sortedLast).length} worlds, ${from} → ${to}`)
console.log(`new worlds: ${Object.entries(opened).map(([w, d]) => `${w} ${d}`).join(', ')}`)
