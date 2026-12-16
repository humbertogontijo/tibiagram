/** What items.xml says about moving around: floor changes, ladders, teleports and doors by item id. */

export const DOWN = 1
export const NORTH = 2
export const SOUTH = 4
export const EAST = 8
export const WEST = 16
export const SOUTH_ALT = 32
export const EAST_ALT = 64

const FLOOR_CHANGE: Record<string, number> = { down: DOWN, north: NORTH, south: SOUTH, east: EAST, west: WEST, southalt: SOUTH_ALT, eastalt: EAST_ALT }

type ItemInfo = {
  floorChange: Map<number, number>
  types: Map<number, string>
  /**
   * Closed passages: items a floor change decays back into (`decayTo`), which a tool opens again
   * (a shovel on a stone pile, a closed trapdoor) → the floor change they open to. Ground the
   * hole closes into (dirt, ice) is left out, or every such tile would be a hole: items.xml lists
   * ground in ranges (`fromid`…`toid`), and closed passages on their own.
   */
  opens: Map<number, number>
  /** Solid structural items (walls, fences, railings, windows, pillars) that block `exani hur` landing. */
  blocking: Set<number>
}

const BLOCKING_NAME = /\b(wall|fence|railing|window|pillar|balustrade|parapet)\b/i

export function parseItems(xml: string): ItemInfo {
  const floorChange = new Map<number, number>()
  const types = new Map<number, string>()
  const ranged = new Set<number>()
  const blocking = new Set<number>()
  const decay: [number, number][] = []
  for (const m of xml.matchAll(/<item\s([^>]*?)(\/>|>([\s\S]*?)<\/item>)/g)) {
    const head = m[1]!
    const body = m[3] ?? ''
    const id = head.match(/\bid="(\d+)"/)?.[1]
    const from = head.match(/\bfromid="(\d+)"/)?.[1]
    const to = head.match(/\btoid="(\d+)"/)?.[1]
    const name = head.match(/\bname="([^"]*)"/)?.[1] ?? ''
    const isBlock = BLOCKING_NAME.test(name)
    const ids: number[] = id ? [Number(id)] : from && to ? Array.from({ length: Number(to) - Number(from) + 1 }, (_, k) => Number(from) + k) : []
    let fc = 0
    for (const a of body.matchAll(/key="floorchange"\s+value="([a-z]+)"/gi)) fc |= FLOOR_CHANGE[a[1]!.toLowerCase()] ?? 0
    const type = body.match(/key="type"\s+value="([a-z]+)"/i)?.[1]?.toLowerCase()
    const decayTo = body.match(/key="decayTo"\s+value="(\d+)"/i)?.[1]
    for (const i of ids) {
      if (fc) floorChange.set(i, (floorChange.get(i) ?? 0) | fc)
      if (type) types.set(i, type)
      if (isBlock) blocking.add(i)
      if (!id) ranged.add(i)
      if (fc && decayTo) decay.push([i, Number(decayTo)])
    }
  }
  const opens = new Map<number, number>()
  for (const [open, closed] of decay) {
    if (floorChange.has(closed) || ranged.has(closed)) continue
    opens.set(closed, (opens.get(closed) ?? 0) | floorChange.get(open)!)
  }
  return { floorChange, types, opens, blocking }
}
