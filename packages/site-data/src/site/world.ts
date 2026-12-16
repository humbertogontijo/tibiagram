/**
 * The map's files: `monsters.json`, `spawns.json`, `areas.json`, `spawn-chances.json`, the minimap's
 * markers (`markers.json`) and the
 * grown subareas floor by floor (`subareas-<z>.json`), and the
 * Market tool's items (`market.json`, see `market.ts`). They come from Crystal Server, the client's
 * map data, the grown subareas, the kill statistics, the wiki and TibiaMarket, never from auctions, so the build writes them as their own stage (see `lock.ts`):
 * changing one of them doesn't redo the auction pass.
 */
import { BOSS_GROUPS } from '../kept/bossGroups.ts'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import bestiaryWiki from '@tibiagram/data/tibia-wiki/bestiary'
import bosstiaryWiki from '@tibiagram/data/tibia-wiki/bosstiary'
import crystalSpawns from '@tibiagram/data/crystal-server/spawns'
import crystalBosses from '@tibiagram/data/crystal-server/bosses'
import wikiBosses from '@tibiagram/data/tibia-wiki/boss-positions'
import mapdata from '@tibiagram/data/tibia-client/mapdata'
import npcLooks from '@tibiagram/data/crystal-server/npcs'
import killStats from '@tibiagram/data/kill-stats/bosses'
import grownSubareas from '@tibiagram/data/subareas'
import type { FloorShapesFile, SubareasFile } from '@tibiagram/subareas'
import { REPO_ROOT } from './lock.ts'
import { decodeSubareaFloor, subareaAt, type SubareaFloor } from '@tibiagram/shared/subareaFloor'
import type {
  AreasFile,
  BossPin,
  MonsterStats,
  MonstersFile,
  MapMarkersFile,
  MapTile,
  SpawnChancesFile,
  SpawnPoint,
  SpawnsWire,
  SubareaFloorFile,
} from '@tibiagram/shared/siteData'
import { MINIMAP_BOUNDS, encodeSpawnPoints, minimapPath } from '@tibiagram/shared/siteData'
import { creatureKey } from '@tibiagram/tibia-bazaar/canon'
import { wikiPlaces } from './wikiText.ts'
import { bossPins, type CrystalPoint, type WikiPoint } from './bossPins.ts'
import { marketFile } from './market.ts'

/** `monsters.json`: each bestiary and bosstiary monster's stats, by catalog key. */
function monsterStatsFile(): MonstersFile {
  const out: MonstersFile = {}
  for (const c of [...bestiaryWiki, ...bosstiaryWiki]) {
    const { hp, exp, armor, speed, mitigation, res, loot } = c
    const stats: MonsterStats = { hp, exp, armor, speed, mitigation, res, loot: loot as MonsterStats['loot'] }
    for (const k of Object.keys(stats) as (keyof MonsterStats)[]) if (stats[k] == null) delete stats[k]
    if (Object.keys(stats).length) out[creatureKey(c.name)] = { ...out[creatureKey(c.name)], ...stats }
  }
  return out
}

/**
 * `spawns.json`: where each bestiary and bosstiary monster spawns (every placement on Crystal
 * Server's world map, with the grown subarea it stands in), by catalog key, for the map, with each
 * bosstiary boss's pins (`bossPins`). Lazy-loaded like `monsters.json`.
 */
function spawnsFile(): SpawnsWire {
  const known = new Set([...bestiaryWiki, ...bosstiaryWiki].map((c) => creatureKey(c.name)))
  const points: Record<string, SpawnPoint[]> = {}
  for (const [name, flat] of Object.entries(crystalSpawns.spawns as Record<string, number[]>)) {
    const key = creatureKey(name)
    if (!known.has(key)) continue
    const list = (points[key] ??= [])
    for (let i = 0; i < flat.length; i += 3) {
      const [x, y, z] = [flat[i]!, flat[i + 1]!, flat[i + 2]!]
      list.push([x, y, z, subareaNear(z, x, y)])
    }
  }
  const monsters: SpawnsWire['monsters'] = {}
  for (const [key, list] of Object.entries(points)) monsters[key] = encodeSpawnPoints(list)
  const bosses: SpawnsWire['bosses'] = {}
  const crystal = crystalBosses.bosses as unknown as Record<string, CrystalPoint[]>
  const wiki = wikiBosses.bosses as unknown as Record<string, WikiPoint[]>
  let dropped = 0
  for (const { name } of bosstiaryWiki) {
    const r = bossPins(crystal[name] ?? [], wiki[name] ?? [])
    if (r.pins.length)
      bosses[creatureKey(name)] = r.pins.map((p): BossPin => {
        const sub = subareaAt(floorOf(p[2]), p[0], p[1])
        return sub ? [p[0], p[1], p[2], sub] : [p[0], p[1], p[2]]
      })
    dropped += r.dropped.length
    for (const p of r.dropped) console.log(`[spawns] ${name}: Crystal ${p[3]} at ${p.slice(0, 3).join(',')} is far from the place TibiaWiki names, left out`)
  }
  console.log(`[spawns] boss pins for ${Object.keys(bosses).length}/${bosstiaryWiki.length} bosses (${dropped} Crystal pins left out)`)
  return { source: crystalSpawns.source, monsters, bosses }
}

