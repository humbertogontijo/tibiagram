/**
 * The site data bundle: what the data pipeline (`packages/site-data/src/site/`) writes to
 * `apps/web/public/data` and the web app reads. This file is the contract between the two; both
 * sides import it, so a field added or renamed here is checked on both ends.
 *
 *   catalog.json              every trackable entry with readable names and bazaar holder counts
 *   auctions.parquet          every auction: its table row and snapshot (`AUCTIONS_COLUMNS`)
 *   names.parquet             character name → row of its latest snapshot (`NAMES_COLUMNS`)
 *   holders.parquet           who had an entry (`HolderFile`), over the rows of auctions.parquet
 *   monsters.json            monster combat numbers and loot (`MonstersFile`)
 *   spawns.json               where monsters spawn (`SpawnsFile`)
 *   areas.json                the Cyclopedia map's areas, subareas and NPCs (`AreasFile`)
 *   market.json               the items the Market tool prices, with their TibiaMarket ids (`MarketFile`)
 *
 * Data and code ship together (the site is built with its data), so the reader takes the shapes
 * below as they are: no fallbacks for files written by older builders.
 *
 * Snapshots and holder files reference catalog entries by **index** (bitsets), so they are only
 * valid for the catalog they were built with; both carry the same `version` (the Parquet files in
 * their key-value metadata).
 *
 * The Parquet files are read in the browser a few byte ranges at a time (HTTP Range requests, see
 * `parquetTable.ts`), never whole: sorted by their lookup key, row groups of `PARQUET_ROW_GROUP`
 * rows whose footer statistics say which group holds a key, small pages with an offset index so
 * one row costs one page per column read.
 */
import type { PartKey } from './completion'
import type { EventWindow } from './events'

// ---- categories --------------------------------------------------------------------------------

/** The catalog's scored lists. */
export type Metric = 'achievement' | 'bestiary' | 'bosstiary' | 'quest' | 'outfit' | 'mount'
export const METRICS: Metric[] = ['achievement', 'bestiary', 'bosstiary', 'quest', 'outfit', 'mount']

/** Bestiary and bosstiary track a step per monster; the last one completes it. */
export type MonsterMetric = 'bestiary' | 'bosstiary'
export const isMonsterMetric = (m: Metric): m is MonsterMetric => m === 'bestiary' || m === 'bosstiary'
/** tibia.com's bazaar steps: bestiary 0-4 (4 = completed), bosstiary 0-3 (killed, Prowess, Expertise, Mastery). */
export const STEP_MAX: Record<MonsterMetric, number> = { bestiary: 4, bosstiary: 3 }

// ---- catalog.json ------------------------------------------------------------------------------

/**
 * Fields every scored entry has.
 *
 * `holders` is null when the bazaar data cannot say: store outfits/mounts were not captured by
 * the historic scrapers, so "nobody has it" would be a lie.
 */
export type EntryBase = {
  key: string
  name: string
  holders: number | null
  /** Released after the bazaar sample began (see the pipeline's `releases.ts`): its release day
   * (YYYY-MM-DD) and the auctions listed since, the base of its share instead of the metric's
   * `population` (its `addons` counts and monster `steps` too; see `entryPopulation`). */
  since?: string
  pop?: number
  /** The game's id (achievement id, race id, male look type, mount id, title / quest log id) when
   * known. See the pipeline's `gameIds.ts`. */
  gid?: number
  /**
   * A free account can get it: the pipeline's hand-kept list (`kept/freeAccount.ts`) for
   * achievements, monsters, bosses and mounts, TibiaWiki's for outfits and quests. Titles have no
   * source, so none is flagged.
   */
  free?: true
  /** How to get it, in a line of plain text (mounts and outfits; the others have `spoiler`, `loc`…). */
  how?: string
}

export type AchievementEntry = EntryBase & {
  grade: number | null
  points: number | null
  secret: boolean
  category: string
  description?: string
  spoiler?: string
}

/**
 * A bestiary monster. It counts only once complete (see `STEP_MAX`); `holders` and `population`
 * come from auctions that recorded each monster's step, and `steps[s]` is the characters at
 * exactly step `s`. Pictures come from look atlases (`outfits/creatures.json`), not library GIFs.
 */
