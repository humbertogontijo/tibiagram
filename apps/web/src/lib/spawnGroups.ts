/**
 * Spawns grouped into spots for the map's monster markers, by zoom. Each spawn is a tile
 * (`spawns.json`); a level bins them into `cell`-wide squares, then joins squares up to `reach`
 * squares apart while the group stays within `span` tiles. Zoomed all the way in, the squares are
 * single tiles, so every spawn shows where it stands. Groups never cross subareas. `groupLevel`
 * picks the level for a scale.
 */
import type { SpawnsFile } from '../data/spawns'

export type SpawnGroup = {
  /** Stable for the floor and level: its first square and subarea. */
  id: string
  /** The subarea it lies in (0: none). */
  sub: number
  /** Its spawns' bounds, in tiles (x1, y1 exclusive). */
  x0: number
  y0: number
  x1: number
  y1: number
  /** The tile its marker goes on: the middle of its spawns. So a group sits amid the smaller
   * groups it splits into when zooming in, and a lone spawn on its own tile. */
  at: [number, number]
  /** Spawns in all, and per monster, most first. */
  spawns: number
  list: [string, number][]
}

export type GroupLevel = {
  /** Spawns are binned into squares this many tiles wide... */
  cell: number
  /** ...squares this many squares apart join... */
  reach: number
  /** ...while the group is at most this many tiles across. */
  span: number
}

/** Coarse to fine: each is used down to its scale (screen pixels per tile). */
const LEVELS: (GroupLevel & { from: number })[] = [
  { from: 8, cell: 1, reach: 0, span: 1 },
  { from: 4, cell: 4, reach: 0, span: 4 },
  { from: 3, cell: 8, reach: 0, span: 8 },
  { from: 1.5, cell: 16, reach: 1, span: 48 },
  { from: 0.75, cell: 16, reach: 2, span: 96 },
  { from: 0, cell: 16, reach: 3, span: 192 },
]

/** The grouping for a zoom: markers about 32 px apart or more, every spawn alone up close. */
export function groupLevel(scale: number): GroupLevel {
  const { cell, reach, span } = LEVELS.find((l) => scale >= l.from)!
  return { cell, reach, span }
}

export function spawnGroups(spawns: SpawnsFile, z: number, { cell, reach, span }: GroupLevel): SpawnGroup[] {
  type Sq = { cx: number; cy: number; sub: number; n: number; sx: number; sy: number; box: [number, number, number, number]; by: Map<string, number> }
  const squares = new Map<string, Sq>()
  const keyOf = (cx: number, cy: number, sub: number) => `${cx},${cy},${sub}`
  for (const [key, list] of Object.entries(spawns.monsters))
    for (const [x, y, pz, sub] of list) {
      if (pz !== z) continue
      const [cx, cy] = [Math.floor(x / cell), Math.floor(y / cell)]
      const k = keyOf(cx, cy, sub)
      let sq = squares.get(k)
      if (!sq) squares.set(k, (sq = { cx, cy, sub, n: 0, sx: 0, sy: 0, box: [x, y, x + 1, y + 1], by: new Map() }))
      sq.n++
      sq.sx += x
      sq.sy += y
      sq.box = [Math.min(sq.box[0], x), Math.min(sq.box[1], y), Math.max(sq.box[2], x + 1), Math.max(sq.box[3], y + 1)]
      sq.by.set(key, (sq.by.get(key) ?? 0) + 1)
    }

  // Squares in reading order, so groups (and their ids) come out the same every time.
  const order = [...squares.values()].sort((a, b) => a.cy - b.cy || a.cx - b.cx || a.sub - b.sub)
  const taken = new Set<Sq>()
  const out: SpawnGroup[] = []
  for (const seed of order) {
    if (taken.has(seed)) continue
    taken.add(seed)
    const members = [seed]
    // The squares' bounds, in squares (inclusive), for the span.
    let [c0, r0, c1, r1] = [seed.cx, seed.cy, seed.cx, seed.cy]
    for (let i = 0; i < members.length; i++) {
      const m = members[i]!
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const next = squares.get(keyOf(m.cx + dx, m.cy + dy, seed.sub))
          if (!next || taken.has(next)) continue
          const [n0, m0, n1, m1] = [Math.min(c0, next.cx), Math.min(r0, next.cy), Math.max(c1, next.cx), Math.max(r1, next.cy)]
          if ((n1 - n0 + 1) * cell > span || (m1 - m0 + 1) * cell > span) continue
          ;[c0, r0, c1, r1] = [n0, m0, n1, m1]
          taken.add(next)
          members.push(next)
        }
    }
    const by = new Map<string, number>()
    let [sx, sy, sn] = [0, 0, 0]
    let [x0, y0, x1, y1] = seed.box
    for (const m of members) {
      sx += m.sx
      sy += m.sy
      sn += m.n
      ;[x0, y0, x1, y1] = [Math.min(x0, m.box[0]), Math.min(y0, m.box[1]), Math.max(x1, m.box[2]), Math.max(y1, m.box[3])]
      for (const [k, n] of m.by) by.set(k, (by.get(k) ?? 0) + n)
    }
    const list = [...by].sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
    out.push({
      id: `${seed.cx * cell},${seed.cy * cell},${seed.sub}`,
      sub: seed.sub,
      x0,
      y0,
      x1,
      y1,
      at: [Math.round(sx / sn), Math.round(sy / sn)],
      spawns: sn,
      list,
    })
  }
  return out
}

const groupsByFloor = new WeakMap<SpawnsFile, Map<string, SpawnGroup[]>>()
/** Floor `z`'s spawn groups at a zoom level (cached per spawns file), each in the subarea its
 * spawns stand in; of `only` that monster's spawns when given. */
export function floorGroups(spawns: SpawnsFile, z: number, level: GroupLevel, only: string): SpawnGroup[] {
  let floors = groupsByFloor.get(spawns)
  if (!floors) groupsByFloor.set(spawns, (floors = new Map()))
  const k = `${z}:${level.cell}:${level.span}:${level.reach}:${only}`
  let groups = floors.get(k)
  if (!groups) {
    const from = only ? { ...spawns, monsters: { [only]: spawns.monsters[only] ?? [] } } : spawns
    floors.set(k, (groups = spawnGroups(from, z, level)))
  }
  return groups
}
