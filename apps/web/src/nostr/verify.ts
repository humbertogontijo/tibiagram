/**
 * Verified characters on Nostr (docs/nostr.md, "Character verification"). A character is verified
 * by a label from Tibiagram's signer (apps/signer): the Worker read its tibia.com comment once,
 * found the player's `npub`, and signed "this key owns this character on this world" (NIP-32, kind
 * 1985, `@tibiagram/shared/characterLabel`). Readers trust that one key: they read the labels from
 * the relays with the posts, and never call TibiaData.
 *
 * - The label is kept on the character in the account (`data/verification.ts`), and goes to the
 *   relays only while the player shares ({@link publishMyLabels}).
 * - It lasts 30 days. This browser asks for a new one a week before it runs out
 *   ({@link renewVerifications}, at most once a day), which works only while the `npub` is still in
 *   the comment: a removed code or a sold character stops being verified on its own.
 */
import { verifyEvent } from 'nostr-tools/pure'
import { LABEL_KIND, LABEL_NAMESPACE, readCharacterLabel, type CharacterLabel } from '@tibiagram/shared/characterLabel'
import { getCharacters, updateCharacter, type Character } from '../data/characters'
import { RENEW_BEFORE_MS, verificationOf, type SignedLabel } from '../data/verification'
import { SIGNER_PUBKEY, SIGNER_URL } from '../lib/workers'
import { tagValue, type SignedEvent } from '../share/event'
import { broughtKey, ensureKey, pubkeyOf, publish, query, signAs } from './client'
import { nostrSettings } from './settings'

export type VerifiedCharacter = { name: string; world: string }

// ---- reading other players' labels

const CACHE_KEY = 'tibiagram.nostrLabels'
/** How long what the relays said about a key is kept: labels found, a day; none found, an hour. */
const FOUND_MS = 24 * 3_600_000
const NONE_MS = 3_600_000
/** Keys asked for in one relay filter. */
const KEYS_PER_QUERY = 100

type Cached = { at: number; chars: (VerifiedCharacter & { until: number })[] }

function readCache(): Record<string, Cached> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, Cached>
  } catch {
    return {}
  }
}
function writeCache(c: Record<string, Cached>) {
  const now = Date.now()
  const kept = Object.fromEntries(Object.entries(c).filter(([, v]) => now - v.at < (v.chars.length ? FOUND_MS : NONE_MS)))
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(kept))
  } catch {
    // Not kept: read again next time.
  }
}

const isFresh = (v: Cached | undefined, now: number) => !!v && now - v.at < (v.chars.length ? FOUND_MS : NONE_MS)

/** What this browser already knows, without asking anything: labels read from the relays, and the account's own. */
export function knownVerified(): Map<string, VerifiedCharacter[]> {
  const now = Date.now()
  const out = new Map<string, VerifiedCharacter[]>()
  const add = (pk: string, c: VerifiedCharacter) => {
    const list = out.get(pk) ?? []
    if (!list.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) out.set(pk, [...list, c])
  }
  for (const [pk, v] of Object.entries(readCache())) {
    if (!isFresh(v, now)) continue
    for (const c of v.chars) if (c.until > now) add(pk, { name: c.name, world: c.world })
  }
  for (const c of ownCharacters()) {
    const l = verificationOf(c, undefined, now)
    if (l) add(l.pubkey, { name: l.name, world: l.world })
  }
  return out
}

/** The verified characters of `pubkeys`: the signer's labels on the relays, for the keys not read lately. */
export async function verifyAuthors(pubkeys: string[]): Promise<Map<string, VerifiedCharacter[]>> {
  const now = Date.now()
  const cache = readCache()
  const todo = [...new Set(pubkeys)].filter((pk) => !isFresh(cache[pk], now))
  for (let i = 0; i < todo.length; i += KEYS_PER_QUERY) {
    const keys = todo.slice(i, i + KEYS_PER_QUERY)
    let found: SignedEvent[]
    try {
      found = await query({ kinds: [LABEL_KIND], authors: [SIGNER_PUBKEY], '#L': [LABEL_NAMESPACE], '#p': keys })
    } catch {
      continue // The relays can't be reached: say nothing, and don't remember it.
    }
    const byKey = new Map<string, CharacterLabel[]>(keys.map((k) => [k, []]))
    for (const e of found) {
      const l = readCharacterLabel(e, SIGNER_PUBKEY, now)
      if (l && byKey.has(l.pubkey)) byKey.get(l.pubkey)!.push(l)
    }
    const fresh = readCache()
    for (const [pk, labels] of byKey) {
      // The newest label per character: a character moved to another world says so in its newest.
      const newest = new Map<string, CharacterLabel>()
      for (const l of labels) if ((newest.get(l.name.toLowerCase())?.issuedAt ?? -1) < l.issuedAt) newest.set(l.name.toLowerCase(), l)
      fresh[pk] = { at: now, chars: [...newest.values()].map((l) => ({ name: l.name, world: l.world, until: l.expiresAt })) }
    }
    writeCache(fresh)
  }
  return knownVerified()
}

// ---- the player's own characters

const ownCharacters = (): Character[] => getCharacters().filter((c) => c.source.kind !== 'shared')

/** Character `id`'s key; with none yet, one made here (verifying needs one: the comment proves it). */
export const keyForVerifying = (id: string): Promise<string> => ensureKey(id)

