/**
 * The Wheel of Destiny as the Tibia client models it: 36 slices on a 6×6 grid, nine per domain
 * (quarter), points spent from the four centre slices outwards along full slices; each slice's
 * dedication (small) perk per point and its conviction (medium) perk once full; each domain's
 * revelation (large) perk by stage; eight gem vessels unlocked by Gem Vessel slices; and the gem
 * mods' effects by Fragment Workshop grade. A port of the client's rules (grid path solver, perk
 * totals, active mods), so the planner agrees with the game.
 *
 * Vocation index: 0 knight, 1 paladin, 2 sorcerer, 3 druid, 4 monk (the client's wheel order).
 * Grades: 0..3 (I..IV), by mod id; a mod not listed is grade I.
 */
import { BASIC_MODS, SUPREME_AUGMENTATIONS, SUPREME_CATEGORIES, TILES } from './tables'

export const SLOT_COUNT = 36
export const DOMAIN_COUNT = 4
export const VESSEL_COUNT = 8
export const REQUIRED_LEVEL = 51
export const VESSEL_PERK = 37
export const MASTERY_INCREASE_PERK = 46
const MASTERY_INCREASE_POINTS = 125
/** Each vessel's gem quality (vessels unlock in index order). */
export const VESSEL_QUALITIES = [0, 1, 2, 0, 2, 1, 2, 2] as const
export const BASIC_MOD_COUNT = BASIC_MODS.length
export const SUPREME_MOD_COUNT = SUPREME_CATEGORIES.length

export type Vocation = 0 | 1 | 2 | 3 | 4
export const VOCATIONS: readonly Vocation[] = [0, 1, 2, 3, 4]

/** Gem quality: 0 lesser (one basic mod), 1 regular (two), 2 greater (two and a supreme mod). */
export type Gem = { quality: 0 | 1 | 2; domain: number; basic1: number; basic2: number; supreme: number }

/** A wheel configuration: the vocation, the points of the 36 slices and the gem in each vessel. */
export type Wheel = { vocation: Vocation; points: number[]; vessels: (Gem | null)[] }

/** Mod grades (0..3) by mod id. */
export type Grades = { basic: Record<number, number>; supreme: Record<number, number> }

export const emptyWheel = (vocation: Vocation): Wheel => ({
  vocation,
  points: Array(SLOT_COUNT).fill(0),
  vessels: Array(VESSEL_COUNT).fill(null),
})

export const emptyGrades = (): Grades => ({ basic: {}, supreme: {} })

// ---- the grid ---------------------------------------------------------------------------------

export const maxPoints = (slot: number) => TILES[slot]![0]
export const smallPerk = (slot: number, voc: Vocation) => TILES[slot]![1][voc]!
export const mediumPerk = (slot: number, voc: Vocation) => TILES[slot]![2][voc]!

/** Each domain's revelation perk by vocation. */
const LARGE_PERKS = [
  [0, 0, 0, 0, 0],
  [1, 4, 7, 11, 13],
  [2, 5, 8, 10, 14],
  [3, 6, 9, 12, 15],
] as const
export const largePerk = (domain: number, voc: Vocation) => LARGE_PERKS[domain]![voc]

export const CENTRE_SLOTS = [14, 15, 20, 21] as const

/** Each domain's slices from the centre out (domain 0 top left, 1 top right, 2 bottom left, 3 bottom right). */
export const DOMAIN_SLOTS = [
  [14, 13, 12, 8, 7, 6, 2, 1, 0],
  [15, 16, 17, 9, 10, 11, 3, 4, 5],
  [20, 19, 18, 26, 25, 24, 32, 31, 30],
  [21, 22, 23, 27, 28, 29, 33, 34, 35],
] as const

export const domainOfSlot = (slot: number) => DOMAIN_SLOTS.findIndex((d) => (d as readonly number[]).includes(slot))

/** Neighbours across the domain borders that aren't orthogonal grid neighbours. */
const EXTRA_LINKS: [number, number][] = [
  [1, 6], [2, 7], [3, 10], [4, 11], [6, 1], [7, 2], [7, 12], [8, 13], [9, 16], [10, 3], [10, 17],
  [11, 4], [12, 7], [13, 8], [16, 9], [17, 10], [18, 25], [19, 26], [22, 27], [23, 28], [24, 31],
  [25, 18], [25, 32], [26, 19], [27, 22], [28, 23], [28, 33], [29, 34], [31, 24], [32, 25], [33, 28], [34, 29],
]