export type BestiaryEntry = EntryBase & {
  class: string | null
  difficulty: string | null
  /** Characters with its Animus Mastery, out of `animusPopulation` (or `animusPop` for monsters
   * released after the sample began: the auctions with details captured since). */
  animus?: number
  animusPop?: number
  /** Characters who killed its Echo Warden, out of `echoPopulation` (or `echoPop`, as `animusPop`). */
  echo?: number
  echoPop?: number
  /** TibiaWiki "Very Rare" occurrence: double charm points, 5 kills. */
  rare?: true
  /** Rare or Very Rare: never spawns as an Echo Warden (see `canBeEchoWarden`). */
  noEcho?: true
  /** Hit points and experience (TibiaWiki), for sorting hunts. The rest is in `monsters.json`. */
  hp?: number
  exp?: number
  /** Places it lives (wiki links). */
  loc?: string[]
  /** Places it shows up in raids (wiki links; see `raidPlaces`). */
  raid?: string[]
  steps: number[]
  /** Wiki page title when `name` drops a parenthetical the game does not show. */
  wiki?: string
}

export type BosstiaryEntry = EntryBase & {
  class: string | null
  loc?: string[]
  /** Places it shows up in raids (wiki links; see `raidPlaces`). */
  raid?: string[]
  steps: number[]
  /** Wiki page title when `name` drops a parenthetical the game does not show. */
  wiki?: string
}

/** A character title. `holders`: auctions listing it, out of `titlePopulation` (or `pop`). */
export type TitleEntry = EntryBase & {
  female?: string
  /** Permanent once earned; the others (highest level on world, …) can be lost. */
  permanent: boolean
  description?: string
  notes?: string
}

/** A quest line. `ach`: achievements that prove it finished (any one of them). `loc`: where it's
 * played (wiki links). `log`: the game's quest log lists it. */
export type QuestEntry = EntryBase & {
  premium: boolean | null
  level: string | null
  wiki?: string
  ach?: string[]
  loc?: string[]
  log?: true
}

/** An achievement that proves an outfit and which addons (bits: 1, 2); `sex`: only for that sex. */
export type OutfitUnlock = { ach: string; addons: number; sex?: 'male' | 'female' }

export type OutfitEntry = EntryBase & {
  male: number | null
  female: number | null
  type: string | null
  /** Holders with addon 1, addon 2, both. */
  addons: [number, number, number]
  unlocks?: OutfitUnlock[]
  /** Every character has it (Basic/Premium outfits, without addons). */
  default?: true
  /** What "complete" means: `none` no addons exist, `one` only one of the two can be had; else both. */
  addonRule?: 'none' | 'one'
}

/** `ach`: achievement that proves this mount. `achOneOf`: an achievement proving at least one of
 * the mounts sharing it (the character picks which). */
export type MountEntry = EntryBase & { ids: string[]; ach?: string; achOneOf?: string }

export type EntryOf = {
  achievement: AchievementEntry
  bestiary: BestiaryEntry
  bosstiary: BosstiaryEntry
  quest: QuestEntry
  outfit: OutfitEntry
  mount: MountEntry
}
export type AnyEntry = EntryOf[Metric]

// Extras: tracked and shown, but with no rarity and outside the score.

/** Outfits and mounts sold in the store (the bazaar doesn't list them, and anyone can buy them). */
export type StoreOutfitEntry = { key: string; name: string; male: number | null; female: number | null; gid?: number; free?: true; how?: string }
export type StoreMountEntry = { key: string; name: string; ids: string[]; gid?: number; free?: true; how?: string }
/** A charm; `costs`: charm points for each of its stages. */
export type CharmEntry = { key: string; name: string; type: 'Major' | 'Minor'; costs: number[]; gid?: number }
/** A Fragment Workshop gem mod; `grades`: its bonus at grades I–IV. `voc`: General, a vocation, or
 * Mage (druids and sorcerers). */
