import { describe, expect, test } from 'bun:test'
import type { SpawnPoint, SpawnsFile } from '../data/spawns'
import { groupLevel, spawnGroups, type GroupLevel } from './spawnGroups'

const file = (spawns: SpawnsFile['monsters']): SpawnsFile => ({ source: '', monsters: spawns, bosses: {} })
const SQUARES: GroupLevel = { cell: 16, reach: 1, span: 96 }

describe('spawnGroups', () => {
  test('joins touching squares (diagonals too) and sums their monsters, ties by name', () => {
    const groups = spawnGroups(
      file({
        rat: [[2, 2, 7, 1], [4, 2, 7, 1], [6, 2, 7, 1], [20, 20, 7, 1]],
        wolf: [[20, 22, 7, 1], [22, 20, 7, 1], [24, 24, 7, 1], [26, 20, 7, 1], [70, 2, 7, 1], [72, 4, 7, 1]],
        bear: [[0, 0, 8, 1]],
      }),
      7,
      SQUARES,
    )
    expect(groups.map((g) => [g.id, g.spawns, g.list])).toEqual([
      ['0,0,1', 8, [['rat', 4], ['wolf', 4]]],
      ['64,0,1', 2, [['wolf', 2]]],
    ])
    // Bounds are the spawns' own; the marker sits on the middle of them.
    expect(groups[0]).toMatchObject({ x0: 2, y0: 2, x1: 27, y1: 25, at: [16, 14] })
  })

  test('zoomed all the way in, every spawn is its own marker on its tile', () => {
    const groups = spawnGroups(file({ rat: [[10, 10, 7, 0], [11, 10, 7, 0]] }), 7, groupLevel(16))
    expect(groups.map((g) => g.at)).toEqual([
      [10, 10],
      [11, 10],
    ])
  })

  test('a group sits in the middle of the groups it splits into', () => {
    const points: SpawnPoint[] = [[0, 0, 7, 0], [1, 0, 7, 0], [2, 1, 7, 0], [40, 0, 7, 0], [70, 0, 7, 0], [70, 40, 7, 0], [70, 70, 7, 0]]
    const spawns = file({ rat: points })
    const [out] = spawnGroups(spawns, 7, groupLevel(0.5))
    const parts = spawnGroups(spawns, 7, groupLevel(16))
    expect(parts.length).toBe(7)
    const mean = (i: 0 | 1) => Math.round(parts.reduce((s, g) => s + g.at[i] * g.spawns, 0) / out!.spawns)
    expect(out!.at).toEqual([mean(0), mean(1)])
  })

  test('keeps subareas apart, even in one square', () => {
    const groups = spawnGroups(file({ rat: [[0, 0, 7, 1], [2, 0, 7, 2], [20, 0, 7, 2]] }), 7, SQUARES)
    expect(groups.map((g) => [g.sub, g.spawns])).toEqual([
      [1, 1],
      [2, 2],
    ])
  })

  test('splits a long run at the span', () => {
    const run = Array.from({ length: 10 }, (_, i): SpawnPoint => [i * 16, 0, 7, 0])
    const groups = spawnGroups(file({ rat: run }), 7, SQUARES)
    expect(groups.length).toBe(2)
    expect(groups.every((g) => g.x1 - g.x0 <= 96)).toBe(true)
  })

  test('ungroups as the map zooms in', () => {
    // Two spawns 32 tiles apart: apart when zoomed in, one spot when zoomed out.
    const spawns = file({ rat: [[0, 0, 7, 0], [32, 0, 7, 0]] })
    const at = (scale: number) => spawnGroups(spawns, 7, groupLevel(scale)).length
    expect(at(4)).toBe(2)
    expect(at(2)).toBe(2)
    expect(at(1)).toBe(1)
    expect(at(0.5)).toBe(1)
  })
})
