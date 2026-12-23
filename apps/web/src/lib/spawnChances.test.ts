import { describe, expect, test } from 'bun:test'
import type { SpawnChancesFile, SpawnRespawn } from '@tibiagram/shared/siteData'
import { spawnOutlook, uniformTo } from '@tibiagram/kill-stats'
import { acrossWorlds, dueToday, forecast, raidChances, todaySpawns, worldBossesOf, worldChances, type SpawnChance } from './spawnChances'

// Spawns every 6 or 7 days, half each.
const respawn: SpawnRespawn = { n: 100, unit: 'day', interval: [0, 0, 0, 0, 0, 0.5, 0.5], window: [6, 6, 7], kill: 0.9 }
const file: SpawnChancesFile = {
  source: 'test',
  asOf: '2026-12-08',
  monsters: { dharalion: respawn, 'the-old-whopper': respawn },
  names: { dharalion: 'Dharalion', 'the-old-whopper': 'The Old Whopper' },
  races: { Dharalion: 'dharalion', 'The Old Whopper': 'the-old-whopper' },
  // Dharalion in the 2026-12-03 file (killed 12-02); the Old Whopper never.
  lastKill: { Antica: { dharalion: 5 } },
  opened: {},
  start: 30,
  // Antica kills every Dharalion, and half the Old Whoppers.
  killRate: { Antica: { dharalion: 1, 'the-old-whopper': 0.5 } },
  worldBosses: [],
}
const keyOf = (name: string) => name.toLowerCase().replace(/ /g, '-')
const on = (f: SpawnChancesFile, world: string, today: string, key: string) =>
  worldChances(f, world, today, null, keyOf).chances.find((c) => c.key === key)!

test('chances from the build alone', () => {
  // Server day 12-08: day 6 after the kill of 12-02.
  const { chances, asOf } = worldChances(file, 'Antica', '2026-12-08', null, keyOf)
  expect(asOf).toBe('2026-12-07')
  expect(chances.find((c) => c.key === 'dharalion')).toMatchObject({ lastKill: '2026-12-02', daysSince: 6, kill: 1, chance: 0.5, phase: 'window' })
  // Never killed here: about one spawn every 6.5 days.
  const never = chances.find((c) => c.key === 'the-old-whopper')!
  expect(never).toMatchObject({ lastKill: null, opened: null, daysSince: null, phase: 'unknown' })
  expect(never.chance).toBeGreaterThan(0.05)
  expect(never.chance).toBeLessThan(0.3)
})

test('newer kills read since the build count when it has every day since the build', () => {
  const recent = { date: '2026-12-09', from: '2026-12-01', kills: { Dharalion: '2026-12-09' } }
  const d = worldChances(file, 'Antica', '2026-12-09', recent, keyOf).chances.find((c) => c.key === 'dharalion')!
  expect(d).toMatchObject({ lastKill: '2026-12-08', daysSince: 1, chance: 0, phase: 'early' })
  // A kill the day after the last is the same spawn (killed over server save).
  const again = { date: '2026-12-09', from: '2026-12-01', kills: { Dharalion: '2026-12-04' } }
  expect(worldChances(file, 'Antica', '2026-12-08', again, keyOf).chances.find((c) => c.key === 'dharalion')!.lastKill).toBe('2026-12-02')
  // A gap in the days read (12-07 and 12-08 missing after a 12-06 build): the build's dates
  // stand, and the days not seen could have held anything.
  const older = { ...file, asOf: '2026-12-06', lastKill: { Antica: { dharalion: 3 } } }
  const g = worldChances(older, 'Antica', '2026-12-08', { date: '2026-12-09', from: '2026-12-09', kills: { Dharalion: '2026-12-09' } }, keyOf)
  expect(g.asOf).toBe('2026-12-05')
  expect(g.chances.find((c) => c.key === 'dharalion')).toMatchObject({ lastKill: '2026-12-02', daysSince: 6, chance: 0.5 })
})

test('forecast: the chance it spawns each day ahead, and by then', () => {
  expect(forecast(on(file, 'Antica', '2026-12-08', 'dharalion'), 3)).toEqual([
    { day: 0, chance: 0.5, within: 0.5 },
    { day: 1, chance: 0.5, within: 1 },
    { day: 2, chance: 0, within: 1 },
  ])
})

