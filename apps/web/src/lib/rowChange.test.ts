import { describe, expect, test } from 'bun:test'
import { STEP_LABEL } from '../data/catalog'
import { rowChange } from './rowChange'

describe('rowChange', () => {
  test('nothing changed', () => {
    expect(rowChange('bestiary', { owned: true, step: 1, kills: 50 }, { owned: true, step: 1, kills: 50 })).toBeNull()
    expect(rowChange('mount', { owned: false }, { owned: false })).toBeNull()
  })

  test('a monster says what it was', () => {
    expect(rowChange('bestiary', { owned: true, step: 1, kills: 50 }, { owned: true, step: 3, kills: 1000 })).toEqual({ kind: 'changed', was: `${STEP_LABEL.bestiary[1]} · 50 kills` })
    expect(rowChange('bestiary', { owned: false }, { owned: true, step: 2 })).toEqual({ kind: 'changed', was: 'not tracked' })
    expect(rowChange('bestiary', { owned: true, step: 2, animus: false }, { owned: true, step: 2, animus: true })).toEqual({ kind: 'changed', was: STEP_LABEL.bestiary[2] })
    expect(rowChange('bosstiary', { owned: true, step: 1 }, { owned: false })).toEqual({ kind: 'removed' })
  })

  test('things had or not are added or removed', () => {
    expect(rowChange('achievement', { owned: false }, { owned: true })).toEqual({ kind: 'added' })
    expect(rowChange('mount', { owned: true }, { owned: false })).toEqual({ kind: 'removed' })
  })

  test('an outfit says its addons', () => {
    expect(rowChange('outfit', { owned: true, addons: 1 }, { owned: true, addons: 3 })).toEqual({ kind: 'changed', was: 'Addon 1' })
    expect(rowChange('outfit', { owned: false }, { owned: true, addons: 0 })).toEqual({ kind: 'changed', was: 'not had' })
  })
})
