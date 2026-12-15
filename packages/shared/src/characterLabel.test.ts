import { describe, expect, test } from 'bun:test'
import { LABEL_DAYS, characterLabel, commentProves, readCharacterLabel } from './characterLabel'

const signer = 'a'.repeat(64)
const player = 'b'.repeat(64)
const now = Date.UTC(2026, 11, 15)
const signed = (nowMs = now) => ({ ...characterLabel(player, 'Knightly', 'Antica', nowMs), pubkey: signer })

describe('character labels', () => {
  test('a label reads back', () => {
    expect(readCharacterLabel(signed(), signer, now)).toEqual({
      pubkey: player,
      name: 'Knightly',
      world: 'Antica',
      issuedAt: now,
      expiresAt: now + LABEL_DAYS * 86_400_000,
    })
  })

  test('only from the signer', () => {
    expect(readCharacterLabel(signed(), 'c'.repeat(64), now)).toBeNull()
  })

  test('not once expired', () => {
    expect(readCharacterLabel(signed(), signer, now + LABEL_DAYS * 86_400_000)).toBeNull()
  })

  test('not one lasting longer than a label is given for', () => {
    const e = signed()
    e.tags = e.tags.map((t) => (t[0] === 'expiration' ? ['expiration', String(Number(t[1]) + 86_400)] : t))
    expect(readCharacterLabel(e, signer, now)).toBeNull()
  })

  test('not without the namespace', () => {
    const e = signed()
    e.tags = e.tags.filter((t) => t[0] !== 'L')
    expect(readCharacterLabel(e, signer, now)).toBeNull()
  })

  test('the comment proves the npub anywhere, any case', () => {
    expect(commentProves('Main of NPUB1ABC, hi', 'npub1abc')).toBe(true)
    expect(commentProves('nothing here', 'npub1abc')).toBe(false)
  })
})
