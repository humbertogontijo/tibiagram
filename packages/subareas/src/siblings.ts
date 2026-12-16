/**
 * Masked subareas that stand over a maskless one: a maskless subarea (its map.dat label, one of
 * its NPCs, or its wiki pin / entrance pin) lies under (or right beside) the masked subarea's
 * floor-7 mask. Their caves likely belong to that maskless subarea (Ingol over Deeper Ingol,
 * Drefia over Deeper Drefia, Dawnport Centre over Dawnport Underground Dungeons), so the growth
 * charges these masked subareas more to step DOWN (`GrowOptions.downFloorCostOf`).
 */
const SURFACE = 7

type Sub = { id: number; origin: unknown; label: [number, number, number] | null }
type Npc = { at: [number, number, number] | null; subarea: number }

/**
 * `maskAt(x, y)`: the subarea whose floor-7 mask holds that tile (0 = none).
 * `extraPoints`: additional `[x, y, z]` points belonging to maskless subareas (e.g. wiki pins and
 * floor-7 entrance pins that land on a masked subarea's mask).
 * `near`: optional small search radius around underground points (e.g. Dawnport's Woblin NPC stands
 * just west of Dawnport Centre's floor-7 mask).
 */
export function overMaskless(
  subs: Sub[],
  npcs: Npc[],
  maskAt: (x: number, y: number) => number,
  extraPoints: [number, number, number][] = [],
  near = 0,
): Set<number> {
  const masked = new Set(subs.filter((s) => s.origin).map((s) => s.id))
  const under: [number, number][] = []
  for (const s of subs) if (!masked.has(s.id) && s.label && s.label[2] > SURFACE) under.push([s.label[0], s.label[1]])
  for (const n of npcs) if (n.at && n.subarea && !masked.has(n.subarea) && n.at[2] > SURFACE) under.push([n.at[0], n.at[1]])
  for (const [x, y, z] of extraPoints) if (z >= SURFACE) under.push([x, y])
  const out = new Set<number>()
  for (const [x, y] of under) {
    let over = maskAt(x, y)
    if (!over && near > 0) {
      for (let r = 4; r <= near && !over; r += 4) {
        for (const [dx, dy] of [
          [r, 0],
          [-r, 0],
          [0, r],
          [0, -r],
          [r, r],
          [-r, -r],
          [r, -r],
          [-r, r],
        ] as const) {
          over = maskAt(x + dx, y + dy)
          if (over) break
        }
      }
    }
    if (over) out.add(over)
  }
  return out
}

/** Per-subarea floor costs: `cost` for `ids`, `floorCost` for the rest. */
export function floorCosts(ids: Iterable<number>, floorCost: number, cost: number): Uint32Array {
  const out = new Uint32Array(65536).fill(floorCost)
  for (const id of ids) out[id] = cost
  return out
}
