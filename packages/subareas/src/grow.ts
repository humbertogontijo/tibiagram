/**
 * Grows subareas over a walkable world, nearest seed first: every tile goes to the seed it is the
 * shortest walk from. A walk steps to the 8 neighbours on a floor, and between floors only through
 * floor-change tiles (stairs, ladders, holes, rope spots) that face each other on adjacent floors.
 *
 * The world is a window of the map (`x0`, `y0`, `w` × `h`, every floor), so a run can cover a
 * neighbourhood instead of the whole map. Tile index: `z * w * h + y * w + x` (window-local).
 */

export const WALL = 0
export const WALK = 1
/** A floor change: walkable, and linked to the floor changes facing it one floor up and down. */
export const CHANGE = 2

export type World = {
  x0: number
  y0: number
  w: number
  h: number
  floors: number
  /** One of WALL / WALK / CHANGE per tile. */
  tiles: Uint8Array
}

type Seed = { sub: number; x: number; y: number; z: number }

export type GrowOptions = {
  /** Cost of a straight step. */
  step: number
  /** Cost of a diagonal step. */
  diagonal: number
  /** Cost of changing floor. */
  floorCost: number
  /** How far apart (Chebyshev) two floor changes on adjacent floors may be and still connect. */
  linkReach: number
  /** Per subarea, a floor change's cost instead of `floorCost` (index = subarea id). */
  floorCostOf?: Uint32Array
  /** Per subarea, cost of stepping DOWN (`nz > z`) instead of `floorCost` (index = subarea id). */
  downFloorCostOf?: Uint32Array
  /** One-way links (teleports, unmarked stairs/ladders): from a tile to tiles, at floorCost. */
  jumps?: Map<number, number[]>
  /** Secondary links (`waysIn`: closed doors, scripts, travel, tools, `exani hur` levitate), paying `spareCost`. */
  spareJumps?: Map<number, number[]>
  /** Cost of traversing a `spareJumps` link (default: `floorCost`). */
  spareCost?: number
  /** When set, a walk may also step into a wall at this cost (out of one at the usual cost), so a
   *  start a few tiles of rock away beats a long walk round; walls end unlabelled. */
  wallCost?: number
  /** Maximum consecutive wall tiles a walk may step through when `wallCost` is set. */
  maxWallSteps?: number
  /** Blocked transitions (`u -> Set<v>`): explicit subarea entrance borders that growth cannot cross. */
  cuts?: Map<number, Set<number>>
}

export const DEFAULTS: GrowOptions = { step: 2, diagonal: 3, floorCost: 10, linkReach: 2 }

/** `rock`: 1 for every walkable tile that walking alone (without crossing `WALL`) never reaches. */
type Growth = { label: Uint16Array; dist: Uint32Array; rock: Uint8Array }

const UNSEEN = 0xffffffff

export function indexOf(world: World, x: number, y: number, z: number): number {
  const lx = x - world.x0
  const ly = y - world.y0
  if (lx < 0 || ly < 0 || lx >= world.w || ly >= world.h || z < 0 || z >= world.floors) return -1
  return z * world.w * world.h + ly * world.w + lx
}

/** The walkable tile nearest (Chebyshev rings) to a point on its floor, within `radius`; -1 if none. */
export function snap(world: World, x: number, y: number, z: number, radius: number): number {
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const i = indexOf(world, x + dx, y + dy, z)
        if (i >= 0 && world.tiles[i] !== WALL) return i
      }
    }
  }
  return -1
}

/**
 * Nearest-seed growth (Dijkstra over small integer costs, bucket queue). Seeds that don't land on a
 * walkable tile are dropped. Ties go to whichever seed reached the tile first (seed order).
 */
/** A start: tile `i` for subarea `sub`, `head` (default 0) the walk it starts behind, so weaker
 *  evidence only claims tiles clearly nearer to it than to anything else. */
export type Start = { sub: number; i: number; head?: number }

