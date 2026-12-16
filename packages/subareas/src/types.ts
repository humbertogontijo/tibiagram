/**
 * What a subarea's grown shape rests on, strongest first:
 * - `mask`: CipSoft's own floor-7 mask (exact there; other floors grown from it).
 * - `official`: map.dat points only (its label, its NPCs).
 * - `wiki`: TibiaWiki pins only.
 */
export type Basis = 'mask' | 'official' | 'wiki'

export type EntranceKind = 'walk' | 'floor' | 'ladder' | 'teleport' | 'script' | 'travel' | 'tool' | 'levitate' | 'door'

/**
 * A border crossing into a subarea: `from` is the last tile outside (`fromSub`), and `to` is the
 * very first walkable tile a player steps/lands on inside this subarea.
 */
export type Entrance = {
  from: [number, number, number]
  to: [number, number, number]
  fromSub: number
  kind: EntranceKind
  /** True when `to` is reachable from Venore boat (Mainland graph). */
  mainland: boolean
  /** BFS hops from Venore boat to `to` (omitted outside Mainland). */
  dist?: number
  /** For collapsed open-ground `walk` borders: contiguous tiles along the seam. */
  width?: number
}

export type EntranceSeed = {
  /** Walkable tile just outside the subarea. */
  from: [number, number, number]
  /** First walkable tile inside the subarea. */
  to: [number, number, number]
}

export type SubareaSeed = {
  name: string
  /** Directed entrances: each `to` seeds the subarea and `from <-> to` acts as a border cut. */
  entrances?: EntranceSeed[]
  /** Optional interior anchor tile(s) when a subarea has no discrete entrance link. */
  anchors?: [number, number, number][]
  source?: string
}

export type TransportBridge = {
  from: [number, number, number]
  to: [number, number, number]
  note: string
}

export type SeedsFile = {
  /** Mainland transport links missing from Crystal Server (e.g. Travora, newer update boats). */
  bridges: TransportBridge[]
  /** Static entrance/anchor seeds for official CipSoft Cyclopedia subareas (by map.dat id). */
  subareas: Record<number, SubareaSeed>
}

export type GrownSubarea = {
  basis: Basis
  /** Walkable tiles, every floor (a mask with none: its floor-7 mask tiles, walls included). */
  tiles: number
  /** Whether any walkable tile of the subarea is reachable from Venore boat (Mainland). */
  mainland?: boolean
  /** Walkable tiles by floor. */
  floors: Record<number, number>
  /** Its drawn shape per floor (`src/shapes.ts`: walkable tiles and the rock around them; floor 7
   * the mask): tiles, box `[x0, y0, x1, y1]` (inclusive) and where to write its name. */
  shapes: Record<number, { tiles: number; box: [number, number, number, number]; label: [number, number] }>
  /** Entrances into this subarea from neighbouring subareas, Mainland primary entrance first. */
  entrances?: Entrance[]
  /** Crystal Server spawns standing in it, by creature name, most first. */
  creatures: Record<string, number>
}

export type SubareasFile = {
  source: { map: string; floors: string; wiki: string; spawns: string }
  /** By subarea id; subareas nothing places are absent. */
  subareas: Record<number, GrownSubarea>
}

/** `floors/<z>.json`: every subarea's shape on floor `z`, as `src/shapes.ts`'s `encodeRuns` writes
 * them from tile (`x0`, `y0`): flat `dy, dx, length, id` runs, row by row. */
export type FloorShapesFile = { z: number; x0: number; y0: number; runs: number[] }