test('a missed spawn: past its interval with no kill, the next one is a whole interval on, not overdue', () => {
  // Killed 12-02, nothing since, today 12-12: it came on 12-08 or 12-09 and nobody killed it.
  const missed = { ...file, asOf: '2026-12-12', lastKill: { Antica: { dharalion: 9 } }, killRate: { Antica: { dharalion: 0.5 } } }
  const c = on(missed, 'Antica', '2026-12-12', 'dharalion')
  expect(c).toMatchObject({ daysSince: 10, chance: 0, phase: 'early' })
  // The next one: 12-14 to 12-16 (6 or 7 days after 12-08 or 12-09).
  expect(forecast(c, 5).map((d) => d.chance > 0)).toEqual([false, false, true, true, true])
  expect(forecast(c, 5).at(-1)!.within).toBeCloseTo(1)
})

test('acrossWorlds: the boss on every world the build has', () => {
  const all = acrossWorlds(file, 'dharalion', '2026-12-08', ['Antica'])
  expect(all).toHaveLength(1)
  expect(all[0]).toMatchObject({ world: 'Antica', chance: { chance: 0.5, daysSince: 6 } })
})

test('dueToday: only the due ones, likeliest first, cut to `shown`', () => {
  const c = (key: string, phase: SpawnChance['phase'], chance: number) => ({ key, phase, chance }) as SpawnChance
  const r = dueToday([c('a', 'window', 0.1), c('c', 'window', 0.3), c('d', 'early', 0.9), c('e', 'window', 0.2), c('f', 'unknown', 0.5)], 2)
  expect(r.due.map((x) => x.key)).toEqual(['c', 'e'])
  expect(r.dueTotal).toBe(3)
})

test('todaySpawns: a world boss seen today is listed first, even when the model no longer expects it', () => {
  const c = (key: string, phase: SpawnChance['phase'], chance: number) => ({ key, phase, chance, lastKill: null }) as unknown as SpawnChance
  const seen = new Map([['leo', { spawned: true, at: '2026-12-23T17:20:00Z' }]])
  const r = todaySpawns([], [c('a', 'window', 0.4), c('leo', 'early', 0)], ['a', 'leo'], seen, '2026-12-23')
  expect(r.due.map((x) => x.key)).toEqual(['leo', 'a'])
  expect(r.spawned.get('leo')).toEqual({ state: 'spawned', at: '2026-12-23T17:20:00Z' })
  expect(r.spawned.has('a')).toBe(false)
})

test('worldBossesOf keeps only the world bosses', () => {
  const c = (key: string) => ({ key, phase: 'window', chance: 0.1 }) as SpawnChance
  expect(worldBossesOf([c('ferumbras'), c('thul')], ['ferumbras']).map((x) => x.key)).toEqual(['ferumbras'])
})

describe('a new world', () => {
  const world = (opened: number, kills: Record<string, number> = {}): SpawnChancesFile => ({
    ...file,
    lastKill: { Nova: kills },
    opened: { Nova: opened },
    killRate: { Nova: { dharalion: 0.9, 'the-old-whopper': 0.9 } },
  })

  test('waits for the first spawn: any day up to the end of the interval, from its start', () => {
    // First file 12-07 (the world's first day, 12-06): today, 12-08, is its 3rd day.
    const c = on(world(1), 'Nova', '2026-12-08', 'the-old-whopper')
    expect(c).toMatchObject({ lastKill: null, opened: '2026-12-06', daysSince: 3, phase: 'first' })
    expect(c.chance).toBeCloseTo(spawnOutlook(respawn, 0.9, uniformTo(7), 2, 1).chance[0]!)
    // Its 6th day: mostly days 6 and 7 left, so it's due.
    const later = on(world(4), 'Nova', '2026-12-08', 'the-old-whopper')
    expect(later).toMatchObject({ opened: '2026-12-03', daysSince: 6, phase: 'window' })
    expect(later.chance).toBeCloseTo(spawnOutlook(respawn, 0.9, uniformTo(7), 5, 1).chance[0]!)
  })

  test('past its first interval with no kill: a spawn nobody killed, not still the first', () => {
    // Its 13th day, the interval is 6 to 7 days.
    expect(on(world(12), 'Nova', '2026-12-08', 'the-old-whopper').phase).not.toBe('first')
  })

  test('a kill counts from the kill', () => {
    const killed = on(world(4, { dharalion: 2 }), 'Nova', '2026-12-08', 'dharalion')
    expect(killed).toMatchObject({ lastKill: '2026-12-05', opened: null, daysSince: 3, chance: 0, phase: 'early' })
  })

  test('across worlds too', () => {
    const [nova] = acrossWorlds(world(1), 'the-old-whopper', '2026-12-08', ['Nova'])
    expect(nova!.chance).toMatchObject({ opened: '2026-12-06', phase: 'first' })
  })
})