/** Record a bidirectional border cut between `from` and `to` (and adjacent facing `CHANGE` tiles for stairs). */
export function addBorderCut(
  world: World,
  cuts: Map<number, Set<number>>,
  from: number,
  to: number,
  linkReach = DEFAULTS.linkReach,
): void {
  const block = (a: number, b: number) => {
    let s = cuts.get(a)
    if (!s) cuts.set(a, (s = new Set()))
    s.add(b)
    let r = cuts.get(b)
    if (!r) cuts.set(b, (r = new Set()))
    r.add(a)
  }
  block(from, to)
  const plane = world.w * world.h
  const z1 = (from / plane) | 0
  const z2 = (to / plane) | 0
  if (Math.abs(z1 - z2) === 1) {
    const r1 = from - z1 * plane
    const y1 = (r1 / world.w) | 0
    const x1 = r1 - y1 * world.w
    const r2 = to - z2 * plane
    const y2 = (r2 / world.w) | 0
    const x2 = r2 - y2 * world.w
    const srcs: number[] = []
    const dsts: number[] = []
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y1 + dy
      if (ny < 0 || ny >= world.h) continue
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x1 + dx
        if (nx < 0 || nx >= world.w) continue
        const idx = z1 * plane + ny * world.w + nx
        if (world.tiles[idx] === CHANGE) srcs.push(idx)
      }
    }
    for (let dy = -linkReach; dy <= linkReach; dy++) {
      const ny = y2 + dy
      if (ny < 0 || ny >= world.h) continue
      for (let dx = -linkReach; dx <= linkReach; dx++) {
        const nx = x2 + dx
        if (nx < 0 || nx >= world.w) continue
        const idx = z2 * plane + ny * world.w + nx
        if (world.tiles[idx] === CHANGE) dsts.push(idx)
      }
    }
    for (const a of srcs) for (const b of dsts) block(a, b)
  }
}

/** Walkable tiles reachable from `seeds` without ever stepping into a wall (exact BFS). */
export function walkableReach(
  world: World,
  seeds: Start[],
  jumps?: Map<number, number[]>,
  linkReach = DEFAULTS.linkReach,
  spareJumps?: Map<number, number[]>,
  cuts?: Map<number, Set<number>>,
): Uint8Array {
  const { w, h, floors, tiles } = world
  const plane = w * h
  const seen = new Uint8Array(tiles.length)
  let queue = new Int32Array(65536)
  let head = 0
  let tail = 0
  const enqueue = (i: number) => {
    if (seen[i] || tiles[i] === WALL) return
    seen[i] = 1
    if (tail === queue.length) {
      const next = new Int32Array(queue.length * 2)
      next.set(queue)
      queue = next
    }
    queue[tail++] = i
  }
  for (const s of seeds) if (s.i >= 0) enqueue(s.i)
  while (head < tail) {
    const i = queue[head++]!
    const cut = cuts?.get(i)
    const z = (i / plane) | 0
    const rest = i - z * plane
    const y = (rest / w) | 0
    const x = rest - y * w
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= h) continue
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = x + dx
        if (nx < 0 || nx >= w) continue
        const n = z * plane + ny * w + nx
        if (cut?.has(n)) continue
        enqueue(n)
      }
    }
    const to = jumps?.get(i)
    if (to) for (const n of to) if (!cut?.has(n)) enqueue(n)
    const sTo = spareJumps?.get(i)
    if (sTo) for (const n of sTo) if (!cut?.has(n)) enqueue(n)
    if (tiles[i] !== CHANGE) continue
    for (let nz = z - 1; nz <= z + 1; nz += 2) {
      if (nz < 0 || nz >= floors) continue
      for (let dy = -linkReach; dy <= linkReach; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -linkReach; dx <= linkReach; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          const n = nz * plane + ny * w + nx
          if (tiles[n] === CHANGE && !cut?.has(n)) enqueue(n)
        }
      }
    }
  }
  return seen
}

