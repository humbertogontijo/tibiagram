/**
 * The Wheel of Destiny plan: the wheel (the client's export code), the mods' grades, the level and
 * the extra promotion points. It lives in the URL (`?code=…&lvl=…&xp=…&g=…`), so a plan is a link,
 * and this browser remembers the last one (and the last of each vocation) so the three tabs (and a
 * return visit) open on it. The plan follows the selected character's vocation and level: on
 * opening and when another character is selected, a vocation's remembered plan coming back with it.
 * A plan opened from someone else's link stays as it was shared until another character is picked.
 *
 * Grades in the URL: `b<mod>.<grade>` and `s<mod>.<grade>` joined by `_`, grade 1..3 (II..IV;
 * grade I is the default and isn't written). The Gem Atelier's gems outside the vessels (the code
 * holds only the socketed ones): `gems=<quality>.<basic1>[.<basic2>[.<supreme>]]` joined by `_`.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { decodeWheel, encodeWheel } from '../../lib/wheel/code'
import {
  BASIC_MOD_COUNT,
  emptyGrades,
  emptyWheel,
  hasBasicMod,
  levelPoints,
  SUPREME_MOD_COUNT,
  supremeModForVocation,
  workshopBonus,
  type Gem,
  type Grades,
  type Vocation,
  type Wheel,
} from '../../lib/wheel/model'
import { useActiveCharacter } from '../../data/characters'

const KEY = 'tibiagram.wheel.v1'

/** `gems`: the revealed gems not in a vessel. */
export type Plan = { wheel: Wheel; grades: Grades; level: number; extra: number; gems: Gem[] }

/** The most gems a plan keeps outside the vessels (the link has to stay a link). */
export const MAX_LOOSE_GEMS = 60

/** "Elite Knight" → 0 (the wheel's vocation order: knight, paladin, sorcerer, druid, monk). */
export function wheelVocation(vocation: string): Vocation | null {
  const v = vocation.toLowerCase()
  const i = ['knight', 'paladin', 'sorcerer', 'druid', 'monk'].findIndex((x) => v.includes(x))
  return i < 0 ? null : (i as Vocation)
}

export function gradesToParam(grades: Grades): string {
  const part = (p: string, g: Record<number, number>) =>
    Object.entries(g)
      .filter(([, v]) => v > 0)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([m, v]) => `${p}${m}.${v}`)
  return [...part('b', grades.basic), ...part('s', grades.supreme)].join('_')
}

export function gradesFromParam(text: string | null): Grades {
  const grades = emptyGrades()
  for (const m of (text ?? '').matchAll(/([bs])(\d+)\.([1-3])/g)) (m[1] === 'b' ? grades.basic : grades.supreme)[Number(m[2])] = Number(m[3])
  return grades
}

export function gemsToParam(gems: Gem[]): string {
  return gems.map((g) => [g.quality, g.basic1, ...(g.quality >= 1 ? [g.basic2] : []), ...(g.quality >= 2 ? [g.supreme] : [])].join('.')).join('_')
}

/** The gems in a link, skipping any the vocation's gems can't have. */
export function gemsFromParam(text: string | null, voc: Vocation): Gem[] {
  const basic = (m: number) => m >= 0 && m < BASIC_MOD_COUNT && hasBasicMod(m)
  const out: Gem[] = []
  for (const part of (text ?? '').split('_')) {
    const nums = part.split('.').map(Number)
    const [q, b1, b2 = 0, s = 0] = nums as [number, number, number?, number?]
    if (!(q === 0 || q === 1 || q === 2) || nums.length !== q + 2 || !basic(b1)) continue
    if (q >= 1 && !basic(b2)) continue
    if (q === 2 && !(s >= 0 && s < SUPREME_MOD_COUNT && supremeModForVocation(s, voc))) continue
    out.push({ quality: q, domain: 0, basic1: b1, basic2: q >= 1 ? b2 : 0, supreme: q === 2 ? s : 0 })
    if (out.length >= MAX_LOOSE_GEMS) break
  }
  return out
}

