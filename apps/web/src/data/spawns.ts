/**
 * Where monsters spawn (`spawns.json`: every placement on the world map, with its subarea; see the
 * data pipeline's `site/world.ts`), by bestiary / bosstiary key. Loaded by the map only.
 */
import { useEffect, useState } from 'react'
import { assetUrl } from '../lib/paths'

import { decodeSpawns, type BossPin, type SpawnPoint, type SpawnsFile, type SpawnsWire } from '@tibiagram/shared/siteData'

export type { BossPin, SpawnPoint, SpawnsFile }

let pending: Promise<SpawnsFile> | null = null

function loadSpawns(): Promise<SpawnsFile> {
  pending ??= fetch(assetUrl('data/spawns.json'), { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`spawns.json: HTTP ${res.status}`)
    return (res.json() as Promise<SpawnsWire>).then(decodeSpawns)
  })
  pending.catch(() => {
    pending = null
  })
  return pending
}

export function useSpawns(): { spawns: SpawnsFile | null; failed: boolean } {
  const [state, setState] = useState<{ spawns: SpawnsFile | null; failed: boolean }>({ spawns: null, failed: false })
  useEffect(() => {
    let live = true
    loadSpawns().then(
      (spawns) => live && setState({ spawns, failed: false }),
      () => live && setState({ spawns: null, failed: true }),
    )
    return () => {
      live = false
    }
  }, [])
  return state
}

/** Spawns per floor, most first. */
export function floorsOf(points: SpawnPoint[]): { z: number; n: number }[] {
  const by = new Map<number, number>()
  for (const [, , z] of points) by.set(z, (by.get(z) ?? 0) + 1)
  return [...by].map(([z, n]) => ({ z, n })).sort((a, b) => b.n - a.n || a.z - b.z)
}

/** Where on floor `z` spawns are thickest: the middle (to the tile) of the spawns in and around
 * the busiest `cell`-wide square (itself and its 8 neighbours). */
export function busiestSpot(points: SpawnPoint[], z: number, cell = 16): [number, number] | null {
  const by = new Map<string, SpawnPoint[]>()
  const key = (cx: number, cy: number) => `${cx},${cy}`
  for (const p of points) {
    if (p[2] !== z) continue
    const k = key(Math.floor(p[0] / cell), Math.floor(p[1] / cell))
    by.set(k, [...(by.get(k) ?? []), p])
  }
  let best: SpawnPoint[] = []
  for (const k of by.keys()) {
    const [cx, cy] = k.split(',').map(Number) as [number, number]
    const around: SpawnPoint[] = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around.push(...(by.get(key(cx + dx, cy + dy)) ?? []))
    if (around.length > best.length) best = around
  }
  if (!best.length) return null
  const mid = (i: 0 | 1) => Math.floor(best.reduce((s, p) => s + p[i], 0) / best.length)
  return [mid(0), mid(1)]
}

/** A boss's pins on floor `z`, else (none there) on the floor with the most, for centring on it. */
export function bossFloor(pins: BossPin[], z: number): number | null {
  if (!pins.length) return null
  if (pins.some((p) => p[2] === z)) return z
  const by = new Map<number, number>()
  for (const p of pins) by.set(p[2], (by.get(p[2]) ?? 0) + 1)
  return [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0]
}
