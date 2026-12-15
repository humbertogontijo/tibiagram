import { describe, expect, test } from 'bun:test'
import { chargesNeeded, loyaltyBonus, skillAfter, weaponMix } from './exercise'

const base = { percentLeft: 100, loyaltyPoints: 0, houseDummy: false, doubleEvent: false }

describe('exercise training (TibiaWiki "Exercise Weapons" examples: one lasting weapon)', () => {
  test('knight melee 15 reaches ~66', () => {
    expect(skillAfter({ ...base, vocation: 'Knight', skill: 'melee', from: 15 }, 14_400)).toBeCloseTo(66.05, 1)
  })
  test('druid magic level 1 reaches 66', () => {
    expect(Math.floor(skillAfter({ ...base, vocation: 'Druid', skill: 'magic', from: 1 }, 14_400))).toBe(66)
  })
  test('paladin magic level 1 reaches ~22.8', () => {
    expect(skillAfter({ ...base, vocation: 'Paladin', skill: 'magic', from: 1 }, 14_400)).toBeCloseTo(22.82, 1)
  })
  test('knight magic level 1 reaches 8 and about a third', () => {
    const s = skillAfter({ ...base, vocation: 'Knight', skill: 'magic', from: 1 }, 14_400)
    expect(Math.floor(s)).toBe(8)
  })
  test('the offensive skills take the same time from 100 to 101', () => {
    const sword = chargesNeeded({ ...base, vocation: 'Knight', skill: 'melee', from: 100, to: 101 })
    const dist = chargesNeeded({ ...base, vocation: 'Paladin', skill: 'distance', from: 100, to: 101 })
    const ml = chargesNeeded({ ...base, vocation: 'Druid', skill: 'magic', from: 100, to: 101 })
    expect(sword).toBe(36_896)
    expect(Math.abs(dist - sword)).toBeLessThan(50)
    expect(Math.abs(ml - sword) / sword).toBeLessThan(0.01)
  })
  test('bonuses divide the charges; % left counts', () => {
    const t = { ...base, vocation: 'Knight' as const, skill: 'melee' as const, from: 100, to: 101 }
    const plain = chargesNeeded(t)
    expect(chargesNeeded({ ...t, doubleEvent: true })).toBe(Math.ceil(plain / 2))
    expect(chargesNeeded({ ...t, houseDummy: true })).toBeCloseTo(plain / 1.1, -1)
    expect(chargesNeeded({ ...t, percentLeft: 50 })).toBeCloseTo(plain / 2, -1)
    expect(chargesNeeded({ ...t, to: 100 })).toBe(0)
  })
  test('loyalty: +5% per 360 points, at most +50%', () => {
    expect(loyaltyBonus(0)).toBe(1)
    expect(loyaltyBonus(719)).toBe(1.05)
    expect(loyaltyBonus(10_000)).toBe(1.5)
  })
})

describe('weaponMix', () => {
  test('fewest charges left over, then fewest weapons', () => {
    expect(weaponMix(500)).toMatchObject({ lasting: 0, durable: 0, regular: 1, charges: 500, gold: 434_028, coins: 25 })
    expect(weaponMix(1_800)).toMatchObject({ durable: 1, regular: 0, charges: 1_800 })
    expect(weaponMix(14_400)).toMatchObject({ lasting: 1, durable: 0, regular: 0 })
    expect(weaponMix(36_896)).toMatchObject({ lasting: 2, durable: 2, regular: 9, charges: 36_900 })
    expect(weaponMix(0)).toMatchObject({ charges: 0, gold: 0 })
  })
})
