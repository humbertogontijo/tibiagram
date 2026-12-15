/**
 * The Market tool's data: the items it prices (`market.json`, from the site data's `market.ts`) and
 * each world's prices from TibiaMarket, read by this browser (`@tibiagram/tibiamarket`, at most one
 * request per 5 seconds from this tab) and kept in localStorage for {@link FRESH_MS}. Nothing goes
 * through our Workers.
 */
import { useEffect, useMemo, useState } from 'react'
import { fetchMarketValues, fetchWorldData, spaced, type MarketValue } from '@tibiagram/tibiamarket'
import type { MarketFile } from '@tibiagram/shared/siteData'
import { assetUrl } from '../lib/paths'

/** Where the tool keeps its world, and its list's sort scope. */
export const PREFS_KEY = 'tibiagram.market.prefs.v1'
export const LIST_SCOPE = 'tools.market'

const CACHE_KEY = 'tibiagram.market.v1'
/** How long a world's read is used before TibiaMarket is asked again. */
export const FRESH_MS = 6 * 3600_000

type Saved = { readAt: number; values: MarketValue[] }

let pending: Promise<MarketFile> | null = null

function loadMarketFile(): Promise<MarketFile> {
  pending ??= fetch(assetUrl('data/market.json'), { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`market.json: HTTP ${res.status}`)
    return res.json() as Promise<MarketFile>
  })
  pending.catch(() => {
    pending = null
  })
  return pending
}

export function useMarketFile(): { file: MarketFile | null; failed: boolean } {
  const [state, setState] = useState<{ file: MarketFile | null; failed: boolean }>({ file: null, failed: false })
  useEffect(() => {
    let live = true
    loadMarketFile().then(
      (file) => live && setState({ file, failed: false }),
      () => live && setState({ file: null, failed: true }),
    )
    return () => {
      live = false
    }
  }, [])
  return state
}

function readSaved(): Record<string, Saved> {
  try {
    return (JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, Saved>) ?? {}
  } catch {
    return {}
  }
}

function save(world: string, saved: Saved) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...readSaved(), [world]: saved }))
  } catch {
    /* storage full or blocked: read again next time */
  }
}

/** One fetcher for the tab, so every world's read keeps to TibiaMarket's limit. */
const get = spaced()
/** One read per world at a time in this tab (remounts share it). */
const inFlight = new Map<string, Promise<Saved>>()

const WORLDS_KEY = 'tibiagram.market.worlds.v1'
/** How long the list of worlds TibiaMarket reads is used before it is asked again. */
const WORLDS_FRESH_MS = 24 * 3600_000
let worldsJob: Promise<Record<string, number>> | null = null

/** The worlds TibiaMarket reads (world → when it last did), kept a day. */
function trackedWorlds(): Promise<Record<string, number>> {
  try {
    const kept = JSON.parse(localStorage.getItem(WORLDS_KEY) ?? 'null') as { readAt: number; worlds: Record<string, number> } | null
    if (kept && Date.now() - kept.readAt < WORLDS_FRESH_MS) return Promise.resolve(kept.worlds)
  } catch {
    /* storage unavailable: ask */
  }
  worldsJob ??= fetchWorldData(get).then((worlds) => {
    try {
      localStorage.setItem(WORLDS_KEY, JSON.stringify({ readAt: Date.now(), worlds }))
    } catch {
      /* storage full or blocked */
    }
    return worlds
  })
  worldsJob.catch(() => {}).finally(() => (worldsJob = null))
  return worldsJob
}

function read(world: string, ids: number[]): Promise<Saved> {
  let job = inFlight.get(world)
  if (!job) {
    job = fetchMarketValues(get, world, ids).then((values) => ({ readAt: Date.now(), values }))
    inFlight.set(world, job)
    void job.then((saved) => save(world, saved), () => {}).finally(() => inFlight.delete(world))
  }
  return job
}

export type WorldMarket = {
  /** Item id → its value; null before the first read. */
  values: Map<number, MarketValue> | null
  /** When this browser last asked TibiaMarket (not when TibiaMarket read the world: see each value's `at`). */
  readAt: number | null
  loading: boolean
  /** The last ask failed (what was kept before, if anything, is still shown). */
  failed: boolean
  /** TibiaMarket doesn't read this world. */
  untracked: boolean
}

/** `world`'s prices for the file's items: what this browser kept, asked again once older than {@link FRESH_MS}. */
export function useWorldMarket(world: string, file: MarketFile | null): WorldMarket {
  type State = { world: string; saved: Saved | null; loading: boolean; failed: boolean; untracked: boolean }
  const [state, setState] = useState<State | null>(null)
  useEffect(() => {
    if (!world || !file) return
    let live = true
    const saved = readSaved()[world] ?? null
    const fresh = !!saved && Date.now() - saved.readAt < FRESH_MS
    const base = { world, saved, untracked: false }
    setState({ ...base, loading: !fresh, failed: false })
    if (!fresh) {
      const ids = file.items.map((i) => i.id)
      // When the list of worlds can't be had, try the world anyway.
      trackedWorlds()
        .then((worlds) => world in worlds, () => true)
        .then((tracked) => {
          if (!tracked) return live && setState({ ...base, loading: false, failed: false, untracked: true })
          return read(world, ids).then(
            (next) => live && setState({ ...base, saved: next, loading: false, failed: false }),
            () => live && setState({ ...base, loading: false, failed: true }),
          )
        })
    }
    return () => {
      live = false
    }
  }, [world, file])
  const mine = state?.world === world ? state : null
  const saved = mine?.saved ?? null
  const values = useMemo(() => (saved ? new Map(saved.values.map((v) => [v.id, v])) : null), [saved])
  return {
    values,
    readAt: saved?.readAt ?? null,
    loading: mine?.loading ?? true,
    failed: mine?.failed ?? false,
    untracked: mine?.untracked ?? false,
  }
}
