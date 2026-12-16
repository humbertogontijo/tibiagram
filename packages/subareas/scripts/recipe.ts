/**
 * The recipe: how every Cyclopedia subarea is grown over the map. `build.ts` writes what it grows,
 * `evaluate.ts` scores it (hiding NPCs for the NPC key), so both always run the same code.
 *
 * 1. Starts.
 *    - Official, at head 0: CipSoft's floor-7 masks; map.dat labels and NPCs.
 *    - TibiaWiki, `wikiHead` behind (weaker evidence only claims tiles clearly nearer to it):
 *      - Each non-event subarea's unique pins (and popular-name hint pins); a pin on floor 7 inside
 *        another subarea's mask marks an entrance and places a start on floor 8 directly below it.
 *      - Pockets off the surface whose spawns match a maskless subarea's creature list
 *        (`fingerprint`), scoped to the subarea's own known location (`subareaBoxes`, falling back
 *        to its Cyclopedia area when unplaced) and restricted underground (`z > 7`) unless the
 *        subarea has above-ground evidence.
 *      - Signature creatures (`signatures`): creatures named by only one subarea's list place starts
 *        at their Crystal Server spawns and boss positions (`wikiHead` inside the subarea's boxes,
 *        `wikiHead * 2` outside); creatures unique among maskless lists also place underground
 *        starts inside the subarea's boxes.
 *    - Last resort, for subareas nothing else starts: shared entrance pins (floor below).
 * 2. Growth: exact multi-tier Dijkstra over walkable tiles, minimap floor changes, Crystal Server's
 *    teleports and stairs/ladders the minimap leaves unlinked. Rock and closed doors cost
 *    `wallCost` a tile, capped at `maxWallSteps` consecutive walls (preventing cross-ocean steals).
 *    Masked subareas standing over a maskless one pay `siblingFloorCost` only when stepping DOWN.
 * 3. Ways in (`waysIn`): Crystal's other links (scripts, NPC travel, tool-opened holes, marked
 *    climbs, and closed Crystal doors) join wherever they lead from genuinely walked ground into a
 *    genuinely cut-off off-surface pocket, repeated up to `waysIn` rounds.
 * 4. Post-growth classification:
 *    - Pocket majority vote underground (`z > 7`) and mask-safe majority vote above ground (`z < 7`).
 *    - Unlabelled pockets (beyond `maxWallSteps`) filled vertically from adjacent floors / floor-7
 *      mask, falling back to the nearest labelled tile on the same floor.
 *    - Pocket-level creature matching (`creatureMatcher`) for cut-off pockets and mismatched caves.
 *    - Underground stair-connected cave-complex classification (`classifyComplexes`): inside-cave
 *      wiki evidence beats surface spill, complex-level creature likelihood reassigns whole caves,
 *      and unplaced underground siblings (`Dawnport Underground Dungeons`) claim their surface
 *      host's underground caves.
 * 5. Rescue: subareas whose starts all lost every tile regrow at official strength, keeping only the
 *    pockets their starts stand in.
 */
import mapdata from '@tibiagram/data/tibia-client/mapdata'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Kind } from '@tibiagram/crystal-server'
import {
  SURFACE,
  classifyComplexes,
  fillUnlabelled,
  isEventSubarea,
  mayBeAboveGround,
  subareaBoxes,
  voteAboveGround,
} from '../src/complexes'
import { FINGERPRINT, areaBoxes, fingerprint, signatures } from '../src/fingerprint'
import {
  CHANGE,
  DEFAULTS,
  WALL,
  addBorderCut,
  grow,
  indexOf,
  pockets,
  pocketsAt,
  rescue,
  snap,
  syncFloorChanges,
  votePockets,
  walkableReach,
  type GrowOptions,
  type Start,
  type World,
} from '../src/grow'
import type { TransitionLayer } from '../src/entrances'
import { floorCosts, overMaskless } from '../src/siblings'
import type { Basis, SeedsFile } from '../src/types'
import { doorJumps, exitTeleports, jumps } from './links'
import { bossPlaces, loadSpawns } from './spawns'
import { loadWorld } from './world'

export { SURFACE }

/** The numbers `bun run evaluate` settled on (README.md); `--set name=value` tries others. */
export const RECIPE = {
  /** Changing floor via open stairs/ladders/map teleports, against a step of 2 (3 diagonally). */
  floorCost: 40,
  /** Traversing a `waysIn` link (closed door, quest script, NPC travel, tool hole, `exani hur` levitate). */
  spareCost: 160,
  /** A step into rock or a closed door: a start a few tiles of wall away beats a long walk round. */
  wallCost: 250,
  /** Maximum consecutive wall tiles a walk may cross (0 = unlimited). */
  maxWallSteps: 4,
  /** What a masked subarea over a maskless one pays to step DOWN. */
  siblingFloorCost: 200,
  /** How far behind official starts TibiaWiki's evidence starts. */
  wikiHead: 150,
  /** Around each area's masks and label, where its maskless subareas' creature pockets may be. */
  areaMargin: 64,
  /** Around a subarea's own wiki pins / official points, where its creature pockets may be. */
  pinMargin: 128,
  /** 1: who lives in a cave decides it when its owner's creatures don't fit (`creatureMatcher`). */
  creatures: 1,
  /** Rounds of ways in (scripts, travel, tools, marked climbs, closed doors) into cut-off pockets. */
  waysIn: 3,
  /** 1: include closed Crystal doors in `waysIn` (opens sealed caves like Fibula z9). */
  doors: 1,
  /** 1: include maskless wiki pins/entrances in `overMaskless` (directional down-only floor cost). */
  overWiki: 0,
  /** 1: keep unique floor-7 entrance pins as floor-8 starts for maskless subareas. */
  entrances: 1,
  /** 1: also compute maskless-only signature creatures inside each subarea's own search boxes. */
  masklessSigs: 0,
  /** 1: run stair-connected underground cave-complex classification (`classifyComplexes`). */
  complexes: 1,
  /** Log-likelihood margin for complex-level creature reassignment (×10, so 15 = 1.5). */
  complexMargin10: 15,
}
export type Recipe = typeof RECIPE

