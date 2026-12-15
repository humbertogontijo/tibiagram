import { describe, expect, test } from 'bun:test'
import { charmEffect } from './charmEffects'

describe('charmEffect', () => {
  test('fills in the grade’s percentage', () => {
    expect(charmEffect(0, 1)).toContain('a 5% chance')
    expect(charmEffect(0, 3)).toContain('a 11% chance')
  })
  test('writes fractions like the client', () => {
    expect(charmEffect(17, 1)).toBe('Increases your current life leech by 1.6%.')
    expect(charmEffect(18, 1)).toBe('Increases your current mana leech by 0.8%.')
  })
  test('clamps the grade and knows no unknown charm', () => {
    expect(charmEffect(8, 0)).toBe(charmEffect(8, 1))
    expect(charmEffect(99, 1)).toBeNull()
    expect(charmEffect(undefined, 1)).toBeNull()
  })
})
