import { expect, test } from 'bun:test'
import { floorCosts, overMaskless } from './siblings'

test('masked subareas over a maskless one placed underground', () => {
  const subs = [
    { id: 1, origin: [0, 0, 7], label: [5, 5, 7] as [number, number, number] },
    { id: 2, origin: null, label: [5, 5, 9] as [number, number, number] },
    { id: 3, origin: [20, 0, 7], label: null },
    { id: 4, origin: null, label: null },
  ]
  // Subarea 4's NPC stands on the surface over 3: not underground, so 3 is left alone.
  const npcs = [{ at: [25, 5, 7] as [number, number, number], subarea: 4 }]
  const maskAt = (x: number) => (x < 10 ? 1 : x >= 20 && x < 30 ? 3 : 0)
  expect([...overMaskless(subs, npcs, maskAt)]).toEqual([1])
  const costs = floorCosts([1], 40, 200)
  expect([costs[1], costs[3]]).toEqual([200, 40])
})