/** Crystal Server's link kinds the growth walks. Scripts and NPC travel scored worse. */
const LINKS: Kind[] = ['teleport', 'floor', 'ladder']
const SPARE: Kind[] = ['floor', 'ladder', 'tool', 'script', 'travel', 'levitate']

export type Sub = { id: number; name: string; area: number; label: [number, number, number] | null; origin: [number, number, number] | null; runs: [number, number, number][] }
export type Npc = { name: string; at: [number, number, number] | null; subarea: number }
type Wiki = Record<
  string,
  { title: string; pins: [number, number, number][]; creatures: string[]; under?: string; hint?: { pages?: string[]; pins: [number, number, number][] } }
>

const DATA_WIKI = join(import.meta.dir, '..', '..', '..', 'data', 'tibia-wiki', 'subarea-pins.json')
export const DATA_SEEDS = join(import.meta.dir, '..', 'data', 'seeds.json')

function loadSeedsFile(): SeedsFile {
  if (!existsSync(DATA_SEEDS)) return { bridges: [], subareas: {} }
  const raw = JSON.parse(readFileSync(DATA_SEEDS, 'utf8')) as Partial<SeedsFile>
  return { bridges: raw.bridges ?? [], subareas: raw.subareas ?? {} }
}

function bridgeJumps(world: World, bridges: SeedsFile['bridges']): Map<number, number[]> {
  const out = new Map<number, number[]>()
  const add = (a: number, b: number) => {
    const arr = out.get(a) ?? out.set(a, []).get(a)!
    if (!arr.includes(b)) arr.push(b)
  }
  for (const b of bridges) {
    const fi = snap(world, b.from[0], b.from[1], b.from[2], 3)
    const ti = snap(world, b.to[0], b.to[1], b.to[2], 3)
    if (fi >= 0 && ti >= 0 && fi !== ti) {
      add(fi, ti)
      add(ti, fi)
    }
  }
  return out
}

/** Venore boat (Captain Fearless) tile index used as the Mainland BFS root. */
export function venoreBoatTile(inp: Inputs): number {
  const fearless = inp.npcs.find((n) => n.name === 'Captain Fearless')
  if (fearless?.at) {
    const i = snap(inp.world, fearless.at[0], fearless.at[1], fearless.at[2], 3)
    if (i >= 0) return i
  }
  return snap(inp.world, 32955, 32022, 6, 4)
}

/** All real player transition layers (Crystal links by kind, closed doors, and Mainland bridges). */
export function allTransitions(inp: Inputs): TransitionLayer[] {
  const kinds: Exclude<TransitionLayer['kind'], 'door'>[] = ['ladder', 'tool', 'floor', 'teleport', 'script', 'travel', 'levitate']
  const layers: TransitionLayer[] = kinds.map((kind) => ({ kind, map: jumps(inp.world, [kind]) }))
  layers.push({ kind: 'door', map: doorJumps(inp.world) })
  if (inp.bridges.size) layers.push({ kind: 'travel', map: inp.bridges })
  return layers
}

function mergeJumps(a: Map<number, number[]>, b: Map<number, number[]>): Map<number, number[]> {
  const out = new Map<number, number[]>()
  for (const [k, v] of a) out.set(k, [...v])
  for (const [k, v] of b) {
    const cur = out.get(k)
    if (!cur) out.set(k, [...v])
    else for (const t of v) if (!cur.includes(t)) cur.push(t)
  }
  return out
}

/** Everything the recipe reads, loaded once. */
export type Inputs = Awaited<ReturnType<typeof loadInputs>>

