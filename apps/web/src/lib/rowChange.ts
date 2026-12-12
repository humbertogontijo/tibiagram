/**
 * What an edit changed on one entry: the saved row against the edited one, as the rows say it while
 * editing (and in the import reviews): added, removed, or changed from what it was.
 */
import { isMonsterMetric, STEP_LABEL, type Metric } from '../data/catalog'
import { fmt, t } from '../i18n'
import type { EntryProgress } from './entryRow'

export type RowChange = { kind: 'added' | 'removed' } | { kind: 'changed'; was: string }

type Progress = Pick<EntryProgress, 'owned' | 'step' | 'kills' | 'addons' | 'animus' | 'echo' | 'active' | 'note'>

/** Where an entry stood, in a few words: "Stage 1 · 50 kills · Animus". */
export function progressWords(metric: Metric, p: Progress): string {
  if (isMonsterMetric(metric)) {
    if (!p.owned) return t('row.notTracked')
    return [
      p.step != null ? STEP_LABEL[metric][p.step] : t('cat.stepUnknown'),
      p.kills != null ? t('cat.kills', { n: fmt(p.kills) }) : null,
      p.animus ? t('scan.animus') : null,
      p.echo ? t('scan.echo') : null,
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (!p.owned) return p.active ? t('cat.inProgress') : t('row.notHad')
  if (metric === 'outfit') {
    const a = p.addons ?? 0
    return a === 3 ? t('cat.fullAddons') : a ? t('cat.addonN', { n: a }) : t('cat.noAddonsCap')
  }
  return t('row.had')
}

/** Null when nothing changed. */
export function rowChange(metric: Metric, before: Progress, now: Progress): RowChange | null {
  const same =
    before.owned === now.owned &&
    before.step === now.step &&
    before.kills === now.kills &&
    (before.addons ?? 0) === (now.addons ?? 0) &&
    !!before.animus === !!now.animus &&
    !!before.echo === !!now.echo &&
    !!before.active === !!now.active &&
    (before.note ?? '') === (now.note ?? '')
  if (same) return null
  // Lists of things had or not: on or off. Monsters and outfits say what they were.
  if (!isMonsterMetric(metric) && metric !== 'outfit' && before.owned !== now.owned) return { kind: now.owned ? 'added' : 'removed' }
  if (before.owned && !now.owned) return { kind: 'removed' }
  return { kind: 'changed', was: progressWords(metric, before) }
}
