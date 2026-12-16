/**
 * Subarea entrance / border extraction and Mainland connectivity BFS (from Venore boat).
 *
 * Every entrance into subarea `B` is a directed transition `from (in A) -> to (in B)` across real
 * player movement: 8-way walking across open borders (collapsed into one representative point per
 * contiguous seam), facing minimap floor changes, and Crystal Server's stairs, ladders, tools,
 * teleports, scripts, doors, levitate ledges, boats and carpets.
 */
import { CHANGE, DEFAULTS, WALL, type World } from './grow'
import type { Entrance, EntranceKind } from './types'

export type TransitionLayer = { kind: Exclude<EntranceKind, 'walk'>; map: Map<number, number[]> }

function xyz(world: World, i: number): [number, number, number] {
  const plane = world.w * world.h
  const z = (i / plane) | 0
  const rem = i - z * plane
  const y = (rem / world.w) | 0
  const x = rem - y * world.w
  return [world.x0 + x, world.y0 + y, z]
}

/**
 * Exact BFS hop distance from `startTile` (e.g. Venore boat) across every real player transition
 * (8-way walk, facing `CHANGE` tiles, and all `transitions`). Returns `-1` for unreachable tiles.
 */
export function mainlandDistances(
  world: World,
  startTile: number,
  transitions: TransitionLayer[],
  linkReach = DEFAULTS.linkReach,
): Int32Array {
  const { w, h, floors, tiles } = world
  const plane = w * h
  const dist = new Int32Array(tiles.length).fill(-1)
  if (startTile < 0 || tiles[startTile] === WALL) return dist

  // Merge transition maps once for fast BFS lookup.
  const adj = new Map<number, number[]>()
  for (const { map } of transitions) {
    for (const [u, vs] of map) {
      let arr = adj.get(u)
      if (!arr) adj.set(u, (arr = []))
      for (const v of vs) arr.push(v)
    }
  }

  let queue = new Int32Array(65536)
  let head = 0
  let tail = 0
  const enqueue = (i: number, d: number) => {
    if (dist[i] !== -1 || tiles[i] === WALL) return
    dist[i] = d
    if (tail === queue.length) {
      const next = new Int32Array(queue.length * 2)
      next.set(queue)
      queue = next
    }
    queue[tail++] = i
  }

  enqueue(startTile, 0)
  while (head < tail) {
    const i = queue[head++]!
    const nd = dist[i]! + 1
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
        enqueue(z * plane + ny * w + nx, nd)
      }
    }
    const to = adj.get(i)
    if (to) for (const n of to) enqueue(n, nd)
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
          if (tiles[n] === CHANGE) enqueue(n, nd)
        }
      }
    }
  }
  return dist
}

/**
 * Extract all cross-subarea entrances into every subarea, plus the set of subareas reached from
 * the Mainland BFS (`dist >= 0`).
 *
 * - Discrete links (`floor`, `ladder`, `teleport`, `script`, `travel`, `tool`, `levitate`, `door`)
 *   are deduplicated per physical passage (Chebyshev ≤ 2 on both ends for the same pair and kind).
 * - Open-ground `walk` borders are grouped into 8-connected seams per `(fromSub, toSub, z)` and
 *   represented by the border tile closest to each seam's centroid, with `width` = seam tile count.
 */
