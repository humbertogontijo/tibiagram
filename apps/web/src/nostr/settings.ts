/**
 * The network's settings (Account → Network, docs/nostr.md), kept with the account settings so the
 * account export carries them. Both ways are off by default: nothing is sent, and relays are only
 * asked when the player opens Today's Network → Receive. The Nostr code (`client.ts`, a separate
 * bundle) loads only then, or once a key is in use.
 *
 * - `autoPull`: show what other players share as it comes (live, never kept here). Off (the
 *   default), the player adds it by hand from Today's Network → Receive (`data/imported.ts`).
 * - `share`: share automatically: the player's day on each of their worlds (guide answers they
 *   input, and their Observer's facts) goes out as it grows. Off, only by hand (Network → Send).
 * - `relays`: where to read and publish (public relays that keep NIP-40 expiration).
 * - Keys: one per character (ADR 0009), so what one character posts never links it to the
 *   others. Each character's key is made here when it first needs one (`tibiagram.nostrKeys`,
 *   character id → hex), except the one character a key brought from elsewhere belongs to:
 *   `signer` is that key (an `nsec` in `tibiagram.nostrKey`, a NIP-07 browser extension, or a NIP-46
 *   remote signer in `tibiagram.nostrBunker`) and `keyCharacter` its character. `madeHere`: the site
 *   made that key (before keys were per character, the account's one key lived there).
 * - `follows`: each character's followed keys (hex), published under its own key; what the player
 *   reads uses all of them. `mutes`: keys whose posts never show, on this device.
 */
import { useSyncExternalStore } from 'react'
import { getMainCharacter } from '../data/characters'

export const NOSTR_SETTINGS_KEY = 'tibiagram.nostr'
export const NOSTR_KEY = 'tibiagram.nostrKey'
export const NOSTR_BUNKER = 'tibiagram.nostrBunker'
export const NOSTR_KEYS = 'tibiagram.nostrKeys'

/** Public relays that took our kinds, answered `#d`/`#w` filters and list NIP-40 (checked 2026-12-10). */
export const DEFAULT_RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://offchain.pub', 'wss://nostr.mom']

export type NostrSettings = {
  autoPull: boolean
  share: boolean
  relays: string[]
  signer: 'local' | 'nip07' | 'nip46' | null
  /** The character `signer` belongs to. */
  keyCharacter: string | null
  madeHere: boolean
  /** Character id → the keys it follows. */
  follows: Record<string, string[]>
  mutes: string[]
  /** The player showed their verified characters as one player (kind 36108 links, `social.ts`). */
  linkMine: boolean
}

export const DEFAULT_SETTINGS: NostrSettings = {
  autoPull: false,
  share: false,
  relays: DEFAULT_RELAYS,
  signer: null,
  keyCharacter: null,
  madeHere: false,
  follows: {},
  mutes: [],
  linkMine: false,
}

const HEX64 = /^[0-9a-f]{64}$/
const keys = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === 'string' && HEX64.test(k)))] : [])
export const isRelayUrl = (u: string) => /^wss?:\/\/[^\s/]+[^\s]*$/.test(u)

