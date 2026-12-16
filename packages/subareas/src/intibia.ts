/**
 * intibia.com's location zones (see `scripts/intibia.ts`), used only as an answer key to score our
 * grown subareas. A zone is one piece of a location on one floor: a polygon whose corners lie on
 * tile edges. Tile (x, y) is inside when its centre (x + .5, y + .5) is inside the outer ring and
 * outside every hole.
 */

export type IntibiaPlace = { id: string; kind: string; name: string; slug: string }

export type IntibiaZone = {
  location: IntibiaPlace
  parent: IntibiaPlace | null
  z: number
  outer: [number, number][]
  holes: [number, number][][]
}

export type IntibiaZonesFile = { source: string; fetched: string; zones: IntibiaZone[] }

/** Calls `fn(x, y)` for every tile inside the zone (even-odd over the outer ring and holes). */
export function forEachTile(zone: Pick<IntibiaZone, 'outer' | 'holes'>, fn: (x: number, y: number) => void) {
  const rings = [zone.outer, ...zone.holes]
  let minY = Infinity
  let maxY = -Infinity
  for (const r of rings) for (const [, y] of r) (minY = Math.min(minY, y)), (maxY = Math.max(maxY, y))
  const xs: number[] = []
  for (let y = minY; y < maxY; y++) {
    const cy = y + 0.5
    xs.length = 0
    for (const r of rings) {
      for (let k = 0; k < r.length; k++) {
        const [x1, y1] = r[k]!
        const [x2, y2] = r[(k + 1) % r.length]!
        if (y1 === y2 || cy < Math.min(y1, y2) || cy >= Math.max(y1, y2)) continue
        xs.push(x1 + ((cy - y1) * (x2 - x1)) / (y2 - y1))
      }
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      // Tiles whose centre lies in [xs[k], xs[k+1]).
      for (let x = Math.ceil(xs[k]! - 0.5); x + 0.5 < xs[k + 1]!; x++) fn(x, y)
    }
  }
}

/** "Elvenbane -1" → { base: "Elvenbane", depth: 1 }; "Svargrond" → { base: "Svargrond", depth: 0 }. */
export function depthOf(name: string): { base: string; depth: number } {
  const m = name.match(/^(.*?)\s+([+-])(\d+)$/)
  return m ? { base: m[1]!, depth: (m[2] === '-' ? 1 : -1) * Number(m[3]) } : { base: name, depth: 0 }
}

/** Name for matching: lowercase letters and digits only. */
export function norm(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}
