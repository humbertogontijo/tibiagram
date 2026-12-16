/**
 * The grown labels as shapes to draw: per floor, each subarea's walkable tiles widened a few tiles
 * into the rock around them (so a cave's outline holds its walls, not just its paths), floor 7 being
 * CipSoft's own mask where it has one. Written run by run (`encodeRuns`), with each subarea's box
 * and a spot for its name per floor (`summarize`).
 */
import { WALL } from './grow'

/** Tiles of rock a shape takes around its walkable tiles. */
export const MARGIN = 2
/** Maximum gap (tiles) between pieces on one floor that still share the subarea's framing box. */
export const CLUSTER_GAP = 128

/**
 * One floor's shapes: `label` (walkable tiles' subareas, 0 for none) widened `margin` steps into
 * the `WALL` tiles of `tiles` around it, each wall tile to the first subarea that reaches it. With
 * `mask` (floor 7), a masked tile is the mask's, whatever grew there.
 */
export function shapeFloor(label: ArrayLike<number>, tiles: ArrayLike<number>, w: number, h: number, margin = MARGIN, mask?: ArrayLike<number>): Uint16Array {
  const n = w * h
  const out = new Uint16Array(n)
  for (let i = 0; i < n; i++) out[i] = (mask && mask[i]) || label[i]!
  let front: number[] = []
  for (let i = 0; i < n; i++) if (out[i]) front.push(i)
  for (let step = 0; step < margin; step++) {
    const next: number[] = []
    for (const i of front) {
      const x = i % w
      const id = out[i]!
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i + w < n ? i + w : -1]) {
        if (j < 0 || out[j] || tiles[j] !== WALL) continue
        out[j] = id
        next.push(j)
      }
    }
    front = next
  }
  return out
}

/**
 * A floor's shapes as flat `dy, dx, length, id` runs, row by row: `dy` rows down from the previous
 * run's row (from row 0 for the first), `dx` tiles right from the previous run's end in the same
 * row (from column 0 on a new row).
 */
export function encodeRuns(grid: ArrayLike<number>, w: number, h: number): number[] {
  const out: number[] = []
  let lastY = 0
  for (let y = 0; y < h; y++) {
    let end = 0
    let x = 0
    while (x < w) {
      const id = grid[y * w + x]!
      if (!id) {
        x++
        continue
      }
      let len = 1
      while (x + len < w && grid[y * w + x + len] === id) len++
      out.push(y - lastY, x - end, len, id)
      lastY = y
      end = x + len
      x += len
    }
  }
  return out
}

/** Calls `fn(x, y, length, id)` for each run `encodeRuns` wrote. */
export function forEachEncoded(runs: ArrayLike<number>, fn: (x: number, y: number, len: number, id: number) => void): void {
  let y = 0
  let end = 0
  for (let k = 0; k < runs.length; k += 4) {
    const dy = runs[k]!
    if (dy) {
      y += dy
      end = 0
    }
    const x = end + runs[k + 1]!
    fn(x, y, runs[k + 2]!, runs[k + 3]!)
    end = x + runs[k + 2]!
  }
}

/** A subarea on one floor: its tiles, its box (inclusive) and where to write its name. */
export type FloorShape = { tiles: number; box: [number, number, number, number]; label: [number, number] }

/**
 * Per subarea, its shape on this floor: tile count, framing box (the largest piece and every nearby
 * piece within `CLUSTER_GAP` tiles, so a distant portal island or boss room doesn't drag the box
 * across the map), and a spot for its name (the tile of its largest piece nearest that piece's
 * middle, never a gap between pieces).
 */
export function summarize(grid: ArrayLike<number>, w: number, h: number): Map<number, FloorShape> {
  const out = new Map<number, FloorShape>()
  const pieces = new Map<number, [number, number, number, number][]>()
  const best = new Map<number, { size: number; box: [number, number, number, number]; tiles: number[] }>()
  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    const id = grid[i]!
    if (!id || seen[i]) continue
    const piece: number[] = []
    let x0 = w
    let y0 = h
    let x1 = 0
    let y1 = 0
    seen[i] = 1
    stack.push(i)
    while (stack.length) {
      const j = stack.pop()!
      piece.push(j)
      const x = j % w
      const y = (j / w) | 0
      if (x < x0) x0 = x
      if (y < y0) y0 = y
      if (x > x1) x1 = x
      if (y > y1) y1 = y
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j >= w ? j - w : -1, j + w < w * h ? j + w : -1]) {
        if (k < 0 || seen[k] || grid[k] !== id) continue
        seen[k] = 1
        stack.push(k)
      }
    }
    const box: [number, number, number, number] = [x0, y0, x1, y1]
    const list = pieces.get(id)
    if (list) list.push(box)
    else pieces.set(id, [box])
    const s = out.get(id)
    if (!s) out.set(id, { tiles: piece.length, box, label: [x0, y0] })
    else s.tiles += piece.length
    const b = best.get(id)
    if (!b || piece.length > b.size) best.set(id, { size: piece.length, box, tiles: piece })
  }
  for (const [id, { box: seed, tiles }] of best) {
    let [x0, y0, x1, y1] = seed
    const rest = pieces.get(id)!
    const used = new Uint8Array(rest.length)
    let grew = true
    while (grew) {
      grew = false
      for (let i = 0; i < rest.length; i++) {
        if (used[i]) continue
        const [px0, py0, px1, py1] = rest[i]!
        if (px0 <= x1 + CLUSTER_GAP && px1 >= x0 - CLUSTER_GAP && py0 <= y1 + CLUSTER_GAP && py1 >= y0 - CLUSTER_GAP) {
          used[i] = 1
          if (px0 < x0) x0 = px0
          if (py0 < y0) y0 = py0
          if (px1 > x1) x1 = px1
          if (py1 > y1) y1 = py1
          grew = true
        }
      }
    }
    let sx = 0
    let sy = 0
    for (const j of tiles) {
      sx += j % w
      sy += (j / w) | 0
    }
    const [cx, cy] = [sx / tiles.length, sy / tiles.length]
    let at = tiles[0]!
    let d = Infinity
    for (const j of tiles) {
      const dd = (j % w - cx) ** 2 + (((j / w) | 0) - cy) ** 2
      if (dd < d) [at, d] = [j, dd]
    }
    const s = out.get(id)!
    s.box = [x0, y0, x1, y1]
    s.label = [at % w, (at / w) | 0]
  }
  return out
}
