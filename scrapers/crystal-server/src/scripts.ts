/**
 * Moves Crystal Server's Lua scripts make, read with patterns (not run): quest levers, scripted
 * teleports, `:position(...)` movement/action events, `[Position(...)] = Position(...)` maps,
 * multi-line table configs, BossLever rows, and NPC travel / teleportTo calls.
 */
import type { Pos } from './links'

const POS_SRC = String.raw`Position\(\s*(\d{5})\s*,\s*(\d{5})\s*,\s*(\d{1,2})\s*\)|\{\s*x\s*=\s*(\d{5})\s*,\s*y\s*=\s*(\d{5})\s*,\s*z\s*=\s*(\d{1,2})\s*\}`
const POSITION = new RegExp(POS_SRC, 'g')

function positions(text: string): Pos[] {
  return [...text.matchAll(POSITION)].map((m) => (m[1] ? [Number(m[1]), Number(m[2]), Number(m[3])] : [Number(m[4]), Number(m[5]), Number(m[6])]))
}

/** Action ids and unique ids are separate number spaces: 50085 may be both, for different things. */
export type IdKind = 'aid' | 'uid'
export type ById = Record<IdKind, Map<number, Pos[]>>
const byId = (): ById => ({ aid: new Map(), uid: new Map() })

type Script = {
  /** Action / unique ids the script registers (`:aid(…)`, `:uid(…)`). */
  ids: Record<IdKind, number[]>
  /**
   * Id → where it sends: `[id] = { … Position(…) … }` entries (single- or multi-line, of the id
   * kinds the script registers), and id checks followed by a teleport to a written/variable position.
   */
  keyed: ById
  /** Every position in the file. */
  all: Pos[]
  /** Moves a player somewhere (`teleportTo` or `BossLever`). */
  teleports: boolean
  /** Direct source → destination pairs (`{ position, destination }`, `[Position] = Position`, `:position()`, etc.). */
  pairs: [Pos, Pos][]
}

/**
 * Keys that name where a row sends you.
 * - `teleportPos`/`teleportPosition` are source keys when paired with `destination`, whereas bare
 *   `teleport` or `teleportTo` is a destination key.
 * - `toPos`/`toPosition` are only treated as destinations when the script actually passes `.toPos`/
 *   `.toPosition` to `teleportTo(...)`, or when the source key is not `fromPos`/`fromPosition`
 *   (avoiding area bounding boxes like `{ fromPos = ..., toPos = ..., townId = ... }`).
 */
const BASE_DESTINATION = /^(?:dest\w*|exit\w*|target\w*|newPos\w*|to|teleport(?:To)?)$/i
const TO_POS_KEY = /^toPos(?:ition)?$/i
const FROM_POS_KEY = /^fromPos(?:ition)?$/i
const BACK_KEY = /^back(?:Pos\w*)?$/i
const KEYED_POSITION = new RegExp(`(\\w+)\\s*=\\s*(${POS_SRC})`, 'g')
const POS_MAP_ENTRY = new RegExp(`\\[\\s*(${POS_SRC})\\s*\\]\\s*=\\s*(${POS_SRC})`, 'g')
const SIMPLE_TELEPORT = new RegExp(`SimpleTeleport\\s*\\(\\s*(${POS_SRC})\\s*,\\s*(${POS_SRC})`, 'g')
/** `item.uid == 35022`, `item:getActionId() == 59602`, etc.: an action or unique id the code branches on. */
const ID_CHECK = /\b(actionid|actionId|aid|uid|getActionId\(\)|getUniqueId\(\))\s*==\s*(\d{3,6})\b/
/** How many lines after an id check its teleport may follow. */
const CHECK_REACH = 8
const kindOf = (field: string): IdKind => (/uid|UniqueId/i.test(field) ? 'uid' : 'aid')
/** `item:getPosition() == Position(…)`, `position == Position(…)`: a place the code branches on. */
const POSITION_CHECK = /(?:getPosition\(\)|[pP]osition)\s*==\s*(Position\([^)]*\)|\{\s*x\s*=\s*\d{5}[^}]*\})/
/** How many lines after a position check its teleport may follow. */
const POSITION_REACH = 10

