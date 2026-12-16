import { describe, expect, test } from 'bun:test'
import { mapAreaRows, popularNames, rowsBySubarea } from './mapAreas'

const TABLE = `{| class="wikitable sortable full-width"
!Area!!Subareas!!Popular Names/Description
|-
|rowspan="3" | [[Quirefang]]<sup>1,2</sup>
| [[Ancestorial Ground]] ||
|-
| [[Hatchery]] || [[Liquid_Black_Quest/Spoiler#Soul_Net_.28for_addon_2.29|Soul Net mission]] area.
|-
| [[Quirefang]]<sup>1</sup> ||
|-
|rowspan="2" | [[Edron]]<sup>1,2</sup>
| Azzilon Challenges || Likely related to [[No Rest for the Wicked Quest]].
|-
| [[Bloodfire Gorge|Isle of Ada - Bloodfire Gorge]] ||
|}`

describe('mapAreaRows', () => {
  const rows = mapAreaRows(TABLE)
  test('reads every subarea row with its area', () => {
    expect(rows.map((r) => [r.area, r.name])).toEqual([
      ['Quirefang', 'Ancestorial Ground'],
      ['Quirefang', 'Hatchery'],
      ['Quirefang', 'Quirefang'],
      ['Edron', 'Azzilon Challenges'],
      ['Edron', 'Isle of Ada - Bloodfire Gorge'],
    ])
  })
  test('keeps the link target apart from the shown name', () => {
    expect(rows[4]).toEqual({ area: 'Edron', name: 'Isle of Ada - Bloodfire Gorge', link: 'Bloodfire Gorge', related: [], description: '' })
  })
  test('collects description links, without anchors', () => {
    expect(rows[1]!.related).toEqual(['Liquid Black Quest/Spoiler'])
    expect(rows[3]).toMatchObject({ area: 'Edron', name: 'Azzilon Challenges', related: ['No Rest for the Wicked Quest'] })
  })
})

describe('rowsBySubarea', () => {
  const rows = mapAreaRows(TABLE)
  const areas = new Map([
    [1, 'Quirefang'],
    [2, 'Edron'],
  ])
  test('matches names, aliases and a missing plural "s" in the same area', () => {
    const subs = [
      { id: 166, name: 'Ancestorial Grounds', area: 1 },
      { id: 163, name: 'Soul Net Deeplings', alias: 'Hatchery', area: 1 },
      { id: 520, name: 'Isle of Ada - Bloodfire Gorge', area: 2 },
      { id: 999, name: 'Nowhere', area: 2 },
    ]
    const by = rowsBySubarea(rows, subs, (id) => areas.get(id))
    expect([...by].map(([id, r]) => [id, r.name])).toEqual([
      [166, 'Ancestorial Ground'],
      [163, 'Hatchery'],
      [520, 'Isle of Ada - Bloodfire Gorge'],
    ])
  })
})

test('popularNames: linked and plain names, not prose', () => {
  expect(popularNames("[[Forgotten Knowledge Quest]]'s Death Portal, [[Old Masonry]]")).toEqual(['Old Masonry'])
  expect(popularNames('[[Exotic Cave]] and [[Pirat Mine]]')).toEqual(['Exotic Cave', 'Pirat Mine'])
  expect(popularNames('Orc Camp')).toEqual(['Orc Camp'])
  expect(popularNames("Robson's Isle")).toEqual(["Robson's Isle"])
  expect(popularNames('[[Haunted Cellar]] (Rippers), [[Haunted Temple]] (Gazers)')).toEqual(['Haunted Cellar', 'Haunted Temple'])
  expect(popularNames('[[Feaster of Souls Quest]] area, [[Banuta]] entrance.')).toEqual([])
  expect(popularNames("[[Ferumbras]]' Despair Seal, [[Tarbaz]]'s Seal")).toEqual([])
  expect(popularNames('Likely refers to quest rooms related to [[Podzilla Quest]].')).toEqual([])
})
