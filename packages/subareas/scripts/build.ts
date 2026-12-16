/**
 * Every Cyclopedia subarea on every floor, grown with the recipe (`recipe.ts`, scored by
 * `bun run evaluate`, see README.md). A mask with no walkable tile of its own keeps its mask.
 *
 * Writes `data/subareas/subareas.json` (`SubareasFile`): each subarea's walkable tiles per floor,
 * what its shape rests on (`basis`), and Crystal Server's spawns counted in the subarea they stand in
 * (the same spawn file and commit as `@tibiagram/data/crystal-server/spawns`). `LOST=1` lists the
 * subareas whose starts still kept nothing; `WHY=197,161` each start of those subareas and the
 * subarea that ended up with its tile. `ROCK=20` the 20 largest pockets no walk reaches, with the
 * Crystal Server links (of any kind, used or not) that start or end in them.
 *
 * Usage: `bun run build` (after `bun run fetch`).
 */
import mapdata from '@tibiagram/data/tibia-client/mapdata'
import spawnsFile from '@tibiagram/data/crystal-server/spawns'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { WALL, pockets, snap } from '../src/grow'
import linksFile from '@tibiagram/data/crystal-server/links'
import type { LinksFile } from '@tibiagram/crystal-server'
import { encodeRuns, shapeFloor, summarize } from '../src/shapes'
import { extractEntrances, mainlandDistances } from '../src/entrances'
import type { Basis, FloorShapesFile, SubareasFile } from '../src/types'
import { SURFACE, allTransitions, growAll, loadInputs, plan, venoreBoatTile } from './recipe'

const DIR = join(import.meta.dir, '..', '..', '..', 'data', 'subareas')
const OUT = join(DIR, 'subareas.json')
const FLOORS_DIR = join(DIR, 'floors')

const inp = await loadInputs()
const { subs, world, plane, mask, spawns: placements } = inp
const { starts, cuts, basis, counts } = plan(inp)
const { label, rescued, rock } = growAll(inp, starts, inp.npcs, undefined, cuts)
const transitions = allTransitions(inp)
const dist = mainlandDistances(world, venoreBoatTile(inp), transitions)
const { bySub: entrancesBySub, mainland } = extractEntrances(world, label, transitions, dist)
const xy = (i: number): [number, number] => [world.x0 + ((i % plane) % world.w), world.y0 + Math.floor((i % plane) / world.w)]

const floors = new Map<number, Map<number, number>>()
for (let i = 0; i < label.length; i++) {
  const sub = label[i]!
  if (!sub) continue
  const z = (i / plane) | 0
  const f = floors.get(sub) ?? new Map<number, number>()
  f.set(z, (f.get(z) ?? 0) + 1)
  floors.set(sub, f)
}
// A mask with no walkable tile of its own (sea or rock outlines, like Krailos) keeps its mask: its
// floor-7 tiles, walls included.
for (const s of subs) {
  if (!s.origin || floors.has(s.id)) continue
  let n = 0
  for (let i = 0; i < plane; i++) if (mask[i] === s.id) n++
  if (n) floors.set(s.id, new Map([[SURFACE, n]]))
}

// Shapes to draw, floor by floor (`src/shapes.ts`): `floors/<z>.json`, and each subarea's box and
// name spot per floor.
const shapes = new Map<number, Record<number, { tiles: number; box: [number, number, number, number]; label: [number, number] }>>()
mkdirSync(FLOORS_DIR, { recursive: true })
for (let z = 0; z < world.floors; z++) {
  const at = z * plane
  const grid = shapeFloor(label.subarray(at, at + plane), world.tiles.subarray(at, at + plane), world.w, world.h, undefined, z === SURFACE ? mask : undefined)
  const file: FloorShapesFile = { z, x0: world.x0, y0: world.y0, runs: encodeRuns(grid, world.w, world.h) }
  writeFileSync(join(FLOORS_DIR, `${z}.json`), JSON.stringify(file) + '\n')
  for (const [id, s] of summarize(grid, world.w, world.h)) {
    const byFloor = shapes.get(id) ?? {}
    byFloor[z] = {
      tiles: s.tiles,
      box: [s.box[0] + world.x0, s.box[1] + world.y0, s.box[2] + world.x0, s.box[3] + world.y0],
      label: [s.label[0] + world.x0, s.label[1] + world.y0],
    }
    shapes.set(id, byFloor)
  }
}

// Spawns, from the same Crystal Server commit as game-ids' spawns.json.
const spawns = new Map<number, Map<string, number>>()
const total = placements.length
let placed = 0
for (const p of placements) {
  const i = snap(world, p.x, p.y, p.z, 2)
  const sub = i >= 0 ? label[i]! : 0
  if (!sub) continue
  placed++
  const names = spawns.get(sub) ?? new Map<string, number>()
  names.set(p.name, (names.get(p.name) ?? 0) + 1)
  spawns.set(sub, names)
}

