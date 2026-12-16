import { expect, test } from 'bun:test'
import { depthOf, forEachTile } from './intibia'

const tiles = (outer: [number, number][], holes: [number, number][][] = []) => {
  const out: string[] = []
  forEachTile({ outer, holes }, (x, y) => out.push(`${x},${y}`))
  return out.sort()
}

test('a square covers the tiles whose centres it holds', () => {
  expect(tiles([[10, 20], [12, 20], [12, 22], [10, 22]])).toEqual(['10,20', '10,21', '11,20', '11,21'])
})

test('stair steps and holes', () => {
  // An L: 3 tiles wide on row 0, 1 tile on row 1.
  expect(tiles([[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [0, 2]])).toEqual(['0,0', '0,1', '1,0', '2,0'])
  // 3×3 with the middle tile cut out.
  expect(tiles([[0, 0], [3, 0], [3, 3], [0, 3]], [[[1, 1], [2, 1], [2, 2], [1, 2]]])).toHaveLength(8)
})

test('depth suffixes', () => {
  expect(depthOf('Hellgate -4')).toEqual({ base: 'Hellgate', depth: 4 })
  expect(depthOf('Tower +2')).toEqual({ base: 'Tower', depth: -2 })
  expect(depthOf('Svargrond')).toEqual({ base: 'Svargrond', depth: 0 })
})
