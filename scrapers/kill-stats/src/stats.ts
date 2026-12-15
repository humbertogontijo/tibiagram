/**
 * Boss respawn patterns from daily kill statistics (github.com/tibiamaps/tibia-kill-stats: one file
 * per world per day, each creature's kills on the last day).
 *
 * A boss that spawns in the world is killed about once a spawn, so the days between kills on a
 * world follow its spawn interval (`@tibiagram/kill-stats`' spawn model fits it). Bosses fought
 * through a lever or a quest are killed several times a day on busy worlds; they have no respawn to
 * predict and are left out.
 */

const DAY = 86_400_000

/** Whole days from `a` to `b` (`YYYY-MM-DD`). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)
}

/**
 * Days between consecutive kill days on one world. `dates` are the days the world has a file for
 * (sorted); a gap spanning a day without a file is dropped, since a kill on that day is unseen.
 */
export function gapsOf(dates: string[], killDays: string[]): number[] {
  const index = new Map(dates.map((d, i) => [d, i]))
  const gaps: number[] = []
  for (let i = 1; i < killDays.length; i++) {
    const a = killDays[i - 1]!
    const b = killDays[i]!
    const gap = daysBetween(a, b)
    const span = index.get(b)! - index.get(a)!
    if (span === gap) gaps.push(gap)
  }
  return gaps
}

/**
 * Gaps a creature needs, over every world, to be told apart from a one-off. The rarest bosses (the
 * archdemons, back about every 170 days) leave about one gap per world in the year the statistics
 * hold, so a higher bar drops them.
 */
const MIN_GAPS = 20

/** Killed about once per kill day, a few days apart: a boss that respawns on its own. */
export function isWorldSpawn(gaps: number[], killsPerKillDay: number): boolean {
  if (gaps.length < MIN_GAPS) return false
  const sorted = [...gaps].sort((a, b) => a - b)
  return killsPerKillDay <= 1.3 && sorted[Math.floor(sorted.length / 2)]! >= 3
}