/** Extracts top-level / row `{ ... }` table blocks, keeping `{ x = ..., y = ..., z = ... }` intact. */
function rowBlocks(code: string): string[] {
  // Replace `{ x = ..., y = ..., z = ... }` with `Position(x, y, z)` so inner braces don't split rows.
  const flat = code.replace(/\{\s*x\s*=\s*(\d{5})\s*,\s*y\s*=\s*(\d{5})\s*,\s*z\s*=\s*(\d{1,2})\s*\}/g, 'Position($1, $2, $3)')
  const out: string[] = []
  const stack: number[] = []
  for (let i = 0; i < flat.length; i++) {
    const ch = flat[i]
    if (ch === '{') stack.push(i)
    else if (ch === '}' && stack.length) {
      const start = stack.pop()!
      const body = flat.slice(start + 1, i)
      // Only leaf table blocks (no nested `{`), which represent one config row.
      if (!body.includes('{')) out.push(body)
    }
  }
  return out
}

function posKey(p: Pos): string {
  return `${p[0]},${p[1]},${p[2]}`
}

export function readScript(lua: string): Script {
  const cleanLines = lua.split('\n').map((l) => l.replace(/--.*$/, ''))
  const clean = cleanLines.join('\n')

  const ids: Record<IdKind, number[]> = { aid: [], uid: [] }
  for (const m of clean.matchAll(/:(aid|uid)\(([\d\s,]+)\)/g)) {
    for (const n of m[2]!.split(',')) if (n.trim()) ids[m[1] as IdKind].push(Number(n))
  }
  // Which id kinds the script's tables are keyed by: those it registers (by number or variable).
  const registers = (['aid', 'uid'] as IdKind[]).filter((k) => new RegExp(`:${k}\\(`).test(clean))
  const tableKinds: IdKind[] = registers.length ? registers : ['aid', 'uid']
  const keyed = byId()
  const pairs: [Pos, Pos][] = []
  const seenPair = new Set<string>()
  const addPair = (from: Pos, to: Pos) => {
    const k = `${posKey(from)}->${posKey(to)}`
    if (seenPair.has(k) || posKey(from) === posKey(to)) return
    seenPair.add(k)
    pairs.push([from, to])
  }

  // `local warzoneV = Position(…)` or `local pos = { x = …, y = …, z = … }`: positions held in a variable.
  const vars = new Map<string, Pos>()
  for (const line of cleanLines) {
    const v = line.match(new RegExp(`^\\s*(?:local\\s+)?(\\w+)\\s*=\\s*(${POS_SRC})\\s*$`))
    const at = v ? positions(v[2]!)[0] : undefined
    if (at) vars.set(v![1]!, at)
  }
  const teleportAt = (line: string): Pos[] => {
    const tp = line.match(/teleportTo\s*\((.*)\)/)
    if (!tp) return []
    const written = positions(tp[1]!)
    if (written.length) return written
    const v = vars.get(tp[1]!.trim().split(/[\s,)]/)[0]!)
    return v ? [v] : []
  }

  // Whether `teleportTo(...)` explicitly uses `.toPos` / `.toPosition` (distinguishes teleports from bounding boxes).
  const teleportsToPos = /teleportTo\s*\([^)]*\.toPos(?:ition)?\b/i.test(clean)
  const isDestKey = (k: string, hasFromPos: boolean) =>
    BASE_DESTINATION.test(k) || (TO_POS_KEY.test(k) && (teleportsToPos || !hasFromPos))

  // 1. `[Position(from)] = Position(to)` map entries and `SimpleTeleport(from, to)` calls.
  for (const m of clean.matchAll(POS_MAP_ENTRY)) {
    const from = positions(m[1]!)[0]
    const to = positions(m[8]!)[0]
    if (from && to) addPair(from, to)
  }
  for (const m of clean.matchAll(SIMPLE_TELEPORT)) {
    const from = positions(m[1]!)[0]
    const to = positions(m[8]!)[0]
    if (from && to) addPair(from, to)
  }
  // Multi-source rows: `{ teleportsPosition = { Pos1, Pos2, ... }, destination = PosDest }`.
  const flatClean = clean.replace(/\{\s*x\s*=\s*(\d{5})\s*,\s*y\s*=\s*(\d{5})\s*,\s*z\s*=\s*(\d{1,2})\s*\}/g, 'Position($1, $2, $3)')
  for (const m of flatClean.matchAll(/\{\s*\w*pos\w*\s*=\s*\{([^{}]*)\}[^{}]*destination\s*=\s*(Position\([^)]*\))/gi)) {
    const to = positions(m[2]!)[0]
    if (to) for (const from of positions(m[1]!)) addPair(from, to)
  }

  // 2. Leaf `{ ... }` table rows (single- or multi-line): `{ position = ..., destination = ... }`,
  //    `{ sledPosition = ..., destination = ... }`, `{ teleportPos = ..., destination = ... }`,
  //    `{ itemPosition = ..., toPosition = ... }`, `{ pos = ..., teleport = ... }`, etc.
  for (const block of rowBlocks(clean)) {
    const named = [...block.matchAll(KEYED_POSITION)].map((p) => ({ key: p[1]!, at: positions(p[2]!)[0]! }))
    if (named.length < 2) continue
    const hasFromPos = named.some((p) => FROM_POS_KEY.test(p.key))
    const dests = named.filter((p) => isDestKey(p.key, hasFromPos))
    const srcs = named.filter((p) => !isDestKey(p.key, hasFromPos) && !BACK_KEY.test(p.key))
    if (srcs.length && dests.length) {
      for (const to of dests) addPair(srcs[0]!.at, to.at)
    }
  }

  // 3. Line-oriented checks: `[id] = ...` (single- and multi-line), `ID_CHECK`, `POSITION_CHECK`.
  cleanLines.forEach((line, k) => {
    const m = line.match(/^\s*\[(\d{3,5})\]\s*=\s*(.*)$/)
    if (m) {
      const id = Number(m[1])
      let ps = positions(line)
      // Multi-line `[id] = { ... }` block (e.g. `movements_challenger.lua`): collect destination positions,
      // skipping `backPos`/`backPosition` kick-out tiles when destination keys are present.
      if (!ps.length && m[2]!.trim().startsWith('{')) {
        let depth = 0
        const buf: string[] = []
        for (let j = k; j < Math.min(cleanLines.length, k + 15); j++) {
          const ln = cleanLines[j]!
          buf.push(ln)
          for (const ch of ln) {
            if (ch === '{') depth++
            else if (ch === '}') depth--
          }
          if (depth <= 0) break
        }
        const joined = buf.join('\n')
        const named = [...joined.matchAll(KEYED_POSITION)].map((p) => ({ key: p[1]!, at: positions(p[2]!)[0]! }))
        const nonBack = named.filter((p) => !BACK_KEY.test(p.key))
        const preferred = nonBack.filter((p) => BASE_DESTINATION.test(p.key) || TO_POS_KEY.test(p.key))
        ps = (preferred.length ? preferred : nonBack).map((p) => p.at)
        if (!ps.length) ps = positions(joined)
      }
      if (ps.length) for (const kind of tableKinds) keyed[kind].set(id, ps)
    }
    // An id check, then a teleport to a written or variable position before the next check.
    const check = line.match(ID_CHECK)
    const kind = check && kindOf(check[1]!)
    if (check && kind && !keyed[kind].has(Number(check[2]))) {
      for (let j = k; j < Math.min(cleanLines.length, k + CHECK_REACH); j++) {
        if (j > k && ID_CHECK.test(cleanLines[j]!)) break
        const at = teleportAt(cleanLines[j]!)
        if (at.length) {
          keyed[kind].set(Number(check[2]), at)
          break
        }
      }
    }
    // A position check, then a teleport (to a written or named position) before the next check.
    const place = line.match(POSITION_CHECK)
    const checked = place ? positions(place[1]!)[0] : undefined
    if (checked) {
      for (let j = k; j < Math.min(cleanLines.length, k + POSITION_REACH); j++) {
        if (j > k && POSITION_CHECK.test(cleanLines[j]!)) break
        const at = teleportAt(cleanLines[j]!)
        if (at.length) {
          addPair(checked, at[0]!)
          break
        }
      }
    }
  })

  // 4. Direct `:position(Position(...))` / `:position({ x = ... })` / `:position(varName)` registrations
  //    paired with direct `teleportTo(...)` calls in the same script (e.g. `movements_castle_entrace.lua`).
  const regPositions: Pos[] = []
  for (const m of clean.matchAll(/:position\s*\(([^\n]+)\)/g)) {
    const arg = m[1]!.trim()
    const ps = positions(arg)
    if (ps.length) regPositions.push(...ps)
    else {
      const v = vars.get(arg.split(/[\s,)]/)[0]!)
      if (v) regPositions.push(v)
    }
  }
  if (regPositions.length && !pairs.length) {
    const tpTargets: Pos[] = []
    const seenT = new Set<string>()
    for (const line of cleanLines) {
      for (const at of teleportAt(line)) {
        const k = posKey(at)
        if (!seenT.has(k)) (seenT.add(k), tpTargets.push(at))
      }
    }
    if (tpTargets.length && tpTargets.length <= 3) {
      for (const from of regPositions) for (const to of tpTargets) addPair(from, to)
    }
  }

  return {
    ids,
    keyed,
    all: positions(clean),
    teleports: /teleportTo\s*\(|BossLever\b|SimpleTeleport\s*\(|doTeleportThing\s*\(/.test(clean),
    pairs,
  }
}

/**
 * An NPC script's name and the places it travels or teleports players to:
 * - `Game.createNpcType("...")` literal name (the unique name in `world-npc.xml`), else `internalNpcName`;
 * - single- and multi-line `addTravelKeyword` / `StdModule.travel` blocks (skipping `StdModule.kick`), and
 * - explicit `teleportTo(...)` / `doTeleportThing(...)` calls (written position or local variable).
 */
export function readTravel(lua: string): { name: string; to: Pos[] } | null {
  const name = lua.match(/Game\.createNpcType\s*\(\s*"([^"]+)"\s*\)/)?.[1] ?? lua.match(/internalNpcName\s*=\s*"([^"]+)"/)?.[1]
  if (!name) return null
  const cleanLines = lua.split('\n').map((l) => l.replace(/--.*$/, ''))
  const vars = new Map<string, Pos>()
  for (const line of cleanLines) {
    const v = line.match(new RegExp(`^\\s*(?:local\\s+)?(\\w+)\\s*=\\s*(${POS_SRC})\\s*$`))
    const at = v ? positions(v[2]!)[0] : undefined
    if (at) vars.set(v![1]!, at)
  }
  const to: Pos[] = []
  const seen = new Set<string>()
  const push = (p: Pos) => {
    const k = posKey(p)
    if (!seen.has(k)) (seen.add(k), to.push(p))
  }
  for (let i = 0; i < cleanLines.length; i++) {
    const line = cleanLines[i]!
    if (/StdModule\.travel|addTravelKeyword/i.test(line)) {
      let depth = 0
      const blockLines: string[] = []
      for (let j = i; j < Math.min(cleanLines.length, i + 18); j++) {
        const ln = cleanLines[j]!
        if (j > i && /StdModule\.kick|addKeyword\s*\(/i.test(ln)) break
        blockLines.push(ln)
        for (const ch of ln) {
          if (ch === '(' || ch === '{') depth++
          else if (ch === ')' || ch === '}') depth--
        }
        if (depth <= 0 && j > i) break
        if (depth <= 0 && positions(ln).length) break
      }
      const block = blockLines.join('\n')
      const ps = positions(block)
      for (const p of ps) push(p)
      // Dynamic z-overrides like `local destination = Position(33025, 31553, 14)` + `destination.z = 10` (Farmine).
      if (ps.length === 1) {
        for (const zm of block.matchAll(/\bdestination\.z\s*=\s*(\d{1,2})\b/g)) {
          push([ps[0]![0], ps[0]![1], Number(zm[1])])
        }
      }
    } else if (/travel/i.test(line)) {
      for (const p of positions(line)) push(p)
    }
    const tp = line.match(/(?:teleportTo|doTeleportThing)\s*\((.*)\)/)
    if (tp) {
      const ps = positions(tp[1]!)
      if (ps.length) for (const p of ps) push(p)
      else {
        const v = vars.get(tp[1]!.trim().split(/[\s,)]/)[0]!)
        if (v) push(v)
      }
    }
  }
  return to.length ? { name, to } : null
}

/**
 * A startup table (`data-global/startup/tables/*.lua`): Canary servers set action / unique ids at
 * startup, by position, instead of in the map. `XxxAction = { [id] = { itemId = …, itemPos = { {x,
 * y, z}, … } } }` → action id → the item positions; `XxxUnique` tables give unique ids. Other tables
 * (signs, containers) are skipped. A row's `destination = {x, y, z}` (the magic forcefields of
 * `teleport.lua`) is where its items send you: `to`, apart from the item positions.
 */
export function readStartupTable(lua: string): ById & { to: ById } {
  const out = { ...byId(), to: byId() }
  let kind: IdKind | null = null
  let id = 0
  for (const line of lua.split('\n')) {
    const code = line.replace(/--.*$/, '')
    const table = code.match(/^(\w+)\s*=\s*\{/)
    if (table) {
      kind = /Unique$/.test(table[1]!) ? 'uid' : /Action$/.test(table[1]!) ? 'aid' : null
      id = 0
    }
    const m = code.match(/^\s*\[(\d+)\]\s*=\s*\{/)
    if (m) id = Number(m[1])
    if (!kind || !id) continue
    const ps = positions(code)
    if (!ps.length) continue
    const into = /^\s*destination\s*=/.test(code) ? out.to : out
    into[kind].set(id, [...(into[kind].get(id) ?? []), ...ps])
  }
  return out
}