export function grow(world: World, seeds: Start[], o: GrowOptions = DEFAULTS): Growth {
  const { w, h, floors, tiles } = world
  const plane = w * h
  const label = new Uint16Array(tiles.length)
  const dist = new Uint32Array(tiles.length).fill(UNSEEN)
  const wallCost = o.wallCost ?? 0
  const maxWallSteps = o.maxWallSteps ?? 0
  const wSteps = wallCost && maxWallSteps ? new Uint8Array(tiles.length) : null

  // Partition seeds by their (upFloorCost, downFloorCost) tier and run lowest-cost tiers first.
  // Because a higher-cost tier has edge cost >= every lower-cost tier on every edge, pruning
  // against the shared `dist` array is exact: a fast subarea can never be blocked by a slower one
  // arriving earlier at a stair/jump tile.
  const upCostOf = (sub: number) => o.floorCostOf?.[sub] || o.floorCost
  const downCostOf = (sub: number) => Math.max(upCostOf(sub), o.downFloorCostOf?.[sub] || o.floorCost)
  const tiers = new Map<string, { up: number; down: number; seeds: Start[] }>()
  for (const s of seeds) {
    if (s.i < 0 || tiles[s.i] === WALL) continue
    const up = upCostOf(s.sub)
    const down = downCostOf(s.sub)
    const k = `${up}:${down}`
    let t = tiers.get(k)
    if (!t) tiers.set(k, (t = { up, down, seeds: [] }))
    t.seeds.push(s)
  }
  const ordered = [...tiers.values()].sort((a, b) => a.up - b.up || a.down - b.down)

  const spareCost = o.spareCost ?? o.floorCost
  let maxCost = Math.max(o.step, o.diagonal, o.floorCost, spareCost, wallCost)
  for (const t of ordered) maxCost = Math.max(maxCost, t.up, t.down)
  const span = seeds.reduce((m, s) => Math.max(m, s.head ?? 0), maxCost) + 1
  const ring = Array.from({ length: span }, () => new Int32Array(1024))
  const fill = new Int32Array(span)
  const r = o.linkReach

  for (const tier of ordered) {
    const { up, down } = tier
    fill.fill(0)
    if (wSteps) wSteps.fill(0)
    let pending = 0
    const push = (i: number, d: number, sub: number, ws: number) => {
      if (d >= dist[i]!) return
      dist[i] = d
      label[i] = sub
      if (wSteps) wSteps[i] = ws
      const b = d % span
      let arr = ring[b]!
      if (fill[b] === arr.length) {
        const next = new Int32Array(arr.length * 2)
        next.set(arr)
        ring[b] = arr = next
      }
      arr[fill[b]!++] = i
      pending++
    }
    for (const s of tier.seeds) push(s.i, s.head ?? 0, s.sub, 0)

    for (let d = 0; pending > 0; d++) {
      const b = d % span
      // Entries pushed at this distance while draining it land in the same bucket: keep popping.
      while (fill[b]! > 0) {
        const i = ring[b]![--fill[b]!]!
        pending--
        if (dist[i] !== d) continue
        const sub = label[i]!
        const ws = wSteps ? wSteps[i]! : 0
        const cut = o.cuts?.get(i)
        const z = (i / plane) | 0
        const rest = i - z * plane
        const y = (rest / w) | 0
        const x = rest - y * w
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = x + dx
            if (nx < 0 || nx >= w) continue
            const n = z * plane + ny * w + nx
            if (cut?.has(n)) continue
            if (tiles[n] === WALL) {
              if (wallCost && (!maxWallSteps || ws < maxWallSteps)) push(n, d + wallCost, sub, ws + 1)
              continue
            }
            push(n, d + (dx && dy ? o.diagonal : o.step), sub, 0)
          }
        }
        if (tiles[i] === WALL) continue
        const to = o.jumps?.get(i)
        if (to) {
          for (const n of to) {
            if (cut?.has(n)) continue
            const nz = (n / plane) | 0
            push(n, d + (nz > z ? down : up), sub, 0)
          }
        }
        const sTo = o.spareJumps?.get(i)
        if (sTo) {
          for (const n of sTo) {
            if (cut?.has(n)) continue
            const nz = (n / plane) | 0
            push(n, d + Math.max(spareCost, nz > z ? down : up), sub, 0)
          }
        }
        if (tiles[i] !== CHANGE) continue
        for (let nz = z - 1; nz <= z + 1; nz += 2) {
          if (nz < 0 || nz >= floors) continue
          const fc = nz > z ? down : up
          for (let dy = -r; dy <= r; dy++) {
            const ny = y + dy
            if (ny < 0 || ny >= h) continue
            for (let dx = -r; dx <= r; dx++) {
              const nx = x + dx
              if (nx < 0 || nx >= w) continue
              const n = nz * plane + ny * w + nx
              if (tiles[n] !== CHANGE || cut?.has(n)) continue
              push(n, d + fc, sub, 0)
            }
          }
        }
      }
    }
  }
  if (wallCost) for (let i = 0; i < tiles.length; i++) if (tiles[i] === WALL) label[i] = 0
  const rock = new Uint8Array(tiles.length)
  if (wallCost) {
    const walked = walkableReach(world, seeds, o.jumps, o.linkReach, o.spareJumps, o.cuts)
    for (let i = 0; i < tiles.length; i++) if (tiles[i] !== WALL && !walked[i]) rock[i] = 1
  }
  return { label, dist, rock }
}

