import { expect, test } from 'bun:test'
import { baseVocationOf, shareRange } from './party'

test('two thirds either way (TibiaWiki: 40 and 60, 200 and 300 can share)', () => {
  expect(shareRange(60)).toEqual([40, 90])
  expect(shareRange(200)).toEqual([134, 300])
  expect(shareRange(300)).toEqual([200, 450])
  expect(shareRange(100)).toEqual([67, 150])
})

test('base vocations', () => {
  expect(baseVocationOf('Elite Knight')).toBe('Knight')
  expect(baseVocationOf('Exalted Monk')).toBe('Monk')
  expect(baseVocationOf('None')).toBe('None')
})
