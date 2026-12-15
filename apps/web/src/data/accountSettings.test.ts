import { describe, expect, test } from 'bun:test'
import { exportSettings, importSettings } from './accountSettings'

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('account settings', () => {
  test('exports our settings and leaves out caches and page state', () => {
    const s = store({ 'tibiagram.dreamScar': '{"Deslumbra":2}', 'ttf.notifications.v1': '{}', 'tibiagram.boosted': 'cache', 'tibiagram.tools.tab': 'x' })
    expect(exportSettings(s)).toEqual({ 'tibiagram.dreamScar': '{"Deslumbra":2}', 'ttf.notifications.v1': '{}' })
  })

  test('imports only ours, replacing what this browser had', () => {
    const s = store({ 'tibiagram.lang': 'en' })
    const n = importSettings({ 'tibiagram.lang': 'pt', 'tibiagram.boosted': 'x', 'ttf.theme': 3 }, s)
    expect(n).toBe(1)
    expect(Object.fromEntries(s.m)).toEqual({ 'tibiagram.lang': 'pt' })
  })

  test('an export without settings (version 1) restores none', () => {
    expect(importSettings(undefined, store())).toBe(0)
  })
})
