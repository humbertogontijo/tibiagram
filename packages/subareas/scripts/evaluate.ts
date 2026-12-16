/**
 * Scores the recipe (`recipe.ts`, the code `build.ts` runs) against two answer keys:
 *
 * - `--experiment npc`: map.dat tags every NPC with its subarea, 400 of them off the surface. The
 *   NPCs are split into 5 folds by (subarea, floor); each fold is hidden in turn (its starts and
 *   its say in the sibling rule), the rest grow, and a hidden NPC scores when its tile lands in its
 *   own subarea.
 * - `--experiment intibia`: grow everything as in production and score each (subarea, floor)
 *   against intibia.com's zones mapped to our ids (`intibia-key.ts`, a local reference only), on
 *   the walkable tiles some mapped zone covers. Floor 7 is left out of the totals: there the masks
 *   are both the start and the key.
 *
 * `--set floorCost=60,wikiHead=100` tries other numbers (`RECIPE`). Other ideas mean a change to
 * `recipe.ts`, scored before and after.
 *
 * Usage: `bun run evaluate --experiment npc|intibia [--set name=value,…] [--quiet] [--remap]`
 */
import { parseArgs } from 'node:util'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULTS, WALL, crop, grow, indexOf, snap, type Start } from '../src/grow'
import { forEachTile, norm, type IntibiaZonesFile } from '../src/intibia'
import { loadKey } from './intibia-key'
import { RECIPE, SURFACE, growAll, loadInputs, plan, type Recipe } from './recipe'

const { values: args } = parseArgs({
  options: {
    experiment: { type: 'string', default: 'npc' },
    set: { type: 'string', default: '' },
    quiet: { type: 'boolean', default: false },
    remap: { type: 'boolean', default: false },
  },
})
const recipe: Recipe = { ...RECIPE }
for (const kv of args.set!.split(',').filter(Boolean)) {
  const [k, v] = kv.split('=') as [keyof Recipe, string]
  if (!(k in RECIPE)) throw new Error(`--set: no ${k} in RECIPE (${Object.keys(RECIPE).join(', ')})`)
  recipe[k] = Number(v)
}

let t = performance.now()
const inp = await loadInputs()
const { subs, npcs, world, mask } = inp
const name = new Map(subs.map((s) => [s.id, s.name]))
const masked = subs.filter((s) => s.origin)
console.log(`inputs in ${Math.round(performance.now() - t)} ms`)

if (args.experiment === 'npc') npcExperiment()
else if (args.experiment === 'intibia') intibiaExperiment()
else throw new Error(`--experiment npc|intibia, not ${args.experiment}`)