/** Each slice's neighbours: up, right, down, left on the grid, then the links across domain borders. */
const NEIGHBOURS: number[][] = Array.from({ length: SLOT_COUNT }, (_, s) => {
  const n: number[] = []
  if (s > 5) n.push(s - 6)
  if (s % 6 < 5) n.push(s + 1)
  if (s < 30) n.push(s + 6)
  if (s % 6 > 0) n.push(s - 1)
  for (const [from, to] of EXTRA_LINKS) if (from === s) n.push(to)
  return n
})

const isFull = (points: readonly number[], slot: number) => points[slot]! >= maxPoints(slot)

/**
 * The full slices joined to a centre slice through full slices. A slice with points is connected
 * when it's a centre slice or next to one of these (the client's path solver, in closed form).
 */
function connectedFull(points: readonly number[]): Set<number> {
  const reached = new Set<number>()
  const queue: number[] = CENTRE_SLOTS.filter((s) => isFull(points, s))
  for (const s of queue) reached.add(s)
  while (queue.length) {
    const s = queue.shift()!
    for (const n of NEIGHBOURS[s]!)
      if (!reached.has(n) && isFull(points, n)) {
        reached.add(n)
        queue.push(n)
      }
  }
  return reached
}

/** No slice above its maximum, and every slice with points a centre slice or next to a connected full one. */
export function isValid(points: readonly number[]): boolean {
  if (points.some((p, s) => p < 0 || p > maxPoints(s))) return false
  const reached = connectedFull(points)
  return points.every(
    (p, s) => p === 0 || (CENTRE_SLOTS as readonly number[]).includes(s) || NEIGHBOURS[s]!.some((n) => reached.has(n)),
  )
}

/** The slice can take points: it has some, or filling it keeps the grid valid. */
export function isUnlocked(points: readonly number[], slot: number): boolean {
  if (points[slot]! > 0) return true
  const filled = [...points]
  filled[slot] = maxPoints(slot)
  return isValid(filled)
}

/** Points can be taken from the slice without cutting another slice off the centre. */
export function canDecrease(points: readonly number[], slot: number): boolean {
  if (!isFull(points, slot)) return points[slot]! > 0
  const cleared = [...points]
  cleared[slot] = 0
  return isValid(cleared)
}

/**
 * The slice's points moved by `delta` as far as the rules let them: up to its maximum and the
 * points left, down to 0 while no other slice depends on it being full. Null when nothing changes.
 */
export function stepSlice(points: readonly number[], slot: number, delta: number, left: number): number[] | null {
  const now = points[slot]!
  let next = now
  if (delta > 0) {
    if (!isUnlocked(points, slot)) return null
    next = Math.min(maxPoints(slot), now + delta, now + Math.max(0, left))
  } else if (delta < 0) {
    if (!canDecrease(points, slot)) return null
    next = Math.max(0, now + delta)
    // Below full, the slices that depend on it must still reach the centre.
    if (isFull(points, slot) && next < now) {
      const trial = [...points]
      trial[slot] = next
      if (!isValid(trial)) return null
    }
  }
  if (next === now) return null
  const out = [...points]
  out[slot] = next
  return out
}

export const spentPoints = (points: readonly number[]) => points.reduce((a, b) => a + b, 0)
export const totalMaxPoints = () => TILES.reduce((a, t) => a + t[0], 0)

/** The promotion points a level gives: one per level from 51. */
export const levelPoints = (level: number) => Math.max(0, Math.floor(level) - (REQUIRED_LEVEL - 1))

// ---- perks ------------------------------------------------------------------------------------

/** Small perks: 0 life, 1 mana, 2 life and mana, 3 capacity, 4 mitigation. */
const LIFE_PER_POINT = [3, 2, 1, 1, 2]
const MANA_PER_POINT = [1, 3, 6, 6, 2]
const CAPACITY_PER_POINT = [5, 4, 2, 2, 5]
const MITIGATION_PER_POINT = 0.075

/** The grid's dedication totals: hit points, mana, capacity and mitigation (percent). */
export function smallPerkTotals(points: readonly number[], voc: Vocation) {
  let life = 0
  let mana = 0
  let cap = 0
  let mit = 0
  points.forEach((p, s) => {
    const perk = smallPerk(s, voc)
    if (perk === 0 || perk === 2) life += p
    if (perk === 1 || perk === 2) mana += p
    if (perk === 3) cap += p
    if (perk === 4) mit += p
  })
  return {
    life: life * LIFE_PER_POINT[voc]!,
    mana: mana * MANA_PER_POINT[voc]!,
    capacity: cap * CAPACITY_PER_POINT[voc]!,
    mitigation: Math.floor(mit * MITIGATION_PER_POINT * 100) / 100,
  }
}