export type VerifyResult = { ok: true; label: CharacterLabel } | { ok: false; reason: 'noKey' | 'notFound' | 'noProof' | 'busy' | 'failed' }

/** Asks the signer for `name`'s label for `pubkey`; the label, checked, or why not. */
async function requestLabel(pubkey: string, name: string): Promise<{ ok: true; event: SignedLabel; label: CharacterLabel } | { ok: false; reason: 'notFound' | 'noProof' | 'busy' | 'failed' }> {
  let res: Response
  try {
    res = await fetch(`${SIGNER_URL}/v1/character`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pubkey, name }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    return { ok: false, reason: 'failed' }
  }
  if (res.status === 404) return { ok: false, reason: 'notFound' }
  if (res.status === 403) return { ok: false, reason: 'noProof' }
  if (res.status === 429) return { ok: false, reason: 'busy' }
  if (!res.ok) return { ok: false, reason: 'failed' }
  const event = ((await res.json().catch(() => null)) as { event?: SignedLabel } | null)?.event
  const label = event && verifyEvent(event) ? readCharacterLabel(event, SIGNER_PUBKEY, Date.now()) : null
  if (!event || !label || label.pubkey !== pubkey) return { ok: false, reason: 'failed' }
  return { ok: true, event, label }
}

/** Keeps `event` on the character (and the world tibia.com says it is on now). */
function keepLabel(id: string, event: SignedLabel, label: CharacterLabel) {
  updateCharacter(id, (c) => ({ ...c, verification: event, ...(label.world && label.world !== c.world ? { world: label.world } : {}) }))
}

/**
 * Verifies one of the player's characters: its tibia.com comment must have the key's `npub`
 * ({@link keyForVerifying}). Keeps the label on the character, and publishes it while sharing.
 */
export async function verifyCharacter(id: string): Promise<VerifyResult> {
  const c = getCharacters().find((x) => x.id === id)
  const pk = c ? await keyForVerifying(c.id).catch(() => null) : null
  if (!c || !pk) return { ok: false, reason: 'noKey' }
  const r = await requestLabel(pk, c.name.trim())
  if (!r.ok) return r
  keepLabel(id, r.event, r.label)
  void publishMyLabels()
  return { ok: true, label: r.label }
}

const RENEW_KEY = 'tibiagram.labelsRenewedAt'
const RENEW_EVERY_MS = 24 * 3_600_000

/**
 * Asks for new labels for the player's characters whose label (for its key) runs out within a week,
 * at most once a day. One the comment no longer proves just runs out.
 */
export async function renewVerifications(): Promise<void> {
  const now = Date.now()
  try {
    if (now - Number(localStorage.getItem(RENEW_KEY) ?? 0) < RENEW_EVERY_MS) return
    localStorage.setItem(RENEW_KEY, String(now))
  } catch {
    return
  }
  for (const c of ownCharacters()) {
    const pk = await pubkeyOf(c.id)
    const v = c.verification
    if (!pk) continue
    // Expired ones too (verificationOf no longer reads them): the comment may still have the npub.
    if (!v || tagValue(v, 'p') !== pk || tagValue(v, 'l')?.toLowerCase() !== c.name.trim().toLowerCase()) continue
    if (Number(tagValue(v, 'expiration')) * 1000 - now > RENEW_BEFORE_MS) continue
    const r = await requestLabel(pk, c.name.trim())
    if (r.ok) keepLabel(c.id, r.event, r.label)
  }
  await publishMyLabels()
}

// ---- publishing

const SENT_KEY = 'tibiagram.nostrLabelsSent'

/**
 * While the player shares: sends their characters' labels (each for its own key) that weren't sent
 * yet, and, for each key made here, a profile named after its verified character. `force` sends the
 * labels again (same event id; relays keep one copy): for when sharing turns on after verifying, or
 * a day post goes out and readers need the label on the relays.
 */
export async function publishMyLabels(force = false): Promise<void> {
  if (!nostrSettings().share) return
  let sent: { labels?: string[]; profiles?: string[] }
  try {
    sent = JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}') as typeof sent
  } catch {
    sent = {}
  }
  const labels = new Set(sent.labels ?? [])
  const profiles = new Set(sent.profiles ?? [])
  for (const c of ownCharacters()) {
    const pk = await pubkeyOf(c.id)
    const label = pk ? verificationOf(c, pk) : null
    if (!pk || !label) continue
    const out: SignedEvent[] = []
    const labelId = c.verification!.id
    if (force || !labels.has(labelId)) out.push(c.verification! as SignedEvent)
    // A profile only for a key made here: a player's own Nostr profile is theirs to name.
    const profileName = `${pk}|${label.name}|${label.world}`
    if (!broughtKey(c.id) && (force || !profiles.has(profileName))) {
      const profile = await signAs(c.id, {
        kind: 0,
        created_at: Math.floor(Date.now() / 1000),
        tags: [],
        content: JSON.stringify({ name: label.name, about: `${label.name} (${label.world}) on Tibiagram` }),
      })
      if (profile) out.push(profile)
    }
    if (!out.length) continue
    // Only remember when every event left the outbox: otherwise try again next time.
    const took = await publish(out)
    if (took === out.length) {
      if (out.some((e) => e.id === labelId)) labels.add(labelId)
      if (out.some((e) => e.kind === 0)) profiles.add(profileName)
    }
  }
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify({ labels: [...labels], profiles: [...profiles] }))
  } catch {
    // Sent again next time: relays keep one copy per id.
  }
}
