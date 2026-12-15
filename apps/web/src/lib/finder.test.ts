import { describe, expect, test } from 'bun:test'
import { droppersByItem, findPlaces } from './finder'

const droppers = droppersByItem({
  dragon: {
    loot: [
      ['Dragon Ham', 'common'],
      ['Green Dragon Scale', 'rare'],
    ],
  },
  dragonlord: {
    loot: [
      ['Dragon Ham', 'common'],
      ['Red Dragon Scale', 'semi-rare'],
    ],
  },
  rat: {},
})

const subareas = [
  {
    id: 1,
    monsters: [
      ['dragon', 10],
      ['dragonlord', 3],
    ] as [string, number][],
  },
  { id: 2, monsters: [['dragon', 30]] as [string, number][] },
  {
    id: 3,
    monsters: [
      ['rat', 50],
      ['dragonlord', 0],
    ] as [string, number][],
  },
]

describe('findPlaces', () => {
  test('items stand for their droppers; most targets first, then spawns', () => {
    const rows = findPlaces(
      subareas,
      [
        { kind: 'creature', key: 'dragon' },
        { kind: 'item', name: 'red dragon scale' },
      ],
      droppers,
    )
    expect(rows.map((r) => r.id)).toEqual([1, 2])
    expect(rows[0]).toEqual({
      id: 1,
      spawns: 13,
      hits: [
        { target: { kind: 'creature', key: 'dragon' }, creatures: [{ key: 'dragon', count: 10 }] },
        { target: { kind: 'item', name: 'red dragon scale' }, creatures: [{ key: 'dragonlord', count: 3, rarity: 'semi-rare' }] },
      ],
    })
  })
  test('a creature with no spawns there (wiki-only) does not count; spawns counted once', () => {
    expect(findPlaces(subareas, [{ kind: 'creature', key: 'dragonlord' }], droppers).map((r) => r.id)).toEqual([1])
    const ham = findPlaces(
      subareas,
      [
        { kind: 'item', name: 'Dragon Ham' },
        { kind: 'creature', key: 'dragon' },
      ],
      droppers,
    )
    expect(ham.map((r) => [r.id, r.spawns])).toEqual([
      [2, 30],
      [1, 13],
    ])
  })
})