/** Lower case letters and digits only: how a wiki name and a kill-statistics race name compare. */
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const SMALL_WORDS = new Set(['a', 'an', 'and', 'of', 'the'])
/** The race names the kill statistics use: "crustaceae giganticae" → "Crustaceae Giganticae", "fahim the wise" → "Fahim the Wise". */
const titleCase = (s: string) =>
  s
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')

/** Wiki monsters by `nameKey`: a bosstiary monster wins over a bestiary one with the same name. */
function wikiMonsters(): Map<string, { key: string; name: string; hp?: number }> {
  const index = new Map<string, { key: string; name: string; hp?: number }>()
  for (const c of [...bosstiaryWiki, ...bestiaryWiki]) {
    const k = nameKey(c.name)
    if (!index.has(k)) index.set(k, { key: creatureKey(c.name), name: c.name, hp: c.hp })
  }
  return index
}

/**
 * World bosses: the world spawns that take a team, the ones Today lists. Told by hit points, with
 * Orshabaal's as the bar (the weakest of the bosses players gather for); the wiki's estimates count
 * ("750000?" for The Abomination).
 */
const WORLD_BOSS_HP_OF = 'Orshabaal'

/**
 * `spawn-chances.json`: how world-spawning monsters respawn and when each world last killed them (the
 * kill statistics, `scrapers/kill-stats`), by catalog key. Lazy-loaded by the spawn chances tool. A race the
 * wiki lists (bosstiary or bestiary) takes its key; the statistics name races in the game's plural
 * ("midnight panthers"), so an "s" or "es" ending matches too. Other races (no wiki page) keep their
 * own name.
 */
function spawnChancesFile(): SpawnChancesFile {
  const wiki = wikiMonsters()
  const asOf = killStats.to
  const monsters: SpawnChancesFile['monsters'] = {}
  const names: SpawnChancesFile['names'] = {}
  const races: SpawnChancesFile['races'] = {}
  const worldBosses: string[] = []
  const minHp = wiki.get(nameKey(WORLD_BOSS_HP_OF))?.hp
  if (!minHp) throw new Error(`spawn-chances: no hit points for ${WORLD_BOSS_HP_OF} on the wiki`)
  for (const [race, stats] of Object.entries(killStats.bosses)) {
    const n = nameKey(race)
    const hit = wiki.get(n) ?? wiki.get(n.replace(/es$/, '')) ?? wiki.get(n.replace(/s$/, ''))
    const key = hit?.key ?? creatureKey(race)
    races[race] = key
    names[key] = hit?.name ?? titleCase(race)
    monsters[key] = stats as SpawnChancesFile['monsters'][string]
    if ((hit?.hp ?? 0) >= minHp) worldBosses.push(key)
  }
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000
  const lastKill: SpawnChancesFile['lastKill'] = {}
  for (const [world, kills] of Object.entries(killStats.lastKill as Record<string, Record<string, string>>)) {
    const out: Record<string, number> = {}
    for (const [race, date] of Object.entries(kills)) {
      const key = races[race]
      if (key) out[key] = Math.round(day(asOf) - day(date))
    }
    lastKill[world] = out
  }
  const opened: SpawnChancesFile['opened'] = {}
  for (const [world, date] of Object.entries(killStats.opened as Record<string, string>)) opened[world] = Math.round(day(asOf) - day(date))
  const killRate: SpawnChancesFile['killRate'] = {}
  for (const [world, rates] of Object.entries(killStats.killRate as Record<string, Record<string, number>>)) {
    const out: Record<string, number> = {}
    for (const [race, k] of Object.entries(rates)) if (races[race]) out[races[race]] = k
    killRate[world] = out
  }
  const start = Math.round(day(asOf) - day(killStats.start))
  const keyOfName = new Map(Object.entries(names).map(([key, name]) => [nameKey(name), key]))
  const groups = BOSS_GROUPS.map((g) => {
    const keys = g.names.map((n) => keyOfName.get(nameKey(n)))
    const missing = g.names.filter((_, i) => !keys[i])
    if (missing.length) console.log(`spawn-chances: group ${g.id}: not in the kill statistics: ${missing.join(', ')}`)
    return { id: g.id, keys: keys.filter((k): k is string => !!k), ...(g.quest ? { quest: g.quest } : {}) }
  })
  return { source: killStats.source, asOf, monsters, names, races, lastKill, opened, start, killRate, worldBosses: worldBosses.sort(), groups }
}

