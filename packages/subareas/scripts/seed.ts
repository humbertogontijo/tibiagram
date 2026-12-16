/**
 * Generates/updates `packages/subareas/data/seeds.json` with clean static entrance seeds
 * (`{ from, to }`) for official maskless CipSoft Cyclopedia subareas, derived from the automated
 * `map.dat` + TibiaWiki + Crystal Server growth and real map transitions.
 *
 * Existing `bridges` and any manually verified (`source: "verified"`) entries in `data/seeds.json`
 * are preserved verbatim.
 *
 * Usage: `bun run seed`
 */
import { writeFileSync } from 'node:fs'
import { isEventSubarea } from '../src/complexes'
import { extractEntrances, mainlandDistances } from '../src/entrances'
import type { EntranceSeed, SeedsFile, SubareaSeed } from '../src/types'
import { DATA_SEEDS, RECIPE, allTransitions, growAll, loadInputs, plan, venoreBoatTile } from './recipe'

const inp = await loadInputs()
const { subs, world } = inp

// Run the automated recipe without static subarea seeds to derive fresh entrance borders.
const { starts } = plan(inp, inp.npcs, RECIPE, { useSeeds: false })
const { label } = growAll(inp, starts, inp.npcs, RECIPE)
const transitions = allTransitions(inp)
const dist = mainlandDistances(world, venoreBoatTile(inp), transitions)
const { bySub } = extractEntrances(world, label, transitions, dist)

const nextSubareas: Record<number, SubareaSeed> = {}

// Preserve manually verified seeds first.
for (const [idStr, entry] of Object.entries(inp.seeds.subareas)) {
  if (entry.source === 'verified') nextSubareas[Number(idStr)] = entry
}

let derivedCount = 0
let derivedEntrances = 0
for (const s of subs) {
  if (s.origin || isEventSubarea(s.name) || nextSubareas[s.id]) continue
  const ents = bySub.get(s.id) ?? []
  // Only seed subareas whose boundaries are discrete physical transitions (stairs, ladders,
  // teleports, doors, scripts, levitate, travel — not wide open-ground walk seams).
  const discrete = ents.filter((e) => e.kind !== 'walk')
  const hasWalk = ents.some((e) => e.kind === 'walk')
  if (!discrete.length || hasWalk) continue
  const dedup = new Set<string>()
  const list: EntranceSeed[] = []
  for (const e of discrete) {
    const k = `${e.from.join(',')}->${e.to.join(',')}`
    if (dedup.has(k)) continue
    dedup.add(k)
    list.push({ from: e.from, to: e.to })
  }
  if (!list.length) continue
  nextSubareas[s.id] = {
    name: s.name,
    entrances: list,
    source: 'wiki',
  }
  derivedCount++
  derivedEntrances += list.length
}

const sorted: Record<number, SubareaSeed> = {}
for (const id of Object.keys(nextSubareas)
  .map(Number)
  .sort((a, b) => a - b)) {
  sorted[id] = nextSubareas[id]!
}

const out: SeedsFile = {
  bridges: inp.seeds.bridges,
  subareas: sorted,
}
function formatSeeds(out: SeedsFile): string {
  const bridges = out.bridges.map((b) => `    ${JSON.stringify(b)}`).join(',\n')
  const subs = Object.entries(out.subareas)
    .map(([id, s]) => {
      const parts = [`"name": ${JSON.stringify(s.name)}`]
      if (s.source) parts.push(`"source": ${JSON.stringify(s.source)}`)
      if (s.entrances?.length) {
        const ents = s.entrances.map((e) => `        ${JSON.stringify(e)}`).join(',\n')
        parts.push(`"entrances": [\n${ents}\n      ]`)
      }
      if (s.anchors?.length) {
        parts.push(`"anchors": [${s.anchors.map((a) => JSON.stringify(a)).join(', ')}]`)
      }
      return `    ${JSON.stringify(id)}: {\n      ${parts.join(',\n      ')}\n    }`
    })
    .join(',\n')
  return `{\n  "bridges": [\n${bridges}\n  ],\n  "subareas": {\n${subs}\n  }\n}\n`
}

writeFileSync(DATA_SEEDS, formatSeeds(out))
console.log(
  `seeds.json: ${out.bridges.length} bridges, ${Object.keys(sorted).length} subareas (${derivedCount} derived with ${derivedEntrances} discrete entrances)`,
)
