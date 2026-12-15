/**
 * What the player read off the game's Market (input from the game, `components/MarketInput.tsx`),
 * per world: each item's newest reading, kept in this browser for {@link KEEP_DAYS} days (as long as
 * a day post). Today's go into the player's day post (`nostr/publishing.ts`) when they share.
 */
import { useSyncExternalStore } from 'react'
import type { MarketReading } from '../share/kinds/market'
import { serverDay, worldKey } from '../share/day'

const KEY = 'tibiagram.marketReadings.v1'
const KEEP_DAYS = 45
const DAY_MS = 86_400_000

type Stored = Record<string, MarketReading[]>

let cache: { raw: string | null; value: Stored } | null = null

function read(): Stored {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    /* storage unavailable */
  }
  if (cache?.raw === raw) return cache.value
  let value: Stored = {}
  try {
    const parsed = JSON.parse(raw ?? '{}') as Stored
    if (parsed && typeof parsed === 'object') value = parsed
  } catch {
    /* started again */
  }
  cache = { raw, value }
  return value
}

const listeners = new Set<() => void>()

function write(next: Stored) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* not kept: shown until the page closes */
    cache = { raw: cache?.raw ?? null, value: next }
  }
  listeners.forEach((fn) => fn())
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const NONE: MarketReading[] = []

/** The player's readings on `world`, each item's newest. */
export function myMarket(world: string): MarketReading[] {
  return read()[worldKey(world)] ?? NONE
}

/** The player's readings on `world` today (since server save): what their day post carries. */
export function myMarketToday(world: string, nowMs = Date.now()): MarketReading[] {
  const day = serverDay(nowMs)
  return myMarket(world).filter((r) => serverDay(Date.parse(r.at)) === day)
}

/** Keeps `reading` as the item's newest on `world`, and forgets readings older than {@link KEEP_DAYS} days. */
export function saveMarketReading(world: string, reading: MarketReading, nowMs = Date.now()): void {
  const all = { ...read() }
  const k = worldKey(world)
  const keep = (all[k] ?? []).filter((r) => r.item !== reading.item && nowMs - Date.parse(r.at) < KEEP_DAYS * DAY_MS)
  all[k] = [...keep, reading]
  write(all)
}

export function useMyMarket(world: string): MarketReading[] {
  return useSyncExternalStore(subscribe, () => myMarket(world))
}
