/**
 * What each Guide NPC answer means for a player, in a word or two: what spawns or can be fought
 * there (by its game name, never translated), else what's open. A mark
 * says whether its content can be done now (✅), can't (❌), is on its way (⏳), is about to
 * change (⚠️) or sleeps (💤); none when it's neither (Overhunting's deer or wolves).
 * One entry per answer in `GUIDE_ANSWERS` (`@tibiagram/shared/worldStatus`), in its order; the
 * guide's own sentence stays as the source, shown on hover. Written by hand from TibiaWiki's world
 * change spoiler pages, read 2026-12-14. A guide's answer can't say more than it does: it doesn't
 * say how many of Horestis' five jars are left, only whether any are.
 */
import { GUIDE_ANSWERS, sentenceIndex } from '@tibiagram/shared/worldStatus'
import type { MessageKey } from '../i18n'

export type GuideMark = '✅' | '❌' | '⏳' | '⚠️' | '💤' | ''
export type GuideState = {
  mark: GuideMark
  /** What spawns or can be fought there in this state, by its game name (never translated). */
  names?: string[]
  /** The rest, translated; absent when the names say it all. */
  key?: MessageKey
}

export const GUIDE_STATES: Record<string, GuideState[]> = {
  'Awash': [
    { mark: '❌', key: 'gs.awash.0' },
    { mark: '⏳', key: 'gs.awash.1' },
    { mark: '✅', names: ['Deepling Scout', 'Groam'] },
    { mark: '⚠️', names: ['Deepling Scout', 'Groam'], key: 'gs.awash.3' },
    { mark: '⚠️', names: ['Deepling Scout', 'Groam'], key: 'gs.awash.4' },
  ],
  'Deeplings': [
    { mark: '❌', key: 'gs.deeplings.0' },
    { mark: '⏳', names: ['Drowned Library'] },
    { mark: '✅', names: ['Jaul', 'Tanjis', 'Obujos'] },
  ],
  'Demon Wars': [
    { mark: '❌', key: 'gs.demon-wars.0' },
    { mark: '✅', names: ['Shaburak Lord'] },
    { mark: '✅', names: ['Shaburak Lord', 'Shaburak Prince'] },
    { mark: '✅', names: ['Askarak Lord'] },
    { mark: '✅', names: ['Askarak Lord', 'Askarak Prince'] },
  ],
  'Hive Born': [
    { mark: '❌', key: 'gs.hive-born.0' },
    { mark: '⏳', key: 'gs.hive-born.1' },
    { mark: '✅', key: 'gs.hive-born.2' },
  ],
  'Horse Station': [
    { mark: '❌', key: 'gs.horse-station.0' },
  ],
  'Overhunting': [
    { mark: '', names: ['White Deer'] },
    { mark: '⚠️', names: ['White Deer'], key: 'gs.overhunting.1' },
    { mark: '', names: ['Starving Wolf'] },
    { mark: '⚠️', names: ['White Deer'], key: 'gs.overhunting.3' },
  ],
  'Steamship': [
    { mark: '❌', key: 'gs.steamship.0' },
    { mark: '⏳', key: 'gs.steamship.1' },
  ],
  'Swamp Fever': [
    { mark: '✅', names: ['Feverish Citizen'] },
  ],
  'The Fire-Feathered Serpent': [
    { mark: '💤', key: 'gs.the-fire-feathered-serpent.0' },
    { mark: '⏳', key: 'gs.the-fire-feathered-serpent.1' },
    { mark: '✅', names: ['Renegade Quara'] },
  ],
  "The Mummy's Curse": [
    { mark: '✅', key: 'gs.the-mummys-curse.0' },
    { mark: '⏳', names: ['Horestis'] },
    { mark: '⏳', key: 'gs.the-mummys-curse.2' },
    { mark: '❌', key: 'gs.the-mummys-curse.3' },
  ],
  'Thornfire': [
    { mark: '❌', key: 'gs.thornfire.0' },
  ],
  'Twisted Waters': [
    { mark: '', key: 'gs.twisted-waters.0' },
    { mark: '⏳', key: 'gs.twisted-waters.1' },
    { mark: '✅', names: ['Shimmer Swimmer'] },
    { mark: '❌', key: 'gs.twisted-waters.3' },
  ],
}

/** The state a guide's answer about `change` names; null when we don't know the answer. */
export function guideState(change: string, says: string): GuideState | null {
  const g = GUIDE_ANSWERS.find((x) => x.change === change)
  const i = g ? sentenceIndex(g, says) : -1
  return i >= 0 ? guideStateAt(change, i) : null
}

/** The state of `change`'s `i`th guide answer. */
export function guideStateAt(change: string, i: number): GuideState | null {
  return GUIDE_STATES[change]?.[i] ?? null
}

/** A state as one line of text, without its mark: "White Deer · few left". */
export function guideStateLabel(state: GuideState, t: (key: MessageKey) => string): string {
  return [state.names?.join(', '), state.key && t(state.key)].filter(Boolean).join(' · ')
}

/** With its mark: "✅ Horestis · awake". */
export function guideStateLine(state: GuideState, t: (key: MessageKey) => string): string {
  return [state.mark, guideStateLabel(state, t)].filter(Boolean).join(' ')
}
