/**
 * Pocket-graph and spatial-locality helpers for off-surface subarea classification.
 *
 * Underground, walkable pockets separated by floor changes are almost always owned as a unit, and
 * pockets joined by stairs/ladders belong to the same subarea ~97% of the time. Keeping each
 * subarea's creature search near its own known coordinates (when it has any) prevents cross-island
 * and cross-continent steals, and classifying stair-connected cave complexes lets evidence inside
 * a cave beat a surface mask that walked down an entrance staircase.
 */
import { CHANGE, WALL, pockets, pocketsAt, type Pockets, type Start, type World } from './grow'

export const SURFACE = 7
type Box = [number, number, number, number]

const EVENT_RE = /\b(events?|challenges?|25years|tibiadrome|sheepnado|here be monsters|time travel|secret subarea)\b|^water$/i
/** Event / placeholder subareas (e.g. `azzilon - events`, `Water`) that should not steal caves. */
export function isEventSubarea(name: string): boolean {
  return EVENT_RE.test(name)
}

const ABOVE_RE = /\b(mountains?|hills?|peaks?|towers?|sky\w*|upper|hive)\b/i
/** Whether a maskless subarea may legitimately live above the surface (`z < 7`). */
export function mayBeAboveGround(
  name: string,
  label: [number, number, number] | null,
  npcs: { at: [number, number, number] | null }[],
  pins: [number, number, number][],
): boolean {
  if (label && label[2] < SURFACE) return true
  if (npcs.some((n) => n.at && n.at[2] < SURFACE)) return true
  if (pins.some((p) => p[2] < SURFACE)) return true
  return ABOVE_RE.test(name)
}

/**
 * Per-subarea search boxes for creature matching.
 *
 * If a subarea already has its own known location(s) (floor-7 mask, official label/NPCs, or its
 * own non-shared wiki pins), restrict its search to `±pinMargin` around those locations. Otherwise
 * fall back to its Cyclopedia area's boxes (`areaBoxes`). This prevents a known dungeon from
 * claiming caves 300 tiles away on another island within the same Cyclopedia area.
 */
export function subareaBoxes<
  S extends { id: number; name: string; area: number; origin: [number, number, number] | null; runs: [number, number, number][]; label: [number, number, number] | null },
>(
  subs: S[],
  npcs: { subarea: number; at: [number, number, number] | null }[],
  ownPins: Map<number, [number, number, number][]>,
  fallbackAreaBoxes: Map<number, Box[]>,
  maskMargin: number,
  pinMargin: number,
): Map<number, Box[]> {
  const npcsBySub = new Map<number, [number, number, number][]>()
  for (const n of npcs) {
    if (!n.at || !n.subarea) continue
    ;(npcsBySub.get(n.subarea) ?? npcsBySub.set(n.subarea, []).get(n.subarea)!).push(n.at)
  }
  const maskBoxOf = (s: S, margin: number): Box => {
    const [ox, oy] = s.origin!
    let x1 = ox
    let y1 = oy
    for (const [row, col, len] of s.runs) {
      x1 = Math.max(x1, ox + col + len)
      y1 = Math.max(y1, oy + row)
    }
    return [ox - margin, oy - margin, x1 + margin, y1 + margin]
  }
  const maskedByArea = new Map<number, S[]>()
  for (const s of subs) {
    if (s.origin) (maskedByArea.get(s.area) ?? maskedByArea.set(s.area, []).get(s.area)!).push(s)
  }
  const out = new Map<number, Box[]>()
  for (const s of subs) {
    const boxes: Box[] = []
    if (s.origin) boxes.push(maskBoxOf(s, maskMargin))
    if (s.label) boxes.push([s.label[0] - pinMargin, s.label[1] - pinMargin, s.label[0] + pinMargin, s.label[1] + pinMargin])
    for (const [x, y] of npcsBySub.get(s.id) ?? []) boxes.push([x - pinMargin, y - pinMargin, x + pinMargin, y + pinMargin])
    for (const [x, y] of ownPins.get(s.id) ?? []) boxes.push([x - pinMargin, y - pinMargin, x + pinMargin, y + pinMargin])
    if (boxes.length) {
      out.set(s.id, boxes)
      continue
    }
    // Unplaced maskless subarea whose name begins with a masked sibling in the same area (e.g.
    // `Issavi Sewers` → `Issavi`): anchor tightly to that sibling's mask instead of the whole area.
    const low = s.name.toLowerCase()
    const host = (maskedByArea.get(s.area) ?? [])
      .filter((m) => m.name.length >= 4 && low.startsWith(`${m.name.toLowerCase()} `))
      .sort((a, b) => b.name.length - a.name.length)[0]
    if (host) out.set(s.id, [maskBoxOf(host, 16)])
    else if (fallbackAreaBoxes.has(s.area)) out.set(s.id, fallbackAreaBoxes.get(s.area)!)
  }
  return out
}

