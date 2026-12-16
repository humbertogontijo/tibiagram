import { expect, test } from 'bun:test'
import { OTBM_BLOCKED, OTBM_EXISTS, levitateLinks, type LevitateGrid } from './levitate'

function makeGrid(w: number, h: number, floors: number): LevitateGrid {
  return {
    x0: 100,
    y0: 200,
    w,
    h,
    floors,
    otbmFlags: new Uint8Array(w * h * floors),
    walkable: new Uint8Array(w * h * floors),
  }
}

test('finds exani hur up/down across open air and deduplicates along a cliff', () => {
  const g = makeGrid(6, 5, 16)
  const set = (x: number, y: number, z: number, flags = OTBM_EXISTS, walk = 1) => {
    const i = z * g.w * g.h + y * g.w + x
    g.otbmFlags[i] = flags
    g.walkable[i] = walk
  }
  // Cliff on floor 6 at y=1, ground below on floor 7 at y=2 (air above at y=2, z=6).
  for (let x = 1; x <= 4; x++) {
    set(x, 1, 6)
    set(x, 2, 7)
  }
  expect(levitateLinks(g)).toEqual([[[101, 202, 7], [101, 201, 6]]])
})

test('forbids levitating across z=7 <-> z=8, through ceilings, or on house/floorchange tiles', () => {
  const g1 = makeGrid(5, 5, 16)
  const set = (g: LevitateGrid, x: number, y: number, z: number, flags = OTBM_EXISTS, walk = 1) => {
    const i = z * g.w * g.h + y * g.w + x
    g.otbmFlags[i] = flags
    g.walkable[i] = walk
  }
  // Surface/underground boundary 8 <-> 7: forbidden!
  set(g1, 2, 2, 8)
  set(g1, 2, 1, 7)
  expect(levitateLinks(g1)).toEqual([])

  // Ceiling directly above (2, 2, 6) at (2, 2, 5): forbidden!
  const g2 = makeGrid(5, 5, 16)
  set(g2, 2, 2, 6)
  set(g2, 2, 2, 5)
  set(g2, 2, 1, 5)
  expect(levitateLinks(g2)).toEqual([])

  // House/floorchange tile on floor 10 -> 9: forbidden!
  const g3 = makeGrid(5, 5, 16)
  set(g3, 2, 2, 10, OTBM_EXISTS | OTBM_BLOCKED)
  set(g3, 2, 1, 9)
  expect(levitateLinks(g3)).toEqual([])
})