/** A cut-out of `world` (every floor) as its own world. */
export function crop(world: World, x0: number, y0: number, x1: number, y1: number): World {
  const ax = Math.max(x0, world.x0)
  const ay = Math.max(y0, world.y0)
  const bx = Math.min(x1, world.x0 + world.w - 1)
  const by = Math.min(y1, world.y0 + world.h - 1)
  const w = bx - ax + 1
  const h = by - ay + 1
  const tiles = new Uint8Array(w * h * world.floors)
  for (let z = 0; z < world.floors; z++) {
    for (let y = 0; y < h; y++) {
      const from = z * world.w * world.h + (y + ay - world.y0) * world.w + (ax - world.x0)
      tiles.set(world.tiles.subarray(from, from + w), z * w * h + y * w)
    }
  }
  return { x0: ax, y0: ay, w, h, floors: world.floors, tiles }
}

/**
 * Pockets: the walkable patches of a floor (8 neighbours), cut at floor changes, which belong to no
 * pocket. Returns each tile's pocket (0 = none) and the pocket count.
 */
export function pockets(world: World, floorsFrom = 0, floorsTo = world.floors - 1): { id: Int32Array; count: number } {
  const { w, h, tiles } = world
  const plane = w * h
  const id = new Int32Array(tiles.length)
  const queue = new Int32Array(plane)
  let count = 0
  for (let z = floorsFrom; z <= floorsTo; z++) {
    const base = z * plane
    for (let s = 0; s < plane; s++) {
      if (tiles[base + s] !== WALK || id[base + s]) continue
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
            if (tiles[base + n] !== WALK || id[base + n]) continue
            id[base + n] = count
            queue[tail++] = n
          }
        }
      }
    }
  }
  return { id, count }
}

export type Pockets = { id: Int32Array; count: number }

/**
 * Hands each pocket wholly to the subarea holding most of it, unless starts of two or more
 * subareas stand in it (then the growth's split stays). Floor changes take their neighbours' vote.
 * Returns how many tiles changed.
 */
export function votePockets(
  world: World,
  label: Uint16Array,
  starts: Start[],
  floorsFrom = 0,
  floorsTo = world.floors - 1,
  cached?: Pockets,
): number {
  const { id, count } = cached ?? pockets(world, floorsFrom, floorsTo)
  const plane = world.w * world.h
  const from = floorsFrom * plane
  const to = (floorsTo + 1) * plane
  const mixed = new Uint8Array(count + 1)
  const owner = new Uint16Array(count + 1)
  for (const s of starts) {
    if (s.i < from || s.i >= to || s.head) continue
    const p = id[s.i]!
    if (!p) continue
    if (owner[p] && owner[p] !== s.sub) mixed[p] = 1
    owner[p] = s.sub
  }
  const votes = new Map<number, Map<number, number>>()
  for (let i = from; i < to; i++) {
    const p = id[i]!
    if (!p || mixed[p] || !label[i]) continue
    let v = votes.get(p)
    if (!v) votes.set(p, (v = new Map()))
    v.set(label[i]!, (v.get(label[i]!) ?? 0) + 1)
  }
  const winner = new Uint16Array(count + 1)
  for (const [p, v] of votes) {
    let best = 0
    let n = -1
    for (const [sub, k] of v) if (k > n) (best = sub), (n = k)
    winner[p] = best
  }
  let changed = 0
  for (let i = from; i < to; i++) {
    const p = id[i]!
    if (!p || !winner[p] || label[i] === winner[p]) continue
    label[i] = winner[p]!
    changed++
  }
  changed += syncFloorChanges(world, label, floorsFrom, floorsTo)
  return changed
}