/** A dedication perk's value for some points on one slice. */
export function smallPerkValue(perk: number, points: number, voc: Vocation): { life?: number; mana?: number; capacity?: number; mitigation?: number } {
  if (perk === 0) return { life: points * LIFE_PER_POINT[voc]! }
  if (perk === 1) return { mana: points * MANA_PER_POINT[voc]! }
  if (perk === 2) return { life: points * LIFE_PER_POINT[voc]!, mana: points * MANA_PER_POINT[voc]! }
  if (perk === 3) return { capacity: points * CAPACITY_PER_POINT[voc]! }
  return { mitigation: points * MITIGATION_PER_POINT }
}

/** How many full slices carry the conviction perk. */
export function mediumPerkCount(points: readonly number[], perk: number, voc: Vocation): number {
  let n = 0
  for (let s = 0; s < SLOT_COUNT; s++) if (mediumPerk(s, voc) === perk && isFull(points, s)) n++
  return n
}

/** The conviction perks that augment spells (two levels each). */
export const isAugmentedPerk = (perk: number) => perk >= 0 && perk < 46 && (0x3e13ef7c7c00 / 2 ** perk) % 2 >= 1

/** Gem Vessel slices filled: how many vessels are open. */
export function unlockedVesselCount(points: readonly number[], voc: Vocation): number {
  return Math.min(mediumPerkCount(points, VESSEL_PERK, voc), VESSEL_COUNT)
}

const THRESHOLDS = [0, 250, 500, 1000] as const
export const revelationThreshold = (stage: number) => THRESHOLDS[Math.max(0, Math.min(3, stage))]!
export const revelationStage = (points: number) => (points < 250 ? 0 : points < 500 ? 1 : points < 1000 ? 2 : 3)
/** Damage and healing a revelation stage adds. */
export const stageDamageHealing = (stage: number) => [0, 4, 9, 20][Math.max(0, Math.min(3, stage))]!

const REVELATION_MASTERY_BONUS = [150, 165, 180, 225] as const
/** Supreme revelation mastery mods and the revelation perk each raises. */
const REVELATION_MASTERY_PERKS: [number, number][] = [
  [5, 0], [0x15, 3], [0x16, 1], [0x17, 2], [0x27, 6], [0x28, 4], [0x29, 5], [0x38, 9],
  [0x39, 7], [0x3a, 8], [0x49, 12], [0x4a, 11], [0x4b, 10], [0x5b, 15], [0x5c, 13], [0x5d, 14],
]
export const revelationMasteryPerk = (mod: number) => REVELATION_MASTERY_PERKS.find(([m]) => m === mod)?.[1] ?? -1
export const revelationMasteryBonus = (grade: number) => REVELATION_MASTERY_BONUS[Math.max(0, Math.min(3, grade))]!

export const grade = (grades: Record<number, number>, mod: number) => grades[mod] ?? 0

/** The gems that count: in an unlocked vessel of their quality. */
function activeGems(wheel: Wheel): Gem[] {
  const open = unlockedVesselCount(wheel.points, wheel.vocation)
  const out: Gem[] = []
  for (let v = 0; v < open; v++) {
    const gem = wheel.vessels[v]
    if (gem && gem.quality === VESSEL_QUALITIES[v]) out.push(gem)
  }
  return out
}

/** A domain's revelation points: its slices, +125 per full Revelation Mastery slice, and supreme revelation mastery gems; at most 1000. */
export function revelationPoints(wheel: Wheel, grades: Grades, domain: number): number {
  const voc = wheel.vocation
  let total = 0
  for (const s of DOMAIN_SLOTS[domain]!) {
    total += wheel.points[s]!
    if (mediumPerk(s, voc) === MASTERY_INCREASE_PERK && isFull(wheel.points, s)) total += MASTERY_INCREASE_POINTS
  }
  const perk = largePerk(domain, voc)
  for (const gem of activeGems(wheel))
    if (gem.quality === 2 && revelationMasteryPerk(gem.supreme) === perk) total += revelationMasteryBonus(grade(grades.supreme, gem.supreme))
  return Math.max(0, Math.min(1000, total))
}

// ---- gems and mods ----------------------------------------------------------------------------

export const hasBasicMod = (mod: number) => mod >= 0 && mod < BASIC_MOD_COUNT && BASIC_MODS[mod]!.length > 0
export const supremeCategory = (mod: number) => SUPREME_CATEGORIES[mod] ?? -1
export const supremeAugmentations = (mod: number) => SUPREME_AUGMENTATIONS.filter((a) => a[0] === mod)

