/**
 * Achievements the Cyclopedia grants by itself (Contender, Serious Contender, Soul Crusher, …): what
 * each counts, and how far a character has got, from its own bestiary data.
 */
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { bestiaryDone } from './progress'

/**
 * What an achievement counts. `difficulty`: completed bestiary entries of exactly that difficulty
 * (Harmless, Trivial and Challenging count toward none); `any`: completed entries of any difficulty;
 * `animusClasses`: bestiary classes with at least one Animus Mastery.
 */
export type AchievementGoal = { kind: 'difficulty'; difficulty: string; need: number } | { kind: 'any'; need: number } | { kind: 'animusClasses' }

/** By achievement client id. */
const GOALS: Record<string, AchievementGoal> = {
  '436': { kind: 'any', need: 1 }, // Hunting Permit
  '430': { kind: 'difficulty', difficulty: 'Easy', need: 10 }, // Little Adventure
  '431': { kind: 'difficulty', difficulty: 'Easy', need: 100 }, // Little Big Adventure
  '432': { kind: 'difficulty', difficulty: 'Medium', need: 10 }, // Contender
  '433': { kind: 'difficulty', difficulty: 'Medium', need: 100 }, // Serious Contender
  '434': { kind: 'difficulty', difficulty: 'Hard', need: 10 }, // Skilled Hunter
  '435': { kind: 'difficulty', difficulty: 'Hard', need: 100 }, // Master Hunter
  '554': { kind: 'animusClasses' }, // Soul Crusher
}

export const achievementGoal = (key: string): AchievementGoal | null => GOALS[key] ?? null

const classesOf = (catalog: Catalog) => new Set(catalog.bestiary.flatMap((e) => (e.class ? [e.class] : [])))

/** The bestiary entries that count toward it, and how many it takes. */
export function goalScope(catalog: Catalog, goal: AchievementGoal): { pool: number; need: number } {
  if (goal.kind === 'animusClasses') {
    const n = classesOf(catalog).size
    return { pool: n, need: n }
  }
  const pool = goal.kind === 'any' ? catalog.bestiary.length : catalog.bestiary.filter((e) => e.difficulty === goal.difficulty).length
  return { pool, need: goal.need }
}

/** How many the character has toward it, and how many it takes. */
export function goalProgress(catalog: Catalog, goal: AchievementGoal, c: Character): { done: number; need: number } {
  const { need } = goalScope(catalog, goal)
  if (goal.kind === 'animusClasses') {
    const animus = new Set(c.animus ?? [])
    const classes = new Set(catalog.bestiary.flatMap((e) => (e.class && animus.has(e.key) ? [e.class] : [])))
    return { done: classes.size, need }
  }
  const done = catalog.bestiary.filter(
    (e) => (goal.kind === 'any' || e.difficulty === goal.difficulty) && bestiaryDone(c, e.key),
  ).length
  return { done, need }
}
