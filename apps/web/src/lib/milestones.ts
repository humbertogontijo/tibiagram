/**
 * Milestones (ADR 0009, docs/social.md): what a character reached between two snapshots of it,
 * worth a post of its own. Each one can be checked against a snapshot, so a reader keeps only the
 * milestones the author's newest snapshot still shows (`share/kinds/milestone.ts`).
 *
 * - `complete`: a category at 100% (every entry there is, as the catalog counts them).
 * - `score`: the score passing a multiple of ten.
 * - `title`: a title the character didn't have.
 * - `boss`: a boss reaching Mastery.
 *
 * Counted with every category and no quest resets, whatever the player picked for their own score:
 * a milestone means the same to every reader.
 */
import { COMPLETION_PARTS, SCORE_PARTS, type PartKey } from '@tibiagram/shared/completion'
import { STEP_MAX, type Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { completionOf } from './completion'
import { bossStep } from './progress'
import { ownedTitles } from './titles'

export type Milestone =
  | { type: 'complete'; part: PartKey; max: number }
  | { type: 'score'; percent: number }
  | { type: 'title'; key: string }
  | { type: 'boss'; key: string }

/** A milestone's identity: the same one twice is one post. */
export const milestoneKey = (m: Milestone): string =>
  m.type === 'complete' ? `complete:${m.part}` : m.type === 'score' ? `score:${m.percent}` : `${m.type}:${m.key}`

/** The score in whole percent, as the score card shows it (every category, no resets). */
const scoreOf = (catalog: Catalog, c: Character) => Math.round(completionOf(catalog, c, SCORE_PARTS, false).ratio * 100)

const tens = (percent: number) => Math.floor(percent / 10) * 10

const mastered = (catalog: Catalog, c: Character) => new Set(catalog.bosstiary.filter((e) => bossStep(c, e.key) === STEP_MAX.bosstiary).map((e) => e.key))

/**
 * What `after` reached since `before`, most notable first. With no `before` (the first snapshot
 * shared), only complete categories and the score's ten: a whole history of titles and bosses would
 * flood the feed.
 */
export function milestonesBetween(catalog: Catalog, before: Character | null, after: Character): Milestone[] {
  const out: Milestone[] = []
  const now = completionOf(catalog, after, SCORE_PARTS, false)
  const was = before ? completionOf(catalog, before, SCORE_PARTS, false) : null
  for (const part of COMPLETION_PARTS) {
    const max = now.max[part]
    if (max > 0 && now.have[part] >= max && !(was && was.have[part] >= was.max[part] && was.max[part] > 0)) out.push({ type: 'complete', part, max })
  }
  const score = tens(Math.round(now.ratio * 100))
  if (score >= 10 && (!was || tens(Math.round(was.ratio * 100)) < score)) out.push({ type: 'score', percent: score })
  if (!before) return out
  const hadTitles = ownedTitles(catalog, before)
  for (const key of ownedTitles(catalog, after)) if (!hadTitles.has(key)) out.push({ type: 'title', key })
  const hadBosses = mastered(catalog, before)
  for (const key of mastered(catalog, after)) if (!hadBosses.has(key)) out.push({ type: 'boss', key })
  return out
}

/**
 * Whether `snapshot` (the author's newest) still shows `m`. A category counts as complete while the
 * snapshot has at least as many entries as the milestone said there were: the catalog may have grown
 * since.
 */
export function milestoneHolds(catalog: Catalog, m: Milestone, snapshot: Character): boolean {
  switch (m.type) {
    case 'complete':
      return completionOf(catalog, snapshot, SCORE_PARTS, false).have[m.part] >= m.max
    case 'score':
      return scoreOf(catalog, snapshot) >= m.percent
    case 'title':
      return ownedTitles(catalog, snapshot).has(m.key)
    case 'boss':
      return bossStep(snapshot, m.key) === STEP_MAX.bosstiary
  }
}

/** A milestone read from untrusted input (a post's content), shape-checked; null when it isn't one. */
export function coerceMilestone(v: unknown): Milestone | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (o.type === 'complete' && (COMPLETION_PARTS as string[]).includes(o.part as string) && Number.isInteger(o.max) && (o.max as number) > 0)
    return { type: 'complete', part: o.part as PartKey, max: o.max as number }
  if (o.type === 'score' && Number.isInteger(o.percent) && (o.percent as number) >= 10 && (o.percent as number) <= 100 && (o.percent as number) % 10 === 0)
    return { type: 'score', percent: o.percent as number }
  if ((o.type === 'title' || o.type === 'boss') && typeof o.key === 'string' && /^[\w-]{1,64}$/.test(o.key)) return { type: o.type, key: o.key }
  return null
}