function npcExperiment() {
  const plane = world.w * world.h
  const all = npcs.map((n) => ({ n, i: snap(world, ...n.at!, 2), fold: hash(`${n.subarea}:${n.at![2]}`) % 5 })).filter((n) => n.i >= 0)
  const group = (n: (typeof all)[number]) =>
    `${n.n.at![2] < SURFACE ? 'above' : n.n.at![2] === SURFACE ? 'surface' : 'below'} / ${n.n.subarea && masked.some((s) => s.id === n.n.subarea) ? 'masked' : 'maskless'}`
  const score = new Map<string, { right: number; wrong: number; none: number }>()
  const misses: string[] = []
  for (let fold = 0; fold < 5; fold++) {
    t = performance.now()
    const shown = all.filter((n) => n.fold !== fold).map((n) => n.n)
    const { starts } = plan(inp, shown, recipe, { useSeeds: false })
    const { label } = growAll(inp, starts, shown, recipe)
    const started = new Set(starts.map((s) => s.sub))
    for (const n of all.filter((n) => n.fold === fold)) {
      const key = `${group(n)}${started.has(n.n.subarea) ? '' : ' (no seed)'}`
      const g = score.get(key) ?? { right: 0, wrong: 0, none: 0 }
      const p = label[n.i]!
      if (p === n.n.subarea) g.right++
      else if (p) (g.wrong++, misses.push(`${n.n.name} @${n.n.at!.join(',')}: ${name.get(n.n.subarea)} → ${name.get(p)}`))
      else g.none++
      score.set(key, g)
    }
    if (!args.quiet) console.log(`fold ${fold} grown in ${Math.round(performance.now() - t)} ms`)
  }
  console.log(`\nrecipe ${JSON.stringify(recipe)}`)
  let r = 0
  let n = 0
  for (const [k, g] of [...score].sort()) {
    const total = g.right + g.wrong + g.none
    r += g.right
    n += total
    console.log(`  ${k.padEnd(32)} ${String(g.right).padStart(4)} / ${String(total).padStart(4)} right (${((g.right / total) * 100).toFixed(1)}%), ${g.none} unreached`)
  }
  console.log(`  all                  ${r} / ${n} (${((r / n) * 100).toFixed(1)}%)`)
  // What the site did before subareas were grown: a tile off the surface belongs to the mask above.
  const proj = new Map<string, [number, number]>()
  for (const n of all) {
    const [x, y, z] = n.n.at!
    if (z === SURFACE) continue
    const i = indexOf(world, x, y, SURFACE)
    const k = `${z < SURFACE ? 'above' : 'below'} / ${masked.some((s) => s.id === n.n.subarea) ? 'masked' : 'maskless'}`
    const e = proj.get(k) ?? [0, 0]
    e[1]++
    if (i >= 0 && mask[i - SURFACE * plane] === n.n.subarea) e[0]++
    proj.set(k, e)
  }
  console.log('surface projection:')
  for (const [k, [a, b]] of [...proj].sort()) console.log(`  ${k.padEnd(32)} ${String(a).padStart(4)} / ${String(b).padStart(4)} right (${((a / b) * 100).toFixed(1)}%)`)
  // `NPC_MISSES=<file>`: every NPC predicted wrong, one a line, to compare two runs.
  if (process.env.NPC_MISSES) writeFileSync(process.env.NPC_MISSES, misses.sort().join('\n') + '\n')
  if (args.quiet) return
  console.log('\nsome misses:')
  for (const m of misses.slice(0, Number(process.env.MISSES ?? 25))) console.log(`  ${m}`)
}