export type GemModEntry = { key: string; name: string; kind: 'basic' | 'supreme'; voc: string; grades: string[] }
/** A quest line (quest log entry), tracked or not, with the quests inside it. */
export type QuestLineEntry = {
  key: string
  name: string
  /** The client's quest log id. */
  gid?: number
  /** Our tracked (scored) quest line with this key (in `quest`): the bazaar records it finished. */
  tracked?: true
  /** Its quests' keys, in name order. */
  quests: string[]
}
/** A quest, always inside a quest line (`line`: its key). From the pipeline's `kept/subquests.ts`. */
export type SubquestEntry = { key: string; name: string; line: string }
/** A yearly event (TibiaWiki) and the catalog keys the wiki ties to it. */
export type EventEntry = {
  key: string
  name: string
  /** The wiki's own words for when it runs ("June 21st–25th (+10 days of rewards)"). */
  time: string
  /** Yearly windows, server save to server save; empty when the wiki gives no fixed dates. */
  windows: EventWindow[]
  /** Days of world rewards after it, when the wiki says. */
  rewardDays?: number
  achievement?: string[]
  bestiary?: string[]
  bosstiary?: string[]
  outfit?: string[]
  mount?: string[]
  quest?: string[]
}
/** A mini world change (TibiaWiki) and the catalog entries it offers: monsters and bosses that
 * spawn during it, and the achievements, mounts, outfits and quests it rewards. */
export type MiniWorldChangeEntry = {
  key: string
  /** As Tibia and Observer name it ("Nomads"). */
  name: string
  /** Its wiki page ("Nomads Mini World Change"). */
  wiki: string
  /** Other names it goes by, its variants and areas ("Nightmare River", "Hunter Camp"). */
  aliases?: string[]
  /** What the town crier says while it's on. */
  messages?: string[]
  location?: string
  achievement?: string[]
  bestiary?: string[]
  bosstiary?: string[]
  quest?: string[]
  outfit?: string[]
  mount?: string[]
}
/** A world change (TibiaWiki's "World Changes", the big ones) and the catalog entries it offers in
 * one of its stages. Nothing reports their state, so `keyword` is what to ask a Guide NPC. */
export type WorldChangeEntry = {
  key: string
  /** The wiki's name for it, less "World Change" ("Awash"). */
  name: string
  /** Its wiki page ("Awash World Change"). */
  wiki: string
  location: string
  keyword?: string
  achievement?: string[]
  bestiary?: string[]
  bosstiary?: string[]
  quest?: string[]
  outfit?: string[]
  mount?: string[]
}
/** A raid (TibiaWiki's "<Area> Raids" pages) and the monsters it brings, by catalog key. Observer
 * names a raid by its first broadcast, which is the first of `messages`. */
export type RaidEntry = {
  key: string
  /** The wiki's name for it ("Orshabaal Raid near Edron"). */
  name: string
  /** As Observer names the area and subarea ("Edron", "Edron Surroundings"). */
  area: string
  subarea?: string
  /** Observer's `raidTypeId`s for it, as far as we know them. */
  typeIds?: number[]
  /** Its broadcasts, in order; none for an unannounced raid. */
  messages?: string[]
  /** When each broadcast comes, in seconds after the first (TibiaWiki's, can be off by minutes); null where the wiki gives none. */
  messageAt?: (number | null)[]
  /**
   * The event it only happens during: `key` is the catalog's event (its windows say when), absent
   * for one the catalog doesn't list, like a past anniversary, so the raid isn't expected again.
   * `windows`: the raid's own dates, instead of the event's (Grynch goblins come for 8 days of Christmas).
   */
  event?: { name: string; key?: string; windows?: EventWindow[] }
  bestiary?: string[]
  bosstiary?: string[]
}
export type ExtraList = 'storeOutfit' | 'storeMount' | 'charm' | 'gemMod' | 'questLine' | 'subquest'

/** What a named update added (with the patches after it), by catalog key per list. */
export type UpdateDigest = { name: string; version: string; date: string; keys: Partial<Record<Metric | 'title', string[]>> }