/**
 * Pocket majority vote for above-ground floors (`z < 7`), skipping pockets that span multiple
 * floor-7 masks (e.g. a mountain plateau like Formorgar Glacier z6 where a single NPC on one side
 * would otherwise overwrite the whole plateau).
 */
export function voteAboveGround(world: World, label: Uint16Array, starts: Start[], mask: Uint16Array, cached?: Pockets): number {
  const plane = world.w * world.h
  const { id, count } = cached ?? pockets(world, 0, SURFACE - 1)
  const mixed = new Uint8Array(count + 1)
  const official = new Uint16Array(count + 1)
  for (const s of starts) {
    if (s.i < 0 || s.i >= SURFACE * plane || s.head) continue
    const p = id[s.i]!
    if (!p) continue
    if (official[p] && official[p] !== s.sub) mixed[p] = 1
    official[p] = s.sub
  }
  // If an above-ground pocket lies over two or more distinct floor-7 masks (each with >= 10% of
  // the pocket's masked tiles), keep the growth's split rather than handing the whole plateau to
  // one subarea.
  const maskCounts = new Map<number, Map<number, number>>()
  const votes = new Map<number, Map<number, number>>()
  for (let i = 0; i < SURFACE * plane; i++) {
    const p = id[i]!
    if (!p || mixed[p]) continue
    const m = mask[i % plane]!
    if (m) {
      let mc = maskCounts.get(p)
      if (!mc) maskCounts.set(p, (mc = new Map()))
      mc.set(m, (mc.get(m) ?? 0) + 1)
    }
    if (label[i]) {
      let v = votes.get(p)
      if (!v) votes.set(p, (v = new Map()))
      v.set(label[i]!, (v.get(label[i]!) ?? 0) + 1)
    }
  }
  for (const [p, mc] of maskCounts) {
    if (mc.size < 2) continue
    let total = 0
    for (const c of mc.values()) total += c
    let major = 0
    for (const c of mc.values()) if (c * 10 >= total) major++
    if (major >= 2) mixed[p] = 1
  }
  const winner = new Uint16Array(count + 1)
  for (const [p, v] of votes) {
    if (mixed[p]) continue
    let best = 0
    let n = -1
    for (const [sub, k] of v) if (k > n) (best = sub), (n = k)
    winner[p] = best
  }
  let changed = 0
  for (let i = 0; i < SURFACE * plane; i++) {
    const p = id[i]!
    if (!p || !winner[p] || label[i] === winner[p]) continue
    label[i] = winner[p]!
    changed++
  }
  return changed
}

/**
 * Assigns any remaining unlabelled walkable tiles (`label[i] === 0`, left unreached when
 * `maxWallSteps` caps rock traversal) by vertical projection from adjacent floors and the surface
 * mask, falling back to the nearest labelled walkable tile on the same floor.
 */
