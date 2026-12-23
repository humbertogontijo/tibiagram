import { describe, expect, test } from 'bun:test'
import areas from '../../public/data/areas.json'
import type { AreasFile } from '@tibiagram/shared/siteData'
import { byPlace, placeIndex } from './places'

const index = placeIndex(areas as unknown as AreasFile)

describe('placeIndex', () => {
  test('files a location under its Cyclopedia area and subarea', () => {
    expect(index('Kazordoon')).toEqual({ area: 'Kazordoon', subarea: null })
    expect(index('Greenshore')).toEqual({ area: 'Thais', subarea: 'Greenshore' })
    expect(index('Hero Cave, Edron')).toEqual({ area: 'Edron', subarea: 'Hero Cave' })
    expect(index('East of Thais')).toEqual({ area: 'Thais', subarea: 'East of Thais' })
    expect(index('Fiehonja')).toEqual({ area: 'Feyrist', subarea: 'Fiehonja' })
    expect(index('Horestis Tomb, Ankrahmun')).toEqual({ area: 'Southern Darama', subarea: 'Horestis Tomb' })
    expect(index('Svargrond')).toEqual({ area: 'Hrodmir', subarea: 'Svargrond' })
  })

  test('uses the first place a location names', () => {
    expect(index('Ankrahmun, Carlin or Liberty Bay')).toEqual({ area: 'Southern Darama', subarea: 'Ankrahmun' })
    expect(index("Ab'Dendriel, Carlin and Femor Hills")).toEqual({ area: "Ab'Dendriel", subarea: null })
  })

  test('returns null when nothing is known', () => {
    expect(index('')).toBeNull()
    expect(index('Somewhere unknown')).toBeNull()
  })
})

describe('byPlace', () => {
  test('orders by area, then subarea, with no subarea last in its area', () => {
    const items = [
      { name: 'b', area: 'Thais', subarea: null },
      { name: 'a', area: 'Edron', subarea: 'Hero Cave' },
      { name: 'c', area: 'Thais', subarea: 'Greenshore' },
    ]
    const groups = byPlace(
      items,
      (x) => x,
      (x) => x.name,
    )
    expect(groups.map((g) => [g.area, g.subareas.map((s) => s.subarea)])).toEqual([
      ['Edron', ['Hero Cave']],
      ['Thais', ['Greenshore', '']],
    ])
  })
})