/** Name for matching wiki places to subareas: lowercase letters and digits. */
const placeKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * The monsters TibiaWiki's locations put in each subarea, by subarea id: a `[[link]]` in a
 * monster's location named like a subarea. A subarea named like a whole area ("Edron") is left out:
 * the wiki means the area, not that small subarea. Bosses that already have placed pins use their
 * pins' subareas instead of loose wiki-link matches.
 */
function wikiSubareaMonsters(known: Set<string>, bossPinSubs: Map<string, Set<number>>): Map<number, Set<string>> {
  const byName = new Map<string, number>()
  for (const s of mapdata.subarea) {
    const n = placeKey(s.name)
    if (!byName.has(n)) byName.set(n, s.id)
  }
  const areaNames = new Set(mapdata.area.map((a) => placeKey(a.name)))
  const subName = new Map(mapdata.subarea.map((s) => [s.id, s.name]))
  const out = new Map<number, Set<string>>()
  const add = (id: number, key: string) => {
    const set = out.get(id) ?? new Set<string>()
    set.add(key)
    out.set(id, set)
  }
  for (const [key, subs] of bossPinSubs) for (const id of subs) add(id, key)
  for (const c of [...bestiaryWiki, ...bosstiaryWiki] as { name: string; location?: string | null }[]) {
    const key = creatureKey(c.name)
    if (!known.has(key) || bossPinSubs.has(key)) continue
    for (const place of wikiPlaces(c.location, 12) ?? []) {
      const id = byName.get(placeKey(place))
      if (!id || areaNames.has(placeKey(subName.get(id)!))) continue
      add(id, key)
    }
  }
  return out
}

/**
 * `areas.json`: the Cyclopedia map's areas, subareas (with their estimated sizes and, per floor,
 * their shapes' boxes and name spots, from `packages/subareas`) and NPCs, and the bestiary and bosstiary monsters of each subarea, by
 * catalog key: the ones Crystal Server spawns there (with their count), then the ones placed there
 * by a boss pin or (when unpinned) TibiaWiki's locations (count 0). The site reads monsters per
 * subarea only from here, so the map's lists, its shading and Echo Wardens agree. Lazy-loaded by the map.
 */
function areasFile(bosses: SpawnsWire['bosses']): AreasFile {
  const known = new Set([...bestiaryWiki, ...bosstiaryWiki].map((c) => creatureKey(c.name)))
  const bossPinSubs = new Map<string, Set<number>>()
  for (const [key, pins] of Object.entries(bosses)) {
    for (const [, , , sub] of pins) {
      if (!sub) continue
      const set = bossPinSubs.get(key) ?? new Set<number>()
      set.add(sub)
      bossPinSubs.set(key, set)
    }
  }
  const wikiIn = wikiSubareaMonsters(known, bossPinSubs)
  const grown = grownSubareas.subareas as unknown as SubareasFile['subareas']
  const tile = (t: number[] | null) => (t ? (t as MapTile) : null)
  const looks = new Map(Object.entries(npcLooks.npcs as Record<string, number[]>).map(([name, look]) => [name.toLowerCase(), look]))
  return {
    source: { map: mapdata.source.map, spawns: crystalSpawns.source, npcs: npcLooks.source },
    areas: mapdata.area.map((a) => ({ id: a.id, name: a.name, label: tile(a.label), subareas: a.subareas })),
    subareas: mapdata.subarea.map((s) => {
      const monsters = new Map<string, number>()
      const g = grown[s.id]
      for (const [name, n] of Object.entries(g?.creatures ?? {})) {
        const key = creatureKey(name)
        if (known.has(key)) monsters.set(key, (monsters.get(key) ?? 0) + n)
      }
      const wiki = [...(wikiIn.get(s.id) ?? [])].filter((k) => !monsters.has(k)).sort()
      const alias = 'alias' in s && typeof s.alias === 'string' && s.alias !== s.name ? s.alias : undefined
      return {
        id: s.id,
        name: s.name,
        ...(alias ? { alias } : {}),
        area: s.area,
        label: tile(s.label),
        floors: Object.entries(g?.shapes ?? {})
          .map(([z, f]) => ({
            z: Number(z),
            tiles: f.tiles,
            box: f.box,
            label: Number(z) === SURFACE && s.label ? ([s.label[0]!, s.label[1]!] as [number, number]) : f.label,
          }))
          .sort((a, b) => a.z - b.z),
        size: g ? { tiles: g.tiles, basis: g.basis } : null,
        monsters: [...[...monsters].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)), ...wiki.map((k): [string, number] => [k, 0])],
      }
    }),
    npcs: mapdata.npc.flatMap((n): AreasFile['npcs'] => {
      if (!n.at) return []
      const look = looks.get(n.name.toLowerCase())
      return [look ? [n.name, n.at[0]!, n.at[1]!, n.at[2]!, n.subarea, look] : [n.name, n.at[0]!, n.at[1]!, n.at[2]!, n.subarea]]
    }),
    travelers: Object.entries(npcLooks.travelers as Record<string, { at: number[]; town: string; day?: number }[]>).map(
      ([name, spots]) => ({
        name,
        look: looks.get(name.toLowerCase()) ?? null,
        spots: spots.map((p) => {
          const sub = subareaAt(floorOf(p.at[2]!), p.at[0]!, p.at[1]!)
          return { ...p, at: p.at as MapTile, ...(sub ? { sub } : {}) }
        }),
      }),
    ),
  }
}