export type SiteCatalog = {
  version: string
  /** The latest named updates and what each added, newest first. */
  updates: UpdateDigest[]
  generatedAt: string
  window: { from: string | null; to: string | null }
  characters: number
  /** Rows in `auctions.parquet`. */
  auctions: { total: number }
  /** Byte and footer length of each Parquet file, so a reader fetches the footer in one request. */
  files: Record<BazaarFile, ParquetFileInfo>
  population: Record<Metric, number>
  /** Count of owned entries at percentiles 0..100 among bazaar characters, per metric. */
  distribution: Record<Metric, number[]>
  /** Achievement points (sum over earned achievements) at percentiles 0..100. */
  pointsDistribution: number[]
  /**
   * The average bazaar character over every auction that kept every detail section: per category,
   * the mean of each one's capped share of `maxParts` (no quest resets, see `scoreMax.ts`) over the
   * auctions whose page shows it (Echo Wardens: not every one yet). `n`: how many auctions.
   */
  scoreAverage: { n: number; shares: Partial<Record<PartKey, number>> }
  title: TitleEntry[]
  titlePopulation: number
  /** Auctions that recorded bestiary details, the base of each bestiary entry's `animus` count. */
  animusPopulation: number
  /** Auctions listed since Echo Wardens came out (`echoSince`) whose page shows them: the base of
   * each bestiary entry's `echo` count. */
  echoPopulation: number
  echoSince: string
  worlds: string[]
  storeOutfit: StoreOutfitEntry[]
  storeMount: StoreMountEntry[]
  charm: CharmEntry[]
  gemMod: GemModEntry[]
  questLine: QuestLineEntry[]
  subquest: SubquestEntry[]
  event: EventEntry[]
  mwc: MiniWorldChangeEntry[]
  wc: WorldChangeEntry[]
  raid: RaidEntry[]
} & { [M in Metric]: EntryOf[M][] }

// ---- auctions.parquet, names.parquet, holders.parquet, scores.parquet ---------------------------

export const BAZAAR_FILES = ['auctions', 'names', 'holders', 'scores'] as const
export type BazaarFile = (typeof BAZAAR_FILES)[number]

/**
 * The published name of a bazaar Parquet file. Not `.parquet`: GitHub Pages compresses every type it
 * serves as `application/octet-stream` in transit and then counts Range requests in the compressed
 * bytes, which breaks every read. Archives and media it serves as stored, so the files go out as
 * `.zip` (still plain Parquet inside; checked on the live site, see ADR 0005).
 */
export const BAZAAR_FILE_EXT = '.parquet.zip'
export function bazaarFileName(file: BazaarFile): string {
  return `${file}${BAZAAR_FILE_EXT}`
}
/** `footer`: the footer's length including its 8-byte trailer (the file's last `footer` bytes). */
export type ParquetFileInfo = { bytes: number; footer: number }

/** Rows per row group: each group's key column is read whole to find a row (~5–20 KB). */
export const PARQUET_ROW_GROUP = 2048
/** Rows per row group of holders.parquet (fewer, larger rows). */
export const HOLDERS_ROW_GROUP = 256

/**
 * `auctions.parquet`, newest first (auction id descending): the "who had it" table (`AuctionRow`
 * fields) and `snapshot`, a `BazaarSnapshot` as JSON. A row's index is what holder sets name.
 */
export const AUCTIONS_COLUMNS = ['auction_id', 'name', 'level', 'vocation', 'world', 'date', 'snapshot'] as const
/** `names.parquet`, sorted by `name` (`normalizeName`): the row of the name's latest snapshot. */
export const NAMES_COLUMNS = ['name', 'row'] as const
/** `holders.parquet`, sorted by `key` (`holderKey`): `holders` is a `HolderFile` as JSON. */
export const HOLDERS_COLUMNS = ['key', 'holders'] as const
/**
 * `scores.parquet`, sorted by `key` (`scoreTableKey`, one per combination of counted categories and
 * quest resets): `thresholds` is the JSON array `percentileThresholds` gives over every eligible
 * auction's score, for `percentileAt` (see `scoreTable.ts`).
 */
export const SCORES_COLUMNS = ['key', 'thresholds'] as const

/**
 * The lists `holders.parquet` has "who had it" sets for: each metric's entries, titles, and bestiary
 * monsters by their Animus Mastery and their Echo Warden (bestiary keys).
 */
export type HolderList = Metric | 'title' | 'animus' | 'echo'
export const HOLDER_LISTS: HolderList[] = [...METRICS, 'title', 'animus', 'echo']

