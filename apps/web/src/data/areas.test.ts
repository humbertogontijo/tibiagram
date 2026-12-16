import { describe, expect, test } from 'bun:test'
import { anchorOf, boundsOf, findPlace, homeFloor, inBox, isPlace, labelOf, labelOnFloor, subareaHint, type MapSubarea, type MapSubareaFloor } from './areas'

const at = (z: number, tiles: number, box: MapSubareaFloor['box'], label: [number, number]): MapSubareaFloor => ({ z, tiles, box, label })
const sub = (id: number, floors: MapSubareaFloor[], label: MapSubarea['label'] = null, name = `s${id}`, alias?: string): MapSubarea => ({
  id,
  name,
  ...(alias ? { alias } : {}),
  area: 1,
  label,
  floors,
  monsters: [],
  size: null,
})

describe('areas', () => {
  // s1: on floors 6 and 7, with map.dat's label; s2: a cave on floors 8 and 9; s3: no shape.
  const s1 = sub(1, [at(6, 40, [100, 200, 109, 203], [104, 201]), at(7, 900, [90, 190, 130, 220], [110, 205])], [111, 206, 7], 'Town')
  const s2 = sub(2, [at(8, 300, [300, 300, 320, 320], [310, 310]), at(9, 800, [290, 290, 340, 340], [315, 315])], null, 'Deep Cave', 'Hero Cave')
  const s3 = sub(3, [])
  const file = { areas: [{ id: 1, name: 'Land', label: [1, 2, 7] }], subareas: [s1, s2, s3], npcs: [['Bob', 50, 60, 9, 3]] } as unknown as Parameters<typeof anchorOf>[0]

  test('a subarea is shown on floor 7 when it is there, else on its largest floor', () => {
    expect(homeFloor(s1)?.z).toBe(7)
    expect(homeFloor(s2)?.z).toBe(9)
    expect(homeFloor(s3)).toBeUndefined()
  })

  test('labels: map.dat\'s on floor 7, the grown spot elsewhere; a floor with little of it has none', () => {
    expect(labelOf(s1)).toEqual([111, 206, 7])
    expect(labelOf(s2)).toEqual([315, 315, 9])
    expect(labelOf(s3)).toBeNull()
    expect(labelOnFloor(s2, 8)).toEqual([310, 310, 8])
    expect(labelOnFloor(s1, 6)).toBeNull()
    expect(labelOnFloor(s1, 5)).toBeNull()
  })

  test('bounds per floor', () => {
    expect(boundsOf(s2, 8)).toEqual({ x0: 300, y0: 300, x1: 320, y1: 320 })
    expect(boundsOf(s2, 7)).toBeNull()
  })

  test('anchors a subarea at its label, else its first NPC', () => {
    expect(anchorOf(file, 1)).toEqual([111, 206, 7])
    expect(anchorOf(file, 3)).toEqual([50, 60, 9])
    expect(anchorOf(file, 99)).toBeNull()
    expect(inBox({ x0: 0, y0: 0, x1: 10, y1: 10 }, 9, 0)).toBe(true)
    expect(inBox({ x0: 0, y0: 0, x1: 10, y1: 10 }, 10, 0)).toBe(false)
  })

  test('places: a shaped subarea with a label or room enough; found by name on its floor', () => {
    expect(isPlace(s1)).toBe(true)
    expect(isPlace(s2)).toBe(true)
    expect(isPlace(s3)).toBe(false)
    expect(findPlace(file, 'deep cave')).toEqual({ subarea: s2, at: [315, 315, 9] })
    expect(findPlace(file, 'hero cave')).toEqual({ subarea: s2, at: [315, 315, 9] })
    expect(findPlace(file, 'Land')).toEqual({ subarea: null, at: [1, 2, 7] })
    expect(subareaHint(file, s1)).toBe('Land')
    expect(subareaHint(file, s2)).toBe('Hero Cave · Land')
  })
})
