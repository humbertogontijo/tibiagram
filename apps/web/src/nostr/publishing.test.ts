import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { dayState, readDays, worldDaySnapshot, writeDays, type MyWorldDay } from './myDay'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'
import { characterLabel } from '@tibiagram/shared/characterLabel'
import { GUIDE_ANSWERS } from '@tibiagram/shared/worldStatus'
import { newCharacter, saveCharacter, updateCharacter } from '../data/characters'
import type { SignedLabel } from '../data/verification'
import { saveWorldStatus } from '../data/worldStatus'
import { SIGNER_PUBKEY } from '../lib/workers'
import { serverDay } from '../share/day'
import { ensureKey } from './client'
import { isDayPost, readOutbox } from './outbox'
import { publishFacts } from './publishing'
import { setNostrSettings } from './settings'

const share = (day: string) => ({ world: 'Antica', day, guide: [], miniWorldChanges: [], raidAnnouncements: [], events: [] })

const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const kept = new Map<string, string>()
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  })
})
beforeEach(() => kept.clear())
afterAll(() => {
  if (had) Object.defineProperty(globalThis, 'localStorage', had)
  else delete (globalThis as { localStorage?: unknown }).localStorage
})

describe("today's record", () => {
  test('is the same object until it changes', () => {
    const day = serverDay(Date.now())
    writeDays({ day, worlds: { antica: { share: share(day), sent: 'a' } } })
    const first = worldDaySnapshot('Antica')
    expect(first?.sent).toBe('a')
    expect(worldDaySnapshot('Antica')).toBe(first)
    const days = readDays(day)
    days.worlds.antica!.sent = 'b'
    expect(worldDaySnapshot('Antica')).toBe(first)
    writeDays(days)
    expect(worldDaySnapshot('Antica')?.sent).toBe('b')
  })
})

describe('where the post stands', () => {
  const now = Date.now()
  const rec = (x: Partial<MyWorldDay> = {}): MyWorldDay => ({ share: share('2026-12-23'), sent: null, ...x })
  const ok = { queued: false, verified: true, empty: false }
  test('each state', () => {
    expect(dayState(null, ok, now)).toBe('waiting')
    expect(dayState(null, { ...ok, empty: true }, now)).toBe('empty')
    expect(dayState(null, { ...ok, verified: false }, now)).toBe('unverified')
    expect(dayState(rec({ sent: 'x' }), ok, now)).toBe('posted')
    expect(dayState(rec({ sent: 'x' }), { ...ok, queued: true }, now)).toBe('queued')
    expect(dayState(rec({ sent: 'x', problem: 'unsigned' }), ok, now)).toBe('unsigned')
    expect(dayState(rec({ deleted: true }), ok, now)).toBe('deleted')
  })
  test('a try cut short stops counting as posting', () => {
    expect(dayState(rec({ sending: now - 1_000 }), ok, now)).toBe('sending')
    expect(dayState(rec({ sending: now - 120_000 }), ok, now)).toBe('waiting')
  })
})

describe('automatic sharing', () => {
  const online = Object.getOwnPropertyDescriptor(navigator, 'onLine')
  // Offline: what's posted stays in the outbox, and no relay is asked.
  beforeAll(() => void Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }))
  afterAll(() => {
    setNostrSettings({ share: false })
    if (online) Object.defineProperty(navigator, 'onLine', online)
    else delete (navigator as { onLine?: unknown }).onLine
  })

  test('what was input before the character was verified goes out after', async () => {
    const now = Date.now()
    const day = serverDay(now)
    setNostrSettings({ share: true })
    const c = saveCharacter(newCharacter({ name: 'Knightly', world: 'Antica' }))
    const pk = await ensureKey(c.id)
    const g = GUIDE_ANSWERS[0]!
    saveWorldStatus({ world: 'Antica', guide: { [g.change]: { change: g.change, at: new Date(now).toISOString(), says: [g.says[0]!] } } })

    expect(await publishFacts({}, ['Antica'])).toEqual([{ world: 'Antica', outcome: 'unverified' }])
    expect(worldDaySnapshot('Antica')?.problem).toBe('unverified')

    // Only the author is checked here; the signature is where labels arrive.
    const label = { ...finalizeEvent(characterLabel(pk, 'Knightly', 'Antica', now), generateSecretKey()), pubkey: SIGNER_PUBKEY } as unknown as SignedLabel
    updateCharacter(c.id, (x) => ({ ...x, verification: label }))
    expect(await publishFacts({}, ['Antica'])).toEqual([{ world: 'Antica', outcome: 'queued' }])
    const record = worldDaySnapshot('Antica')
    expect(record?.problem).toBeUndefined()
    expect(record?.share.guide).toHaveLength(1)
    expect(readOutbox().some((e) => isDayPost(e, 'Antica', day))).toBe(true)
    // Nothing new: not signed again.
    expect(await publishFacts({}, ['Antica'])).toEqual([{ world: 'Antica', outcome: 'already' }])
  })
})