export function extractEntrances(
  world: World,
  label: Uint16Array,
  transitions: TransitionLayer[],
  dist: Int32Array,
  linkReach = DEFAULTS.linkReach,
): { bySub: Map<number, Entrance[]>; mainland: Set<number> } {
  const { w, h, floors, tiles } = world
  const plane = w * h

  const mainland = new Set<number>()
  for (let i = 0; i < label.length; i++) {
    const sub = label[i]!
    if (sub && tiles[i] !== WALL && dist[i]! >= 0) mainland.add(sub)
  }

  type RawDiscrete = {
    u: number
    v: number
    from: [number, number, number]
    to: [number, number, number]
    fromSub: number
    toSub: number
    kind: Exclude<EntranceKind, 'walk'>
    dist: number
  }
  const discreteByGroup = new Map<string, RawDiscrete[]>()
  const addDiscrete = (u: number, v: number, kind: Exclude<EntranceKind, 'walk'>) => {
    const fromSub = label[u]!
    const toSub = label[v]!
    if (!fromSub || !toSub || fromSub === toSub) return
    if (tiles[u] === WALL || tiles[v] === WALL) return
    const from = xyz(world, u)
    const to = xyz(world, v)
    // Group floor/ladder/tool stairs together on the same floor pair so minimap CHANGE doesn't duplicate Crystal stairs.
    const family = kind === 'floor' || kind === 'ladder' || kind === 'tool' ? 'climb' : kind
    const key = `${fromSub}:${toSub}:${from[2]}:${to[2]}:${family}`
    let list = discreteByGroup.get(key)
    if (!list) discreteByGroup.set(key, (list = []))
    const d = dist[v]! >= 0 ? dist[v]! : -1
    list.push({ u, v, from, to, fromSub, toSub, kind, dist: d })
  }

  // 1. Explicit Crystal/door/bridge transition layers (order matters: explicit kinds preferred over raw CHANGE).
  for (const { kind, map } of transitions) {
    for (const [u, vs] of map) for (const v of vs) addDiscrete(u, v, kind)
  }

  // 2. Facing minimap CHANGE tiles (`kind: 'floor'`).
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== CHANGE || !label[i]) continue
    const z = (i / plane) | 0
    const rest = i - z * plane
    const y = (rest / w) | 0
    const x = rest - y * w
    for (let nz = z - 1; nz <= z + 1; nz += 2) {
      if (nz < 0 || nz >= floors) continue
      for (let dy = -linkReach; dy <= linkReach; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -linkReach; dx <= linkReach; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          const n = nz * plane + ny * w + nx
          if (tiles[n] === CHANGE && label[n] && label[n] !== label[i]) addDiscrete(i, n, 'floor')
        }
      }
    }
  }

  const bySub = new Map<number, Entrance[]>()
  const pushEnt = (toSub: number, e: Entrance) => {
    let arr = bySub.get(toSub)
    if (!arr) bySub.set(toSub, (arr = []))
    arr.push(e)
  }

  // Deduplicate discrete crossings within Chebyshev ≤ 2 on both `from` and `to`.
  const kindRank = (k: Exclude<EntranceKind, 'walk'>) => (k === 'ladder' || k === 'tool' ? 0 : k === 'floor' ? 1 : 2)
  for (const list of discreteByGroup.values()) {
    // Prefer reachable (lowest dist), then more specific kind (`ladder`/`tool` before generic `floor`), then coords.
    list.sort((a, b) => {
      const ra = a.dist >= 0 ? 0 : 1
      const rb = b.dist >= 0 ? 0 : 1
      if (ra !== rb) return ra - rb
      if (a.dist !== b.dist) return a.dist - b.dist
      const kr = kindRank(a.kind) - kindRank(b.kind)
      if (kr !== 0) return kr
      return a.to[1] - b.to[1] || a.to[0] - b.to[0] || a.from[1] - b.from[1] || a.from[0] - b.from[0]
    })
    const kept: RawDiscrete[] = []
    for (const c of list) {
      const dup = kept.some(
        (k) =>
          Math.max(Math.abs(k.from[0] - c.from[0]), Math.abs(k.from[1] - c.from[1])) <= 2 &&
          Math.max(Math.abs(k.to[0] - c.to[0]), Math.abs(k.to[1] - c.to[1])) <= 2,
      )
      if (dup) continue
      kept.push(c)
      pushEnt(c.toSub, {
        from: c.from,
        to: c.to,
        fromSub: c.fromSub,
        kind: c.kind,
        mainland: c.dist >= 0,
        ...(c.dist >= 0 ? { dist: c.dist } : {}),
      })
    }
  }

  // 3. Open-ground 8-way walk borders, grouped into contiguous seams per (fromSub, toSub, z).
  //    Map key -> list of `v` tile indices (each mapped to its best adjacent `u` in `fromSub`).
  const walkBorders = new Map<string, Map<number, number>>()
  for (let z = 0; z < floors; z++) {
    const base = z * plane
    for (let y = 0; y < h; y++) {
      const row = base + y * w
      for (let x = 0; x < w; x++) {
        const v = row + x
        const toSub = label[v]!
        if (!toSub || tiles[v] === WALL) continue
        // Check 8 neighbours for a different subarea.
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = x + dx
            if (nx < 0 || nx >= w) continue
            const u = base + ny * w + nx
            const fromSub = label[u]!
            if (!fromSub || fromSub === toSub || tiles[u] === WALL) continue
            const k = `${fromSub}:${toSub}:${z}`
            let m = walkBorders.get(k)
            if (!m) walkBorders.set(k, (m = new Map()))
            // Prefer cardinal neighbour `u` over diagonal when both exist for the same `v`.
            const prev = m.get(v)
            if (prev === undefined || (!dx || !dy)) m.set(v, u)
          }
        }
      }
    }
  }

  for (const [key, tileMap] of walkBorders) {
    const [fromSubStr, toSubStr, zStr] = key.split(':')
    const fromSub = Number(fromSubStr)
    const toSub = Number(toSubStr)
    const z = Number(zStr)
    const base = z * plane
    const visited = new Set<number>()
    for (const startV of tileMap.keys()) {
      if (visited.has(startV)) continue
      // 8-connected component of border tiles `v` on floor `z`.
      const comp: number[] = [startV]
      visited.add(startV)
      for (let q = 0; q < comp.length; q++) {
        const cur = comp[q]!
        const rem = cur - base
        const cy = (rem / w) | 0
        const cx = rem - cy * w
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy
          if (ny < 0 || ny >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const nx = cx + dx
            if (nx < 0 || nx >= w) continue
            const nb = base + ny * w + nx
            if (!visited.has(nb) && tileMap.has(nb)) {
              visited.add(nb)
              comp.push(nb)
            }
          }
        }
      }
      // Representative tile: closest to centroid (preferring Mainland-reachable tiles if any exist in the seam).
      let sx = 0
      let sy = 0
      let anyMainland = false
      let minDist = Infinity
      for (const v of comp) {
        const rem = v - base
        const vy = (rem / w) | 0
        const vx = rem - vy * w
        sx += vx
        sy += vy
        const d = dist[v]!
        if (d >= 0) {
          anyMainland = true
          if (d < minDist) minDist = d
        }
      }
      const cx = sx / comp.length
      const cy = sy / comp.length
      let bestV = comp[0]!
      let bestScore = Infinity
      for (const v of comp) {
        if (anyMainland && dist[v]! < 0) continue
        const rem = v - base
        const vy = (rem / w) | 0
        const vx = rem - vy * w
        const score = (vx - cx) ** 2 + (vy - cy) ** 2
        if (score < bestScore || (score === bestScore && v < bestV)) {
          bestScore = score
          bestV = v
        }
      }
      const bestU = tileMap.get(bestV)!
      const d = anyMainland ? minDist : -1
      pushEnt(toSub, {
        from: xyz(world, bestU),
        to: xyz(world, bestV),
        fromSub,
        kind: 'walk',
        mainland: anyMainland,
        ...(d >= 0 ? { dist: d } : {}),
        width: comp.length,
      })
    }
  }

  // Sort every subarea's entrances: Mainland first by `dist`, then deterministic by coordinates & kind.
  for (const list of bySub.values()) {
    list.sort((a, b) => {
      if (a.mainland !== b.mainland) return a.mainland ? -1 : 1
      const da = a.dist ?? Infinity
      const db = b.dist ?? Infinity
      if (da !== db) return da - db
      return a.to[2] - b.to[2] || a.to[1] - b.to[1] || a.to[0] - b.to[0] || a.fromSub - b.fromSub || a.kind.localeCompare(b.kind)
    })
  }

  return { bySub, mainland }
}
