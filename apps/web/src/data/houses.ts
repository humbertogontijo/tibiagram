/**
 * The Cyclopedia's houses: what the game client ships (`map/houses.json`, from `scripts/client-map.py`:
 * each house's town, rent, beds, size, kind and entrance, and the fields it covers per floor), and
 * what TibiaData says about them on a world right now (rented or up for auction, by town; and one
 * house's owner or auction in full). Loaded the first time the houses tool opens.
 */
import { useEffect, useState } from 'react'
import { assetUrl } from '../lib/paths'

/** `[id, name, town, rent, beds, size, flags, x, y, z]`; flags: 1 guildhall, 2 shop; x, y, z: the entrance. */
export type HouseRow = [id: number, name: string, town: string, rent: number, beds: number, size: number, flags: number, x: number, y: number, z: number]
/** One floor of a house: `[z, x0, y0, row, col, len, row, col, len, …]`, runs of fields from (x0, y0). */
export type HouseFloor = number[]
export type Houses = { houses: HouseRow[]; areas: Record<string, HouseFloor[]> }

export const GUILDHALL = 1
export const SHOP = 2

let pending: Promise<Houses> | null = null
let loaded: Houses | null = null

function load(): Promise<Houses> {
  pending ??= fetch(assetUrl('map/houses.json'), { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`map/houses.json: HTTP ${res.status}`)
      return res.json() as Promise<Houses>
    })
    .then((d) => (loaded = d))
  pending.catch(() => (pending = null))
  return pending
}

/** The houses, once loaded; `failed` when they couldn't be. */
export function useHouses(): { data: Houses | null; failed: boolean } {
  const [data, setData] = useState<Houses | null>(loaded)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (data) return
    let live = true
    load().then(
      (d) => live && setData(d),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [data])
  return { data, failed }
}

// ---- TibiaData -----------------------------------------------------------------------------

const API = 'https://api.tibiadata.com/v4'
/** How long an answer is reused. */
const FRESH_MS = 5 * 60_000

/** A house on a world: rented, up for auction (with the bid so far and time left), or empty. */
export type HouseState = { rented: boolean; auctioned: boolean; bid: number; timeLeft: string }

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

/**
 * Approximate ms left from TibiaData's house `time_left` ("1 day", "11 hours", "45 minutes", …).
 * `null` when empty or unrecognised (no bid yet, so no end date).
 */
export function auctionTimeLeftMs(timeLeft: string): number | null {
  const s = timeLeft.trim().toLowerCase()
  if (!s) return null
  if (/less than (?:one|a) minute/.test(s)) return MINUTE_MS / 2
  let ms = 0
  let matched = false
  for (const [re, unit] of [
    [/(\d+)\s*days?/, DAY_MS],
    [/(\d+)\s*hours?/, HOUR_MS],
    [/(\d+)\s*minutes?/, MINUTE_MS],
  ] as const) {
    const m = s.match(re)
    if (m) {
      ms += Number(m[1]) * unit
      matched = true
    }
  }
  return matched ? ms : null
}

/** Sort key for auction end: soonest first; unknown end after known; non-auction last. */
export function auctionSortKey(state: HouseState | undefined): number {
  if (!state?.auctioned) return Number.POSITIVE_INFINITY
  return auctionTimeLeftMs(state.timeLeft) ?? Number.MAX_SAFE_INTEGER
}

/** One house in full: who rents it until when, or its auction. */
export type HouseDetails = {
  rented: boolean
  auctioned: boolean
  owner: string
  paidUntil: string
  movingDate: string
  transferTo: string
  transferPrice: number
  bid: number
  bidder: string
  auctionEnd: string
}

const cache = new Map<string, { at: number; value: Promise<unknown> }>()

function cached<T>(key: string, get: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.value as Promise<T>
  const value = get()
  cache.set(key, { at: Date.now(), value })
  value.catch(() => cache.delete(key))
  return value
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`TibiaData: HTTP ${res.status}`)
  return (await res.json()) as Record<string, unknown>
}

type ListEntry = { house_id: number; rented: boolean; auctioned: boolean; auction?: { current_bid?: number; time_left?: string } }
type TownAnswer = { houses?: { house_list?: ListEntry[]; guildhall_list?: ListEntry[] } }

/** Every house of a town on a world, by id. */
export function townStates(world: string, town: string): Promise<Map<number, HouseState>> {
  return cached(`town:${world}:${town}`, async () => {
    const data = (await getJson(`${API}/houses/${encodeURIComponent(world)}/${encodeURIComponent(town)}`)) as TownAnswer
    const out = new Map<number, HouseState>()
    for (const h of [...(data.houses?.house_list ?? []), ...(data.houses?.guildhall_list ?? [])])
      out.set(h.house_id, { rented: h.rented, auctioned: h.auctioned, bid: h.auction?.current_bid ?? 0, timeLeft: h.auction?.time_left ?? '' })
    return out
  })
}

type HouseAnswer = {
  house?: {
    status?: {
      is_rented?: boolean
      is_auctioned?: boolean
      auction?: { current_bid?: number; current_bidder?: string; auction_end?: string }
      rental?: { owner?: string; paid_until?: string; moving_date?: string; transfer_receiver?: string; transfer_price?: number }
    }
  }
}

export function houseDetails(world: string, id: number): Promise<HouseDetails> {
  return cached(`house:${world}:${id}`, async () => {
    const s = ((await getJson(`${API}/house/${encodeURIComponent(world)}/${id}`)) as HouseAnswer).house?.status ?? {}
    return {
      rented: !!s.is_rented,
      auctioned: !!s.is_auctioned,
      owner: s.rental?.owner ?? '',
      paidUntil: s.rental?.paid_until ?? '',
      movingDate: s.rental?.moving_date ?? '',
      transferTo: s.rental?.transfer_receiver ?? '',
      transferPrice: s.rental?.transfer_price ?? 0,
      bid: s.auction?.current_bid ?? 0,
      bidder: s.auction?.current_bidder ?? '',
      auctionEnd: s.auction?.auction_end ?? '',
    }
  })
}

/** A promise's value as state: null while loading, `failed` when it threw. `key` '' loads nothing. */
export function useLoaded<T>(key: string, get: () => Promise<T>): { value: T | null; failed: boolean } {
  const [state, setState] = useState<{ key: string; value: T | null; failed: boolean }>({ key: '', value: null, failed: false })
  useEffect(() => {
    if (!key) return
    let live = true
    get().then(
      (value) => live && setState({ key, value, failed: false }),
      () => live && setState({ key, value: null, failed: true }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names what `get` loads
  }, [key])
  return state.key === key ? state : { value: null, failed: false }
}
