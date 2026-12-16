import { describe, expect, test } from 'bun:test'
import { busiestSpot, floorsOf, type SpawnPoint } from './spawns'

describe('spawns', () => {
  const points: SpawnPoint[] = [
    [100, 100, 7, 0],
    [118, 102, 7, 0],
    [120, 104, 7, 0],
    [500, 500, 7, 0],
    [501, 500, 7, 0],
    [100, 100, 8, 0],
    [101, 100, 8, 0],
    [102, 100, 8, 0],
    [103, 100, 8, 0],
  ]
  test('floors are ordered by spawn count', () => {
    expect(floorsOf(points)).toEqual([
      { z: 7, n: 5 },
      { z: 8, n: 4 },
    ])
  })
  test('the busiest spot counts the squares around it, and sits amid their spawns', () => {
    expect(busiestSpot(points, 7)).toEqual([112, 102])
    expect(busiestSpot(points, 3)).toBeNull()
  })
})