const out: SubareasFile = {
  source: {
    map: (mapdata.source as { map: string }).map,
    floors: 'tibiamaps/tibia-map-data + local client minimap; teleports, stairs and ladders from @tibiagram/crystal-server',
    wiki: 'tibia.fandom.com',
    spawns: spawnsFile.source as string,
  },
  subareas: Object.fromEntries(
    subs
      .filter((s) => floors.has(s.id))
      .map((s) => {
        const f = floors.get(s.id)!
        const byFloor = Object.fromEntries([...f].sort(([a], [b]) => a - b))
        const creatures = Object.fromEntries([...(spawns.get(s.id) ?? [])].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)))
        const entrances = entrancesBySub.get(s.id) ?? []
        return [
          s.id,
          {
            basis: basis.get(s.id)!,
            tiles: [...f.values()].reduce((a, b) => a + b, 0),
            mainland: mainland.has(s.id),
            floors: byFloor,
            shapes: shapes.get(s.id) ?? {},
            entrances,
            creatures,
          },
        ]
      }),
  ),
}
writeFileSync(OUT, JSON.stringify(out) + '\n')
// Subareas that had starts but ended with no tiles: their starts lost every tile to stronger ones.
const lost = new Map<number, number>()
for (const st of starts) if (!floors.has(st.sub)) lost.set(st.sub, (lost.get(st.sub) ?? 0) + 1)
if (process.env.LOST) console.log(`starts that kept nothing: ${[...lost].map(([id, n]) => `${subs.find((s) => s.id === id)!.name} (${n})`).join(', ')}`)
// `WHY=197,161`: each start of those subareas, and which subarea ended up owning its tile.
for (const id of (process.env.WHY ?? '').split(',').filter(Boolean).map(Number)) {
  const name = (n: number) => subs.find((s) => s.id === n)?.name ?? '-'
  const mine = starts.filter((s) => s.sub === id)
  const at = (i: number) => [...xy(i), (i / plane) | 0].join(',')
  console.log(`${id} ${name(id)}: ${mine.length} starts${mine.length ? '' : ' (none)'}`)
  for (const s of mine.slice(0, 12)) console.log(`  ${at(s.i)} head ${s.head} → ${label[s.i] ? name(label[s.i]!) : 'nobody'}`)
}
const totalEntrances = [...entrancesBySub.values()].reduce((n, arr) => n + arr.length, 0)
const count = (b: Basis) => Object.values(out.subareas).filter((s) => s.basis === b).length
console.log(
  `subareas.json: ${Object.keys(out.subareas).length} of ${subs.length} subareas (${count('mask')} mask, ${count('official')} official points, ${count('wiki')} wiki only; ` +
    `${mainland.size} Mainland, ${totalEntrances} entrances); ` +
    `${counts.pockets} pockets matched by creatures, ${counts.signatures} signature spawns, ${counts.entrances} entrance starts, ${counts.seeded} static seeds; ` +
    `${rescued.length} rescued; ${placed} of ${total} spawns placed`,
)

// Tiles off the surface reached only through rock: where a way in (lever, boat, script) is missing.
let cutTiles = 0
let offTiles = 0
for (let i = 0; i < label.length; i++) {
  const z = (i / plane) | 0
  if (z === SURFACE || world.tiles[i] === WALL) continue
  offTiles++
  if (rock[i]) cutTiles++
}
console.log(`off the surface, ${cutTiles} of ${offTiles} walkable tiles reached only through rock`)
if (process.env.ROCK) {
  const { id, count } = pockets(world)
  const size = new Uint32Array(count + 1)
  const cut = new Uint32Array(count + 1)
  const first = new Int32Array(count + 1).fill(-1)
  for (let i = 0; i < id.length; i++) {
    const p = id[i]!
    if (!p || ((i / plane) | 0) === SURFACE) continue
    size[p]!++
    if (rock[i]) cut[p]!++
    if (first[p] < 0) first[p] = i
  }
  const file = linksFile as unknown as LinksFile
  const linksIn = new Map<number, Map<string, number>>()
  const l = file.links
  for (let k = 0; k < l.length; k += 7) {
    for (const [x, y, z, end] of [[l[k]!, l[k + 1]!, l[k + 2]!, 'from'], [l[k + 3]!, l[k + 4]!, l[k + 5]!, 'to']] as const) {
      const i = snap(world, x, y, z, 1)
      const p = i >= 0 ? id[i]! : 0
      if (!p) continue
      const m = linksIn.get(p) ?? linksIn.set(p, new Map()).get(p)!
      const kk = `${file.kinds[l[k + 6]!]} ${end}`
      m.set(kk, (m.get(kk) ?? 0) + 1)
    }
  }
  const name = (n: number) => subs.find((s) => s.id === n)?.name ?? '-'
  const top = [...size.keys()].filter((p) => p && cut[p]! * 2 > size[p]!).sort((a, b) => size[b]! - size[a]!).slice(0, Number(process.env.ROCK))
  for (const p of top) {
    const i = first[p]!
    console.log(`  ${[...xy(i), (i / plane) | 0].join(',')}  ${size[p]} tiles → ${name(label[i]!)}; links: ${[...(linksIn.get(p) ?? [])].map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`)
  }
}
