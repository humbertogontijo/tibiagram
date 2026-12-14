import { describe, expect, test } from 'bun:test'
import { STEP_MAX } from '../data/catalog'
import { testCatalog } from '../data/catalog.fixtures'
import { newCharacter } from '../data/characters'
import { achievementGoal, goalProgress, goalScope } from './achievementProgress'

const catalog = testCatalog({
  bestiary: [
    { key: 'rat', name: 'Rat', holders: 1, class: 'Mammal', difficulty: 'Harmless', steps: [] },
    { key: 'wolf', name: 'Wolf', holders: 1, class: 'Mammal', difficulty: 'Easy', steps: [] },
    { key: 'bear', name: 'Bear', holders: 1, class: 'Mammal', difficulty: 'Easy', steps: [] },
    { key: 'ghost', name: 'Ghost', holders: 1, class: 'Undead', difficulty: 'Medium', steps: [] },
    { key: 'dragon', name: 'Dragon', holders: 1, class: 'Dragon', difficulty: 'Challenging', steps: [] },
  ],
})

/** A character with these entries complete and these Animus Masteries. */
const char = (done: string[], animus: string[] = []) => ({
  ...newCharacter({ name: 'Tester' }),
  bestiary: done,
  steps: { bestiary: Object.fromEntries(done.map((k) => [k, STEP_MAX.bestiary])) },
  animus,
})

describe('Cyclopedia achievements', () => {
  test('only ids we know have a goal', () => {
    expect(achievementGoal('433')).toEqual({ kind: 'difficulty', difficulty: 'Medium', need: 100 })
    expect(achievementGoal('1')).toBeNull()
  })

  test('difficulty goals count that exact difficulty, completed only', () => {
    const little = achievementGoal('430')!
    expect(goalScope(catalog, little)).toEqual({ pool: 2, need: 10 })
    // Harmless doesn't count as easy; an entry short of its last step doesn't count.
    const c = { ...char(['rat', 'wolf']), bestiary: ['rat', 'wolf', 'bear'] }
    expect(goalProgress(catalog, little, c)).toEqual({ done: 1, need: 10 })
  })

  test('Hunting Permit counts any completed entry', () => {
    expect(goalProgress(catalog, achievementGoal('436')!, char(['dragon']))).toEqual({ done: 1, need: 1 })
  })

  test('Soul Crusher counts classes with an Animus Mastery', () => {
    const soul = achievementGoal('554')!
    expect(goalScope(catalog, soul)).toEqual({ pool: 3, need: 3 })
    expect(goalProgress(catalog, soul, char([], ['rat', 'wolf', 'ghost']))).toEqual({ done: 2, need: 3 })
  })
})