export function fillUnlabelled(world: World, label: Uint16Array, mask: Uint16Array, cached?: Pockets): number {
  const { w, h, floors, tiles } = world
  const plane = w * h
  const { id } = cached ?? pockets(world)
  const pocketTiles = new Map<number, number[]>()
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === WALL || label[i]) continue
    const p = id[i]!
    if (p) (pocketTiles.get(p) ?? pocketTiles.set(p, []).get(p)!).push(i)
  }
  let filled = 0
  // Process floors outward from the surface (z = 8..15 then z = 6..0) so vertical propagation from
  // z-1 (or z+1 above surface) cascades cleanly through multi-floor isolated caves.
  const order = [8, 9, 10, 11, 12, 13, 14, 15, 6, 5, 4, 3, 2, 1, 0].filter((z) => z < floors)
  const byFloor = new Map<number, number[]>()
  for (const [p, ts] of pocketTiles) {
    const z = (ts[0]! / plane) | 0
    ;(byFloor.get(z) ?? byFloor.set(z, []).get(z)!).push(p)
  }
  const pickMajority = (ts: number[], source: Uint16Array, offsetBase: number) => {
    const counts = new Map<number, number>()
    for (const i of ts) {
      const s = source[offsetBase + (i % plane)]!
      if (s) counts.set(s, (counts.get(s) ?? 0) + 1)
    }
    let best = 0
    let bestN = 0
    for (const [s, n] of counts) if (n > bestN) (best = s), (bestN = n)
    return best
  }
  // Pass 1: immediate adjacent vertical floor (z-1 underground, z+1 above ground).
  for (const z of order) {
    const nz = z > SURFACE ? z - 1 : z < SURFACE ? z + 1 : -1
    if (nz < 0) continue
    for (const p of byFloor.get(z) ?? []) {
      const ts = pocketTiles.get(p)
      if (!ts) continue
      const sub = pickMajority(ts, label, nz * plane)
      if (sub) {
        for (const i of ts) (label[i] = sub), filled++
        pocketTiles.delete(p)
      }
    }
  }
  // Pass 2: floor-7 surface mask directly above/below, falling back to the nearest labelled tile
  // on the same floor when no surface mask covers the pocket.
  if (pocketTiles.size) {
    const remByZ = new Map<number, number[]>()
    for (const [p, ts] of pocketTiles) {
      const z = (ts[0]! / plane) | 0
      ;(remByZ.get(z) ?? remByZ.set(z, []).get(z)!).push(p)
    }
    for (const [z, ps] of remByZ) {
      const base = z * plane
      let reps: [number, number, number][] | null = null
      const ensureReps = () => {
        if (reps) return reps
        reps = []
        for (let y = 0; y < h; y += 4) {
          const row = base + y * w
          for (let x = 0; x < w; x += 4) {
            const s = label[row + x]!
            if (s) reps.push([x, y, s])
          }
        }
        return reps
      }
      for (const p of ps) {
        const ts = pocketTiles.get(p)!
        let sub = z !== SURFACE ? pickMajority(ts, mask, 0) : 0
        if (!sub) {
          const off = ts[0]! - base
          const y = (off / w) | 0
          const x = off - y * w
          let bestD = Infinity
          for (const [rx, ry, rs] of ensureReps()) {
            const d = (rx - x) * (rx - x) + (ry - y) * (ry - y)
            if (d < bestD) (bestD = d), (sub = rs)
          }
        }
        if (sub) {
          for (const i of ts) (label[i] = sub), filled++
          pocketTiles.delete(p)
        }
      }
    }
  }
  // Fill unlabelled CHANGE tiles from their labelled 8-neighbours on the same floor.
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== CHANGE || label[i]) continue
    const z = (i / plane) | 0
    const off = i - z * plane
    const y = (off / w) | 0
    const x = off - y * w
    for (let dy = -1; dy <= 1 && !label[i]; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= h) continue
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        if (nx < 0 || nx >= w) continue
        const s = label[z * plane + ny * w + nx]!
        if (s) {
          label[i] = s
          filled++
          break
        }
      }
    }
  }
  return filled
}

