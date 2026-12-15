import { describe, expect, test } from 'bun:test'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'
import { characterLabel } from '@tibiagram/shared/characterLabel'
import { SIGNER_PUBKEY } from '../lib/workers'
import { coerceLabel, verificationOf, type SignedLabel } from './verification'

const player = 'b'.repeat(64)
const now = Date.now()
// Signed by someone else: verificationOf reads only the signer's (the signature is checked where labels arrive).
const asSigner = (e: SignedLabel): SignedLabel => ({ ...e, pubkey: SIGNER_PUBKEY })
const label = asSigner(finalizeEvent(characterLabel(player, 'Knightly', 'Antica', now), generateSecretKey()) as SignedLabel)

describe('verification', () => {
  test('a stored label survives coercion', () => {
    expect(coerceLabel(JSON.parse(JSON.stringify(label)))).toEqual(JSON.parse(JSON.stringify(label)))
    expect(coerceLabel({ ...label, tags: [[1]] })).toBeUndefined()
    expect(coerceLabel({ ...label, kind: 1 })).toBeUndefined()
  })

  test('verified for this name and key only', () => {
    expect(verificationOf({ name: 'knightly ', verification: label }, player, now)?.world).toBe('Antica')
    expect(verificationOf({ name: 'Knightly', verification: label }, 'c'.repeat(64), now)).toBeNull()
    expect(verificationOf({ name: 'Other', verification: label }, undefined, now)).toBeNull()
    expect(verificationOf({ name: 'Knightly', verification: { ...label, pubkey: 'd'.repeat(64) } }, undefined, now)).toBeNull()
  })
})
