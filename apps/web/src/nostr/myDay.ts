/**
 * What this browser posted today, per world: what's in the post and the content last sent, how the
 * last try went, or that the player deleted it (then automatic sharing leaves that world alone until
 * they post by hand). Kept in the main bundle so Network → Send can say where the post is;
 * `publishing.ts` writes it.
 */
import { useSyncExternalStore } from 'react'
import type { DayShare } from '../share/kinds/day'
import { serverDay, worldKey } from '../share/day'

const DAY_KEY = 'tibiagram.nostrDay'

/** Why the last try didn't go out: no verified character there, its key didn't sign, or an error. */
export type DayProblem = 'unverified' | 'unsigned' | 'failed'

export type MyWorldDay = {
  share: DayShare
  /** The content last signed: on a relay, or in the outbox (`outbox.ts`) until one takes it. */
  sent: string | null
  /** When that was (ms). */
  sentAt?: number
  deleted?: boolean
  /** When the try under way started (ms). */
  sending?: number
  /** How the last try failed, and when (ms); neither once one works. */
  problem?: DayProblem
  triedAt?: number
}
/** Today's post per world (lowercase). */
export type MyDays = { day: string; worlds: Record<string, MyWorldDay> }

function parse(raw: string | null, day: string): MyDays {
  try {
    const s = JSON.parse(raw ?? 'null') as MyDays | null
    if (s?.day === day && s.worlds && typeof s.worlds === 'object') return s
  } catch {
    // Started again.
  }
  return { day, worlds: {} }
}

function stored(): string | null {
  try {
    return localStorage.getItem(DAY_KEY)
  } catch {
    return null
  }
}

/** Today's posts, a fresh copy to change and write back. */
export const readDays = (day: string): MyDays => parse(stored(), day)

const listeners = new Set<() => void>()
export function writeDays(d: MyDays) {
  const raw = JSON.stringify(d)
  if (raw === stored()) return
  try {
    localStorage.setItem(DAY_KEY, raw)
  } catch {
    // Not kept: the next change sends the day again.
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  // One tab polls Observer and posts for all of them.
  const onStorage = (e: StorageEvent) => {
    if (e.key === DAY_KEY || e.key === null) fn()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

let cache: { raw: string | null; days: MyDays } | null = null
/** Today's record for `world`: the same object until storage changes, as React's external stores need. */
export function worldDaySnapshot(world: string, now = Date.now()): MyWorldDay | null {
  const raw = stored()
  const day = serverDay(now)
  if (!cache || cache.raw !== raw || cache.days.day !== day) cache = { raw, days: parse(raw, day) }
  return cache.days.worlds[worldKey(world)] ?? null
}

/** Today's record for `world` in this browser (what's in the post, or that it was deleted), or null. */
export function useMyWorldDay(world: string): MyWorldDay | null {
  return useSyncExternalStore(subscribe, () => worldDaySnapshot(world))
}

/** Where the player's day on a world stands (Network → Send). `waiting`: there is something to post, not tried yet. */
export type DayState = 'empty' | 'waiting' | 'sending' | 'queued' | 'posted' | 'deleted' | DayProblem

/** A try older than this was cut short (its tab closed). */
const SENDING_MS = 60_000

/**
 * `queued`: the post is still in the outbox. `verified`: one of the player's characters on that world
 * is. `empty`: there is nothing about the world to post.
 */
export function dayState(record: MyWorldDay | null, x: { queued: boolean; verified: boolean; empty: boolean }, now = Date.now()): DayState {
  if (record?.sending && now - record.sending < SENDING_MS) return 'sending'
  if (!x.verified) return 'unverified'
  if (record?.problem) return record.problem
  if (record?.deleted) return 'deleted'
  if (record?.sent) return x.queued ? 'queued' : 'posted'
  return x.empty ? 'empty' : 'waiting'
}
