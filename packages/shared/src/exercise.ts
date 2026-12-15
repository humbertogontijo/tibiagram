/**
 * Exercise weapons: how many charges take a skill from where it is to a target, and the weapons to
 * buy for them. Facts from TibiaWiki ("Formulae", "Exercise Weapons", the weapons' item pages,
 * "Loyalty System"), gathered in `docs/research/exercise-weapons.md`.
 *
 * Points to go from skill N to N+1 are `A * b^(N - c)`: A by skill, b by vocation and skill, c the
 * skill's start (0 for magic level, 10 for the rest). A charge gives a fixed number of points per
 * skill, times the dummy (×1.1 for a house dummy), a double skill event (×2) and loyalty
 * (+5% per 360 points, at most +50%). Loyalty scales the skill points, so the skill shown in the game
 * (with loyalty) is the one put in and got out.
 */

export const VOCATIONS = ['Knight', 'Paladin', 'Sorcerer', 'Druid', 'Monk'] as const
export type Vocation = (typeof VOCATIONS)[number]

export const SKILLS = ['magic', 'melee', 'fist', 'distance', 'shielding'] as const
export type Skill = (typeof SKILLS)[number]

/** A per skill (the same for every vocation). */
const A: Record<Skill, number> = { magic: 1600, melee: 50, fist: 50, distance: 30, shielding: 100 }
/** Where each skill starts. */
export const SKILL_START: Record<Skill, number> = { magic: 0, melee: 10, fist: 10, distance: 10, shielding: 10 }

/** b per vocation and skill. */
const B: Record<Vocation, Record<Skill, number>> = {
  Knight: { magic: 3.0, melee: 1.1, fist: 1.1, distance: 1.4, shielding: 1.1 },
  Paladin: { magic: 1.4, melee: 1.2, fist: 1.2, distance: 1.1, shielding: 1.1 },
  Sorcerer: { magic: 1.1, melee: 2.0, fist: 1.5, distance: 2.0, shielding: 1.5 },
  Druid: { magic: 1.1, melee: 1.8, fist: 1.5, distance: 1.8, shielding: 1.5 },
  Monk: { magic: 1.25, melee: 1.4, fist: 1.1, distance: 1.5, shielding: 1.15 },
}

/** Points one charge gives: melee and wraps 7.2 tries, a bow 4.32, a shield 14.4, a rod or wand 600 mana. */
export const POINTS_PER_CHARGE: Record<Skill, number> = { magic: 600, melee: 7.2, fist: 7.2, distance: 4.32, shielding: 14.4 }

/** Seconds per charge. */
export const SECONDS_PER_CHARGE = 2

/** The weapons for sale, the same for every kind (sword, axe, club, wraps, bow, shield, rod, wand). */
export const WEAPONS = [
  { tier: 'lasting', charges: 14_400, gold: 12_500_000, coins: 720 },
  { tier: 'durable', charges: 1_800, gold: 1_562_500, coins: 90 },
  { tier: 'regular', charges: 500, gold: 434_028, coins: 25 },
] as const
export type WeaponTier = (typeof WEAPONS)[number]['tier']

/** Points to go from `skill` to `skill + 1`. */
export function pointsFor(voc: Vocation, skill: Skill, level: number): number {
  return A[skill] * B[voc][skill] ** (level - SKILL_START[skill])
}

/** Points spent to reach `level` from the start. */
export function totalPoints(voc: Vocation, skill: Skill, level: number): number {
  const b = B[voc][skill]
  return (A[skill] * (b ** (level - SKILL_START[skill]) - 1)) / (b - 1)
}

/** The skill (with the fraction done towards the next) that `points` reaches. */
export function skillAt(voc: Vocation, skill: Skill, points: number): number {
  const b = B[voc][skill]
  const level = Math.floor(Math.log((points * (b - 1)) / A[skill] + 1) / Math.log(b) + 1e-9) + SKILL_START[skill]
  return level + (points - totalPoints(voc, skill, level)) / pointsFor(voc, skill, level)
}

/** Loyalty's multiplier on skill points: +5% per 360 points, at most +50%. */
export const loyaltyBonus = (loyaltyPoints: number) => 1 + 0.05 * Math.min(10, Math.floor(Math.max(0, loyaltyPoints) / 360))

export type Training = {
  vocation: Vocation
  skill: Skill
  /** The skill as the game shows it. */
  from: number
  /** The client's "% left" to the next skill (100: just reached `from`). */
  percentLeft: number
  to: number
  loyaltyPoints: number
  /** A house (Demon, Ferumbras, Monk) exercise dummy: ×1.1. */
  houseDummy: boolean
  /** A double skill event: ×2. */
  doubleEvent: boolean
}

/** Charges to get from `from` (with `percentLeft` to go) to `to`; 0 when already there. */
export function chargesNeeded(t: Training): number {
  if (t.to <= t.from) return 0
  const loyalty = loyaltyBonus(t.loyaltyPoints)
  // Displayed skill = skill of (base points × loyalty): the curve is walked in displayed points, a
  // charge giving its points times loyalty.
  const done = (100 - Math.min(100, Math.max(0, t.percentLeft))) / 100
  const now = totalPoints(t.vocation, t.skill, t.from) + done * pointsFor(t.vocation, t.skill, t.from)
  const need = totalPoints(t.vocation, t.skill, t.to) - now
  const per = POINTS_PER_CHARGE[t.skill] * loyalty * (t.houseDummy ? 1.1 : 1) * (t.doubleEvent ? 2 : 1)
  return Math.max(0, Math.ceil(need / per - 1e-9))
}

/** What `charges` charges do from the same start: the skill reached (with its fraction). */
export function skillAfter(t: Omit<Training, 'to'>, charges: number): number {
  const loyalty = loyaltyBonus(t.loyaltyPoints)
  const done = (100 - Math.min(100, Math.max(0, t.percentLeft))) / 100
  const now = totalPoints(t.vocation, t.skill, t.from) + done * pointsFor(t.vocation, t.skill, t.from)
  const per = POINTS_PER_CHARGE[t.skill] * loyalty * (t.houseDummy ? 1.1 : 1) * (t.doubleEvent ? 2 : 1)
  return skillAt(t.vocation, t.skill, now + charges * per)
}

export type WeaponMix = { lasting: number; durable: number; regular: number; charges: number; gold: number; coins: number }

/**
 * The weapons to buy for `charges`: every tier costs the same per charge (in gold and in coins), so
 * the cheapest mix is the one with the fewest charges left over, then the fewest weapons.
 */
export function weaponMix(charges: number): WeaponMix {
  const [L, D, R] = WEAPONS
  let best: WeaponMix | null = null
  const base = Math.floor(charges / L.charges)
  for (let l = Math.max(0, base - 1); l <= base + 1; l++)
    for (let d = 0; d <= Math.ceil(L.charges / D.charges); d++) {
      const left = charges - l * L.charges - d * D.charges
      const r = Math.max(0, Math.ceil(left / R.charges))
      const got = l * L.charges + d * D.charges + r * R.charges
      if (got < charges) continue
      const mix = {
        lasting: l,
        durable: d,
        regular: r,
        charges: got,
        gold: l * L.gold + d * D.gold + r * R.gold,
        coins: l * L.coins + d * D.coins + r * R.coins,
      }
      if (!best || mix.charges < best.charges || (mix.charges === best.charges && l + d + r < best.lasting + best.durable + best.regular)) best = mix
    }
  return best!
}
