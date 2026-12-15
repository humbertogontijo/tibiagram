import { expect, test } from 'bun:test'
import { splitExpandedCreatures } from './splitCreatures'

test('a boss without hit points takes them from a variant page with its in-game name', () => {
  const { bosstiary } = splitExpandedCreatures([
    { templateType: 'Creature', name: 'Feroxa', bosstiaryclass: 'Nemesis', hp: '?' },
    { templateType: 'Creature', name: 'Feroxa (Killable Werewolf)', actualname: 'Feroxa', hp: '150000' },
    { templateType: 'Creature', name: 'The Abomination', bosstiaryclass: 'Nemesis', hp: '750000?' },
    { templateType: 'Creature', name: 'Grorlam', bosstiaryclass: 'Nemesis', hp: '?' },
  ])
  expect(bosstiary.map((b) => [b.name, b.hp])).toEqual([
    ['Feroxa', 150000],
    ['The Abomination', 750000],
    ['Grorlam', undefined],
  ])
})