export async function loadInputs() {
  const subs = mapdata.subarea as Sub[]
  const npcs = (mapdata.npc as unknown as Npc[]).filter((n) => n.at && n.subarea)
  const world = loadWorld()
  const plane = world.w * world.h
  // Floor-7 masks, largest first so the smallest wins an overlap (a city inside its surroundings).
  const mask = new Uint16Array(plane)
  for (const s of subs.filter((s) => s.origin).sort((a, b) => size(b) - size(a))) {
    const [ox, oy] = s.origin!
    for (const [row, col, len] of s.runs) {
      for (let k = 0; k < len; k++) {
        const i = indexOf(world, ox + col + k, oy + row, SURFACE)
        if (i >= 0) mask[i - SURFACE * plane] = s.id
      }
    }
  }
  if (!existsSync(DATA_WIKI)) throw new Error('no wiki pins: run `bun run subarea-pins` in scrapers/tibia-wiki')
  const wiki = JSON.parse(readFileSync(DATA_WIKI, 'utf8')) as Wiki
  const seeds = loadSeedsFile()
  const bridges = bridgeJumps(world, seeds.bridges)
  const spawns = await loadSpawns()
  const worldPockets = pockets(world)
  const pocketFloor = new Uint8Array(worldPockets.count + 1)
  for (let i = 0; i < worldPockets.id.length; i++) {
    const p = worldPockets.id[i]!
    if (p && !pocketFloor[p]) pocketFloor[p] = (i / plane) | 0
  }
  const spareNoDoors = mergeJumps(jumps(world, SPARE), bridges)
  return {
    subs,
    npcs,
    world,
    plane,
    mask,
    wiki,
    seeds,
    bridges,
    spawns,
    pockets: worldPockets,
    pocketFloor,
    links: jumps(world, LINKS, { unmarked: true }),
    /** Physical stairs/ladders the minimap misses (for cave-complex merging, never teleports, scripts or doors). */
    climbs: jumps(world, ['floor', 'ladder'], { unmarked: true }),
    /** Every other way Crystal Server knows (`waysIn`), plus Mainland transport bridges. */
    spareNoDoors,
    spare: mergeJumps(spareNoDoors, doorJumps(world)),
    /** Underground-to-surface exit teleports (`[fromTile, toX, toY, toZ]`) for resolving diving/portal entrances. */
    exits: exitTeleports(world),
  }
}

function size(s: Sub) {
  return s.runs.reduce((n, r) => n + r[2], 0)
}

/** Pins shared by two or more subareas (e.g. a shared dungeon/portal entrance). */
function sharedPinsOf(wiki: Wiki): Set<string> {
  const counts = new Map<string, Set<number>>()
  for (const [id, w] of Object.entries(wiki)) {
    const sub = Number(id)
    for (const pt of [...w.pins, ...(w.hint?.pins ?? [])]) {
      const k = pt.join(',')
      ;(counts.get(k) ?? counts.set(k, new Set()).get(k)!).add(sub)
    }
  }
  const shared = new Set<string>()
  for (const [k, subs] of counts) if (subs.size > 1) shared.add(k)
  return shared
}

/** Per-subarea own pins (including shared pins inside the subarea's area) and area fallback boxes. */
function buildBoxes(inp: Inputs, npcs: Npc[], r: Recipe) {
  const shared = sharedPinsOf(inp.wiki)
  const areaOf = new Map(inp.subs.map((s) => [s.id, s.area]))
  const areaPoints: { area: number; x: number; y: number }[] = []
  for (const [id, w] of Object.entries(inp.wiki)) {
    const area = areaOf.get(Number(id))
    // Only non-hint, non-shared pins expand the Cyclopedia area's fallback boxes (prevents cross-
    // continent popular-name pins like Darama's Haunted Tomb from widening Venore's area box).
    if (area) {
      for (const [x, y, z] of w.pins) {
        if (!shared.has(`${x},${y},${z}`)) areaPoints.push({ area, x, y })
      }
    }
  }
  const fallback = areaBoxes(inp.subs, mapdata.area as { id: number; label: number[] | null }[], r.areaMargin, areaPoints, r.pinMargin)
  const inArea = (area: number, x: number, y: number) =>
    (fallback.get(area) ?? []).some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
  const ownPins = new Map<number, [number, number, number][]>()
  // Subareas that actually have at least one placed strict signature spawn (unique across all wiki
  // lists AND present in Crystal spawns/bosses): their spawns locate them directly, so a shared
  // portal pin (like Azzilon's Edron teleport) must not lock their search box. Subareas whose
  // unique boss is absent from static spawns (like Lower Glooth Factory West's Tremor Worm raid
  // boss) keep their shared page pin to stay anchored in their dungeon.
  const creatureOwners = new Map<string, number>()
  for (const [id, w] of Object.entries(inp.wiki)) {
    const sub = Number(id)
    for (const c of w.creatures) {
      const k = c.toLowerCase()
      creatureOwners.set(k, creatureOwners.has(k) && creatureOwners.get(k) !== sub ? 0 : sub)
    }
  }
  const presentNames = new Set<string>()
  for (const p of inp.spawns) presentNames.add(p.name.toLowerCase())
  for (const p of bossPlaces()) presentNames.add(p.name.toLowerCase())
  const hasPlacedSig = new Set<number>()
  for (const [c, sub] of creatureOwners) if (sub && presentNames.has(c)) hasPlacedSig.add(sub)
  for (const [id, w] of Object.entries(inp.wiki)) {
    const sub = Number(id)
    const area = areaOf.get(sub) ?? 0
    const allPts = [...w.pins, ...(w.hint?.pins ?? [])]
    const uniquePts = allPts.filter((p) => !shared.has(p.join(',')))
    const pts = uniquePts.length
      ? uniquePts
      : hasPlacedSig.has(sub)
        ? []
        : allPts.filter((p) => inArea(area, p[0], p[1]))
    if (pts.length) ownPins.set(sub, pts)
  }
  return {
    shared,
    ownPins,
    boxes: subareaBoxes(inp.subs, npcs, ownPins, fallback, r.areaMargin, r.pinMargin),
  }
}

