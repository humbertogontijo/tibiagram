import { expect, test } from 'bun:test'
import { partyPmText } from './partyPm'

test('with a message: stars around the name for a Tibia PM', () => {
  expect(partyPmText('Zero Curse', 'Looking for a party')).toBe('*Zero Curse* Looking for a party')
})

test('empty or whitespace message: only the name', () => {
  expect(partyPmText('Zero Curse', '')).toBe('Zero Curse')
  expect(partyPmText('Zero Curse', '   ')).toBe('Zero Curse')
})