describe('a monthly boss', () => {
  // On the 13th of every month, every world.
  const moon: SpawnRespawn = { n: 900, unit: 'month', dom: 13, interval: [1], window: [1, 1, 1], kill: 0.85 }
  const monthly = (asOf: string, lastKill: Record<string, number>, opened: Record<string, number> = {}): SpawnChancesFile => ({
    ...file,
    asOf,
    monsters: { feroxa: moon },
    races: { Feroxa: 'feroxa' },
    lastKill: { Antica: lastKill, Nova: {} },
    opened,
    killRate: { Antica: { feroxa: 0.85 }, Nova: { feroxa: 0.85 } },
  })

  test('its day of the month and no other', () => {
    // Killed 11-13 (file 11-14); statistics to 12-12 (file 12-13).
    const f = monthly('2026-12-13', { feroxa: 29 })
    expect(on(f, 'Antica', '2026-12-13', 'feroxa')).toMatchObject({ chance: 1, phase: 'window' })
    // Statistics to 12-10 (file 12-11): today 12-11, the 13th two days on.
    const before = on(monthly('2026-12-11', { feroxa: 27 }), 'Antica', '2026-12-11', 'feroxa')
    expect(before).toMatchObject({ chance: 0, phase: 'early' })
    expect(forecast(before, 3).map((d) => [d.chance, d.within])).toEqual([[0, 0], [0, 0], [1, 1]])
  })

  test('a kill over server save counts on its day', () => {
    // Killed 11-14 (file 11-15): its spawn of the 13th.
    expect(on(monthly('2026-12-13', { feroxa: 28 }), 'Antica', '2026-12-13', 'feroxa').chance).toBe(1)
  })

  test('a month with no kill on the world: it still came, and comes again next month', () => {
    // Last killed 10-13 (file 10-14), nothing on 11-13.
    expect(on(monthly('2026-12-13', { feroxa: 60 }), 'Antica', '2026-12-13', 'feroxa').chance).toBe(1)
  })

  test('a new world: its next day of the month', () => {
    // Opened 12-01 (file 12-02).
    expect(on(monthly('2026-12-13', {}, { Nova: 11 }), 'Nova', '2026-12-13', 'feroxa')).toMatchObject({ chance: 1, opened: '2026-12-01' })
  })
})

describe('raidChances', () => {
  test("a raid's chance is its likeliest tracked boss's; untracked or zero left out", () => {
    const raids = [
      { key: 'zzaion', name: 'Orcs raid on Zzaion', bosstiary: ['zulazza', 'chizzoron'] },
      { key: 'fer', name: 'Ferumbras Raid', bosstiary: ['ferumbras'] },
      { key: 'wasps', name: 'Wasps', bestiary: ['wasp'] },
      { key: 'gaz', name: 'Ghazbaran', bosstiary: ['ghazbaran'] },
    ]
    const chances = [
      { key: 'zulazza', chance: 0.1 },
      { key: 'chizzoron', chance: 0.3 },
      { key: 'ferumbras', chance: 0.05 },
      { key: 'ghazbaran', chance: 0 },
    ]
    expect(raidChances(raids, chances)).toEqual([
      { raid: { key: 'zzaion', name: 'Orcs raid on Zzaion' }, boss: 'chizzoron', chance: 0.3 },
      { raid: { key: 'fer', name: 'Ferumbras Raid' }, boss: 'ferumbras', chance: 0.05 },
    ])
  })

  test('a raid that brings a world boss is left to the world bosses', () => {
    const raids = [
      { key: 'zzaion', name: 'Orcs raid on Zzaion', bosstiary: ['zulazza', 'chizzoron'] },
      { key: 'panther', name: 'Midnight Panther in Tiquanda', bestiary: ['midnightpanther'] },
      { key: 'again', name: 'Another panther raid', bestiary: ['midnightpanther'] },
    ]
    const chances = [
      { key: 'zulazza', chance: 0.1 },
      { key: 'chizzoron', chance: 0.3 },
      { key: 'midnightpanther', chance: 0.2 },
    ]
    expect(raidChances(raids, chances, ['zulazza'])).toEqual([
      { raid: { key: 'again', name: 'Another panther raid' }, boss: 'midnightpanther', chance: 0.2 },
    ])
  })
})
