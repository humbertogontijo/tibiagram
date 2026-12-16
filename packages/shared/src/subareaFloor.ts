/**
 * A floor's subareas (`subareas-<z>.json`, `SubareaFloorFile`) indexed by row: which subarea a tile
 * is in, and each subarea's runs of tiles to draw.
 */
import type { SubareaFloorFile } from './siteData'

export type SubareaFloor = {
  z: number
  /** Row `y0 + r`'s runs are `rowStart[r]` to `rowStart[r + 1]`. */
  y0: number
  rowStart: Int32Array
  /** Each run's first tile's x, length and subarea, row by row, left to right. */
  xs: Int32Array
  lens: Uint16Array
  ids: Uint16Array
}

export function decodeSubareaFloor(f: SubareaFloorFile): SubareaFloor {
  const n = f.runs.length / 4
  const xs = new Int32Array(n)
  const lens = new Uint16Array(n)
  const ids = new Uint16Array(n)
  const rows: number[] = []
  let y = 0
  let end = 0
  for (let k = 0; k < n; k++) {
    const dy = f.runs[k * 4]!
    if (dy || k === 0) {
      y += dy
      end = 0
    }
    const x = end + f.runs[k * 4 + 1]!
    xs[k] = f.x0 + x
    lens[k] = f.runs[k * 4 + 2]!
    ids[k] = f.runs[k * 4 + 3]!
    end = x + lens[k]!
    rows.push(y)
  }
  const height = n ? rows[n - 1]! + 1 : 0
  const rowStart = new Int32Array(height + 1)
  for (let k = 0, r = 0; r <= height; r++) {
    while (k < n && rows[k]! < r) k++
    rowStart[r] = k
  }
  return { z: f.z, y0: f.y0, rowStart, xs, lens, ids }
}

/** The subarea tile (x, y) is in; 0 for none. */
export function subareaAt(f: SubareaFloor, x: number, y: number): number {
  const r = y - f.y0
  if (r < 0 || r >= f.rowStart.length - 1) return 0
  for (let k = f.rowStart[r]!; k < f.rowStart[r + 1]!; k++) {
    const x0 = f.xs[k]!
    if (x < x0) return 0
    if (x < x0 + f.lens[k]!) return f.ids[k]!
  }
  return 0
}

/** Calls `fn(x, y, length)` for each run of subarea `id`'s tiles. */
export function forEachRunOf(f: SubareaFloor, id: number, fn: (x: number, y: number, len: number) => void): void {
  for (let r = 0; r < f.rowStart.length - 1; r++)
    for (let k = f.rowStart[r]!; k < f.rowStart[r + 1]!; k++) if (f.ids[k] === id) fn(f.xs[k]!, f.y0 + r, f.lens[k]!)
}
