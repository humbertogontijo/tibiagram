/**
 * Verified characters: a character in the account is verified when it carries a label from
 * Tibiagram's signer (apps/signer, `@tibiagram/shared/characterLabel`) that is still current and is
 * for this character's name. The label names the Nostr key whose `npub` was in the character's
 * tibia.com comment, so Nostr (`nostr/verify.ts`) shows the player's characters by name; it is
 * published to the relays only once the player shares there.
 *
 * Getting and renewing a label needs the Nostr key, so that lives in the lazy Nostr bundle
 * (`nostr/verify.ts`); reading one doesn't.
 */
import { LABEL_KIND, readCharacterLabel, type CharacterLabel, type LabelEvent } from '@tibiagram/shared/characterLabel'
import { SIGNER_PUBKEY } from '../lib/workers'
import type { Character } from './characters'

export type SignedLabel = LabelEvent & { id: string; pubkey: string; sig: string }

/** A label is renewed when it has less than this left. */
export const RENEW_BEFORE_MS = 7 * 86_400_000

const str = (v: unknown): v is string => typeof v === 'string'

/** A stored label, shape-checked (character files are untrusted input). */
export function coerceLabel(v: unknown): SignedLabel | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  if (o.kind !== LABEL_KIND || typeof o.created_at !== 'number' || !str(o.id) || !str(o.pubkey) || !str(o.sig) || !str(o.content)) return undefined
  if (!Array.isArray(o.tags) || !o.tags.every((t) => Array.isArray(t) && t.every(str))) return undefined
  return { kind: o.kind, created_at: o.created_at, tags: o.tags as string[][], content: o.content, id: o.id, pubkey: o.pubkey, sig: o.sig }
}

/**
 * What the character's label says, when it is current and names this character; with `pubkey`,
 * only when it is for that key (a label for a key the player no longer uses doesn't count).
 */
export function verificationOf(c: Pick<Character, 'name' | 'verification'>, pubkey?: string | null, nowMs = Date.now()): CharacterLabel | null {
  if (!c.verification) return null
  const l = readCharacterLabel(c.verification, SIGNER_PUBKEY, nowMs)
  if (!l || l.name.toLowerCase() !== c.name.trim().toLowerCase()) return null
  if (pubkey !== undefined && l.pubkey !== pubkey) return null
  return l
}
