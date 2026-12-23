import { expect, test } from 'bun:test'
import { MINI_WORLD_CHANGES } from './miniWorldChanges.data'

/** Observer's mini world changes by id (`/MiniWorldChanges/GetMiniWorldChanges`, 2026-12-23). */
const OBSERVER: Record<number, string> = {
  0: 'Fury Gates',
  1: 'Chakoya Iceberg',
  2: 'Orc Land Wildlife',
  3: 'Orc Land Poachers',
  4: 'Orc Land Hauntings',
  5: 'Hive Outpost',
  6: 'Hunter Camp',
  7: 'Dworc Camp',
  8: 'Nightmare in the Tar Pits',
  9: 'Nightmare River',
  10: 'Nightmare Coast',
  11: 'Grimvale Moon',
  12: 'Stampede',
  14: 'Nomads',
  15: 'Thawing',
  16: 'River Runs Deep',
  17: 'Noodles Is Gone',
  18: 'Oriental Trader',
  19: 'Lumberjack',
  20: 'Goroma Eruption',
  21: 'Thais Kingsday',
  22: 'River Flood',
  23: 'Bored Witch',
  24: 'Bibby Bloodbath',
  25: "Spider's Nest",
  26: "Devovorga's Essence",
  27: 'Chyllfroest',
  28: 'Spirit Gate Darama',
  29: 'Spirit Gate Ghostlands',
  30: 'Spirit Gate Vengoth',
}

test('each change Observer lists is one of ours, by its name or an alias', () => {
  const named = (name: string) => MINI_WORLD_CHANGES.filter((m) => [m.name, ...(m.aliases ?? [])].some((n) => n.toLowerCase() === name.toLowerCase())).length
  expect(Object.values(OBSERVER).filter((n) => named(n) !== 1)).toEqual([])
})