function parse(raw: string | null): NostrSettings {
  if (!raw) return DEFAULT_SETTINGS
  try {
    const x = JSON.parse(raw) as Partial<NostrSettings> & { followed?: unknown }
    const relays = Array.isArray(x.relays) ? x.relays.filter((r): r is string => typeof r === 'string' && isRelayUrl(r)) : []
    const signer = x.signer === 'local' || x.signer === 'nip07' || x.signer === 'nip46' ? x.signer : null
    // Before keys were per character, the account's key spoke for its main character.
    const keyCharacter = signer ? (typeof x.keyCharacter === 'string' ? x.keyCharacter : (getMainCharacter()?.id ?? null)) : null
    const follows: Record<string, string[]> = {}
    if (x.follows && typeof x.follows === 'object') for (const [id, list] of Object.entries(x.follows)) if (keys(list).length) follows[id] = keys(list)
    if (keyCharacter && !x.follows && keys(x.followed).length) follows[keyCharacter] = keys(x.followed)
    return {
      autoPull: x.autoPull === true,
      share: x.share === true,
      relays: relays.length ? relays : DEFAULT_RELAYS,
      signer,
      keyCharacter,
      madeHere: x.madeHere === true,
      follows,
      mutes: keys(x.mutes),
      linkMine: x.linkMine === true,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

let current = parse(readRaw(NOSTR_SETTINGS_KEY))
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

function subscribe(fn: () => void) {
  listeners.add(fn)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== NOSTR_SETTINGS_KEY && e.key !== NOSTR_KEY && e.key !== NOSTR_BUNKER && e.key !== NOSTR_KEYS) return
    current = { ...parse(readRaw(NOSTR_SETTINGS_KEY)) }
    fn()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

export const nostrSettings = (): NostrSettings => current

/** Changes the settings (merged into what's stored now). */
export function setNostrSettings(change: Partial<NostrSettings> | ((s: NostrSettings) => Partial<NostrSettings>)): void {
  const next = { ...current, ...(typeof change === 'function' ? change(current) : change) }
  current = next
  try {
    localStorage.setItem(NOSTR_SETTINGS_KEY, JSON.stringify(next))
  } catch {
    // Not saved: it applies until the page reloads.
  }
  emit()
}

export function useNostrSettings(): NostrSettings {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULT_SETTINGS)
}

// ---- keys made here, one per character

/** Each character's key made here (character id → secret key, hex). */
export function characterSecrets(): Record<string, string> {
  try {
    const x = JSON.parse(readRaw(NOSTR_KEYS) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(Object.entries(x).filter((e): e is [string, string] => typeof e[1] === 'string' && HEX64.test(e[1])))
  } catch {
    return {}
  }
}

export const characterSecret = (id: string): string | null => characterSecrets()[id] ?? null

export function setCharacterSecret(id: string, hex: string | null): void {
  const all = characterSecrets()
  if (hex) all[id] = hex
  else delete all[id]
  try {
    localStorage.setItem(NOSTR_KEYS, JSON.stringify(all))
  } catch {
    // Not saved.
  }
  current = { ...current }
  emit()
}

// ---- the key brought from elsewhere (`signer`)

/** The secret key brought as an `nsec`, or made here before keys were per character (hex). */
export function localSecret(): string | null {
  const v = readRaw(NOSTR_KEY)
  return v && HEX64.test(v) ? v : null
}

export function setLocalSecret(hex: string | null): void {
  try {
    if (hex) localStorage.setItem(NOSTR_KEY, hex)
    else localStorage.removeItem(NOSTR_KEY)
  } catch {
    // Not saved.
  }
  // A new object, so `useNostrSettings` readers render again.
  current = { ...current }
  emit()
}

// ---- the remote signer (NIP-46)

/** A remote signer: its `bunker://` address, this browser's session key with it (hex), and the player's public key. */
export type BunkerSession = { url: string; client: string; pubkey: string }

export function bunkerSession(): BunkerSession | null {
  try {
    const x = JSON.parse(readRaw(NOSTR_BUNKER) ?? 'null') as Partial<BunkerSession> | null
    return x && typeof x.url === 'string' && typeof x.client === 'string' && HEX64.test(x.client) && typeof x.pubkey === 'string' && HEX64.test(x.pubkey)
      ? { url: x.url, client: x.client, pubkey: x.pubkey }
      : null
  } catch {
    return null
  }
}

export function setBunkerSession(b: BunkerSession | null): void {
  try {
    if (b) localStorage.setItem(NOSTR_BUNKER, JSON.stringify(b))
    else localStorage.removeItem(NOSTR_BUNKER)
  } catch {
    // Not saved.
  }
  current = { ...current }
  emit()
}

/** Every key any of the player's characters follows: what the player reads with. */
export const allFollowed = (s: NostrSettings): string[] => [...new Set(Object.values(s.follows).flat())]

/** The characters (ids) that follow `pubkey`. */
export const followersAmongMine = (s: NostrSettings, pubkey: string): string[] => Object.keys(s.follows).filter((id) => s.follows[id]!.includes(pubkey))

const without = (follows: Record<string, string[]>, pubkey: string) =>
  Object.fromEntries(Object.entries(follows).map(([id, list]) => [id, list.filter((k) => k !== pubkey)]).filter(([, list]) => list.length))

/**
 * `character` follows `pubkey` (following unmutes), or, off, none of the player's characters does:
 * unfollowing is about the player, not one character.
 */
export function setFollowed(character: string, pubkey: string, on: boolean): void {
  setNostrSettings((s) => ({
    follows: on ? { ...s.follows, [character]: [...new Set([...(s.follows[character] ?? []), pubkey])] } : without(s.follows, pubkey),
    mutes: on ? s.mutes.filter((k) => k !== pubkey) : s.mutes,
  }))
}

/** Mutes `pubkey` (nothing of theirs shows) or unmutes; muting unfollows. */
export function setMuted(pubkey: string, on: boolean): void {
  setNostrSettings((s) => ({
    mutes: on ? [...new Set([...s.mutes, pubkey])] : s.mutes.filter((k) => k !== pubkey),
    follows: on ? without(s.follows, pubkey) : s.follows,
  }))
}

/** A key shown without the Nostr bundle: its first and last hex digits. */
export const shortKey = (pubkey: string) => `${pubkey.slice(0, 6)}…${pubkey.slice(-4)}`
