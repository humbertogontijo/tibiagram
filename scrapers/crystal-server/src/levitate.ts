/**
 * Exact `exani hur "up"` / `exani hur "down"` (Levitate) floor links, matching Crystal Server's
 * `data/scripts/spells/support/levitate.lua`:
 *
 * A player standing on walkable tile `A = (x, y, z)` facing a cardinal neighbour `(dx, dy)` may
 * levitate up to walkable tile `B = (x + dx, y + dy, z - 1)` (and symmetrically down from `B` to
 * `A`) when:
 * - `z > 0` and `z !== 8` (levitate never crosses the surface/underground boundary `7 <-> 8`),
 * - neither `A` nor `B` is a house tile, floor-change tile, or door tile,
 * - `(x, y, z - 1)` has no tile in `world.otbm` (open air / chasm: no ceiling above `A`, no
 *   parapet/railing in front of `B`), and
 * - both `A` and `B` exist in `world.otbm` and are walkable.
 *
 * Deduplicated to one representative edge per distinct pair of walkable pockets so a 30-tile cliff
 * emits one link pair rather than 30 redundant tiles.
 */
import type { Pos } from './links'

/** Tile bit flags in the `otbmFlags` array passed to `levitateLinks`. */
export const OTBM_EXISTS = 1
export const OTBM_BLOCKED = 2 // house, floor-change, or door tile

export type LevitateGrid = {
  x0: number
  y0: number
  w: number
  h: number
  floors: number
  /** Per tile `z * w * h + y * w + x`: bitmask of `OTBM_EXISTS` / `OTBM_BLOCKED`. */
  otbmFlags: Uint8Array
  /** Per tile: non-zero when walkable (`WALK` on the minimap). */
  walkable: Uint8Array
}

/** Computes 8-connected walkable pocket IDs per floor (for deduplicating cliff edges). */
function walkablePockets(grid: LevitateGrid): Int32Array {
  const { w, h, floors, walkable } = grid
  const plane = w * h
  const id = new Int32Array(walkable.length)
  const queue = new Int32Array(plane)
  let count = 0
  for (let z = 0; z < floors; z++) {
    const base = z * plane
    for (let s = 0; s < plane; s++) {
      if (!walkable[base + s] || id[base + s]) continue
      id[base + s] = ++count
      let head = 0
      let tail = 0
      queue[tail++] = s
      while (head < tail) {
        const i = queue[head++]!
        const y = (i / w) | 0
        const x = i - y * w
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            if (nx < 0 || nx >= w) continue
            const n = ny * w + nx
            if (!walkable[base + n] || id[base + n]) continue
            id[base + n] = count
            queue[tail++] = n
          }
        }
      }
    }
  }
  return id
}

const CARDINALS: readonly [number, number][] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
]

/**
 * Returns one `[lower, upper]` pair (`[x, y, z]` ↔ `[x+dx, y+dy, z-1]`) per distinct walkable
 * pocket pair connected by `exani hur "up"` / `exani hur "down"`.
 */
export function levitateLinks(grid: LevitateGrid): [Pos, Pos][] {
  const { x0, y0, w, h, floors, otbmFlags, walkable } = grid
  const plane = w * h
  const pocket = walkablePockets(grid)
  const seen = new Set<string>()
  const out: [Pos, Pos][] = []
  for (let z = 1; z < floors; z++) {
    if (z === 8) continue // Tibia engine: cannot levitate across z=7 <-> z=8
    const base = z * plane
    const upBase = (z - 1) * plane
    for (let y = 1; y < h - 1; y++) {
      const row = y * w
      for (let x = 1; x < w - 1; x++) {
        const a = base + row + x
        if (!walkable[a]) continue
        const fa = otbmFlags[a]!
        if (!(fa & OTBM_EXISTS) || fa & OTBM_BLOCKED) continue
        // Open air directly above A: (x, y, z-1) must not exist in OTBM.
        if (otbmFlags[upBase + row + x]! & OTBM_EXISTS) continue
        const pa = pocket[a]!
        if (!pa) continue
        for (const [dx, dy] of CARDINALS) {
          const b = upBase + (y + dy) * w + (x + dx)
          if (!walkable[b]) continue
          const fb = otbmFlags[b]!
          if (!(fb & OTBM_EXISTS) || fb & OTBM_BLOCKED) continue
          const pb = pocket[b]!
          if (!pb || pa === pb) continue
          const k = `${pa}:${pb}`
          if (seen.has(k)) continue
          seen.add(k)
          out.push([
            [x0 + x, y0 + y, z],
            [x0 + x + dx, y0 + y + dy, z - 1],
          ])
        }
      }
    }
  }
  return out
}