/** The floor map.dat's masks are drawn on. */
const SURFACE = 7
const FLOORS = 16
/** `subareas-<z>.json`: the grown subareas' tiles on floor `z` (`packages/subareas`' `floors/<z>.json`). */
function subareaFloorFile(z: number): SubareaFloorFile {
  const path = join(REPO_ROOT, 'data', 'subareas', 'floors', `${z}.json`)
  if (!existsSync(path)) throw new Error(`${path}: missing, run \`bun run --cwd packages/subareas build\``)
  const { x0, y0, runs } = JSON.parse(readFileSync(path, 'utf8')) as FloorShapesFile
  return { z, x0, y0, runs }
}

const decoded = new Map<number, SubareaFloor>()
const floorOf = (z: number) => decoded.get(z) ?? decoded.set(z, decodeSubareaFloor(subareaFloorFile(z))).get(z)!
/** The subarea a spawn stands in: its tile's, else the nearest within 2 tiles (a placement can sit
 * on a tile the grown shapes leave out, as `packages/subareas` snaps them); 0 for none. */
function subareaNear(z: number, x: number, y: number): number {
  const f = floorOf(z)
  for (let r = 0; r <= 2; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const sub = subareaAt(f, x + dx, y + dy)
        if (sub) return sub
      }
  return 0
}

/** The map's files, each written beside its final name first and renamed over it. */
export const WORLD_FILES = [
  'monsters.json',
  'spawns.json',
  'areas.json',
  'spawn-chances.json',
  'market.json',
  'markers.json',
  ...Array.from({ length: FLOORS }, (_, z) => `subareas-${z}.json` as const),
] as const

/** The floor images (`data/minimap`, see `scrapers/tibia-client`'s `minimap`) into `outDir`'s
 * `minimap/`, after checking they span `MINIMAP_BOUNDS`. */
function copyMinimap(outDir: string): void {
  const meta = JSON.parse(readFileSync(join(REPO_ROOT, 'data', 'minimap', 'minimap.json'), 'utf8')) as { bounds: Record<string, number> }
  for (const [k, v] of Object.entries(MINIMAP_BOUNDS))
    if (meta.bounds[k] !== v) throw new Error(`data/minimap spans ${JSON.stringify(meta.bounds)}, not MINIMAP_BOUNDS ${JSON.stringify(MINIMAP_BOUNDS)}: update it`)
  mkdirSync(join(outDir, 'minimap'), { recursive: true })
  // `minimapPath` is from the site's root; `outDir` is its `data/`.
  for (let z = 0; z < FLOORS; z++) copyFileSync(join(REPO_ROOT, minimapPath(z)), join(outDir, minimapPath(z).replace(/^data\//, '')))
}

/** Write the map's files to `outDir`. */
export function writeWorld(outDir: string): void {
  mkdirSync(outDir, { recursive: true })
  copyMinimap(outDir)
  const spawns = spawnsFile()
  const files: Record<(typeof WORLD_FILES)[number], unknown> = {
    'monsters.json': monsterStatsFile(),
    'spawns.json': spawns,
    'areas.json': areasFile(spawns.bosses),
    'spawn-chances.json': spawnChancesFile(),
    'market.json': marketFile(),
    'markers.json': JSON.parse(readFileSync(join(REPO_ROOT, 'data', 'minimap', 'markers.json'), 'utf8')) as MapMarkersFile,
    ...(Object.fromEntries(Array.from({ length: FLOORS }, (_, z) => [`subareas-${z}.json`, subareaFloorFile(z)])) as Record<`subareas-${number}.json`, SubareaFloorFile>),
  }
  const tag = `.${process.pid}-${Date.now()}.tmp`
  for (const [name, body] of Object.entries(files)) writeFileSync(join(outDir, name + tag), JSON.stringify(body))
  for (const name of WORLD_FILES) renameSync(join(outDir, name + tag), join(outDir, name))
}