/** Cooldown augmentations that also grant momentum, by grade. */
const MOMENTUM_MODS = [6, 7, 0x18, 0x24, 0x25, 0x2a, 0x2b, 0x3b, 0x3c, 0x4c, 0x58, 0x59]
const MOMENTUM_BY_GRADE = [0, 0.33, 0.66, 1] as const
export const isMomentumMod = (mod: number) => MOMENTUM_MODS.includes(mod)
export const momentumByGrade = (g: number) => MOMENTUM_BY_GRADE[Math.max(0, Math.min(3, g))]!

/** Dodge, critical extra damage, life leech and mana leech (supreme mods 0..3) by grade. */
const SUPREME_STAT_BY_GRADE = [
  [0.28, 0.31, 0.34, 0.42],
  [2, 2.2, 2.4, 3],
  [2, 2.2, 2.4, 3],
  [0.8, 0.88, 0.96, 1.2],
] as const
export const supremeStatValue = (mod: number, g: number) => SUPREME_STAT_BY_GRADE[mod]?.[Math.max(0, Math.min(3, g))] ?? 0

/** A supreme mod a vocation's gems can roll. */
export function supremeModForVocation(mod: number, voc: Vocation): boolean {
  if ((mod >= 0 && mod <= 3) || mod === 5) return true
  if (mod === 4) return voc === 2 || voc === 3
  if ((mod >= 0x06 && mod <= 0x17) || (mod >= 0x5e && mod <= 0x61)) return voc === 0
  if ((mod >= 0x18 && mod <= 0x29) || (mod >= 0x62 && mod <= 0x65)) return voc === 1
  if ((mod >= 0x2a && mod <= 0x3a) || (mod >= 0x66 && mod <= 0x69)) return voc === 2
  if ((mod >= 0x3b && mod <= 0x4b) || (mod >= 0x6a && mod <= 0x6d)) return voc === 3
  if ((mod >= 0x4c && mod <= 0x5d) || (mod >= 0x6e && mod <= 0x71)) return voc === 4
  return false
}

/** The mods of a gem: [kind, id] in the client's order (basic, second basic, supreme). */
export function gemMods(gem: Gem): ['basic' | 'supreme', number][] {
  const out: ['basic' | 'supreme', number][] = [['basic', gem.basic1]]
  if (gem.quality >= 1) out.push(['basic', gem.basic2])
  if (gem.quality >= 2) out.push(['supreme', gem.supreme])
  return out
}

/** One basic-mod stat's value for a gem at its mods' grades. */
function gemBasicStat(gem: Gem, grades: Grades, stat: number, voc: Vocation): number {
  const sum = (mod: number) => {
    let total = 0
    for (const [s, values] of BASIC_MODS[mod] ?? []) if (s === stat) total += values[voc]![grade(grades.basic, mod)]!
    return total
  }
  return sum(gem.basic1) + (gem.quality >= 1 ? sum(gem.basic2) : 0)
}

/** Basic stats: 0..8 resistances (physical, holy, death, fire, earth, ice, energy, mana drain, life drain), 9 mitigation, 10 life, 11 mana, 12 capacity. */
export const BASIC_STAT_COUNT = 13

export type Augmentation = { mod: number; spellId: number; augType: number; value: number; count: number }

/** What the socketed gems add, as the client's summary counts it. */
export type ActiveMods = {
  /** By basic stat; resistances capped at 30%. */
  basicStats: [number, number][]
  /** Dodge, critical extra damage, life leech, mana leech (supreme mods 0..3). */
  supremeStats: [number, number][]
  /** Spell augmentations of the greater gems, summed per (mod, spell, type). */
  augmentations: Augmentation[]
  /** Revelation masteries: the perk, the bonus, the mod. */
  revelations: { perk: number; bonus: number; mod: number }[]
  /** Damage and healing from the open vessels. */
  damageHealing: number
  momentum: number
}