export type Plan = {
  starts: Start[]
  /** Explicit entrance border cuts (`from <-> to`) from `data/seeds.json`. */
  cuts: Map<number, Set<number>>
  /** What each started subarea's shape rests on: its mask, official points, or TibiaWiki only. */
  basis: Map<number, Basis>
  counts: { pockets: number; signatures: number; entrances: number; seeded: number }
}

/** Every start, from the NPCs given (`evaluate` hides some). */
export function plan(inp: Inputs, npcs: Npc[] = inp.npcs, r: Recipe = RECIPE, o: { useSeeds?: boolean } = {}): Plan {
  const { subs, world, plane, mask, wiki, spawns } = inp
  const useSeeds = o.useSeeds ?? true
  const starts: Start[] = []
  const cuts = new Map<number, Set<number>>()
  const basis = new Map<number, Basis>()
  const add = (sub: number, i: number, head: number, b: Basis) => {
    if (i < 0) return
    starts.push(head ? { sub, i, head } : { sub, i })
    if (!basis.has(sub)) basis.set(sub, b)
  }
  for (let i = 0; i < plane; i++) if (mask[i] && world.tiles[SURFACE * plane + i] !== WALL) add(mask[i]!, SURFACE * plane + i, 0, 'mask')
  for (const s of subs) if (s.origin) basis.set(s.id, 'mask')
  for (const s of subs) if (s.label) add(s.id, snap(world, ...s.label, 12), 0, 'official')
  for (const n of npcs) add(n.subarea, snap(world, ...n.at!, 2), 0, 'official')

  // Static entrance & anchor seeds from `packages/subareas/data/seeds.json`.
  let seeded = 0
  if (useSeeds) {
    for (const [idStr, entry] of Object.entries(inp.seeds.subareas)) {
      const sub = Number(idStr)
      if (!sub) continue
      const verified = entry.source === 'verified'
      const b: Basis = verified ? 'official' : 'wiki'
      const head = verified ? 0 : r.wikiHead
      for (const ent of entry.entrances ?? []) {
        const fi = snap(world, ent.from[0], ent.from[1], ent.from[2], 2)
        const ti = snap(world, ent.to[0], ent.to[1], ent.to[2], 2)
        if (ti < 0) continue
        // Border-cut entrance seeds stay confined inside the entrance, so they can start at head 0
        // when verified (or wikiHead otherwise) while blocking growth across `from <-> to`.
        add(sub, ti, head, b)
        if (fi >= 0 && fi !== ti) addBorderCut(world, cuts, fi, ti, DEFAULTS.linkReach)
        seeded++
      }
      for (const a of entry.anchors ?? []) {
        const ti = snap(world, a[0], a[1], a[2], 2)
        if (ti >= 0) {
          add(sub, ti, head, b)
          seeded++
        }
      }
    }
  }

  const subById = new Map(subs.map((s) => [s.id, s]))
  const maskless = new Set(subs.filter((s) => !s.origin && !isEventSubarea(s.name)).map((s) => s.id))
  const npcsBySub = new Map<number, Npc[]>()
  for (const n of npcs) (npcsBySub.get(n.subarea) ?? npcsBySub.set(n.subarea, []).get(n.subarea)!).push(n)
  const { shared, ownPins, boxes } = buildBoxes(inp, npcs, r)

  const fallbackEntrances: Start[] = []
  let keptEntrances = 0
  // Follow real player links off floor 7 from a surface entrance pin (never blindly snap to z+1
  // through solid rock): minimap facing CHANGE tiles, Crystal links/scripts/tools, or a one-way
  // underground exit teleport landing right beside the surface entrance (e.g. Frozen Trench dive).
  const followEntrance = (x: number, y: number, z: number, undergroundOnly: boolean): number[] => {
    const dests = new Set<number>()
    const okFloor = (nz: number) => (undergroundOnly ? nz > SURFACE : nz !== SURFACE)
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const fi = indexOf(world, x + dx, y + dy, z)
        if (fi < 0 || world.tiles[fi] === WALL) continue
        if (world.tiles[fi] === CHANGE) {
          for (const nz of [z + 1, z - 1]) {
            if (nz < 0 || nz >= world.floors || !okFloor(nz)) continue
            for (let oy = -2; oy <= 2; oy++) {
              for (let ox = -2; ox <= 2; ox++) {
                const ti = indexOf(world, x + dx + ox, y + dy + oy, nz)
                if (ti >= 0 && world.tiles[ti] === CHANGE) dests.add(ti)
              }
            }
          }
        }
        for (const src of [inp.links, inp.spareNoDoors]) {
          for (const to of src.get(fi) ?? []) {
            if (okFloor((to / plane) | 0)) dests.add(to)
          }
        }
      }
    }
    if (!dests.size) {
      for (const [fromTile, tx, ty, tz] of inp.exits) {
        if (tz <= SURFACE && Math.abs(tx - x) <= 6 && Math.abs(ty - y) <= 6) dests.add(fromTile)
      }
    }
    return [...dests]
  }
  const allowAbove = new Set<number>()
  for (const s of subs) {
    if (!maskless.has(s.id)) continue
    if (mayBeAboveGround(s.name, s.label, npcsBySub.get(s.id) ?? [], ownPins.get(s.id) ?? [])) allowAbove.add(s.id)
  }
  for (const [id, { pins, hint }] of Object.entries(wiki)) {
    const sub = Number(id)
    const s = subById.get(sub)
    if (!s || isEventSubarea(s.name)) continue
    for (const [x, y, z] of [...pins, ...(hint?.pins ?? [])]) {
      const isShared = shared.has(`${x},${y},${z}`)
      const i = snap(world, x, y, z, 4)
      if (i < 0) continue
      const on = z === SURFACE ? mask[i - SURFACE * plane]! : 0
      if (on && on !== sub) {
        for (const dest of followEntrance(x, y, z, maskless.has(sub) && !allowAbove.has(sub))) {
          if (r.entrances && !isShared && maskless.has(sub)) {
            add(sub, dest, r.wikiHead, 'wiki')
            keptEntrances++
          } else {
            fallbackEntrances.push({ sub, i: dest, head: r.wikiHead })
          }
        }
      } else if (isShared) {
        fallbackEntrances.push({ sub, i, head: r.wikiHead })
      } else {
        add(sub, i, r.wikiHead, 'wiki')
      }
    }
  }

  // Creature evidence, for maskless non-event subareas only, scoped to each subarea's own boxes
  // and restricted underground (`z > 7`) unless the subarea has above-ground evidence.
  const xy = (i: number): [number, number] => [world.x0 + ((i % plane) % world.w), world.y0 + Math.floor((i % plane) / world.w)]
  const pocketOf = inp.pockets.id
  const pocketFloor = inp.pocketFloor

  const allCands = subs
    .filter((s) => maskless.has(s.id) && wiki[s.id]?.creatures.length && boxes.has(s.id))
    .map((s) => ({ sub: s.id, creatures: wiki[s.id]!.creatures, boxes: boxes.get(s.id)! }))
  const aboveCands = allCands.filter((c) => allowAbove.has(c.sub))
  const lists = Object.values(wiki).map((w) => w.creatures).filter((l) => l.length)
  const placed = (ps: { name: string; x: number; y: number; z: number }[]) =>
    ps.map((p) => ({ name: p.name, i: snap(world, p.x, p.y, p.z, 2) })).filter((p) => p.i >= 0)
  const placedSpawns = placed(spawns)
  const matches = [
    ...fingerprint(allCands, lists, placedSpawns, pocketOf, xy, FINGERPRINT, (p) => pocketFloor[p]! > SURFACE),
    ...fingerprint(aboveCands, lists, placedSpawns, pocketOf, xy, FINGERPRINT, (p) => pocketFloor[p]! < SURFACE),
  ]
  // Guard against a maskless subarea whose creature list is a strict subset of a masked subarea's
  // list stealing caves directly beneath that masked subarea's floor-7 mask (e.g. Issavi Sewers'
  // 3-creature subset under Kilmaresh Mountains' 8-creature mask).
  const lowerCreatures = new Map<number, Set<string>>(
    Object.entries(wiki).map(([id, w]) => [Number(id), new Set(w.creatures.map((c) => c.toLowerCase()))]),
  )
  let keptPockets = 0
  for (const m of matches) {
    const host = mask[m.i % plane]!
    if (host && host !== m.sub) {
      const hostList = lowerCreatures.get(host)
      const candList = lowerCreatures.get(m.sub)
      if (hostList && candList && hostList.size > candList.size && [...candList].every((c) => hostList.has(c))) continue
    }
    add(m.sub, m.i, r.wikiHead, 'wiki')
    keptPockets++
  }

  const byList = new Map<number, string[]>()
  for (const [id, w] of Object.entries(wiki)) {
    const sub = Number(id)
    const s = subById.get(sub)
    if (s && !isEventSubarea(s.name) && w.creatures.length) byList.set(sub, w.creatures)
  }
  const inSubBoxes = (sub: number, i: number) => {
    const [x, y] = xy(i)
    return (boxes.get(sub) ?? []).some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
  }
  const placedAll = placed([...spawns, ...bossPlaces()])
  const seenSig = new Set<string>()
  let sigCount = 0
  // 1. Strict signatures (unique across ALL subarea lists): inside own boxes at `wikiHead`,
  //    outside at `wikiHead * 2` when the subarea already has its own known location (e.g. Irgix
  //    the Flimsy on Netherworld's list waiting in Brain Grounds), else `wikiHead` (so sibling
  //    sections without own pins like Secret Library Fire Section stay on equal footing).
  for (const m of signatures(byList, placedAll, maskless)) {
    seenSig.add(`${m.sub}:${m.i}`)
    const hasOwn = ownPins.has(m.sub) || !!subById.get(m.sub)?.label || (npcsBySub.get(m.sub)?.length ?? 0) > 0
    const pen = hasOwn && !inSubBoxes(m.sub, m.i) ? 2 : 1
    add(m.sub, m.i, r.wikiHead * pen, 'wiki')
    sigCount++
  }
  // 2. Maskless-only signatures (unique among maskless lists, not blocked by a surface city/island
  //    wiki page), placed strictly underground (`z > 7`) inside the subarea's own boxes.
  if (r.masklessSigs) {
    for (const m of signatures(byList, placedAll, maskless, maskless)) {
      const z = (m.i / plane) | 0
      if (z <= SURFACE || !inSubBoxes(m.sub, m.i)) continue
      const k = `${m.sub}:${m.i}`
      if (seenSig.has(k)) continue
      seenSig.add(k)
      add(m.sub, m.i, r.wikiHead, 'wiki')
      sigCount++
    }
  }

  const started = new Set(starts.map((s) => s.sub))
  const used = fallbackEntrances.filter((e) => !started.has(e.sub))
  for (const e of used) (add(e.sub, e.i, e.head!, 'wiki'), started.add(e.sub))

  // Last resort for unstarted maskless subareas whose wiki page explicitly states they lie under a
  // host place ("below the [[Stag Bastion]]"): follow ONLY real descending player links from that
  // host's floor-7 mask, and only when they all lead into a single underground pocket that holds no
  // official start of the host (never bypassing floor links or guessing among multiple basements).
  const hostByPage = new Map<string, number>()
  const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  for (const s of subs) if (s.origin) hostByPage.set(normKey(s.name), s.id)
  for (const [id, w] of Object.entries(wiki)) {
    const sid = Number(id)
    if (!subById.get(sid)?.origin) continue
    for (const t of [w.title, ...(w.hint?.pages ?? [])].filter(Boolean)) {
      const k = normKey(t)
      if (!hostByPage.has(k)) hostByPage.set(k, sid)
    }
  }
  const officialInPocket = new Map<number, Set<number>>()
  for (const st of starts) {
    if (st.head) continue
    for (const p of pocketsAt(world, pocketOf, st.i)) {
      ;(officialInPocket.get(p) ?? officialInPocket.set(p, new Set()).get(p)!).add(st.sub)
    }
  }
  for (const [id, w] of Object.entries(wiki)) {
    const sub = Number(id)
    if (!w.under || started.has(sub) || !maskless.has(sub)) continue
    const hostId = hostByPage.get(normKey(w.under))
    if (!hostId) continue
    const destTiles = new Set<number>()
    const destPockets = new Set<number>()
    for (let off = 0; off < plane; off++) {
      if (mask[off] !== hostId) continue
      const fi = SURFACE * plane + off
      if (world.tiles[fi] === WALL) continue
      const x = world.x0 + (off % world.w)
      const y = world.y0 + ((off / world.w) | 0)
      if (world.tiles[fi] === CHANGE) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const ti = indexOf(world, x + dx, y + dy, SURFACE + 1)
            if (ti >= 0 && world.tiles[ti] === CHANGE) {
              destTiles.add(ti)
              for (const p of pocketsAt(world, pocketOf, ti)) destPockets.add(p)
            }
          }
        }
      }
      for (const src of [inp.links, inp.spareNoDoors]) {
        for (const to of src.get(fi) ?? []) {
          if (((to / plane) | 0) > SURFACE) {
            destTiles.add(to)
            for (const p of pocketsAt(world, pocketOf, to)) destPockets.add(p)
          }
        }
      }
    }
    if (destPockets.size === 1) {
      const p = [...destPockets][0]!
      if (!officialInPocket.get(p)?.has(hostId)) {
        for (const ti of destTiles) add(sub, ti, r.wikiHead, 'wiki')
        started.add(sub)
        keptEntrances++
      }
    }
  }

  return { starts, cuts, basis, counts: { pockets: keptPockets, signatures: sigCount, entrances: keptEntrances + used.length, seeded } }
}

