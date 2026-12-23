import { describe, expect, it } from 'bun:test'
import { emptyUserSettings, followHouse, houseFollowed, newHouseRule, unfollowHouse } from './rules'
import type { DynamicClientSettings } from './types'

const house = { houseId: 10, world: 'Antica', town: 'Thais', isGuildHall: false }
const max = (maximumHouseNotificationRules: number, maxLength = 12) =>
  ({ maximumHouseNotificationRules, ruleNameValidationParameters: { maxLength, validationRegex: '' } }) as DynamicClientSettings

describe('following a house', () => {
  it('makes a rule for the town, then adds the next houses to it', () => {
    const one = followHouse(emptyUserSettings(), house, max(1))!
    expect(one.houseNotificationRules).toMatchObject([{ ruleName: 'Houses Thais', world: 'Antica', town: 'Thais', isGuildHall: false, houseIds: [10], isEnabled: true }])
    expect(houseFollowed(one, 'antica', 10)).toBe(true)
    expect(houseFollowed(one, 'Bona', 10)).toBe(false)
    const two = followHouse(one, { ...house, houseId: 11 }, max(1))!
    expect(two.houseNotificationRules.map((r) => r.houseIds)).toEqual([[10, 11]])
    expect(followHouse(two, house, max(1))).toBe(two)
    // Another kind, town or world needs its own rule; there are none left.
    expect(followHouse(two, { ...house, houseId: 12, isGuildHall: true }, max(1))).toBeNull()
    expect(followHouse(two, { ...house, world: 'Bona' }, max(2, 6))!.houseNotificationRules[1]!.ruleName).toBe('Houses')
  })

  it("leaves alone a rule that is off or doesn't tell about both", () => {
    const off = { ...newHouseRule('Antica', 'Thais', false, [10]), isEnabled: false }
    const auctions = { ...newHouseRule('Antica', 'Thais', false, [11]), houseOwnerChanged: 'none' as const }
    const settings = { ...emptyUserSettings(), houseNotificationRules: [off, auctions] }
    expect(houseFollowed(settings, 'Antica', 10)).toBe(false)
    expect(houseFollowed(settings, 'Antica', 11)).toBe(true)
    const next = followHouse(settings, house, null)!
    expect(next.houseNotificationRules.slice(0, 2)).toEqual([off, auctions])
    expect(next.houseNotificationRules[2]!.houseIds).toEqual([10])
    expect(unfollowHouse(next, 'Antica', 10).houseNotificationRules).toEqual([off, auctions])
  })

  it('takes the house out of its rule, and the rule with its last house', () => {
    const settings = { ...emptyUserSettings(), houseNotificationRules: [newHouseRule('Antica', 'Thais', false, [10, 11])] }
    const left = unfollowHouse(settings, 'Antica', 10)
    expect(left.houseNotificationRules.map((r) => r.houseIds)).toEqual([[11]])
    expect(unfollowHouse(left, 'Antica', 11).houseNotificationRules).toEqual([])
  })
})
