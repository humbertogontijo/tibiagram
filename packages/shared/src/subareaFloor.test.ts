import { expect, test } from 'bun:test'
import { decodeSubareaFloor, forEachRunOf, subareaAt } from './subareaFloor'

// From (100, 200): row 0 has 1×2 at x 101 and 2×3 right after; row 3 has 1×1 at x 100.
const floor = decodeSubareaFloor({ z: 9, x0: 100, y0: 200, runs: [0, 1, 2, 1, 0, 0, 3, 2, 3, 0, 1, 1] })

test('finds the subarea of a tile', () => {
  expect(subareaAt(floor, 100, 200)).toBe(0)
  expect(subareaAt(floor, 101, 200)).toBe(1)
  expect(subareaAt(floor, 102, 200)).toBe(1)
  expect(subareaAt(floor, 103, 200)).toBe(2)
  expect(subareaAt(floor, 105, 200)).toBe(2)
  expect(subareaAt(floor, 106, 200)).toBe(0)
  expect(subareaAt(floor, 101, 201)).toBe(0)
  expect(subareaAt(floor, 100, 203)).toBe(1)
  expect(subareaAt(floor, 100, 204)).toBe(0)
  expect(subareaAt(floor, 100, 199)).toBe(0)
})

test('lists one subarea\'s runs', () => {
  const runs: number[][] = []
  forEachRunOf(floor, 1, (x, y, len) => runs.push([x, y, len]))
  expect(runs).toEqual([
    [101, 200, 2],
    [100, 203, 1],
  ])
})
