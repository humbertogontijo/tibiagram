/**
 * The creature/item finder: the subareas where asked-for creatures live and asked-for items drop,
 * the ones covering the most first, then the most spawns of them. An item stands for the creatures
 * whose loot lists it (TibiaWiki's loot, with its rarity).
 */

/** What was asked for: a creature (catalog key) or an item (its name). */
export type FinderTarget = { kind: 'creature'; key: string } | { kind: 'item'; name: string }

/** A creature that drops an item, and how rarely (TibiaWiki's word: "common" … "very rare"; null: unknown). */
export type Dropper = { key: string; rarity: string | null }

/** Every item's droppers, by lowercase item name, from each monster's loot. */
export function droppersByItem(loot: Record<string, { loot?: [string, string | null][] }>): Map<string, Dropper[]> {
  const out = new Map<string, Dropper[]>()
  for (const [key, stats] of Object.entries(loot))
    for (const [item, rarity] of stats.loot ?? []) {
      const k = item.toLowerCase()
      out.set(k, [...(out.get(k) ?? []), { key, rarity }])
    }
  return out
}

/** One asked-for target in a subarea: which of its creatures cover it, and their spawns there. */
export type FinderHit = { target: FinderTarget; creatures: { key: string; count: number; rarity?: string | null }[] }

export type FinderRow = { id: number; hits: FinderHit[]; spawns: number }

/** The subareas covering at least one target, the most targets first, then the most spawns of them. */
export function findPlaces(
  subareas: readonly { id: number; monsters: readonly (readonly [string, number])[] }[],
  targets: readonly FinderTarget[],
  droppers: Map<string, Dropper[]>,
): FinderRow[] {
  const out: FinderRow[] = []
  for (const s of subareas) {
    const here = new Map(s.monsters.filter(([, n]) => n > 0).map(([k, n]) => [k, n]))
    const hits: FinderHit[] = []
    for (const target of targets) {
      const creatures =
        target.kind === 'creature'
          ? here.has(target.key)
            ? [{ key: target.key, count: here.get(target.key)! }]
            : []
          : (droppers.get(target.name.toLowerCase()) ?? [])
              .filter((d) => here.has(d.key))
              .map((d) => ({ key: d.key, count: here.get(d.key)!, rarity: d.rarity }))
      if (creatures.length) hits.push({ target, creatures })
    }
    if (!hits.length) continue
    // Spawns of the creatures asked for here, each counted once.
    const keys = new Set(hits.flatMap((h) => h.creatures.map((c) => c.key)))
    out.push({ id: s.id, hits, spawns: [...keys].reduce((n, k) => n + here.get(k)!, 0) })
  }
  return out.sort((a, b) => b.hits.length - a.hits.length || b.spawns - a.spawns || a.id - b.id)
}
