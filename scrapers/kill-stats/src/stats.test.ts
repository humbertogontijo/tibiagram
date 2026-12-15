import { expect, test } from 'bun:test'
import { daysBetween, gapsOf, isWorldSpawn } from './stats'

test('daysBetween', () => {
  expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3)
})

test('gaps across a day without a file are dropped', () => {
  const dates = ['2026-10-20', '2026-10-21', '2026-10-22', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30']
  expect(gapsOf(dates, ['2026-10-20', '2026-10-22', '2026-10-28', '2026-10-30'])).toEqual([2, 2])
})

test('lever bosses (killed many times a day) are not world spawns', () => {
  const gaps = Array(60).fill(1)
  expect(isWorldSpawn(gaps, 4.2)).toBe(false)
  expect(isWorldSpawn(Array(60).fill(7), 1)).toBe(true)
  expect(isWorldSpawn(Array(10).fill(7), 1)).toBe(false)
})
