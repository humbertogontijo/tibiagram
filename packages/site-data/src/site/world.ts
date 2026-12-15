/**
 * The map's files: `monsters.json`, `spawns.json`, `areas.json` and `spawn-chances.json`, and the
 * Market tool's items (`market.json`, see `market.ts`). They come from Crystal Server, the client's
 * map data, the grown subareas, the kill statistics, the wiki and TibiaMarket, never from auctions, so the build writes them as their own stage (see `lock.ts`):
 * changing one of them doesn't redo the auction pass.
 */
import { BOSS_GROUPS } from '../kept/bossGroups.ts'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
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
import type { SubareasFile } from '@tibiagram/subareas'
import type {
  AreasFile,
  MonsterStats,
  MonstersFile,
  MapTile,
  SpawnChancesFile,
  SpawnSquare,
  SpawnsFile,
} from '@tibiagram/shared/siteData'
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
 * `spawns.json`: where each bestiary and bosstiary monster spawns (Crystal Server's world map,
 * counted per square), by catalog key, for the map, with each bosstiary boss's pins (`bossPins`).
 * Lazy-loaded like `monsters.json`.
 */
function spawnsFile(): SpawnsFile {
  const known = new Set([...bestiaryWiki, ...bosstiaryWiki].map((c) => creatureKey(c.name)))
  const sqSubs = ((grownSubareas as unknown as SubareasFile).squares ?? {}) as Record<string, number>
  const spawns: SpawnsFile['monsters'] = {}
  for (const [name, squares] of Object.entries(crystalSpawns.spawns)) {
    const key = creatureKey(name)
    if (!known.has(key)) continue
    const tagged = (squares as SpawnSquare[]).map(([x, y, z, n]): SpawnSquare => {
      const sub = sqSubs[`${x},${y},${z}`]
      return sub ? [x, y, z, n, sub] : [x, y, z, n]
    })
    spawns[key] = [...(spawns[key] ?? []), ...tagged]
  }
  const bosses: SpawnsFile['bosses'] = {}
  const crystal = crystalBosses.bosses as unknown as Record<string, CrystalPoint[]>
  const wiki = wikiBosses.bosses as unknown as Record<string, WikiPoint[]>
  let dropped = 0
  for (const { name } of bosstiaryWiki) {
    const r = bossPins(crystal[name] ?? [], wiki[name] ?? [])
    if (r.pins.length) bosses[creatureKey(name)] = r.pins
    dropped += r.dropped.length
    for (const p of r.dropped) console.log(`[spawns] ${name}: Crystal ${p[3]} at ${p.slice(0, 3).join(',')} is far from the place TibiaWiki names, left out`)
  }
  console.log(`[spawns] boss pins for ${Object.keys(bosses).length}/${bosstiaryWiki.length} bosses (${dropped} Crystal pins left out)`)
  return { source: crystalSpawns.source, cell: crystalSpawns.cell, monsters: spawns, bosses }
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
 * monster's location named like a subarea ("Port Hope" also finds "Port Hope City"). A subarea
 * named like a whole area ("Edron") is left out: the wiki means the area, not that small subarea.
 */
function wikiSubareaMonsters(known: Set<string>): Map<number, Set<string>> {
  const byName = new Map<string, number>()
  for (const s of mapdata.subarea) {
    const n = placeKey(s.name)
    if (!byName.has(n)) byName.set(n, s.id)
    if (n.endsWith('city') && !byName.has(n.slice(0, -4))) byName.set(n.slice(0, -4), s.id)
  }
  const areaNames = new Set(mapdata.area.map((a) => placeKey(a.name)))
  const subName = new Map(mapdata.subarea.map((s) => [s.id, s.name]))
  const out = new Map<number, Set<string>>()
  for (const c of [...bestiaryWiki, ...bosstiaryWiki] as { name: string; location?: string | null }[]) {
    const key = creatureKey(c.name)
    if (!known.has(key)) continue
    for (const place of wikiPlaces(c.location, 12) ?? []) {
      const id = byName.get(placeKey(place))
      if (!id || areaNames.has(placeKey(subName.get(id)!))) continue
      const set = out.get(id) ?? new Set<string>()
      set.add(key)
      out.set(id, set)
    }
  }
  return out
}

/**
 * `areas.json`: the Cyclopedia map's areas, subareas (with their shapes and estimated sizes, from
 * `scrapers/subareas`) and NPCs, and the bestiary and bosstiary monsters of each subarea, by
 * catalog key: the ones Crystal Server spawns there (with their count), then the ones only
 * TibiaWiki's locations put there (count 0). The site reads monsters per subarea only from here,
 * so the map's lists, its shading and Echo Wardens agree. Lazy-loaded by the map.
 */
function areasFile(): AreasFile {
  const known = new Set([...bestiaryWiki, ...bosstiaryWiki].map((c) => creatureKey(c.name)))
  const wikiIn = wikiSubareaMonsters(known)
  const grown = grownSubareas.subareas as unknown as SubareasFile['subareas']
  const tile = (t: number[] | null) => (t ? (t as MapTile) : null)
  const looks = new Map(Object.entries(npcLooks.npcs as Record<string, number[]>).map(([name, look]) => [name.toLowerCase(), look]))
  return {
    source: { map: mapdata.source.map, spawns: crystalSpawns.source, npcs: npcLooks.source },
    subareaFloor: 7,
    areas: mapdata.area.map((a) => ({ id: a.id, name: a.name, label: tile(a.label), subareas: a.subareas })),
    subareas: mapdata.subarea.map((s) => {
      const monsters = new Map<string, number>()
      const g = grown[s.id]
      for (const [name, n] of Object.entries(g?.creatures ?? {})) {
        const key = creatureKey(name)
        if (known.has(key)) monsters.set(key, (monsters.get(key) ?? 0) + n)
      }
      const wiki = [...(wikiIn.get(s.id) ?? [])].filter((k) => !monsters.has(k)).sort()
      return {
        id: s.id,
        name: s.name,
        area: s.area,
        label: tile(s.label),
        origin: tile(s.origin),
        runs: (s.runs as number[][]).flat(),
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
        spots: spots.map((p) => ({ ...p, at: p.at as MapTile })),
      }),
    ),
  }
}

/** The map's files, each written beside its final name first and renamed over it. */
export const WORLD_FILES = ['monsters.json', 'spawns.json', 'areas.json', 'spawn-chances.json', 'market.json'] as const

/** Write the map's files to `outDir`. */
export function writeWorld(outDir: string): void {
  mkdirSync(outDir, { recursive: true })
  const files: Record<(typeof WORLD_FILES)[number], unknown> = {
    'monsters.json': monsterStatsFile(),
    'spawns.json': spawnsFile(),
    'areas.json': areasFile(),
    'spawn-chances.json': spawnChancesFile(),
    'market.json': marketFile(),
  }
  const tag = `.${process.pid}-${Date.now()}.tmp`
  for (const [name, body] of Object.entries(files)) writeFileSync(join(outDir, name + tag), JSON.stringify(body))
  for (const name of WORLD_FILES) renameSync(join(outDir, name + tag), join(outDir, name))
}
