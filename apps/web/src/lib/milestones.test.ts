import { describe, expect, test } from 'bun:test'
import { STEP_MAX } from '../data/catalog'
import { testCatalog } from '../data/catalog.fixtures'
import { newCharacter, type Character } from '../data/characters'
import { coerceMilestone, milestoneHolds, milestoneKey, milestonesBetween } from './milestones'
import { milestoneCodec, snapshotAddress } from '../share/kinds/milestone'

const catalog = testCatalog({
  bosstiary: [
    { key: 'zug', name: 'Zugurosh', holders: 3, class: 'Bane' },
    { key: 'ferumbras', name: 'Ferumbras', holders: 1, class: 'Nemesis' },
  ],
  mount: [{ key: 'horse', name: 'Horse', holders: 30, ids: [] }],
  title: [{ key: 'trolltrasher', name: 'Trolltrasher', permanent: false, description: 'Reached level 50.' }],
})

const char = (over: Partial<Character> = {}) => newCharacter({ name: 'Knightly Bob', world: 'Antica', ...over })
const boss = (key: string): Partial<Character> => ({ bosstiary: [key], steps: { bosstiary: { [key]: STEP_MAX.bosstiary } } })

describe('milestones', () => {
  test('a category at 100% and a new boss at Mastery since the last snapshot', () => {
    const before = char()
    const after = char({ ...boss('zug'), mount: ['horse'] })
    const got = milestonesBetween(catalog, before, after).map(milestoneKey)
    expect(got).toContain('complete:mounts')
    expect(got).toContain('boss:zug')
    expect(got).not.toContain('complete:boss')
  })

  test("the first snapshot shares only complete categories and the score, not a history of bosses", () => {
    const got = milestonesBetween(catalog, null, char({ ...boss('zug'), mount: ['horse'] })).map(milestoneKey)
    expect(got).toContain('complete:mounts')
    expect(got.some((k) => k.startsWith('boss:'))).toBe(false)
  })

  test('nothing new, nothing to post', () => {
    const c = char({ mount: ['horse'] })
    expect(milestonesBetween(catalog, c, c)).toEqual([])
  })

  test("a milestone holds only while the author's newest snapshot shows it", () => {
    const m = { type: 'boss', key: 'zug' } as const
    expect(milestoneHolds(catalog, m, char(boss('zug')))).toBe(true)
    expect(milestoneHolds(catalog, m, char())).toBe(false)
    expect(milestoneHolds(catalog, { type: 'complete', part: 'mounts', max: 1 }, char({ mount: ['horse'] }))).toBe(true)
  })

  test('untrusted content is shape-checked', () => {
    expect(coerceMilestone({ type: 'score', percent: 55 })).toBeNull()
    expect(coerceMilestone({ type: 'complete', part: 'gold', max: 3 })).toBeNull()
    expect(coerceMilestone({ type: 'title', key: '<script>' })).toBeNull()
    expect(coerceMilestone({ type: 'score', percent: 60 })).toEqual({ type: 'score', percent: 60 })
  })

  test("a milestone post points at its author's own snapshot", () => {
    const pk = 'a'.repeat(64)
    const e = { ...milestoneCodec.toEvent({ milestone: { type: 'boss', key: 'zug' }, name: 'Knightly Bob', world: 'Antica', snapshot: snapshotAddress(pk, 'Knightly Bob') }, Date.now()), pubkey: pk }
    expect(milestoneCodec.fromEvent(e)?.milestone).toEqual({ type: 'boss', key: 'zug' })
    expect(milestoneCodec.fromEvent({ ...e, pubkey: 'b'.repeat(64) })).toBeNull()
  })
})
