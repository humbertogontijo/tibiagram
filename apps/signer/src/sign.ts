import { finalizeEvent, getPublicKey } from 'nostr-tools/pure'
import { hexToBytes } from 'nostr-tools/utils'
import type { LabelEvent } from '@tibiagram/shared/characterLabel'

/** The signer key from the Worker secret (64 hex characters), or null when it isn't set. */
export function signerKey(hex: string | undefined): Uint8Array | null {
  return hex && /^[0-9a-f]{64}$/i.test(hex.trim()) ? hexToBytes(hex.trim().toLowerCase()) : null
}

export const signerPubkey = (sk: Uint8Array) => getPublicKey(sk)

/** `e` signed with the signer key. */
export const signEvent = (e: LabelEvent, sk: Uint8Array) => finalizeEvent({ kind: e.kind, created_at: e.created_at, tags: e.tags, content: e.content }, sk)
