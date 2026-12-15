import { describe, expect, test } from 'bun:test'
import { ageText, goldShort, isStale, STALE_MS } from './market'

describe('goldShort', () => {
  test('exact below 10k, then k and kk', () => {
    expect(goldShort(2339, 'en')).toBe('2,339')
    expect(goldShort(48562, 'en')).toBe('48.6k')
    expect(goldShort(542_000, 'en')).toBe('542k')
    expect(goldShort(11_850_000, 'en')).toBe('11.85kk')
    expect(goldShort(2_000_000, 'en')).toBe('2kk')
  })
})

describe('ageText', () => {
  const now = Date.UTC(2026, 11, 15, 12)
  test('minutes, hours, then days', () => {
    expect(ageText(now - 5 * 60_000, now, 'en')).toBe('5 minutes ago')
    expect(ageText(now - 3 * 3600_000, now, 'en')).toBe('3 hours ago')
    expect(ageText(now - 32 * 86_400_000, now, 'en')).toBe('32 days ago')
  })
})

test('isStale after a week', () => {
  expect(isStale(0, STALE_MS)).toBe(false)
  expect(isStale(0, STALE_MS + 1)).toBe(true)
})
