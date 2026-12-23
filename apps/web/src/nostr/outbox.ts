/**
 * The outbox: signed posts no relay took yet, kept in this browser (`tibiagram.nostrOutbox`) until one
 * does. In the main bundle, without nostr-tools, so Network → Send can show what's waiting and
 * `hooks.ts` knows whether there is anything to send again; `client.ts` fills and empties it.
 */
import { useSyncExternalStore } from 'react'
import { worldDayTag } from '../share/day'
import { KIND, tagValue, type SignedEvent } from '../share/event'

const OUTBOX_KEY = 'tibiagram.nostrOutbox'

const NONE: SignedEvent[] = []
let cache: { raw: string | null; list: SignedEvent[] } = { raw: null, list: NONE }

/** What's waiting, oldest first. The same array until it changes: never change it in place. */
export function readOutbox(): SignedEvent[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(OUTBOX_KEY)
  } catch {
    return NONE
  }
  if (cache.raw === raw) return cache.list
  let list = NONE
  try {
    const v = JSON.parse(raw ?? '[]') as unknown
    if (Array.isArray(v)) list = v as SignedEvent[]
  } catch {
    // Started again.
  }
  cache = { raw, list }
  return list
}

const listeners = new Set<() => void>()

export function writeOutbox(list: SignedEvent[]): void {
  try {
    if (list.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(list))
    else localStorage.removeItem(OUTBOX_KEY)
  } catch {
    // Not kept: what's in memory still goes out this time.
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  // Another tab sent or queued something.
  const onStorage = (e: StorageEvent) => {
    if (e.key === OUTBOX_KEY || e.key === null) fn()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

export const useOutbox = (): SignedEvent[] => useSyncExternalStore(subscribe, readOutbox)

/** Whether `e` is the player's post of `world`'s `day`. */
export const isDayPost = (e: SignedEvent, world: string, day: string) => e.kind === KIND.day && tagValue(e, 'd') === worldDayTag(world, day)