export type ComplexInput = {
  world: World
  mask: Uint16Array
  subs: { id: number; name: string; area: number; origin: unknown }[]
  starts: Start[]
  spawns: { name: string; i: number }[]
  creaturesBySub: Map<number, string[]>
  boxesBySub: Map<number, Box[]>
  jumps?: Map<number, number[]>
  cuts?: Map<number, Set<number>>
  pockets?: Pockets
  /** Which stages to run. */
  stages?: ('inside' | 'creatures' | 'names' | 'events')[]
  /** Log-likelihood margin required for complex-level creature reassignment. */
  creatureMargin?: number
}

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Stair-connected underground (`z > 7`) complex classification:
 * 1. `inside`: if a masked surface subarea holds an underground cave complex with no official start
 *    of its own inside it, and a maskless non-event subarea has wiki starts inside the pocket or
 *    solely inside the complex, let the inside-cave evidence win.
 * 2. `creatures`: score spawns aggregated over the whole stair-connected complex using length-
 *    normalized log-likelihood; reassign when a maskless candidate in range beats the current owner
 *    by `creatureMargin` (respecting official starts and own-mask guards).
 * 3. `names`: for a masked surface subarea `X` that has a unique unplaced maskless sibling in the
 *    same area named `X Underground*` / `Deeper X` / `X Catacombs` (with no wiki evidence placing it
 *    elsewhere), underground pockets held by `X` with no official start of `X` go to that sibling.
 */
