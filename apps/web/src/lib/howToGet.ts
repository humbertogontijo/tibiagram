/**
 * How to get a catalog entry, as a few lines of plain text for its details: the wiki's text for
 * outfits and mounts (`how`), where monsters and bosses live and the kills they need, where a quest
 * is played and from what level, what a Cyclopedia achievement counts. Achievements and titles
 * otherwise carry their own (spoiler, description).
 */
import { isMonsterMetric, type AnyEntry, type BestiaryEntry, type Catalog, type Metric, type QuestEntry } from '../data/catalog'
import { killThresholds } from '../data/characterFile'
import { achievementGoal, goalScope } from './achievementProgress'
import { fmt, t } from '../i18n'

const places = (loc: string[] | undefined) => (loc?.length ? loc.slice(0, 6).join(', ') + (loc.length > 6 ? ', …' : '') : null)

export function howToGet(catalog: Catalog, metric: Metric, entry: AnyEntry): string[] {
  const out: string[] = []
  if (entry.how) out.push(entry.how)
  if (isMonsterMetric(metric)) {
    const where = places((entry as BestiaryEntry).loc)
    if (where) out.push(t(metric === 'bestiary' ? 'how.huntIn' : 'how.bossIn', { places: where }))
    const th = killThresholds(catalog, metric, entry.key)
    if (th) out.push(t(metric === 'bestiary' ? 'how.kills' : 'how.bossKills', { n: fmt(th[2]) }))
  }
  if (metric === 'achievement') {
    const goal = achievementGoal(entry.key)
    if (goal) {
      const { pool } = goalScope(catalog, goal)
      if (goal.kind === 'difficulty') out.push(t('how.goalDifficulty', { difficulty: goal.difficulty, pool: fmt(pool) }))
      else if (goal.kind === 'any') out.push(t('how.goalAny'))
      else out.push(t('how.goalAnimusClasses', { pool }))
    }
  }
  if (metric === 'quest') {
    const q = entry as QuestEntry
    const where = places(q.loc)
    if (where) out.push(t('how.questIn', { places: where }))
    if (q.level) out.push(t('cat.levelPlus', { level: q.level }))
  }
  return out
}
