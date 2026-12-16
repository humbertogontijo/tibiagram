/**
 * Crystal Server's ways around the map (`@tibiagram/data/crystal-server/links`) as growth links: each kind
 * on request, its ends snapped to walkable tiles. Its closed door tiles stay walls during normal
 * growth (a closed door often marks a subarea boundary), and `doorJumps` exposes them to `waysIn`
 * so sealed caves behind a door (like Fibula's dragon lair) open when no walk otherwise reaches them.
 */
import linksFile from '@tibiagram/data/crystal-server/links'
import type { Kind, LinksFile } from '@tibiagram/crystal-server'
import { CHANGE, WALL, indexOf, snap, type World } from '../src/grow'

const file = linksFile as unknown as LinksFile

/**
 * `unmarked`: stairs, holes, ladders and tool-opened passages only where the minimap does not
 * already link both ends via yellow `CHANGE` tiles (within `linkReach = 2` on the destination floor).
 */
export function jumps(world: World, kinds: Kind[], o: { unmarked?: boolean } = {}): Map<number, number[]> {
  const want = new Set(kinds.map((k) => file.kinds.indexOf(k)))
  const climbs = new Set((['floor', 'ladder', 'tool'] as Kind[]).map((k) => file.kinds.indexOf(k)))
  const marked = (x: number, y: number, z: number) => {
    const i = indexOf(world, x, y, z)
    return i >= 0 && world.tiles[i] === CHANGE
  }
  const hasMarkedNear = (x: number, y: number, z: number, reach = 2) => {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (marked(x + dx, y + dy, z)) return true
      }
    }
    return false
  }
  const out = new Map<number, number[]>()
  const l = file.links
  for (let k = 0; k < l.length; k += 7) {
    if (!want.has(l[k + 6]!)) continue
    if (o.unmarked && climbs.has(l[k + 6]!) && marked(l[k]!, l[k + 1]!, l[k + 2]!) && hasMarkedNear(l[k + 3]!, l[k + 4]!, l[k + 5]!)) {
      continue
    }
    const from = snap(world, l[k]!, l[k + 1]!, l[k + 2]!, 1)
    const to = snap(world, l[k + 3]!, l[k + 4]!, l[k + 5]!, 2)
    if (from >= 0 && to >= 0 && from !== to) (out.get(from) ?? out.set(from, []).get(from)!).push(to)
  }
  return out
}

/**
 * Underground-to-surface one-way teleports (`[fromTile, toX, toY, toZ]`): when a diving/portal
 * entrance on the surface has no scripted down-link in Crystal Server, its exit teleport landing
 * right beside the surface entrance pin identifies the cave at the other end (e.g. Frozen Trench).
 */
export function exitTeleports(world: World): [number, number, number, number][] {
  const tpKind = file.kinds.indexOf('teleport')
  const out: [number, number, number, number][] = []
  const l = file.links
  for (let k = 0; k < l.length; k += 7) {
    if (l[k + 6] !== tpKind) continue
    const [x1, y1, z1, x2, y2, z2] = [l[k]!, l[k + 1]!, l[k + 2]!, l[k + 3]!, l[k + 4]!, l[k + 5]!]
    if (z1 <= 7 || z2 > 7) continue
    const from = snap(world, x1, y1, z1, 2)
    if (from >= 0) out.push([from, x2, y2, z2])
  }
  return out
}

/**
 * Bidirectional 1-hop links across Crystal Server's closed doors (door tiles drawn as `WALL` on the
 * minimap), connecting walkable tiles on opposite sides of the door. Used only by `waysIn`.
 */
export function doorJumps(world: World): Map<number, number[]> {
  const out = new Map<number, number[]>()
  const add = (a: number, b: number) => {
    const arr = out.get(a) ?? out.set(a, []).get(a)!
    if (!arr.includes(b)) arr.push(b)
  }
  const doors = file.doors ?? []
  for (let k = 0; k < doors.length; k += 3) {
    const [x, y, z] = [doors[k]!, doors[k + 1]!, doors[k + 2]!]
    const center = indexOf(world, x, y, z)
    if (center < 0 || world.tiles[center] !== WALL) continue
    const w = (dx: number, dy: number) => {
      const i = indexOf(world, x + dx, y + dy, z)
      return i >= 0 && world.tiles[i] !== WALL ? i : -1
    }
    let linked = false
    for (const [ax, ay, bx, by] of [
      [-1, 0, 1, 0],
      [0, -1, 0, 1],
    ] as const) {
      const a = w(ax, ay)
      const b = w(bx, by)
      if (a >= 0 && b >= 0) {
        add(a, b)
        add(b, a)
        linked = true
      }
    }
    if (!linked) {
      const adj: number[] = []
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const i = w(dx, dy)
          if (i >= 0) adj.push(i)
        }
      }
      for (let i = 0; i < adj.length; i++) {
        for (let j = i + 1; j < adj.length; j++) {
          add(adj[i]!, adj[j]!)
          add(adj[j]!, adj[i]!)
        }
      }
    }
  }
  return out
}
