/**
 * Placing a subarea by who lives there: a pocket whose spawns are mostly creatures TibiaWiki lists
 * for the subarea, inside the subarea's area, is likely part of it.
 *
 * Creatures that live in many subareas (rats, bugs) say little, so each creature weighs by how few
 * subarea lists name it (inverse document frequency).
 */

type Spawn = { name: string; i: number }
type Box = [number, number, number, number]
type Candidate = { sub: number; creatures: string[]; boxes: Box[] }
type Match = { sub: number; pocket: number; i: number; share: number; spawns: number; cover: number }

type FingerprintOptions = {
  /** Least weighted share of a pocket's spawns that must be on the subarea's list. */
  minShare: number
  /** Least spawns of listed creatures a pocket needs. */
  minSpawns: number
  /** Most pockets one subarea may take. */
  maxPockets: number
}

export const FINGERPRINT: FingerprintOptions = { minShare: 0.6, minSpawns: 3, maxPockets: 4 }

const key = (s: string) => s.toLowerCase()

/**
 * The pockets each candidate subarea most likely holds. `pocketOf` is each tile's pocket (0 none),
 * `xy` turns a tile index into its x, y. Pockets are scored by the weighted share of their spawns
 * on the subarea's list; a pocket goes to at most one subarea (the best share).
 */
export function fingerprint(
  candidates: Candidate[],
  lists: string[][],
  spawns: Spawn[],
  pocketOf: Int32Array,
  xy: (i: number) => [number, number],
  o: FingerprintOptions = FINGERPRINT,
  allowPocket?: (pocket: number) => boolean,
): Match[] {
  // Inverse document frequency over every subarea list we know (not just the candidates').
  const df = new Map<string, number>()
  for (const l of lists) for (const c of new Set(l.map(key))) df.set(c, (df.get(c) ?? 0) + 1)
  const idf = (c: string) => Math.log((lists.length + 1) / ((df.get(c) ?? 0) + 1))

  const inPocket = new Map<number, Spawn[]>()
  for (const s of spawns) {
    const p = pocketOf[s.i]!
    if (p && (!allowPocket || allowPocket(p))) (inPocket.get(p) ?? inPocket.set(p, []).get(p)!).push(s)
  }

  const best = new Map<number, Match>()
  for (const cand of candidates) {
    const listed = new Set(cand.creatures.map(key))
    if (!listed.size) continue
    const found: Match[] = []
    for (const [pocket, ss] of inPocket) {
      // Test the pocket's spawn centroid against candidate boxes (not just ss[0], which may sit at an edge).
      let sx = 0
      let sy = 0
      for (const s of ss) {
        const [px, py] = xy(s.i)
        sx += px
        sy += py
      }
      const x = sx / ss.length
      const y = sy / ss.length
      if (!cand.boxes.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue
      let on = 0
      let all = 0
      let n = 0
      const seen = new Set<string>()
      for (const s of ss) {
        const w = idf(key(s.name))
        all += w
        if (listed.has(key(s.name))) (on += w), n++, seen.add(key(s.name))
      }
      if (n < o.minSpawns || !all || on / all < o.minShare) continue
      const cover = seen.size / listed.size
      found.push({ sub: cand.sub, pocket, i: ss.find((s) => listed.has(key(s.name)))!.i, share: on / all, spawns: n, cover })
    }
    found.sort((a, b) => b.share * Math.log(1 + b.spawns) - a.share * Math.log(1 + a.spawns))
    for (const m of found.slice(0, o.maxPockets)) {
      const held = best.get(m.pocket)
      // A tie goes to the list the pocket covers more of: a short list it fills says more than a
      // long one it touches (Abandoned Sewers' demons, also on Oramond Dungeon's long list).
      if (!held || m.share > held.share || (m.share === held.share && m.cover > held.cover)) best.set(m.pocket, m)
    }
  }
  return [...best.values()]
}

type MaskedSub = { area: number; origin: [number, number, number] | null; runs: [number, number, number][] }

/**
 * Each area's extent: the box of each of its masked subareas and its label, grown by `margin`, and
 * `points` (where else its subareas are known to be), grown by `pointMargin`: a point stands
 * somewhere inside a cave system a mask's box would span. Kept apart rather than joined: an area's
 * members can lie far apart (Thais's Aragonia, Edron's Azzilon Castle), and one box round them all
 * took in half the continent.
 */
export function areaBoxes(
  subs: MaskedSub[],
  areas: { id: number; label: number[] | null }[],
  margin: number,
  points: { area: number; x: number; y: number }[] = [],
  pointMargin = margin,
): Map<number, Box[]> {
  const out = new Map<number, Box[]>()
  const add = (area: number, x0: number, y0: number, x1: number, y1: number, m = margin) =>
    (out.get(area) ?? out.set(area, []).get(area)!).push([x0 - m, y0 - m, x1 + m, y1 + m])
  for (const s of subs) {
    if (!s.origin) continue
    const [ox, oy] = s.origin
    let x1 = ox
    let y1 = oy
    for (const [row, col, len] of s.runs) (x1 = Math.max(x1, ox + col + len)), (y1 = Math.max(y1, oy + row))
    add(s.area, ox, oy, x1, y1)
  }
  for (const a of areas) if (a.label) add(a.id, a.label[0]!, a.label[1]!, a.label[0]!, a.label[1]!)
  for (const p of points) add(p.area, p.x, p.y, p.x, p.y, pointMargin)
  return out
}

type Signed = { sub: number; i: number; name: string }

/**
 * Signature creatures: a creature only one subarea's list names says where that subarea is. Each
 * spawn (or boss position) of such a creature is a start for it. `lists` are every subarea's
 * lists by id; `spawns` the placements (tile `i`) to read from. When `scope` is given, uniqueness
 * is computed over those subareas (e.g. maskless subareas only, so a surface city/island page that
 * lists all local creatures doesn't hide an underground dungeon's signature creature).
 */
export function signatures(lists: Map<number, string[]>, spawns: Spawn[], only?: Set<number>, scope?: Set<number>): Signed[] {
  const owners = new Map<string, Set<number>>()
  for (const [sub, l] of lists) {
    if (scope && !scope.has(sub)) continue
    for (const c of l) (owners.get(key(c)) ?? owners.set(key(c), new Set()).get(key(c))!).add(sub)
  }
  const out: Signed[] = []
  for (const s of spawns) {
    const o = owners.get(key(s.name))
    if (!o || o.size !== 1) continue
    const sub = [...o][0]!
    if (only && !only.has(sub)) continue
    out.push({ sub, i: s.i, name: s.name })
  }
  return out
}
