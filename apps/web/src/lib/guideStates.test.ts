import { describe, expect, test } from 'bun:test'
import { GUIDE_ANSWERS } from '@tibiagram/shared/worldStatus'
import { en } from '../i18n/en'
import { t } from '../i18n'
import { GUIDE_STATES, guideState, guideStateAt, guideStateLine } from './guideStates'

describe('guide states', () => {
  test('one state per guide answer, each with a message', () => {
    for (const g of GUIDE_ANSWERS) {
      expect({ change: g.change, n: (GUIDE_STATES[g.change] ?? []).length }).toEqual({ change: g.change, n: g.says.length })
      for (const s of GUIDE_STATES[g.change] ?? []) {
        expect(!!s.names?.length || !!s.key).toBe(true)
        if (s.key) expect(en[s.key]).toBeTruthy()
      }
    }
    expect(Object.keys(GUIDE_STATES).filter((c) => !GUIDE_ANSWERS.some((g) => g.change === c))).toEqual([])
  })

  test('reads the state from the sentence', () => {
    expect(guideState('Hive Born', 'The hives defences have fallen. Its armies are confused and in shambles. All structures are open for invaders.')).toEqual({
      mark: '✅',
      key: 'gs.hive-born.2',
    })
    expect(guideState('Hive Born', 'Something else entirely, long enough to not match anything.')).toBeNull()
  })

  test('names stay as the game has them, the rest translated', () => {
    expect(guideStateLine(guideStateAt('Overhunting', 0)!, t)).toBe('White Deer')
    expect(guideStateLine(guideStateAt('Overhunting', 1)!, t)).toBe('⚠️ White Deer · dwindling')
    expect(guideStateLine(guideStateAt('Demon Wars', 2)!, t)).toBe('✅ Shaburak Lord, Shaburak Prince')
  })
})
