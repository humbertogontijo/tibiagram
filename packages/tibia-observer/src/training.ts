/**
 * Offline training pool estimates from Observer's training reports.
 *
 * Observer only reports thresholds crossed (the ones a training rule asks for: 6 h stored, full,
 * 6 h left, 1 h left, empty), each with the time left then and whether the pool is filling or
 * draining. Between reports the pool moves one second per second, in that direction, between 0 and
 * 12 h. So this is an estimate: training that stops early (logging in from the bed) only shows at
 * the next report.
 * Observer may send a report up to 15 minutes after the threshold.
 */
import type { OfflineTrainingData } from './types'

export const TRAINING_POOL_MAX_S = 12 * 3600

/** The newest report per character, from what we had and a new poll's reports. */
export function latestTrainingReports(prev: readonly OfflineTrainingData[], fresh: readonly OfflineTrainingData[]): OfflineTrainingData[] {
  const byCharacter = new Map<string, OfflineTrainingData>()
  for (const r of [...prev, ...fresh]) {
    // Stored by an older version of the site, maybe without one.
    if (r.characterId == null) continue
    const id = String(r.characterId)
    const had = byCharacter.get(id)
    if (!had || Date.parse(r.date) >= Date.parse(had.date)) byCharacter.set(id, r)
  }
  return [...byCharacter.values()]
}

/** Seconds stored when the report was made: what it says, filling or draining (as the app reads it). */
export function storedAtReport(r: Pick<OfflineTrainingData, 'timeLeftSeconds'>): number {
  return Math.max(0, Math.min(TRAINING_POOL_MAX_S, r.timeLeftSeconds))
}

export type TrainingEstimate = {
  /** Seconds stored now (estimated). */
  stored: number
  filling: boolean
  /** When the pool will be full (filling) or empty (draining), ms; null once it is. */
  doneAt: number | null
  /** The report it's based on (ms). */
  reportedAt: number
}

export function trainingEstimate(r: OfflineTrainingData, nowMs: number): TrainingEstimate {
  const reportedAt = Date.parse(r.date)
  const atReport = storedAtReport(r)
  // Emptied: training stopped, so it fills again from 0.
  const filling = r.poolIsGrowing || atReport === 0
  const elapsed = Math.max(0, (nowMs - reportedAt) / 1000)
  const stored = filling ? Math.min(TRAINING_POOL_MAX_S, atReport + elapsed) : Math.max(0, atReport - elapsed)
  const rest = filling ? TRAINING_POOL_MAX_S - stored : stored
  return { stored, filling, doneAt: rest > 0 ? nowMs + rest * 1000 : null, reportedAt }
}

/** The newest report about a character (its Observer `characterId`). */
export function reportFor(reports: readonly OfflineTrainingData[], characterId: number | string): OfflineTrainingData | null {
  return reports.find((r) => String(r.characterId) === String(characterId)) ?? null
}
