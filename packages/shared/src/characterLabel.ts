/**
 * A verified Tibia character, as the signing Worker (apps/signer) vouches for it: a NIP-32 label
 * (kind 1985) signed by Tibiagram's signer key, saying "this Nostr key owns this character on this
 * world". The Worker checks the character's tibia.com comment once (it must have the key's `npub`)
 * and signs; readers check only the signature and the author, never TibiaData.
 *
 *     kind 1985, pubkey <signer>
 *     ["L", "tibia.character"]
 *     ["l", "<Name>", "tibia.character"]
 *     ["p", "<player's pubkey>"]
 *     ["world", "<World>"]
 *     ["expiration", "<now + 30 days>"]   NIP-40
 *
 * A label lasts {@link LABEL_DAYS} days. The player's own browser asks for a new one before it runs
 * out, which works only while the `npub` is still in the comment: a sold character, or a removed
 * code, stops being verified within that time.
 *
 * Shared by the Worker (which builds labels) and the site (which reads them).
 */

export const LABEL_KIND = 1985
export const LABEL_NAMESPACE = 'tibia.character'
export const LABEL_DAYS = 30

/** The parts of a Nostr event a label needs (the site's `ShareEvent` and nostr-tools' events fit). */
export type LabelEvent = { kind: number; created_at: number; tags: string[][]; content: string; pubkey?: string }

export type CharacterLabel = {
  /** The player's key (hex). */
  pubkey: string
  /** The character as tibia.com writes it. */
  name: string
  world: string
  /** Unix ms. */
  issuedAt: number
  /** Unix ms. */
  expiresAt: number
}

const HEX64 = /^[0-9a-f]{64}$/

/** The unsigned label for `pubkey` owning `name` on `world`, issued at `nowMs`. */
export function characterLabel(pubkey: string, name: string, world: string, nowMs: number): LabelEvent {
  const now = Math.floor(nowMs / 1000)
  return {
    kind: LABEL_KIND,
    created_at: now,
    tags: [
      ['L', LABEL_NAMESPACE],
      ['l', name, LABEL_NAMESPACE],
      ['p', pubkey],
      ['world', world],
      ['expiration', String(now + LABEL_DAYS * 86_400)],
      ['alt', `${name} (${world}) on Tibia is verified for this Nostr key`],
    ],
    content: '',
  }
}

/**
 * What a label says, when it is one, signed by `signer` and not expired at `nowMs`; else null.
 * The signature itself is the caller's to check (the site's relay client checks every event).
 */
export function readCharacterLabel(e: LabelEvent, signer: string, nowMs: number): CharacterLabel | null {
  if (e.kind !== LABEL_KIND || e.pubkey !== signer) return null
  const tag = (name: string) => e.tags.find((t) => t[0] === name)
  if (tag('L')?.[1] !== LABEL_NAMESPACE) return null
  const l = e.tags.find((t) => t[0] === 'l' && t[2] === LABEL_NAMESPACE)
  const pubkey = tag('p')?.[1]
  const world = tag('world')?.[1]
  const expires = Number(tag('expiration')?.[1])
  if (!l?.[1] || !pubkey || !HEX64.test(pubkey) || !world || !Number.isFinite(expires)) return null
  const expiresAt = expires * 1000
  const issuedAt = e.created_at * 1000
  // Not expired, and no longer than a label is given for (or issued in the future).
  if (expiresAt <= nowMs || issuedAt > nowMs + 600_000 || expiresAt - issuedAt > LABEL_DAYS * 86_400_000 + 60_000) return null
  return { pubkey, name: l[1], world, issuedAt, expiresAt }
}

/** Whether a tibia.com comment proves the key whose `npub` this is (anywhere in it, any case). */
export const commentProves = (comment: string, npub: string) => comment.toLowerCase().includes(npub.toLowerCase())
