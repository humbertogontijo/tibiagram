/**
 * How a world-spawning boss spawns, apart from whether anyone kills it.
 *
 * A boss spawns again a number of steps after its last spawn (`interval`, the spawn interval: steps are
 * days, or months for a boss that comes back on the same day of the month), whether or not that spawn
 * was killed. The kill statistics only show the spawns someone killed: each spawn is killed with a
 * chance that depends on the world (`kill`). A gap of two or three intervals between kills is a spawn
 * or two nobody killed.
 *
 * `fitSpawns` learns both from the kills on every world (expectation-maximization over the spawns
 * nobody saw); `spawnOutlook` turns them into the chance it spawns on each of the coming steps on one
 * world, given what the statistics showed since the last kill.
 */

export type SpawnUnit = 'day' | 'month'

export type SpawnModel = {
  /** Kills on every world the model was fitted on (spawns counted once). */
  n: number
  unit: SpawnUnit
  /** Month unit: the server day of the month it spawns on. */
  dom?: number
  /** `interval[x - 1]`: the share of spawn intervals `x` steps long. */
  interval: number[]
  /** Spawn interval, in steps: 5th, 50th and 95th percentile. */
  window: [number, number, number]
  /** The share of spawns killed, over every world. */
  kill: number
}

/** What the statistics show for a step: a spawn there was killed (`kill`), the step has statistics and no kill (`none`), or there are no statistics for it (`unseen`). */
export type StepSeen = 'kill' | 'none' | 'unseen'

/** `S[j]`: the chance an interval is longer than `j` steps (`S[0]` is 1). */
function survival(f: readonly number[]): Float64Array {
  const s = new Float64Array(f.length + 1)
  let left = 1
  for (let j = 0; j <= f.length; j++) {
    s[j] = Math.max(0, left)
    left -= f[j] ?? 0
  }
  return s
}
const surv = (s: Float64Array, j: number) => (j < 0 ? 1 : j < s.length ? s[j]! : 0)

/** The first interval of a world never killed on in the statistics read: from an arbitrary day, the wait to the next spawn (`S[x - 1] / mean`). */
export function equilibrium(f: readonly number[]): number[] {
  const s = survival(f)
  const mean = f.reduce((m, p, i) => m + p * (i + 1), 0) || 1
  return f.map((_, i) => s[i]! / mean)
}

/** The first spawn on a new world: any step up to `hi`, alike. */
export function uniformTo(hi: number): number[] {
  return Array.from({ length: Math.max(1, hi) }, () => 1 / Math.max(1, hi))
}

/**
 * `a[t]` (t ≥ 1): the chance of a spawn at step `t` together with what was seen at steps 1..t, from a
 * spawn (or a start) at 0; `first`, the first interval's distribution; `w(t)`, the chance of what was
 * seen at `t` given a spawn there.
 */
function forward(first: readonly number[], f: readonly number[], L: number, w: (t: number) => number, xs = lengths(f)): Float64Array {
  const a = new Float64Array(L + 1)
  for (let t = 1; t <= L; t++) {
    let s = first[t - 1] ?? 0
    for (const x of xs) {
      if (x >= t) break
      s += a[t - x]! * f[x - 1]!
    }
    a[t] = s * w(t)
  }
  return a
}

/** The interval lengths with any chance, shortest first. */
function lengths(f: readonly number[]): number[] {
  const out: number[] = []
  for (let i = 0; i < f.length; i++) if (f[i]! > 0) out.push(i + 1)
  return out
}

/**
 * The coming steps on one world: the chance it spawns on each of the `ahead` steps after `known`
 * (`chance`) and that it spawned at least once by then (`within`). `known`: the steps since the origin
 * the statistics already show with no kill; `first`: the wait from the origin to the first spawn
 * (the interval itself after a kill, `uniformTo` from a new world's start, `equilibrium` with no kill
 * seen at all); `kill`: the world's kill chance.
 */
export function spawnOutlook(
  m: Pick<SpawnModel, 'interval'>,
  kill: number,
  first: readonly number[],
  known: number,
  ahead: number,
): { chance: number[]; within: number[] } {
  const f = m.interval
  const q = 1 - kill
  const L = known + ahead
  const a = forward(first, f, L, (t) => (t <= known ? q : 1))
  const S = survival(f)
  const S0 = survival(first)
  // No spawn after `s` (the last spawn, at or before `known`) up to step `e`.
  const none = (e: number) => {
    let p = surv(S0, e)
    for (let s = 1; s <= known; s++) p += a[s]! * surv(S, e - s)
    return p
  }
  const z = none(known)
  const chance: number[] = []
  const within: number[] = []
  for (let i = 1; i <= ahead; i++) {
    chance.push(z > 0 ? Math.min(1, a[known + i]! / z) : 0)
    within.push(z > 0 ? Math.min(1, Math.max(0, 1 - none(known + i) / z)) : 0)
  }
  return { chance, within }
}

/**
 * One world's history for one boss, in steps: from an origin (a kill, or the start of its statistics)
 * to a kill or to the last step read.
 */
export type Segment = {
  /** The origin is a kill (the first interval is the spawn interval) or the start of the statistics (`equilibrium`). */
  from: 'kill' | 'start'
  /** `seen[t - 1]`: step `t`. Ends in a kill, or not (censored: the statistics stop there). */
  seen: StepSeen[]
}