function planParams(plan: Plan): URLSearchParams {
  const p = new URLSearchParams({ code: encodeWheel(plan.wheel), lvl: String(plan.level) })
  if (plan.extra) p.set('xp', String(plan.extra))
  const g = gradesToParam(plan.grades)
  if (g) p.set('g', g)
  if (plan.gems.length) p.set('gems', gemsToParam(plan.gems))
  return p
}

function readPlan(p: URLSearchParams): Plan | null {
  const wheel = p.get('code') ? decodeWheel(p.get('code')!) : null
  if (!wheel) return null
  const num = (k: string, max: number) => Math.max(0, Math.min(max, Math.floor(Number(p.get(k)) || 0)))
  return { wheel, grades: gradesFromParam(p.get('g')), level: num('lvl', 5000), extra: num('xp', 1000), gems: gemsFromParam(p.get('gems'), wheel.vocation) }
}

/** The last plan, or the last one of a vocation. */
function storedParams(voc?: Vocation): URLSearchParams | null {
  try {
    const s = localStorage.getItem(voc == null ? KEY : `${KEY}.${voc}`)
    return s ? new URLSearchParams(s) : null
  } catch {
    return null
  }
}

/**
 * The plan for a character of `voc` at `level`: this one at that level, or (another vocation) the
 * vocation's last plan, else an empty wheel. The same plan when nothing changes.
 */
export function planFor(plan: Plan, voc: Vocation, level: number | null, remembered: Plan | null): Plan {
  if (voc === plan.wheel.vocation) return level == null || level === plan.level ? plan : { ...plan, level }
  const base = remembered?.wheel.vocation === voc ? remembered : { ...plan, wheel: emptyWheel(voc), gems: [] }
  return { ...base, level: level ?? base.level }
}

export function usePlan() {
  const [params, setParams] = useSearchParams()
  const character = useActiveCharacter()
  const fromUrl = useMemo(() => readPlan(params), [params])
  const plan: Plan = useMemo(() => {
    if (fromUrl) return fromUrl
    const stored = storedParams()
    const remembered = stored && readPlan(stored)
    if (remembered) return remembered
    return {
      wheel: emptyWheel(wheelVocation(character?.vocation ?? '') ?? 0),
      grades: emptyGrades(),
      level: Math.max(character?.level ?? 0, 0) || 1000,
      extra: 0,
      gems: [],
    }
  }, [fromUrl, character])

  // A tab opened without a plan in its link shows the remembered one, and its link says so.
  useEffect(() => {
    if (!fromUrl) setParams(planParams(plan), { replace: true })
  }, [fromUrl, plan, setParams])

  const setPlan = useCallback(
    (next: Plan) => {
      const p = planParams(next)
      try {
        localStorage.setItem(KEY, p.toString())
        localStorage.setItem(`${KEY}.${next.wheel.vocation}`, p.toString())
      } catch {
        // Not remembered; the link still holds it.
      }
      setParams(p, { replace: true })
    },
    [setParams],
  )

  // Follow the selected character: on opening (unless the link is someone else's plan, not the one
  // this browser remembers) and whenever another character, vocation or level comes.
  const foreign = useRef<boolean | null>(null)
  foreign.current ??= fromUrl != null && params.toString() !== (storedParams()?.toString() ?? '')
  const charVoc = character ? wheelVocation(character.vocation) : null
  const charLevel = character?.level ?? null
  const followed = useRef<string | null>(null)
  const charKey = character && charVoc != null ? `${character.id}:${charVoc}:${charLevel}` : null
  useEffect(() => {
    if (charKey == null || charVoc == null || followed.current === charKey) return
    const first = followed.current == null
    followed.current = charKey
    if (first && foreign.current) return
    const stored = storedParams(charVoc)
    const next = planFor(plan, charVoc, charLevel, stored && readPlan(stored))
    if (next !== plan) setPlan(next)
  }, [charKey, charVoc, charLevel, plan, setPlan])

  const workshop = workshopBonus(plan.grades)
  const available = levelPoints(plan.level) + plan.extra + workshop.points
  return { plan, setPlan, available, workshop, query: planParams(plan).toString(), character }
}
