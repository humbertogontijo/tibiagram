import { describe, expect, test } from 'bun:test'
import { parseImbuementPage, parseMaterials } from './imbuements'

const POWERFUL_VAMPIRISM = `{{Infobox Imbuement|List={{{1|}}}|GetValue={{{GetValue|}}}
| name          = Powerful Vampirism
| actualname    = Powerful Vampirism
| prefix        = Powerful
| type          = Vampirism
| category      = Hit Points Leech
| effect        = {{Imbuement Effect/Vampirism|25%|100%}}
| slots         = axes, clubs, swords, wands, rods, bows, armors, fists
| astralsources = Vampire Teeth: 25, Bloody Pincers: 15, Piece of Dead Brain: 5
| implemented   = 11.02.4128
| notes         = The ability to apply this imbuement can be obtained by finishing the [[Heart of Destruction Quest]].
}}`

describe('parseImbuementPage', () => {
  test('reads a tier page', () => {
    expect(parseImbuementPage('Powerful Vampirism', POWERFUL_VAMPIRISM)).toEqual({
      name: 'Powerful Vampirism',
      tier: 'Powerful',
      type: 'Vampirism',
      category: 'Hit Points Leech',
      effect: ['25%', '100%'],
      slots: ['axes', 'clubs', 'swords', 'wands', 'rods', 'bows', 'armors', 'fists'],
      materials: [
        ['Vampire Teeth', 25],
        ['Bloody Pincers', 15],
        ['Piece of Dead Brain', 5],
      ],
    })
  })

  test('skips a page that is not a tier', () => {
    expect(parseImbuementPage('Capacity', '{{Infobox Imbuement|List=yes}}\nSome list page.')).toBeNull()
  })
})

describe('parseMaterials', () => {
  test('strips links and keeps apostrophes', () => {
    expect(parseMaterials("[[Lion's Mane]]: 25, [[Mooh'tah Shell|Mooh'tah Shell]]: 25")).toEqual([
      ["Lion's Mane", 25],
      ["Mooh'tah Shell", 25],
    ])
  })
})