export function holderKey(list: HolderList, key: string): string {
  return `${list}/${key}`
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Compact snapshot of one auctioned character. Lists are bitsets (base64url) over catalog indices. */
export type BazaarSnapshot = {
  /** Char Bazaar auction id. */
  i: number
  n: string
  w: string
  v: string
  l: number
  s: 'm' | 'f'
  /** Auction start date (YYYY-MM-DD); falls back to end when start was not captured. */
  d: string
  a?: string
  b?: string
  x?: string
  q?: string
  m?: string
  /** One char per outfit index: `.` not owned, `0`–`3` addons. Trailing `.` trimmed. */
  o?: string
  /** Bestiary / bosstiary steps, one char per index like `o` (`.` none, else the step). Only for
   * auctions that recorded steps; `b` / `x` still list the monsters with any progress. */
  bs?: string
  xs?: string
  /** Titles and Animus Masteries (bitsets over `title` / `bestiary`); only auctions with details. */
  t?: string
  am?: string
  /** Echo Wardens killed (bitset over `bestiary`); only auctions whose page has the column. */
  ew?: string
  /** Metrics this snapshot could not capture. */
  u?: Metric[]
}

// ---- holders ---------------------------------------------------------------------------------------

/**
 * "Who had it" lists. Every auction is a row of `auctions.parquet` (newest first); each entry's
 * row in `holders.parquet` says which auctions had it, in the cheapest of three encodings:
 *
 * - `{ n, rows }` — the rows themselves (rare entries; no table read needed)
 * - `{ n, d }`    — table rows as deltas (`d[0]` absolute, then gaps)
 * - `{ n, b }`    — base64url bitset over table rows (common entries)
 */
export type AuctionRow = [auctionId: number, name: string, level: number, vocation: string, world: string, date: string]
export type HolderFile = { n: number; rows?: AuctionRow[]; d?: number[]; b?: string }

// ---- monsters.json and spawns.json ---------------------------------------------------------------

export const MONSTER_ELEMENTS = ['physical', 'fire', 'earth', 'energy', 'ice', 'holy', 'death', 'lifedrain', 'drown'] as const
export type MonsterElement = (typeof MONSTER_ELEMENTS)[number]

/** Combat numbers from a monster's TibiaWiki infobox. Absent when the wiki leaves them blank or "?". */
export type MonsterStats = {
  hp?: number
  exp?: number
  armor?: number
  speed?: number
  mitigation?: number
  /** Damage taken per element, in percent (100 = neutral, 0 = immune, over 100 = weak). */
  res?: Partial<Record<MonsterElement, number>>
  /** Loot: item name, and the wiki's rarity (`common`, `uncommon`, `semi-rare`, `rare`, `very rare`). */
  loot?: [string, string | null][]
}

/** `monsters.json`: each bestiary and bosstiary monster's stats, by catalog key. Kept out of
 * `catalog.json`, which every page loads. */
export type MonstersFile = Record<string, MonsterStats>

/** `[x, y, z, sub]`: a tile a monster spawns on, and the grown subarea it stands in (0: none). */
export type SpawnPoint = [number, number, number, number]
/** `spawns.json`: where each monster spawns (every placement on the world map), by catalog key,
 * each monster's points packed by `encodeSpawnPoints`; and each boss's pins. */
export type SpawnsWire = { source: string; monsters: Record<string, number[]>; bosses: Record<string, BossPin[]> }
/** `spawns.json` as the site uses it, points unpacked (`decodeSpawns`). */
export type SpawnsFile = { source: string; monsters: Record<string, SpawnPoint[]>; bosses: Record<string, BossPin[]> }

/** Packs spawn points: flat `x, y, z, sub`, each the change from the point before (the first from
 * 0), in floor, row, column order, so the numbers stay small. */
export function encodeSpawnPoints(points: SpawnPoint[]): number[] {
  const sorted = [...points].sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0])
  const out: number[] = []
  let prev: SpawnPoint = [0, 0, 0, 0]
  for (const p of sorted) {
    out.push(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2], p[3] - prev[3])
    prev = p
  }
  return out
}

export function decodeSpawnPoints(flat: number[]): SpawnPoint[] {
  const out: SpawnPoint[] = []
  let [x, y, z, sub] = [0, 0, 0, 0]
  for (let i = 0; i + 3 < flat.length; i += 4) {
    x += flat[i]!
    y += flat[i + 1]!
    z += flat[i + 2]!
    sub += flat[i + 3]!
    out.push([x, y, z, sub])
  }
  return out
}

export function decodeSpawns(wire: SpawnsWire): SpawnsFile {
  const monsters: SpawnsFile['monsters'] = {}
  for (const [k, flat] of Object.entries(wire.monsters)) monsters[k] = decodeSpawnPoints(flat)
  return { source: wire.source, monsters, bosses: wire.bosses }
}