export function classifyComplexes(label: Uint16Array, inp: ComplexInput): number {
  const { world, mask, subs, starts, spawns, creaturesBySub, boxesBySub, jumps, cuts } = inp
  const stages = inp.stages ?? ['inside', 'creatures', 'names', 'events']
  const margin = inp.creatureMargin ?? 1.5
  const { w, h, tiles } = world
  const plane = w * h
  const { id, count } = inp.pockets ?? pockets(world)

  // Union-find over pockets on z > SURFACE connected by CHANGE floor links or underground jumps.
  const par = new Int32Array(count + 1)
  for (let i = 0; i <= count; i++) par[i] = i
  const find = (x: number): number => {
    while (par[x] !== x) x = par[x] = par[par[x]!]!
    return x
  }
  const unite = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) par[rb] = ra
  }

  const floorOf = new Uint8Array(count + 1)
  const size = new Uint32Array(count + 1)
  const sumX = new Float64Array(count + 1)
  const sumY = new Float64Array(count + 1)
  const underMap = new Map<number, Map<number, number>>()
  for (let i = 0; i < id.length; i++) {
    const p = id[i]!
    if (!p) continue
    const z = (i / plane) | 0
    if (z === SURFACE) continue
    if (!size[p]) floorOf[p] = z
    size[p]!++
    const off = i % plane
    sumX[p]! += world.x0 + (off % w)
    sumY[p]! += world.y0 + ((off / w) | 0)
    const m = mask[off]!
    if (m) {
      let um = underMap.get(p)
      if (!um) underMap.set(p, (um = new Map()))
      um.set(m, (um.get(m) ?? 0) + 1)
    }
  }
  const underMask = new Uint16Array(count + 1)
  for (const [p, um] of underMap) {
    let best = 0
    let bestN = 0
    for (const [m, n] of um) if (n > bestN) (best = m), (bestN = n)
    if (bestN * 2 > size[p]!) underMask[p] = best
  }

  // Link underground pockets across CHANGE tiles (z > SURFACE only; never bridge across floor 7,
  // and never merge across teleports/scripts/doors which frequently cross subarea boundaries).
  for (let i = (SURFACE + 1) * plane; i < tiles.length; i++) {
    if (tiles[i] !== CHANGE) continue
    const cut = cuts?.get(i)
    const ps = pocketsAt(world, id, i)
    if (!ps.length) continue
    for (let k = 1; k < ps.length; k++) unite(ps[0]!, ps[k]!)
    const z = (i / plane) | 0
    if (z + 1 >= world.floors) continue
    const off = i - z * plane
    const y = (off / w) | 0
    const x = off - y * w
    for (let dy = -2; dy <= 2; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= h) continue
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx
        if (nx < 0 || nx >= w) continue
        const n = (z + 1) * plane + ny * w + nx
        if (tiles[n] === CHANGE && !cut?.has(n)) for (const b of pocketsAt(world, id, n)) unite(ps[0]!, b)
      }
    }
  }
  // Also unite across unmarked physical stairs/ladders (passed in `jumps`: strictly `floor` and
  // `ladder` kinds, never teleports, scripts or doors).
  if (jumps) {
    for (const [from, tos] of jumps) {
      if (((from / plane) | 0) <= SURFACE) continue
      const cut = cuts?.get(from)
      const pa = pocketsAt(world, id, from)
      if (!pa.length) continue
      for (const to of tos) {
        if (((to / plane) | 0) <= SURFACE || cut?.has(to)) continue
        for (const b of pocketsAt(world, id, to)) unite(pa[0]!, b)
      }
    }
  }

  const root = new Int32Array(count + 1)
  for (let p = 1; p <= count; p++) root[p] = find(p)

  // Current majority owner per off-surface pocket.
  const ownerVotes = new Map<number, Map<number, number>>()
  for (let i = 0; i < id.length; i++) {
    const p = id[i]!
    const s = label[i]!
    if (!p || !s || floorOf[p] === SURFACE) continue
    let ov = ownerVotes.get(p)
    if (!ov) ownerVotes.set(p, (ov = new Map()))
    ov.set(s, (ov.get(s) ?? 0) + 1)
  }
  const orig = new Uint16Array(count + 1)
  for (const [p, ov] of ownerVotes) {
    let best = 0
    let bestN = 0
    for (const [s, n] of ov) if (n > bestN) (best = s), (bestN = n)
    orig[p] = best
  }
  let cur = new Uint16Array(orig)

  const masked = new Set(subs.filter((s) => s.origin).map((s) => s.id))
  const events = new Set(subs.filter((s) => isEventSubarea(s.name)).map((s) => s.id))

  // Index official and wiki starts per pocket and per complex (z > SURFACE).
  const offPocket = new Set<number>()
  const offComplex = new Map<number, Set<number>>()
  const wikiComplex = new Map<number, Map<number, Set<number>>>()
  const wikiStarted = new Set<number>()
  for (const s of starts) {
    if (s.i < 0) continue
    const z = (s.i / plane) | 0
    if (z === SURFACE) continue
    if (s.head) wikiStarted.add(s.sub)
    for (const p of pocketsAt(world, id, s.i)) {
      if (floorOf[p] === SURFACE) continue
      const r = root[p]!
      if (!s.head) {
        offPocket.add(p)
        ;(offComplex.get(r) ?? offComplex.set(r, new Set()).get(r)!).add(s.sub)
      } else {
        const m = wikiComplex.get(r) ?? wikiComplex.set(r, new Map()).get(r)!
        ;(m.get(s.sub) ?? m.set(s.sub, new Set()).get(s.sub)!).add(p)
      }
    }
  }

  // Spawns aggregated per complex + background creature distribution.
  const spComplex = new Map<number, Map<string, number>>()
  const bg = new Map<string, number>()
  let totalSpawns = 0
  for (const s of spawns) {
    const c = s.name.toLowerCase()
    bg.set(c, (bg.get(c) ?? 0) + 1)
    totalSpawns++
    const p = id[s.i]!
    if (!p || floorOf[p]! <= SURFACE) continue
    const r = root[p]!
    const m = spComplex.get(r) ?? spComplex.set(r, new Map()).get(r)!
    m.set(c, (m.get(c) ?? 0) + 1)
  }

  const lists = new Map<number, Set<string>>()
  for (const [sub, cs] of creaturesBySub) {
    if (cs.length) lists.set(sub, new Set(cs.map((c) => c.toLowerCase().replace(/ \(.*\)$/, ''))))
  }
  const EPS = 0.1
  const bgProb = (c: string) => (bg.get(c) ?? 0.5) / (totalSpawns || 1)
  const logLik = (sub: number, sp: Map<string, number>) => {
    const l = lists.get(sub)
    if (!l || !l.size) return 0
    let wSum = 0
    let score = 0
    for (const [c, cnt] of sp) {
      const wt = Math.sqrt(cnt)
      const pBg = bgProb(c)
      wSum += wt
      score += wt * Math.log(((l.has(c) ? (1 - EPS) / l.size : 0) + EPS * pBg) / pBg)
    }
    return wSum ? score / wSum : 0
  }
  const inBoxes = (sub: number, p: number) => {
    const bs = boxesBySub.get(sub)
    if (!bs || !size[p]) return false
    const x = sumX[p]! / size[p]!
    const y = sumY[p]! / size[p]!
    return bs.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
  }

  const applyStage = (fn: (p: number, r: number, owner: number) => number, includeAbove = false) => {
    const next = new Uint16Array(cur)
    for (let p = 1; p <= count; p++) {
      if (floorOf[p] === SURFACE || (!includeAbove && floorOf[p]! < SURFACE) || !cur[p] || offPocket.has(p)) continue
      const o = fn(p, root[p]!, cur[p]!)
      if (o) next[p] = o
    }
    cur = next
  }

  for (const st of stages) {
    if (st === 'inside') {
      // Nearest wiki start per subarea in each complex (for tie-breaking when 2+ maskless subareas
      // share one stair-connected complex, e.g. Maze of the Lost Souls + Demona under Fields of Glory).
      const wikiStartsInComplex = new Map<number, { sub: number; x: number; y: number; z: number }[]>()
      for (const s of starts) {
        if (!s.head || s.i < 0 || masked.has(s.sub) || events.has(s.sub)) continue
        const z = (s.i / plane) | 0
        if (z <= SURFACE) continue
        const off = s.i - z * plane
        const x = world.x0 + (off % w)
        const y = world.y0 + ((off / w) | 0)
        for (const p of pocketsAt(world, id, s.i)) {
          if (floorOf[p]! <= SURFACE) continue
          const r = root[p]!
          ;(wikiStartsInComplex.get(r) ?? wikiStartsInComplex.set(r, []).get(r)!).push({ sub: s.sub, x, y, z })
        }
      }
      applyStage((p, r, owner) => {
        if (!masked.has(owner) || offComplex.get(r)?.has(owner) || wikiComplex.get(r)?.has(owner)) return 0
        const sp = spComplex.get(r)
        const wks = [...(wikiComplex.get(r) ?? [])].filter(([s]) => !events.has(s) && s !== owner && !masked.has(s))
        if (!wks.length) return 0
        const inOwn = wks.filter(([, ps]) => ps.has(p))
        let cand = 0
        if (inOwn.length === 1) cand = inOwn[0]![0]
        else if (wks.length === 1) cand = wks[0]![0]
        else {
          // Multiple maskless subareas share this complex: pick the one with the nearest wiki start
          // to this pocket (weighted heavily by floor difference).
          const px = sumX[p]! / size[p]!
          const py = sumY[p]! / size[p]!
          const pz = floorOf[p]!
          let bestD = Infinity
          for (const st of wikiStartsInComplex.get(r) ?? []) {
            const dz = (st.z - pz) * 60
            const d = (st.x - px) * (st.x - px) + (st.y - py) * (st.y - py) + dz * dz
            if (d < bestD) (bestD = d), (cand = st.sub)
          }
        }
        if (!cand) return 0
        if (underMask[p] === owner && sp && lists.has(owner)) {
          const ownL = lists.get(owner)!
          const candL = lists.get(cand)
          if (candL && [...candL].every((c) => ownL.has(c)) && ownL.size > candL.size) return 0
        }
        return cand
      })
    } else if (st === 'creatures') {
      applyStage((p, r, owner) => {
        if (offComplex.get(r)?.has(owner) || (masked.has(owner) && underMask[p] === owner)) return 0
        const sp = spComplex.get(r)
        if (!sp) return 0
        let total = 0
        for (const k of sp.values()) total += k
        if (total < 5 || !lists.has(owner)) return 0
        const base = logLik(owner, sp)
        let best = 0
        let bestScore = base + margin
        for (const sub of lists.keys()) {
          if (sub === owner || masked.has(sub) || events.has(sub) || !inBoxes(sub, p)) continue
          const v = logLik(sub, sp)
          if (v > bestScore) (bestScore = v), (best = sub)
        }
        return best
      })
    } else if (st === 'names') {
      // Unplaced maskless underground sibling matching a masked surface subarea in the same area
      // (e.g. `Dawnport Centre` → `Dawnport Underground Dungeons`). Strictly underground (`z > 7`):
      // above ground, Dawnport Centre's tutorial NPCs live on floor 6.
      const sibling = new Map<number, number[]>()
      for (const s of subs) {
        if (s.origin || events.has(s.id) || wikiStarted.has(s.id)) continue
        if (!/\b(deeper|underground|catacombs)\b/i.test(s.name)) continue
        if (creaturesBySub.get(s.id)?.length) continue
        const stem = normName(s.name.replace(/\b(deeper|underground|dungeons?|catacombs)\b/gi, ''))
        if (stem.length < 4) continue
        const matches = subs
          .filter((q) => q.origin && q.area === s.area && normName(q.name).includes(stem))
          .sort((a, b) => Math.abs(a.id - s.id) - Math.abs(b.id - s.id))
        if (matches.length >= 1) {
          const host = matches[0]!.id
          ;(sibling.get(host) ?? sibling.set(host, []).get(host)!).push(s.id)
        }
      }
      applyStage((_p, r, owner) => {
        const targets = sibling.get(owner)
        if (!targets || targets.length !== 1) return 0
        if (offComplex.get(r)?.has(owner) || wikiComplex.get(r)?.has(owner)) return 0
        return targets[0]!
      })
    } else if (st === 'events') {
      // Event/placeholder subareas (e.g. `azzilon - events`) yield underground pockets where they
      // have no official start to the real subarea started or present in the same complex.
      const realInComplex = new Map<number, Map<number, number>>()
      for (let p = 1; p <= count; p++) {
        if (floorOf[p]! <= SURFACE || !cur[p] || events.has(cur[p]!)) continue
        const r = root[p]!
        const m = realInComplex.get(r) ?? realInComplex.set(r, new Map()).get(r)!
        m.set(cur[p]!, (m.get(cur[p]!) ?? 0) + size[p]!)
      }
      applyStage((p, r, owner) => {
        if (!events.has(owner)) return 0
        // Prefer a real subarea with wiki starts inside this pocket/complex, else largest real owner in complex.
        const wks = [...(wikiComplex.get(r) ?? [])].filter(([s]) => !events.has(s))
        const inOwn = wks.filter(([, ps]) => ps.has(p))
        if (inOwn.length === 1) return inOwn[0]![0]
        if (wks.length === 1) return wks[0]![0]
        const m = realInComplex.get(r)
        if (!m) return 0
        let best = 0
        let bestN = 0
        for (const [s, n] of m) if (n > bestN) (best = s), (bestN = n)
        return best
      })
    }
  }

  let changed = 0
  for (let i = 0; i < id.length; i++) {
    const p = id[i]!
    if (p && floorOf[p] !== SURFACE && cur[p] && cur[p] !== orig[p]) {
      label[i] = cur[p]!
      changed++
    }
  }
  return changed
}