/** Grows the plan's starts: every tile's subarea (0 none), the subareas rescued, and where only rock led. */
export function growAll(
  inp: Inputs,
  starts: Start[],
  npcs: Npc[] = inp.npcs,
  r: Recipe = RECIPE,
  cuts?: Map<number, Set<number>>,
) {
  const { subs, world, plane, mask, links, wiki, spawns } = inp
  const maskAt = (x: number, y: number) => {
    const i = indexOf(world, x, y, SURFACE)
    return i >= 0 ? mask[i - SURFACE * plane]! : 0
  }
  const masklessWikiPoints: [number, number, number][] = []
  if (r.overWiki) {
    const shared = sharedPinsOf(wiki)
    for (const s of subs) {
      if (s.origin || isEventSubarea(s.name)) continue
      const w = wiki[s.id]
      if (!w) continue
      for (const pt of [...w.pins, ...(w.hint?.pins ?? [])]) {
        if (!shared.has(pt.join(','))) masklessWikiPoints.push(pt)
      }
    }
  }
  const over = overMaskless(subs, npcs, maskAt, masklessWikiPoints, 16)
  const activeCuts = cuts?.size ? cuts : undefined
  const o: GrowOptions = {
    ...DEFAULTS,
    floorCost: r.floorCost,
    spareCost: r.spareCost,
    wallCost: r.wallCost,
    maxWallSteps: r.maxWallSteps,
    jumps: links,
    spareJumps: new Map(),
    cuts: activeCuts,
    downFloorCostOf: floorCosts(over, r.floorCost, r.siblingFloorCost),
  }
  const { boxes } = buildBoxes(inp, npcs, r)
  const cut = r.creatures ? creatureMatcher(inp, r, boxes, npcs) : null
  const creaturesBySub = new Map<number, string[]>(Object.entries(wiki).map(([id, w]) => [Number(id), w.creatures]))
  const placedSpawns = spawns.map((p) => ({ name: p.name, i: snap(world, p.x, p.y, p.z, 2) })).filter((p) => p.i >= 0)

  let lastRock: Uint8Array = new Uint8Array(0)
  const finish = (l: Uint16Array, st: Start[], rock: Uint8Array) => {
    lastRock = rock
    voteAboveGround(world, l, st, mask, inp.pockets)
    votePockets(world, l, st, SURFACE + 1, world.floors - 1, inp.pockets)
    if (cut) cut(l, rock)
    if (r.maxWallSteps) fillUnlabelled(world, l, mask, inp.pockets)
    if (r.complexes) {
      classifyComplexes(l, {
        world,
        mask,
        subs,
        starts: st,
        spawns: placedSpawns,
        creaturesBySub,
        boxesBySub: boxes,
        jumps: inp.climbs,
        cuts: activeCuts,
        pockets: inp.pockets,
        creatureMargin: r.complexMargin10 / 10,
      })
    }
    syncFloorChanges(world, l, 0, SURFACE - 1)
    syncFloorChanges(world, l, SURFACE + 1, world.floors - 1)
  }
  // Resolve `waysIn` using exact walkable BFS (takes ~40 ms per round) before running Dijkstra once.
  // Added links go into `o.spareJumps` so they pay `spareCost` rather than outracing open stairs.
  const rockOf = (primary: Map<number, number[]> | undefined, sec: Map<number, number[]> | undefined) => {
    const walked = walkableReach(world, starts, primary, o.linkReach, sec, activeCuts)
    const rk = new Uint8Array(world.tiles.length)
    for (let i = 0; i < world.tiles.length; i++) if (world.tiles[i] !== WALL && !walked[i]) rk[i] = 1
    return rk
  }
  const spare = r.doors ? inp.spare : inp.spareNoDoors
  for (let round = 0; round < r.waysIn; round++) {
    const extra = waysIn(world, rockOf(o.jumps, o.spareJumps), spare, inp.pockets)
    const nextSpare = new Map(o.spareJumps)
    let added = 0
    for (const [from, to] of extra) {
      const hadPrimary = o.jumps?.get(from) ?? []
      const hadSpare = nextSpare.get(from) ?? []
      const fresh = to.filter((t) => !hadPrimary.includes(t) && !hadSpare.includes(t))
      if (fresh.length) (nextSpare.set(from, [...hadSpare, ...fresh]), (added += fresh.length))
    }
    if (!added) break
    o.spareJumps = nextSpare
  }
  const g = grow(world, starts, o)
  finish(g.label, starts, g.rock)
  const { label, rescued } = rescue(world, starts, o, g.label, finish, inp.pockets)
  /** Tiles the final growth reached only through rock. */
  return { label, rescued, rock: lastRock }
}