/** `[x, y, z, subarea id]`: where to go to fight a boss (TibiaWiki's spot, else Crystal Server's;
 * see the site data's `bossPins`), and the grown subarea that spot is in (absent: none). */
export type BossPin = [number, number, number, number?]

// ---- spawn-chances.json ---------------------------------------------------------------------------

/**
 * How a boss that spawns in the world spawns, apart from whether anyone kills it: its spawn interval
 * and the share of spawns killed, fitted to the kills on every world (`@tibiagram/kill-stats`' spawn
 * model, built by `scrapers/kill-stats`).
 */
export type SpawnRespawn = {
  /** Spawns killed, over every world (a spawn killed on two days in a row counts once). */
  n: number
  /** Its spawn interval counts days, or months (it comes back on the same day of the month, `dom`). */
  unit: 'day' | 'month'
  /** Month unit: the server day of the month it spawns on. */
  dom?: number
  /** `interval[x - 1]`: the share of spawn intervals `x` steps (days or months) long. */
  interval: number[]
  /** The spawn interval, in steps: 5th, 50th and 95th percentile. */
  window: [number, number, number]
  /** The share of its spawns killed, over every world. */
  kill: number
}

/**
 * `spawn-chances.json`: world-spawning monsters by catalog key (bosstiary, or bestiary for a rare
 * monster the wiki doesn't list as a boss; the kill statistics' own name when the wiki has none),
 * and when each world last killed them.
 */
export type SpawnChancesFile = {
  source: string
  /** The last kill-statistics day read. */
  asOf: string
  monsters: Record<string, SpawnRespawn>
  /** Catalog key → the name to show. */
  names: Record<string, string>
  /** Kill-statistics race name → catalog key (the Worker records kills by race name). */
  races: Record<string, string>
  /** World → catalog key → days before `asOf` of its last kill there (absent: none recorded). */
  lastKill: Record<string, Record<string, number>>
  /** New worlds (started after the statistics did) → days before `asOf` of their first statistics day. */
  opened: Record<string, number>
  /** Days before `asOf` the statistics started (the first day most worlds have). */
  start: number
  /** World → catalog key → the share of its spawns killed there. */
  killRate: Record<string, Record<string, number>>
  /** The world bosses (catalog keys): the world spawns that take a team (see the site data's `world.ts`). */
  worldBosses: string[]
  /** Groups players look for together (the site data's `kept/bossGroups.ts`): catalog keys, and the quest they count toward. */
  groups?: { id: string; keys: string[]; quest?: string }[]
}

// ---- market.json ---------------------------------------------------------------------------------

/** Why the Market tool prices an item: a valuable (Tibia Coins, tokens, forge materials) or an imbuement material. */
export type MarketGroup = 'valuable' | 'imbuement'

export type MarketFileItem = {
  /** TibiaMarket's id, the game's object type. */
  id: number
  /** TibiaWiki's name. */
  name: string
  group: MarketGroup
  /** The most an NPC pays and the least an NPC charges, in gold (null: no NPC does). */
  npcBuy: number | null
  npcSell: number | null
  /** For a material: the imbuements that take it (TibiaWiki's `type`, "Vampirism"), sorted. */
  imbuements?: string[]
}

/** One tier of an imbuement (TibiaWiki's `{{Infobox Imbuement}}`), its materials by TibiaMarket id. */
export type MarketImbuement = {
  /** "Powerful Vampirism". */
  name: string
  tier: 'Basic' | 'Intricate' | 'Powerful'
  /** "Vampirism". */
  type: string
  /** "Hit Points Leech". */
  category: string
  /** The effect's values as TibiaWiki gives them ("25%", "100%"). */
  effect: string[]
  /** What it goes on ("helmets", "clubs"). */
  slots: string[]
  /** `[item id, count]`, ids from `items`. */
  materials: [number, number][]
}

/**
 * `market.json`: the items the Market tool prices, and the imbuements their materials make (for the
 * imbuement costs). Prices are read by the browser, per world.
 */
export type MarketFile = { source: string; items: MarketFileItem[]; imbuements: MarketImbuement[] }

// ---- areas.json ----------------------------------------------------------------------------------