function intibiaExperiment() {
  const plane = world.w * world.h
  t = performance.now()
  const { starts: seeds, cuts } = plan(inp, npcs, recipe)
  const { label } = growAll(inp, seeds, npcs, recipe, cuts)
  if (!args.quiet) console.log(`grown in ${Math.round(performance.now() - t)} ms`)

  const key = loadKey(world, subs, mask, () => label, args.remap)
  const maskedIds = new Set(masked.map((s) => s.id))
  // Per (sub, z): key tiles, our tiles among the judged ones, both.
  const cell = () => ({ truth: 0, ours: 0, both: 0 })
  const pairs = new Map<number, ReturnType<typeof cell>>()
  const at = (k: number) => pairs.get(k) ?? pairs.set(k, cell()).get(k)!
  /** Per (sub, z): where its key tiles went instead. */
  const went = new Map<number, Map<number, number>>()
  for (let i = 0; i < label.length; i++) {
    const tr = key.truth[i]!
    if (!tr) continue
    const z = (i / plane) | 0
    const p = label[i]!
    at(tr * 16 + z).truth++
    if (p) at(p * 16 + z).ours++
    if (p === tr) at(tr * 16 + z).both++
    else {
      const m = went.get(tr * 16 + z) ?? went.set(tr * 16 + z, new Map()).get(tr * 16 + z)!
      m.set(p, (m.get(p) ?? 0) + 1)
    }
  }
  const seeded = new Set(seeds.filter((s) => s.i >= 0).map((s) => s.sub))
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`
  const median = (xs: number[]) => (xs.sort((a, b) => a - b), xs.length ? xs[Math.floor(xs.length / 2)]! : NaN)
  type Row = { sub: number; z: number; truth: number; ours: number; both: number; indep: boolean }
  const rows: Row[] = [...pairs]
    .filter(([, c]) => c.truth)
    .map(([k, c]) => ({ sub: Math.floor(k / 16), z: k % 16, ...c, indep: key.independent.get(k) ?? false }))
  const iou = (r: { truth: number; ours: number; both: number }) => r.both / (r.truth + r.ours - r.both)
  const line = (title: string, rs: Row[]) => {
    const t = rs.reduce((n, r) => n + r.truth, 0)
    const b = rs.reduce((n, r) => n + r.both, 0)
    const o = rs.reduce((n, r) => n + r.ours, 0)
    // Per subarea: its floors together.
    const bySub = new Map<number, { truth: number; ours: number; both: number }>()
    for (const r of rs) {
      const e = bySub.get(r.sub) ?? { truth: 0, ours: 0, both: 0 }
      e.truth += r.truth
      e.ours += r.ours
      e.both += r.both
      bySub.set(r.sub, e)
    }
    const subIous = [...bySub.values()].map(iou)
    const meanSub = subIous.length ? subIous.reduce((a, x) => a + x, 0) / subIous.length : NaN
    const ge90 = subIous.filter((x) => x >= 0.9).length
    const zero = subIous.filter((x) => x === 0).length
    console.log(
      `  ${title.padEnd(26)} ${String(rs.length).padStart(4)} pairs ${String(bySub.size).padStart(4)} subs  tiles right ${pct(b / t).padStart(6)}  ` +
        `precision ${pct(b / o).padStart(6)}  med IoU ${pct(median(subIous)).padStart(6)}  mean ${pct(meanSub).padStart(6)}  ≥90% ${String(ge90).padStart(3)}  0% ${String(zero).padStart(2)}`,
    )
  }
  const off = rows.filter((r) => r.z !== SURFACE)
  // `INTIBIA_ROWS=<file>`: every (subarea, floor) score as JSON, to compare recipes.
  if (process.env.INTIBIA_ROWS) writeFileSync(process.env.INTIBIA_ROWS, JSON.stringify(rows))
  // `INTIBIA_LOCS=<file>`: per intibia location and floor, its tiles (walkable and not) and where
  // the walkable ones went, to see what keeps each zone from being covered.
  if (process.env.INTIBIA_LOCS) {
    const { zones } = JSON.parse(readFileSync(join(import.meta.dir, '..', '.cache', 'intibia-zones.json'), 'utf8')) as IntibiaZonesFile
    const byId = new Map(key.locations.map((l) => [l.id, l]))
    const out = new Map<string, { name: string; kind: string; parent: string | null; how: string | null; sub: number; z: number; walk: number; wall: number; went: Record<number, number> }>()
    for (const zone of zones) {
      const l = byId.get(zone.location.id)!
      const k = `${zone.location.id}:${zone.z}`
      const e = out.get(k) ?? out.set(k, { name: l.name, kind: l.kind, parent: l.parent, how: l.how, sub: l.sub, z: zone.z, walk: 0, wall: 0, went: {} }).get(k)!
      forEachTile(zone, (x, y) => {
        const i = indexOf(world, x, y, zone.z)
        if (i < 0) return
        if (world.tiles[i] === WALL) return void e.wall++
        e.walk++
        e.went[label[i]!] = (e.went[label[i]!] ?? 0) + 1
      })
    }
    writeFileSync(process.env.INTIBIA_LOCS, JSON.stringify([...out.values()]))
  }
  // `REACH=<n>`: for the n zones (name-mapped, off floor 7) losing most tiles, can their own
  // subarea walk there at all? Each is regrown in a box around it from that subarea's starts alone,
  // and from the winner's alone, walking only (no rock): a zone its subarea can't reach means a
  // link we miss.
  if (process.env.REACH) reach(seeds, label, key, Number(process.env.REACH))
  const mapped = key.locations.filter((l) => l.sub)
  const hows = new Map<string, number>()
  for (const l of key.locations) hows.set(l.how ?? 'unmapped', (hows.get(l.how ?? 'unmapped') ?? 0) + 1)
  console.log(`\nintibia key: ${mapped.length} of ${key.locations.length} locations mapped (${[...hows].map(([h, n]) => `${h} ${n}`).join(', ')})`)
  console.log(`recipe ${JSON.stringify(recipe)}`)
  line('off floor 7, all', off)
  line('off floor 7, independent', off.filter((r) => r.indep))
  let indepT = 0
  let indepB = 0
  for (let i = 0; i < label.length; i++) {
    if (!key.tileIndep[i] || ((i / plane) | 0) === SURFACE) continue
    indepT++
    if (label[i] === key.truth[i]) indepB++
  }
  console.log(`  ${'off floor 7, indep tiles'.padEnd(26)} ${indepB} / ${indepT} tiles right (${pct(indepB / indepT)})`)
  line('  masked', off.filter((r) => maskedIds.has(r.sub)))
  line('  masked, independent', off.filter((r) => maskedIds.has(r.sub) && r.indep))
  line('  maskless', off.filter((r) => !maskedIds.has(r.sub)))
  line('  maskless, independent', off.filter((r) => !maskedIds.has(r.sub) && r.indep))
  line('floor 7 (masks are seeds)', rows.filter((r) => r.z === SURFACE))
  for (let z = 0; z < 16; z++) {
    const rs = off.filter((r) => r.z === z && r.indep)
    if (rs.length) line(`  floor ${z}, independent`, rs)
  }
  // intibia's location pins (`.cache/intibia-locations.json`, pages of places tied to subareas we
  // couldn't place): is the pin's tile in the subarea named like the place?
  const pinFile = join(import.meta.dir, '..', '.cache', 'intibia-locations.json')
  if (existsSync(pinFile)) {
    const locs = JSON.parse(readFileSync(pinFile, 'utf8')) as Record<string, { own: [string, string] | null; pin: [number, number, number] | null }>
    const byName = new Map(subs.map((s) => [norm(s.name), s.id]))
    let right = 0
    let n = 0
    const rowsOut: string[] = []
    for (const l of Object.values(locs)) {
      if (!l.own || !l.pin) continue
      const sub = byName.get(norm(l.own[1])) ?? byName.get(norm(l.own[1].replace(/^The /, '')))
      if (!sub) continue
      const i = snap(world, ...l.pin, 3)
      const got = i >= 0 ? label[i]! : 0
      n++
      if (got === sub) right++
      rowsOut.push(`${got === sub ? '✓' : '✗'} ${l.own[1]} @${l.pin.join(',')}${got === sub ? '' : ` → ${name.get(got) ?? 'none'}`}`)
    }
    console.log(`\nintibia pins: ${right} of ${n} in the subarea named like the place`)
    if (!args.quiet) for (const r of rowsOut.sort()) console.log(`  ${r}`)
  }
  if (args.quiet) return
  const unseeded = off.filter((r) => !seeded.has(r.sub))
  console.log(`\nkey tiles off floor 7 in subareas nothing seeds: ${unseeded.reduce((n, r) => n + r.truth, 0)} of ${off.reduce((n, r) => n + r.truth, 0)} (${new Set(unseeded.map((r) => r.sub)).size} subareas)`)
  console.log('worst off floor 7 among seeded subareas (≥ 100 key tiles), by tiles lost:')
  const worst = off.filter((r) => r.truth >= 100 && seeded.has(r.sub) && (process.env.ALL_KEYS || r.indep))
  for (const r of worst.sort((a, b) => b.truth - b.both - (a.truth - a.both)).slice(0, Number(process.env.MISSES ?? 25))) {
    const to = [...(went.get(r.sub * 16 + r.z) ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s, n]) => `${name.get(s) ?? 'none'} ${n}`).join(', ')
    console.log(
      `  ${`${name.get(r.sub)} z${r.z}`.padEnd(36)} IoU ${pct(iou(r)).padStart(6)}  recall ${pct(r.both / r.truth).padStart(6)}  precision ${pct(r.ours ? r.both / r.ours : 0).padStart(6)}  ${r.truth} tiles${r.indep ? '' : ' (overlap-mapped)'}${maskedIds.has(r.sub) ? '' : ' maskless'} → ${to}`,
    )
  }
  if (process.env.UNMAPPED) {
    console.log('\nunmapped locations:')
    for (const l of key.locations.filter((l) => !l.sub).sort((a, b) => b.tiles - a.tiles)) console.log(`  ${l.name} (${l.kind}${l.parent ? ` in ${l.parent}` : ''}) floors ${l.floors.join(',')}: ${l.tiles} walkable tiles`)
  }
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** See `REACH` in the intibia experiment. */
function reach(seeds: Start[], label: Uint16Array, key: ReturnType<typeof loadKey>, n: number) {
  const plane = world.w * world.h
  const MARGIN = 250
  const { zones } = JSON.parse(readFileSync(join(import.meta.dir, '..', '.cache', 'intibia-zones.json'), 'utf8')) as IntibiaZonesFile
  const byId = new Map(key.locations.map((l) => [l.id, l]))
  type Piece = { name: string; sub: number; z: number; tiles: number[]; lost: number; winner: number }
  const pieces: Piece[] = []
  for (const zone of zones) {
    const l = byId.get(zone.location.id)!
    if (zone.z === SURFACE || !l.sub || l.how === 'overlap') continue
    const tiles: number[] = []
    const went = new Map<number, number>()
    forEachTile(zone, (x, y) => {
      const i = indexOf(world, x, y, zone.z)
      if (i < 0 || world.tiles[i] === WALL) return
      tiles.push(i)
      if (label[i] !== l.sub) went.set(label[i]!, (went.get(label[i]!) ?? 0) + 1)
    })
    const lost = [...went.values()].reduce((a, b) => a + b, 0)
    if (!lost) continue
    const winner = [...went].sort((a, b) => b[1] - a[1])[0]![0]
    pieces.push({ name: zone.location.name, sub: l.sub, z: zone.z, tiles, lost, winner })
  }
  const xyz = (i: number): [number, number, number] => [world.x0 + ((i % plane) % world.w), world.y0 + Math.floor((i % plane) / world.w), (i / plane) | 0]
  console.log(`\nreach: can a zone's own subarea walk to it (box ±${MARGIN}, no rock)?`)
  for (const p of pieces.sort((a, b) => b.lost - a.lost).slice(0, n)) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const i of p.tiles) {
      const [x, y] = xyz(i)
      ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
    }
    const box = crop(world, x0 - MARGIN, y0 - MARGIN, x1 + MARGIN, y1 + MARGIN)
    const bplane = box.w * box.h
    const into = (i: number) => {
      const [x, y, z] = xyz(i)
      return x < box.x0 || y < box.y0 || x >= box.x0 + box.w || y >= box.y0 + box.h ? -1 : z * bplane + (y - box.y0) * box.w + (x - box.x0)
    }
    const jumps = new Map<number, number[]>()
    for (const [from, to] of inp.links) {
      const f = into(from)
      if (f < 0) continue
      const t = to.map(into).filter((j) => j >= 0)
      if (t.length) jumps.set(f, t)
    }
    const o = { ...DEFAULTS, floorCost: recipe.floorCost, jumps }
    const from = (sub: number) => seeds.filter((s) => s.sub === sub && s.i >= 0).map((s) => ({ ...s, head: 0, i: into(s.i) })).filter((s) => s.i >= 0)
    const got = (sub: number) => {
      const st = from(sub)
      if (!st.length) return { starts: 0, reached: 0, median: NaN }
      const { dist } = grow(box, st, o)
      const ds = p.tiles.map((i) => dist[into(i)]!).filter((d) => d !== 0xffffffff).sort((a, b) => a - b)
      return { starts: st.length, reached: ds.length, median: ds.length ? ds[ds.length >> 1]! : NaN }
    }
    const own = got(p.sub)
    const win = p.winner ? got(p.winner) : { starts: 0, reached: 0, median: NaN }
    const pc = (k: number) => `${Math.round((100 * k) / p.tiles.length)}%`
    console.log(
      `  ${`${p.name} z${p.z}`.padEnd(40)} lost ${String(p.lost).padStart(5)}/${String(p.tiles.length).padEnd(5)} ` +
        `own ${name.get(p.sub)}: ${own.starts ? `reaches ${pc(own.reached)} at ~${own.median}` : 'no start in box'}; ` +
        `winner ${name.get(p.winner) ?? 'none'}: ${win.starts ? `reaches ${pc(win.reached)} at ~${win.median}` : 'no start in box'}`,
    )
  }
}