/**
 * Syncs `CHANGE` (stair/hole/ramp) tiles to the majority subarea of their adjacent `WALK` tiles on
 * the same floor, so stairs inside a reassigned cave don't keep an orphan label from an earlier pass.
 */
export function syncFloorChanges(
  world: World,
  label: Uint16Array,
  floorsFrom = 0,
  floorsTo = world.floors - 1,
): number {
  const { w, h, tiles } = world
  const plane = w * h
  let changed = 0
  for (let z = floorsFrom; z <= floorsTo; z++) {
    const base = z * plane
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = base + y * w + x
        if (tiles[i] !== CHANGE) continue
        const votes = new Map<number, number>()
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = x + dx
            if (nx < 0 || nx >= w) continue
            const n = base + ny * w + nx
            if (tiles[n] === WALK && label[n]) votes.set(label[n]!, (votes.get(label[n]!) ?? 0) + 1)
          }
        }
        if (!votes.size) continue
        let best = 0
        let bestN = -1
        for (const [sub, n] of votes) {
          if (n > bestN || (n === bestN && sub < best)) (best = sub), (bestN = n)
        }
        if (best && label[i] !== best) {
          label[i] = best
          changed++
        }
      }
    }
  }
  return changed
}

/**
 * The pockets a tile stands in: its own, or for a floor change (no pocket) the pockets around it.
 * `id` is `pockets(world).id`.
 */
export function pocketsAt(world: World, id: Int32Array, i: number): number[] {
  if (id[i]) return [id[i]!]
  const out = new Set<number>()
  for (const d of [-1, 1, -world.w, world.w, -world.w - 1, -world.w + 1, world.w - 1, world.w + 1]) {
    const n = i + d
    if (n >= 0 && n < id.length && id[n]) out.add(id[n]!)
  }
  return [...out]
}

/**
 * Subareas whose starts all lost every tile to stronger neighbours: their starts drop the head
 * start (count as official) and everything is grown again, but a rescued subarea keeps only the
 * pockets its starts stand in; elsewhere the first growth stands. Returns the subareas rescued.
 * `finish` runs the steps after growth on a label (`rock`: as `grow` returns it).
 */
export function rescue(
  world: World,
  starts: Start[],
  o: GrowOptions,
  label: Uint16Array,
  finish: (label: Uint16Array, starts: Start[], rock: Uint8Array) => void,
  cached?: Pockets,
): { label: Uint16Array; rescued: number[] } {
  const has = new Set<number>()
  for (let i = 0; i < label.length; i++) if (label[i]) has.add(label[i]!)
  const lost = new Set(starts.filter((s) => s.i >= 0 && !has.has(s.sub)).map((s) => s.sub))
  if (!lost.size) return { label, rescued: [] }
  const again = starts.map((s) => (lost.has(s.sub) ? { ...s, head: 0 } : s))
  const next = grow(world, again, o)
  // A rescued subarea keeps only the pockets its starts stand in: at full strength it would
  // otherwise also take what lies beyond them (the Spike's hub, rescued, took Upper Spike's floor).
  const { id } = cached ?? pockets(world)
  const own = new Set<string>()
  for (const s of starts) if (lost.has(s.sub) && s.i >= 0) for (const p of pocketsAt(world, id, s.i)) own.add(`${s.sub}:${p}`)
  for (let i = 0; i < label.length; i++) {
    const sub = next.label[i]!
    if (lost.has(sub) && !own.has(`${sub}:${id[i]}`)) next.label[i] = label[i]!
  }
  finish(next.label, again, next.rock)
  return { label: next.label, rescued: [...lost] }
}