/** `[x, y, z]`, a tile. */
export type MapTile = [number, number, number]
/** The map's floor images (`minimap/floor-ZZ.png`, built by `scrapers/tibia-client`'s `minimap`
 * from a minimap export, 1 px per tile): their top-left tile and size. The site build checks the
 * images span exactly this. */
export const MINIMAP_BOUNDS = { xMin: 31744, yMin: 30976, width: 2560, height: 2048 } as const
/** Floor `z`'s image, relative to the site's root. */
export const minimapPath = (z: number) => `data/minimap/floor-${String(z).padStart(2, '0')}.png`
/** `[x, y, z, icon, note]`: a minimap marker; `icon` indexes the client's marker icons
 * (`map/markers.png`, 11 px each), `note` its text ('' for none). */
export type MapMarker = [number, number, number, number, string]
/** `markers.json`: the minimap's markers (`scrapers/tibia-client`'s `markers`), by floor, row, column. */
export type MapMarkersFile = { source: string; markers: MapMarker[] }
/** An area of the Cyclopedia map (a region: Thais, Edron, ...), with its subareas by id. */
export type MapArea = { id: number; name: string; label: MapTile | null; subareas: number[] }
/** What a subarea's estimated extent rests on, strongest first: CipSoft's surface mask (exact on
 * floor 7, the other floors estimated), map.dat's own points (label, NPCs), or TibiaWiki pins only. */
export type SubareaBasis = 'mask' | 'official' | 'wiki'
/** A subarea on one floor: its drawn tiles, its box `[x0, y0, x1, y1]` (inclusive) and where to
 * write its name (on floor 7, map.dat's label when it has one). */
export type MapSubareaFloor = { z: number; tiles: number; box: [number, number, number, number]; label: [number, number] }
/**
 * A subarea of the Cyclopedia map. Its shape on each floor is grown by `packages/subareas` (floor 7
 * is CipSoft's mask; the rest follows the stairs, ladders and other ways a player walks there); the
 * tiles themselves are in each floor's `subareas-<z>.json` (`SubareaFloorFile`), `floors` sums
 * them up.
 */
export type MapSubarea = {
  id: number
  name: string
  /** CipSoft map.dat alias (e.g. "Hero Cave" for "Edron Northern Ruins"), when distinct from `name`. */
  alias?: string
  /** The area listing it (the first, for one listed by several). */
  area: number
  /** map.dat's label (floor 7), if it has one. */
  label: MapTile | null
  /** The floors it has a shape on, top first. */
  floors: MapSubareaFloor[]
  /** Its walkable tiles on every floor, as `scrapers/subareas` estimates them; null when nothing
   * places it. */
  size: { tiles: number; basis: SubareaBasis } | null
  /** Catalog key and spawn count (world map spawns standing in the subarea, any floor), most
   * first; then, with count 0, the monsters only TibiaWiki's locations put there. The one list
   * of a subarea's monsters. */
  monsters: [string, number][]
}
/** `[name, x, y, z, subarea id, look]`; `look` is `[look type, head, body, legs, feet, addons]`,
 * absent when an NPC's outfit isn't known. */
export type MapNpc = [string, number, number, number, number, number[]?]
/** `areas.json`: the Cyclopedia map's areas, subareas and NPCs (the client's `map.dat`), for the map. */
/** Where a travelling NPC can stand: Rashid by weekday (`day`, 0 Sunday, from server save to server
 * save), Yasir in one of a few towns while the Oriental Trader mini world change is on. */
export type MapTravelerSpot = { at: MapTile; town: string; day?: number; /** The subarea its tile is in, if any. */ sub?: number }
export type MapTraveler = { name: string; look: number[] | null; spots: MapTravelerSpot[] }
/** `subareas-<z>.json`: which subarea every tile of floor `z` is in, from tile (`x0`, `y0`): flat
 * `dy, dx, length, id` runs, row by row (`dy` rows down from the previous run's row, `dx` tiles
 * right from the previous run's end in the same row, else from column 0). Lazy-loaded per floor. */
export type SubareaFloorFile = { z: number; x0: number; y0: number; runs: number[] }
export type AreasFile = {
  source: { map: string; spawns: string; npcs: string }
  areas: MapArea[]
  subareas: MapSubarea[]
  npcs: MapNpc[]
  /** NPCs that move around (not in `npcs`, which are where the map has them). */
  travelers: MapTraveler[]
}
