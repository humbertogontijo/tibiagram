import { describe, expect, test } from 'bun:test'
import { equilibrium, fitSpawns, intervalCap, segmentsOf, spawnOutlook, uniformTo, windowOf, type StepSeen } from './spawnModel'

// Spawns every 6, 7 or 8 days, a third each.
const interval = [0, 0, 0, 0, 0, 1 / 3, 1 / 3, 1 / 3]

/** A seeded random number generator (mulberry32), so the simulation is the same every run. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('spawnOutlook', () => {
  test('after a kill: the interval, then a missed spawn spreads the next one', () => {
    // Killed every time, 5 days on: days 6, 7 and 8 are 1 in 3 each, as seen from today.
    const sure = spawnOutlook({ interval }, 1, interval, 5, 3)
    expect(sure.chance.map((c) => +c.toFixed(3))).toEqual([0.333, 0.333, 0.333])
    expect(sure.within.map((c) => +c.toFixed(3))).toEqual([0.333, 0.667, 1])
    // A day later with no kill: 1 in 2.
    expect(spawnOutlook({ interval }, 1, interval, 6, 1).chance[0]).toBeCloseTo(0.5)
    // Killed half the time, nothing seen for 8 days: it spawned unseen (day 6, 7 or 8), and comes
    // again on days 12 to 16, not before or after.
    const half = spawnOutlook({ interval }, 0.5, interval, 8, 9)
    expect(half.chance.map((c) => c > 0)).toEqual([false, false, false, true, true, true, true, true, false])
    expect(half.within.at(-1)).toBeCloseTo(1)
  })

  test('a new world: the first spawn any day up to the end of the window', () => {
    const { chance } = spawnOutlook({ interval }, 0.9, uniformTo(8), 3, 1)
    // 1 in the 5 days left, with a little from a missed spawn already (none can come again so soon).
    expect(chance[0]).toBeCloseTo(1 / 5, 1)
  })

  test('never killed: about one spawn per mean interval', () => {
    const { chance } = spawnOutlook({ interval }, 0.01, equilibrium(interval), 0, 1)
    expect(chance[0]).toBeCloseTo(1 / 7, 2)
  })
})

test('the longest single interval, from the gaps between kills', () => {
  // Singles of 6 to 8 days, doubles of 12 to 16.
  const gaps = [...Array(30).fill(6), ...Array(30).fill(7), ...Array(30).fill(8), ...Array(5).fill(13), ...Array(5).fill(14)]
  expect(intervalCap(gaps)).toBe(11) // never under twice the shortest less one
  expect(intervalCap(Array(40).fill(1))).toBe(1) // a monthly boss
})

test('fitSpawns finds the interval and each world’s kill rate from the kills alone', () => {
  const rand = rng(7)
  const rates = new Map([...Array(30)].map((_, i) => [`W${i}`, i < 10 ? 0.4 : 0.95]))
  const worlds = new Map<string, ReturnType<typeof segmentsOf>>()
  const gaps: number[] = []
  for (const [world, k] of rates) {
    const steps: StepSeen[] = Array(500).fill('none')
    let t = Math.floor(rand() * 8)
    let last = -1
    while (true) {
      t += 6 + Math.floor(rand() * 3)
      if (t >= steps.length) break
      if (rand() < k) {
        steps[t] = 'kill'
        if (last >= 0) gaps.push(t - last)
        last = t
      }
    }
    worlds.set(world, segmentsOf(steps, true))
  }
  const cap = intervalCap(gaps)
  const init = Array<number>(cap).fill(0)
  for (const g of gaps) if (g <= cap) init[g - 1]!++
  const fit = fitSpawns(worlds, init, cap)
  expect(windowOf(fit.interval)).toEqual([6, 7, 8])
  for (let x = 6; x <= 8; x++) expect(fit.interval[x - 1]).toBeCloseTo(1 / 3, 1)
  expect(fit.killBy.get('W0')).toBeCloseTo(0.4, 1)
  expect(fit.killBy.get('W20')).toBeGreaterThan(0.9)
})