/** A boss's segments on one world, from its steps in order. */
export function segmentsOf(steps: readonly StepSeen[], fromStart: boolean): Segment[] {
  const out: Segment[] = []
  let cur: Segment | null = fromStart ? { from: 'start', seen: [] } : null
  for (const s of steps) {
    if (cur) cur.seen.push(s)
    if (s === 'kill') {
      if (cur) out.push(cur)
      cur = { from: 'kill', seen: [] }
    }
  }
  if (cur && cur.seen.length) out.push(cur)
  return out
}

/** `kill` toward the boss's own over this many spawns, for worlds with few. */
const PRIOR_SPAWNS = 5

/**
 * Fits the spawn interval (`cap` steps at most) and each world's kill chance to `worlds`' segments,
 * starting from `init` (an interval distribution).
 */
export function fitSpawns(
  worlds: ReadonlyMap<string, Segment[]>,
  init: readonly number[],
  cap: number,
  iterations = 40,
): { interval: number[]; kill: number; killBy: Map<string, number> } {
  let f = Array.from({ length: cap }, (_, i) => init[i] ?? 0)
  const norm = f.reduce((s, p) => s + p, 0) || 1
  f = f.map((p) => p / norm)
  let kill = 0.9
  const killBy = new Map<string, number>([...worlds.keys()].map((w) => [w, kill]))
  for (let it = 0; it < iterations; it++) {
    const counts = new Float64Array(cap)
    let kills = 0
    let missed = 0
    const byWorld = new Map<string, { kills: number; missed: number }>()
    const S = survival(f)
    const eq = equilibrium(f)
    const xs = lengths(f)
    for (const [world, segments] of worlds) {
      const k = killBy.get(world)!
      const q = 1 - k
      const tally = { kills: 0, missed: 0 }
      for (const seg of segments) {
        const L = seg.seen.length
        const ends = seg.seen[L - 1] === 'kill'
        const ws = seg.seen.map((s) => (s === 'kill' ? k : s === 'none' ? q : 1))
        const w = (t: number) => ws[t - 1]!
        const g = seg.from === 'kill' ? f : eq
        const Sg = survival(g)
        const a = forward(g, f, L, w, xs)
        // Backward: what was seen after a spawn at t.
        const b = new Float64Array(L + 1)
        for (let t = L; t >= 1; t--) {
          let s = ends ? (t === L ? 1 : 0) : surv(S, L - t)
          for (const x of xs) {
            if (t + x > L) break
            s += f[x - 1]! * w(t + x) * b[t + x]!
          }
          b[t] = ends && t === L ? 1 : s
        }
        let p = ends ? a[L]! : surv(Sg, L)
        if (!ends) for (let s = 1; s <= L; s++) p += a[s]! * surv(S, L - s)
        if (!(p > 0)) continue
        // Intervals: from the origin (a kill) and from each spawn.
        if (seg.from === 'kill') for (const x of xs) if (x <= L) counts[x - 1]! += (f[x - 1]! * w(x) * b[x]!) / p
        for (let t = 1; t < L; t++) {
          if (!a[t]) continue
          for (const x of xs) {
            if (t + x > L) break
            counts[x - 1]! += (a[t]! * f[x - 1]! * w(t + x) * b[t + x]!) / p
          }
        }
        // Spawns at steps with statistics and no kill: missed.
        for (let t = 1; t <= L; t++) if (seg.seen[t - 1] === 'none') tally.missed += (a[t]! * b[t]!) / p
        if (ends) tally.kills++
      }
      byWorld.set(world, tally)
      kills += tally.kills
      missed += tally.missed
    }
    const total = counts.reduce((s, c) => s + c, 0)
    if (total > 0) f = Array.from(counts, (c) => c / total)
    kill = kills + missed > 0 ? kills / (kills + missed) : kill
    for (const [world, t] of byWorld) killBy.set(world, (t.kills + PRIOR_SPAWNS * kill) / (t.kills + t.missed + PRIOR_SPAWNS))
  }
  return { interval: f, kill, killBy }
}

/** The 5th, 50th and 95th percentile of an interval distribution, in steps. */
export function windowOf(f: readonly number[]): [number, number, number] {
  const at = (p: number) => {
    let c = 0
    for (let i = 0; i < f.length; i++) if ((c += f[i]!) >= p - 1e-9) return i + 1
    return f.length
  }
  return [at(0.05), at(0.5), at(0.95)]
}

/**
 * The longest a single interval can be, from gaps between kills (in steps): where the gaps after the
 * middle one fall away (three steps in a row under a fifth of the usual count), and never under twice
 * the shortest (two intervals can't be shorter than that, so any gap below it is one).
 */
export function intervalCap(gaps: readonly number[]): number {
  const g = [...gaps].sort((a, b) => a - b)
  if (!g.length) return 1
  const q = (p: number) => g[Math.min(g.length - 1, Math.floor(p * g.length))]!
  const lo = q(0.05)
  const mid = q(0.5)
  const count = new Map<number, number>()
  for (const x of g) count.set(x, (count.get(x) ?? 0) + 1)
  let usual = 0
  for (let d = lo; d <= mid; d++) usual += count.get(d) ?? 0
  usual /= mid - lo + 1
  let drop = g.at(-1)!
  for (let d = mid; d <= g.at(-1)!; d++) {
    const run = (count.get(d) ?? 0) + (count.get(d + 1) ?? 0) + (count.get(d + 2) ?? 0)
    if (run < 0.2 * 3 * usual) {
      drop = Math.max(mid, d - 1)
      break
    }
  }
  return Math.max(drop, 2 * lo - 1, 1)
}