export type { World }

/**
 * Who lives in a cave decides it when the growth's owner doesn't fit. A pocket off the surface goes
 * to the subarea whose TibiaWiki creatures make up most of its spawns (`fingerprint`, inside the
 * subarea's own boxes) when its owner's own list doesn't (weighted share below `minShare`):
 * - a pocket walking never reached (or unlabelled): to any such subarea (respecting floor scope);
 * - a walked underground pocket: only to a maskless one, and not when the pocket lies mostly under
 *   its owner's floor-7 mask (unless the owner is a masked subarea sharing a wiki page with it).
 */
function creatureMatcher(inp: Inputs, r: Recipe, boxes: Map<number, [number, number, number, number][]>, npcs: Npc[]) {
  const { subs, world, plane, wiki, spawns, mask } = inp
  const { id: pocketOf, count } = inp.pockets
  const floorOf = inp.pocketFloor
  const npcsBySub = new Map<number, Npc[]>()
  for (const n of npcs) (npcsBySub.get(n.subarea) ?? npcsBySub.set(n.subarea, []).get(n.subarea)!).push(n)
  const shared = sharedPinsOf(wiki)
  const allowAbove = new Set<number>()
  for (const s of subs) {
    if (s.origin) {
      allowAbove.add(s.id)
      continue
    }
    const w = wiki[s.id]
    const own = [...(w?.pins ?? []), ...(w?.hint?.pins ?? [])].filter((p) => !shared.has(p.join(',')))
    if (mayBeAboveGround(s.name, s.label, npcsBySub.get(s.id) ?? [], own)) allowAbove.add(s.id)
  }

  const all = subs
    .filter((s) => !isEventSubarea(s.name) && wiki[s.id]?.creatures.length && boxes.has(s.id))
    .map((s) => ({ sub: s.id, creatures: wiki[s.id]!.creatures, boxes: boxes.get(s.id)!, masked: !!s.origin }))
  const maskless = all.filter((c) => !c.masked)
  const allAbove = all.filter((c) => allowAbove.has(c.sub))
  const masklessAbove = maskless.filter((c) => allowAbove.has(c.sub))
  const lists = Object.values(wiki).map((w) => w.creatures).filter((l) => l.length)
  const placed = spawns.map((p) => ({ name: p.name, i: snap(world, p.x, p.y, p.z, 2) })).filter((p) => p.i >= 0)
  const xy = (i: number): [number, number] => [world.x0 + ((i % plane) % world.w), world.y0 + Math.floor((i % plane) / world.w)]

  const df = new Map<string, number>()
  for (const l of lists) for (const c of new Set(l.map((c) => c.toLowerCase()))) df.set(c, (df.get(c) ?? 0) + 1)
  const idf = (c: string) => Math.log((lists.length + 1) / ((df.get(c) ?? 0) + 1))
  const inPocket = new Map<number, string[]>()
  for (const p of placed) if (pocketOf[p.i]) (inPocket.get(pocketOf[p.i]!) ?? inPocket.set(pocketOf[p.i]!, []).get(pocketOf[p.i]!)!).push(p.name.toLowerCase())
  const shareOf = (sub: number, pocket: number) => {
    const listed = new Set((wiki[sub]?.creatures ?? []).map((c) => c.toLowerCase()))
    let on = 0
    let sum = 0
    for (const c of inPocket.get(pocket) ?? []) (sum += idf(c)), listed.has(c) && (on += idf(c))
    return sum ? on / sum : 0
  }

  const size = new Uint32Array(count + 1)
  const under = new Map<number, Map<number, number>>()
  for (let i = 0; i < pocketOf.length; i++) {
    const p = pocketOf[i]!
    if (!p || floorOf[p] === SURFACE) continue
    size[p]!++
    const m = mask[i % plane]!
    if (m) (under.get(p) ?? under.set(p, new Map()).get(p)!).set(m, (under.get(p)!.get(m) ?? 0) + 1)
  }
  const any = { ...FINGERPRINT, maxPockets: Infinity }
  return (label: Uint16Array, rock: Uint8Array) => {
    const cut = new Uint32Array(count + 1)
    for (let i = 0; i < pocketOf.length; i++) if (pocketOf[i] && (rock[i] || !label[i])) cut[pocketOf[i]!]!++
    const isCut = (p: number) => cut[p]! * 2 > size[p]!
    const matches = [
      ...fingerprint(all, lists, placed, pocketOf, xy, any, (p) => floorOf[p]! > SURFACE && isCut(p)),
      ...fingerprint(allAbove, lists, placed, pocketOf, xy, any, (p) => floorOf[p]! < SURFACE && isCut(p)),
      ...fingerprint(maskless, lists, placed, pocketOf, xy, any, (p) => floorOf[p]! > SURFACE && !isCut(p)),
      ...fingerprint(masklessAbove, lists, placed, pocketOf, xy, any, (p) => floorOf[p]! < SURFACE && !isCut(p)),
    ]
    const owner = new Map<number, Map<number, number>>()
    for (let i = 0; i < pocketOf.length; i++) {
      const p = pocketOf[i]!
      if (!p || !label[i]) continue
      const m = owner.get(p) ?? owner.set(p, new Map()).get(p)!
      m.set(label[i]!, (m.get(label[i]!) ?? 0) + 1)
    }
    const to = new Map<number, number>()
    for (const m of matches) {
      const held = [...(owner.get(m.pocket) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
      if (held === m.sub) continue
      if (held && shareOf(held, m.pocket) >= FINGERPRINT.minShare) continue
      if (!isCut(m.pocket) && held && (under.get(m.pocket)?.get(held) ?? 0) * 2 > size[m.pocket]!) continue
      to.set(m.pocket, m.sub)
    }
    let n = 0
    for (let i = 0; i < pocketOf.length; i++) {
      const sub = to.get(pocketOf[i]!)
      if (sub && label[i] !== sub) (label[i] = sub), n++
    }
    return n
  }
}

/**
 * Links from a tile some walk reached into a pocket off the surface that walking never reached
 * (most of it only through rock).
 */
export function waysIn(world: World, rock: Uint8Array, spare: Map<number, number[]>, cached?: { id: Int32Array; count: number }): Map<number, number[]> {
  const plane = world.w * world.h
  const { id, count } = cached ?? pockets(world)
  const all = new Uint32Array(count + 1)
  const cut = new Uint32Array(count + 1)
  for (let i = 0; i < id.length; i++) {
    const p = id[i]!
    if (!p || ((i / plane) | 0) === SURFACE) continue
    all[p]!++
    if (rock[i]) cut[p]!++
  }
  const out = new Map<number, number[]>()
  for (const [from, to] of spare) {
    if (rock[from]) continue
    // A hole or ladder often lands on the floor change below (no pocket): the pockets around it.
    const into = to.filter((t) => pocketsAt(world, id, t).some((p) => cut[p]! * 2 > all[p]!))
    if (into.length) out.set(from, into)
  }
  return out
}
