/**
 * What this browser last shared of each of the player's characters (its snapshot's packed content
 * and when): the baseline milestones are found against (`lib/milestones.ts`), and whether the
 * character page should suggest sharing. Main bundle, no nostr-tools; `progress.ts` writes it.
 * Moves with the account export (`data/accountSettings.ts`).
 */
import { useSyncExternalStore } from 'react'

export const PROGRESS_KEY = 'tibiagram.nostrProgress'

/** `content`: the snapshot as sent (packed); `dismissed`: the milestones the player said "not now" to. */
export type SharedProgress = { at: number; content: string; dismissed?: string }

let cache: { raw: string | null; value: Record<string, SharedProgress> } | null = null
function readAll(): Record<string, SharedProgress> {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(PROGRESS_KEY)
  } catch {
    return cache?.value ?? {}
  }
  if (cache?.raw === raw) return cache.value
  let value: Record<string, SharedProgress> = {}
  try {
    const x = JSON.parse(raw ?? '{}') as unknown
    if (x && typeof x === 'object') value = x as Record<string, SharedProgress>
  } catch {
    value = {}
  }
  cache = { raw, value }
  return value
}

const listeners = new Set<() => void>()

export const lastShared = (id: string): SharedProgress | null => readAll()[id] ?? null

export function setLastShared(id: string, change: Partial<SharedProgress>): void {
  const all = readAll()
  const had: SharedProgress = all[id] ?? { at: 0, content: '' }
  const next = { ...all, [id]: { ...had, ...change } }
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next))
  } catch {
    // Not kept: the card suggests sharing again.
  }
  cache = null
  listeners.forEach((fn) => fn())
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useLastShared(id: string): SharedProgress | null {
  return useSyncExternalStore(subscribe, () => readAll()[id] ?? null, () => null)
}
