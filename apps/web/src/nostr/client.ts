/**
 * The Nostr client: the player's key, signing, the relays, the outbox. Its own bundle (it pulls in
 * nostr-tools), loaded with `import()` only when the network is used (a switch on, a key in use, Today's
 * Network button).
 *
 * - Keys: one per character (ADR 0009), made here when a character first needs one; one character
 *   may use a key brought from elsewhere instead: an `nsec`, a NIP-07 browser extension
 *   (`window.nostr`), or a NIP-46 remote signer (a `bunker://` address, e.g. from a phone app). The
 *   last two sign without the site ever holding the key. The player acts as the character selected
 *   in the account menu.
 * - Publishing: signed events go to an outbox in this browser and out to the relays when online;
 *   ones that expired before they could go are dropped. Readings signed offline go out later.
 * - Relays: expiring events only go to relays whose NIP-11 document lists NIP-40. How each one is
 *   doing (answered, unreachable, took or turned down a post) is noted for Account (`relayHealth.ts`).
 */
import { finalizeEvent, generateSecretKey, getEventHash, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import { SimplePool } from 'nostr-tools/pool'
import * as nip19 from 'nostr-tools/nip19'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'
import type { Filter } from 'nostr-tools/filter'
import { KIND, tagValue, tagValues, type ShareEvent, type SignedEvent } from '../share/event'
import { getActiveCharacter, getCharacters, type Character } from '../data/characters'
import { bunkerSession, characterSecret, isRelayUrl, localSecret, nostrSettings, setBunkerSession, setCharacterSecret, setLocalSecret, setNostrSettings } from './settings'
import type { BunkerSigner } from 'nostr-tools/nip46'
import { setProfileLists } from './profileLists'
import { noteRelay } from './relayHealth'

const OUTBOX_KEY = 'tibiagram.nostrOutbox'
/** How long a query waits for slow relays. */
const QUERY_WAIT_MS = 4_000

type Nip07 = { getPublicKey(): Promise<string>; signEvent(e: ShareEvent & { pubkey?: string }): Promise<SignedEvent> }
const extension = (): Nip07 | null => ((globalThis as { nostr?: Nip07 }).nostr ?? null)

// ---- identity: one key per character (ADR 0009)

let extensionKey: string | null = null

/** The player's own characters (not shared copies of someone else's). */
const ownCharacters = (): Character[] => getCharacters().filter((c) => c.source.kind !== 'shared')

/**
 * The character the player acts as: the one selected in the account menu, when it is theirs. Follows,
 * votes, comments and posts are that character's.
 */
export function actingCharacter(): Character | null {
  const c = getActiveCharacter()
  return c && c.source.kind !== 'shared' ? c : null
}

/** Whether `id`'s key is the one brought from elsewhere (an `nsec`, an extension, a bunker). */
const usesSigner = (id: string) => {
  const s = nostrSettings()
  return s.signer != null && s.keyCharacter === id
}

/** Whether `id`'s key came from elsewhere: its own Nostr lists count, and the site leaves its profile alone. */
export const broughtKey = (id: string) => usesSigner(id) && !nostrSettings().madeHere

/** The secret key (hex) `id` signs with here, when the site holds it. */
function secretOf(id: string): string | null {
  if (usesSigner(id)) return nostrSettings().signer === 'local' ? localSecret() : null
  return characterSecret(id)
}

/** `id`'s public key (hex), or null when it has none yet. Asks the extension once. */
export async function pubkeyOf(id: string): Promise<string | null> {
  const s = nostrSettings()
  if (usesSigner(id)) {
    if (s.signer === 'nip46') return bunkerSession()?.pubkey ?? null
    if (s.signer === 'nip07') {
      if (extensionKey) return extensionKey
      const ext = extension()
      if (!ext) return null
      try {
        extensionKey = await ext.getPublicKey()
        return extensionKey
      } catch {
        return null
      }
    }
  }
  const sk = secretOf(id)
  return sk ? getPublicKey(hexToBytes(sk)) : null
}

/** `id`'s public key, making it a key here when it has none. */
export async function ensureKey(id: string): Promise<string> {
  const had = await pubkeyOf(id)
  if (had) return had
  const sk = bytesToHex(generateSecretKey())
  setCharacterSecret(id, sk)
  return getPublicKey(hexToBytes(sk))
}

/** The acting character's public key, or null without one (or without a key yet). */
export async function myPubkey(): Promise<string | null> {
  const c = actingCharacter()
  return c ? pubkeyOf(c.id) : null
}

/** Each of the player's keys (hex) → its character: what they send is never received back. */
export async function myKeys(): Promise<Map<string, Character>> {
  const out = new Map<string, Character>()
  for (const c of ownCharacters()) {
    const pk = await pubkeyOf(c.id)
    if (pk) out.set(pk, c)
  }
  return out
}

/** Uses a secret key the player brings (`nsec…` or hex) for character `id`; false when it isn't one. */
export function importLocalKey(id: string, text: string): boolean {
  const t = text.trim()
  let hex: string | null = null
  if (/^[0-9a-f]{64}$/i.test(t)) hex = t.toLowerCase()
  else {
    try {
      const d = nip19.decode(t)
      if (d.type === 'nsec') hex = bytesToHex(d.data)
    } catch {
      hex = null
    }
  }
  if (!hex) return false
  forgetSigner()
  setLocalSecret(hex)
  setNostrSettings({ signer: 'local', keyCharacter: id, madeHere: false })
  setProfileLists(null)
  return true
}

/** The secret key of character `id` (hex), when the site holds it: to copy as an `nsec`. */
export const secretHexOf = (id: string) => secretOf(id)

/** Stops using the key brought from elsewhere (its character gets a key made here when it next needs one). */
export function forgetSigner(): void {
  extensionKey = null
  const s = nostrSettings()
  if (s.signer === 'local') setLocalSecret(null)
  if (s.signer === 'nip46') {
    void bunker?.close().catch(() => {})
    bunker = null
    setBunkerSession(null)
  }
  setNostrSettings({ signer: null, keyCharacter: null, madeHere: false })
  setProfileLists(null)
}

/** Forgets character `id`'s key: the brought one, or the one made here. */
export function forgetKey(id: string): void {
  if (usesSigner(id)) forgetSigner()
  else setCharacterSecret(id, null)
}

/** Character `id` signs with the browser extension (NIP-07). */
export function chooseExtension(id: string): void {
  forgetSigner()
  setNostrSettings({ signer: 'nip07', keyCharacter: id, madeHere: false })
  setProfileLists(null)
}

// ---- the remote signer (NIP-46)

let bunker: BunkerSigner | null = null

/** The remote signer for the stored session, made once (it reconnects to the bunker's relays by itself). */
async function bunkerSigner(): Promise<BunkerSigner | null> {
  const b = bunkerSession()
  if (!b) return null
  if (bunker) return bunker
  const { BunkerSigner, parseBunkerInput } = await import('nostr-tools/nip46')
  const bp = await parseBunkerInput(b.url)
  if (!bp) return null
  bunker = BunkerSigner.fromBunker(hexToBytes(b.client), bp, { pool: getPool(), onauth: openAuth })
  return bunker
}

/** A bunker that wants the player to approve in its own page. */
const openAuth = (url: string) => void window.open(url, '_blank', 'noopener,width=480,height=640')

/**
 * Connects a remote signer from a `bunker://…` address (or a NIP-05 name that points to one) and
 * uses it for character `id`. Resolves with the player's public key; rejects when it isn't one or the bunker said no.
 */
export async function connectBunker(id: string, input: string): Promise<string> {
  const { BunkerSigner, parseBunkerInput, toBunkerURL } = await import('nostr-tools/nip46')
  const bp = await parseBunkerInput(input.trim())
  if (!bp) throw new Error('not a bunker')
  const client = generateSecretKey()
  const signer = BunkerSigner.fromBunker(client, bp, { pool: getPool(), onauth: openAuth })
  try {
    await signer.connect({ name: 'Tibiagram', url: location.origin })
    const pubkey = await signer.getPublicKey()
    forgetSigner()
    bunker = signer
    // The one-time secret is spent by connecting: what's kept is the bunker and this session's key.
    setBunkerSession({ url: toBunkerURL({ ...bp, secret: null }), client: bytesToHex(client), pubkey })
    setNostrSettings({ signer: 'nip46', keyCharacter: id, madeHere: false })
    setProfileLists(null)
    return pubkey
  } catch (err) {
    void signer.close().catch(() => {})
    throw err
  }
}

export const npub = (hex: string) => nip19.npubEncode(hex)
export const nsec = (hex: string) => nip19.nsecEncode(hexToBytes(hex))
export const shortNpub = (hex: string) => {
  const n = npub(hex)
  return `${n.slice(0, 10)}…${n.slice(-4)}`
}

/** A public key from `npub…` or hex; null when it is neither. */
export function parsePubkey(text: string): string | null {
  const t = text.trim()
  if (/^[0-9a-f]{64}$/i.test(t)) return t.toLowerCase()
  try {
    const d = nip19.decode(t)
    if (d.type === 'npub') return d.data
    if (d.type === 'nprofile') return d.data.pubkey
  } catch {
    // Not one.
  }
  return null
}

// ---- signing

/** Signs `e` as character `id`; null when it has no key (or the extension or bunker said no). */
export async function signAs(id: string, e: ShareEvent): Promise<SignedEvent | null> {
  const template = { kind: e.kind, created_at: e.created_at, tags: e.tags, content: e.content }
  const s = nostrSettings()
  if (usesSigner(id) && s.signer === 'nip46') {
    try {
      const out = await (await bunkerSigner())?.signEvent(template)
      return out && verifyEvent(out) ? (out as SignedEvent) : null
    } catch {
      return null
    }
  }
  if (usesSigner(id) && s.signer === 'nip07') {
    const ext = extension()
    if (!ext) return null
    try {
      const out = await ext.signEvent(template)
      return verifyEvent(out) ? out : null
    } catch {
      return null
    }
  }
  const sk = secretOf(id)
  return sk ? (finalizeEvent(template, hexToBytes(sk)) as SignedEvent) : null
}

/** Signs `e` as the acting character; null without one. */
export async function sign(e: ShareEvent): Promise<SignedEvent | null> {
  const c = actingCharacter()
  return c ? signAs(c.id, e) : null
}

/**
 * Signs `e` with the acting character's key when the site holds it (no extension prompt): for
 * links. Unsigned without one.
 */
export function signSilently(e: ShareEvent): ShareEvent {
  const c = actingCharacter()
  const sk = c ? secretOf(c.id) : null
  return sk ? finalizeEvent({ kind: e.kind, created_at: e.created_at, tags: e.tags, content: e.content }, hexToBytes(sk)) : e
}

// ---- relays

let pool: SimplePool | null = null
function getPool(): SimplePool {
  if (pool) return pool
  // Reconnecting resumes live subscriptions (from their last event) after a dropped connection.
  pool = new SimplePool({ enableReconnect: true })
  // Not constructor options in this SimplePool, but public fields it calls.
  pool.onRelayConnectionSuccess = (url) => noteRelay(url, { okAt: Date.now() })
  pool.onRelayConnectionFailure = (url) => noteRelay(url, { failAt: Date.now() })
  return pool
}

const relays = () => nostrSettings().relays

/** What `filter` finds on the relays (and `also`, e.g. a link's relay hints), signatures checked, one per id. */
export async function query(filter: Filter, maxWait = QUERY_WAIT_MS, also: string[] = []): Promise<SignedEvent[]> {
  const found = await getPool().querySync([...new Set([...relays(), ...also])], filter, { maxWait })
  const seen = new Set<string>()
  return (found as SignedEvent[]).filter((e) => !seen.has(e.id) && seen.add(e.id))
}

/**
 * Keeps `filter` open on the relays: `onevent` for each event as it arrives (signatures checked, each
 * id once), `onclose` once every relay closed it or couldn't be reached. Returns the closer.
 */
export function listen(filter: Filter, onevent: (e: SignedEvent) => void, onclose: () => void): () => void {
  const seen = new Set<string>()
  const sub = getPool().subscribeMany(relays(), filter, {
    onevent: (e) => {
      if (seen.has(e.id)) return
      seen.add(e.id)
      onevent(e as SignedEvent)
    },
    onclose: () => onclose(),
  })
  return () => sub.close()
}

const nip11 = new Map<string, Promise<boolean>>()
/** Whether a relay's NIP-11 document lists NIP-40 (expiration); false when it can't be read. */
function keepsExpiration(url: string): Promise<boolean> {
  let hit = nip11.get(url)
  if (!hit) {
    hit = fetch(url.replace(/^ws/, 'http'), { headers: { Accept: 'application/nostr+json' }, signal: AbortSignal.timeout(5_000) })
      .then((r) => (r.ok ? (r.json() as Promise<{ supported_nips?: unknown }>) : null))
      .then((d) => Array.isArray(d?.supported_nips) && d.supported_nips.includes(40))
      .catch(() => false)
    void hit.then((expiry) => noteRelay(url, { expiry }))
    nip11.set(url, hit)
  }
  return hit
}

/**
 * Sends one signed event; true as soon as one relay took it (the others go on by themselves, so a
 * slow or dead relay never holds it up), false when none did.
 */
async function send(e: SignedEvent): Promise<boolean> {
  const all = relays()
  const to = tagValue(e, 'expiration') ? (await Promise.all(all.map(async (r) => ((await keepsExpiration(r)) ? r : null)))).filter((r): r is string => !!r) : all
  if (!to.length) return false
  const sends = getPool().publish(to, e)
  sends.forEach((p, i) =>
    p.then(
      () => noteRelay(to[i]!, { tookAt: Date.now() }),
      (err: unknown) => {
        // Unreachable is noted by the pool; anything else is the relay saying no (or not answering).
        const why = err instanceof Error ? err.message : String(err)
        if (!why.startsWith('connection failure')) noteRelay(to[i]!, { refusedAt: Date.now(), refused: why.slice(0, 160) })
      },
    ),
  )
  return Promise.any(sends).then(
    () => true,
    () => false,
  )
}

/**
 * The event a NIP-19 code points at (`naddr…`, `nevent…`, `note…`: how other Nostr apps link to a
 * post, NIP-89), from the relays and the code's hints; the newest for an address. Null when it isn't
 * such a code or no relay has it.
 */
export async function fetchCoded(code: string): Promise<SignedEvent | null> {
  let filter: Filter
  let hints: string[] = []
  try {
    const d = nip19.decode(code.trim())
    if (d.type === 'naddr') {
      filter = { kinds: [d.data.kind], authors: [d.data.pubkey], '#d': [d.data.identifier] }
      hints = d.data.relays ?? []
    } else if (d.type === 'nevent') {
      filter = { ids: [d.data.id] }
      hints = d.data.relays ?? []
    } else if (d.type === 'note') filter = { ids: [d.data] }
    else return null
  } catch {
    return null
  }
  const found = await query(filter, QUERY_WAIT_MS, hints.filter((r) => /^wss:\/\//.test(r)).slice(0, 3))
  return found.sort((a, b) => b.created_at - a.created_at)[0] ?? null
}

/**
 * The relays in `pubkey`'s NIP-65 list (kind 10002), the newest one's; none when it has none. For a
 * key brought from elsewhere: its relays can be added to the list here.
 */
export async function relayListOf(pubkey: string): Promise<string[]> {
  const found = await query({ kinds: [KIND.relayList], authors: [pubkey] })
  const newest = found.sort((a, b) => b.created_at - a.created_at)[0]
  const urls = (newest?.tags ?? []).filter((t) => t[0] === 'r' && t[1]).map((t) => t[1]!.trim().replace(/\/+$/, ''))
  return [...new Set(urls.filter(isRelayUrl))]
}

/** How another app (and `/n/…`) links to `e`: an `naddr` for an addressable post, else an `nevent`. */
export const codeOf = (e: SignedEvent) =>
  e.kind >= 30_000 && e.kind < 40_000 ? naddrOf(e) : nip19.neventEncode({ id: e.id, author: e.pubkey, kind: e.kind, relays: relays().slice(0, 2) })

/** A NIP-19 address for an addressable event (`naddr…`), with a relay hint. */
export const naddrOf = (e: SignedEvent) =>
  nip19.naddrEncode({ kind: e.kind, pubkey: e.pubkey, identifier: tagValue(e, 'd') ?? '', relays: relays().slice(0, 2) })

// ---- the outbox

function readOutbox(): SignedEvent[] {
  try {
    const raw = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? (raw as SignedEvent[]) : []
  } catch {
    return []
  }
}
function writeOutbox(list: SignedEvent[]) {
  try {
    if (list.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(list))
    else localStorage.removeItem(OUTBOX_KEY)
  } catch {
    // Not kept: what's in memory still goes out this time.
  }
}

const expiredNow = (e: ShareEvent) => {
  const x = tagValue(e, 'expiration')
  return x != null && Number(x) * 1000 <= Date.now()
}

/**
 * What a newer event replaces (NIP-01): a replaceable kind (0, 3, 10000–19999) by author and kind,
 * an addressable one (30000–39999) by author, kind and `d`. Others (votes) replace nothing.
 */
function slotOf(e: SignedEvent): string {
  if (e.kind === 0 || e.kind === 3 || (e.kind >= 10_000 && e.kind < 20_000)) return `${e.kind}:${e.pubkey}`
  if (e.kind >= 30_000 && e.kind < 40_000) return `${e.kind}:${e.pubkey}:${tagValue(e, 'd') ?? ''}`
  return e.id
}

/**
 * Queues signed events (a newer one replaces a queued older one it would replace on a relay; a
 * deletion drops what it deletes) and sends what's queued. Returns how many of `events` a relay
 * took; the rest stay queued for later.
 */
export async function publish(events: SignedEvent[]): Promise<number> {
  const fresh = new Set([...events.map(slotOf), ...events.filter((e) => e.kind === KIND.deletion).flatMap((e) => tagValues(e, 'a'))])
  writeOutbox([...readOutbox().filter((e) => !fresh.has(slotOf(e))), ...events])
  await flush()
  const left = new Set(readOutbox().map((e) => e.id))
  return events.filter((e) => !left.has(e.id)).length
}

let flushing: Promise<void> | null = null
let again = false
/**
 * Sends what the outbox holds; keeps what no relay took, drops what expired. Called while sending,
 * it sends once more after, so what was just queued never waits for a later call.
 */
export function flush(): Promise<void> {
  if (flushing) {
    again = true
    return flushing
  }
  flushing = (async () => {
    try {
      do {
        again = false
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return
        const queued = readOutbox().filter((e) => !expiredNow(e))
        // All at once: each waits only for its first relay.
        const took = await Promise.all(queued.map((e) => send(e).catch(() => false)))
        // What was queued meanwhile stays too.
        const sent = new Set(queued.filter((_, i) => took[i]).map((e) => e.id))
        writeOutbox(readOutbox().filter((e) => !sent.has(e.id) && !expiredNow(e)))
      } while (again)
    } finally {
      flushing = null
    }
  })()
  return flushing
}

if (typeof window !== 'undefined') window.addEventListener('online', () => void flush())

export { getEventHash }