export function activeMods(wheel: Wheel, grades: Grades): ActiveMods {
  const voc = wheel.vocation
  const open = unlockedVesselCount(wheel.points, voc)
  const active = activeGems(wheel)
  const greater: Gem[] = []
  for (let v = 0; v < open; v++) {
    const gem = wheel.vessels[v]
    if (VESSEL_QUALITIES[v] === 2 && gem && gem.quality === 2) greater.push(gem)
  }

  const stats = new Set<number>()
  for (const gem of wheel.vessels) {
    if (!gem) continue
    for (const mod of [gem.basic1, gem.quality >= 1 ? gem.basic2 : -1])
      for (const [stat] of BASIC_MODS[mod] ?? []) stats.add(stat)
  }
  const basicStats: [number, number][] = []
  for (const stat of [...stats].sort((a, b) => a - b)) {
    let value = 0
    for (const gem of active) value += gemBasicStat(gem, grades, stat, voc)
    if (stat < 9 && value > 30) value = 30
    if (Math.abs(value) > 1e-5) basicStats.push([stat, value])
  }

  const supremeStats: [number, number][] = []
  for (let mod = 0; mod < 4; mod++) {
    let value = 0
    for (const gem of active) if (gem.quality === 2 && gem.supreme === mod) value += supremeStatValue(mod, grade(grades.supreme, mod))
    if (value) supremeStats.push([mod, value])
  }

  const augmentations: Augmentation[] = []
  for (const gem of greater) {
    const mod = gem.supreme
    const g = grade(grades.supreme, mod)
    for (const [, spellId, augType, values] of supremeAugmentations(mod)) {
      const value = values[g]!
      if (!value) continue
      let a = augmentations.find((x) => x.mod === mod && x.spellId === spellId && x.augType === augType)
      if (!a) augmentations.push((a = { mod, spellId, augType, value: 0, count: 0 }))
      a.value += value
      a.count++
    }
  }
  augmentations.sort((a, b) => a.mod - b.mod || a.spellId - b.spellId || a.augType - b.augType)

  const revelations: ActiveMods['revelations'] = []
  for (const gem of greater) {
    const perk = revelationMasteryPerk(gem.supreme)
    if (perk < 0 || revelations.some((r) => r.perk === perk)) continue
    let bonus = 0
    for (const other of active)
      if (other.quality === 2 && revelationMasteryPerk(other.supreme) === perk) bonus += revelationMasteryBonus(grade(grades.supreme, other.supreme))
    revelations.push({ perk, bonus, mod: gem.supreme })
  }

  let momentum = 0
  for (const gem of active)
    if (gem.quality === 2 && supremeModForVocation(gem.supreme, voc) && isMomentumMod(gem.supreme))
      momentum += momentumByGrade(grade(grades.supreme, gem.supreme))

  return { basicStats, supremeStats, augmentations, revelations, damageHealing: open, momentum }
}

/** The gem goes into the vessel when its quality is the vessel's. */
export function socketGem(wheel: Wheel, vessel: number, gem: Gem | null): Wheel {
  if (gem && gem.quality !== VESSEL_QUALITIES[vessel]) return wheel
  const vessels = [...wheel.vessels]
  vessels[vessel] = gem
  return { ...wheel, vessels }
}

// ---- the Fragment Workshop ----------------------------------------------------------------------

/** Lesser (basic) or greater (supreme) fragments to raise a grade from `g` (0..2) to `g + 1`. */
export const fragmentCost = (g: number) => [5, 15, 30][g] ?? 0
export const basicGoldCost = (g: number) => [2_000_000, 5_000_000, 30_000_000][g] ?? 0
export const supremeGoldCost = (g: number) => [5_000_000, 12_500_000, 75_000_000][g] ?? 0
export const revealCost = (quality: number) => [125_000, 1_000_000, 6_000_000][quality] ?? 0
/**
 * Re-rolling one mod of a gem, by the mod's position (0, 1 basic; 2 supreme): gold, and lesser
 * fragments for the basic mods or greater fragments for the supreme one.
 */
export const reshapeCost = (position: number) => ({ gold: [125_000, 1_000_000, 5_000_000][position] ?? 0, fragments: position + 1 })
export const BONUS_STATS_PER_GRADE = 5

/** The workshop's bonus: +5 hit points, mana and capacity per grade step, +1 promotion point per grade IV mod. */
export function workshopBonus(grades: Grades): { stats: number; points: number } {
  let stats = 0
  let points = 0
  for (const g of [...Object.values(grades.basic), ...Object.values(grades.supreme)]) {
    stats += g * BONUS_STATS_PER_GRADE
    if (g === 3) points++
  }
  return { stats, points }
}

/** What raising a mod from one grade to another costs: fragments (lesser for basic, greater for supreme) and gold. */
export function upgradeCost(kind: 'basic' | 'supreme', from: number, to: number): { fragments: number; gold: number } {
  let fragments = 0
  let gold = 0
  for (let g = from; g < to; g++) {
    fragments += fragmentCost(g)
    gold += kind === 'basic' ? basicGoldCost(g) : supremeGoldCost(g)
  }
  return { fragments, gold }
}
