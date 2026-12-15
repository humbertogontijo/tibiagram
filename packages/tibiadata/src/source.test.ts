import { describe, expect, test } from 'bun:test'
import { fetchBoosted, fetchCharacter, parseGuild, parseOnlinePlayers, parseWorldNames, TIBIADATA_BOOSTABLE_BOSSES_URL, TIBIADATA_CREATURES_URL, type Fetcher } from './source'

test('world names, regular and tournament, sorted and unique', () => {
  const body = { worlds: { regular_worlds: [{ name: 'Wintera' }, { name: 'Antica' }, { name: 'Antica' }], tournament_worlds: [{ name: 'Endebra' }] } }
  expect(parseWorldNames(body)).toEqual(['Antica', 'Endebra', 'Wintera'])
  expect(parseWorldNames({ worlds: { regular_worlds: [{ name: 'Antica' }], tournament_worlds: null } })).toEqual(['Antica'])
  expect(parseWorldNames({ nope: 1 })).toEqual([])
})

test('boosted: each list read on its own', async () => {
  const get: Fetcher = async (url) =>
    url === TIBIADATA_CREATURES_URL
      ? Response.json({ creatures: { boosted: { name: 'Rat' } } })
      : url === TIBIADATA_BOOSTABLE_BOSSES_URL
        ? new Response('', { status: 502 })
        : new Response('', { status: 404 })
  expect(await fetchBoosted(get)).toEqual({ creature: 'Rat', boss: null })
})

test('character: profile, unknown name, failure', async () => {
  const profile = { character: { character: { name: 'Bubble', world: 'Antica', vocation: 'Elite Knight', level: 400, sex: 'female', unlocked_titles: 3, comment: 'npub1abc' } } }
  expect(await fetchCharacter('Bubble ', async () => Response.json(profile))).toEqual({
    name: 'Bubble', world: 'Antica', vocation: 'Elite Knight', level: 400, sex: 'female', achievementPoints: null, unlockedTitles: 3, comment: 'npub1abc',
  })
  expect(await fetchCharacter('Nobody', async () => new Response('', { status: 404 }))).toBeNull()
  expect(fetchCharacter('Bubble', async () => new Response('', { status: 500 }))).rejects.toThrow('HTTP 500')
})

describe('online players and guilds', () => {
  test('reads the online list, skipping what is not a player', () => {
    expect(parseOnlinePlayers({ world: { online_players: [{ name: 'Abc', level: 276, vocation: 'Elite Knight' }, { name: 'X' }, null] } })).toEqual([
      { name: 'Abc', level: 276, vocation: 'Elite Knight' },
    ])
    expect(parseOnlinePlayers({ world: {} })).toEqual([])
  })
  test('reads a guild, or null without one', () => {
    expect(parseGuild({ guild: { name: 'Red Rose', world: 'Antica', members: [{ name: 'A', level: 1 }, { level: 2 }] } })).toEqual({
      name: 'Red Rose',
      world: 'Antica',
      members: ['A'],
    })
    expect(parseGuild({ guild: { name: '' } })).toBeNull()
  })
})
