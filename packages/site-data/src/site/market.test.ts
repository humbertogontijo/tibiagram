import { describe, expect, test } from 'bun:test'
import { siteMarket } from './market'

const ITEMS = [
  { id: 22118, name: 'Tibia Coins', npcBuy: null, npcSell: null },
  { id: 22721, name: 'Gold Token', npcBuy: null, npcSell: null },
  { id: 22516, name: 'Silver Token', npcBuy: null, npcSell: null },
  { id: 37110, name: 'Exalted Core', npcBuy: null, npcSell: null },
  { id: 37109, name: 'Sliver', npcBuy: null, npcSell: null },
  { id: 9685, name: 'Vampire Teeth', npcBuy: 275, npcSell: null },
  { id: 9633, name: 'Bloody Pincers', npcBuy: 100, npcSell: null },
]

describe('siteMarket', () => {
  test('valuables first, then materials by name with the imbuements that take them', () => {
    const file = siteMarket(
      [
        { type: 'Vampirism', materials: [['Vampire Teeth', 25]] },
        { type: 'Vampirism', materials: [['Vampire Teeth', 25], ['Bloody Pincers', 15]] },
        { type: 'Void', materials: [['Bloody Pincers', 5]] },
      ],
      ITEMS,
      'src',
    )
    expect(file.items.map((i) => i.name)).toEqual(['Tibia Coins', 'Gold Token', 'Silver Token', 'Exalted Core', 'Sliver', 'Bloody Pincers', 'Vampire Teeth'])
    expect(file.items.at(-2)).toEqual({ id: 9633, name: 'Bloody Pincers', group: 'imbuement', npcBuy: 100, npcSell: null, imbuements: ['Vampirism', 'Void'] })
    expect(file.items[0]).toEqual({ id: 22118, name: 'Tibia Coins', group: 'valuable', npcBuy: null, npcSell: null })
  })

  test('an item TibiaMarket lacks is left out', () => {
    const file = siteMarket([{ type: 'X', materials: [['Unknown Thing', 1]] }], ITEMS, 'src')
    expect(file.items.some((i) => i.name === 'Unknown Thing')).toBe(false)
  })

  test('each tier with its materials by id; one with an unknown material is left out', () => {
    const file = siteMarket(
      [
        { name: 'Intricate Vampirism', tier: 'Intricate', type: 'Vampirism', category: 'Hit Points Leech', effect: ['10%'], slots: ['axes'], materials: [['Vampire Teeth', 25], ['Bloody Pincers', 15]] },
        { name: 'Basic X', tier: 'Basic', type: 'X', category: 'Y', effect: [], slots: [], materials: [['Unknown Thing', 1]] },
      ],
      ITEMS,
      'src',
    )
    expect(file.imbuements).toEqual([
      { name: 'Intricate Vampirism', tier: 'Intricate', type: 'Vampirism', category: 'Hit Points Leech', effect: ['10%'], slots: ['axes'], materials: [[9685, 25], [9633, 15]] },
    ])
  })
})
