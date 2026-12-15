import { expect, test } from 'bun:test'
import { dayFromNextWeek, parseTibiamapsDay, publishedBefore, TIBIAMAPS_RAW, tibiamapsSource, type DayKills } from './source'

test('parses a tibiamaps day file into the races killed', () => {
  const file = {
    killstatistics: {
      world: 'Antica',
      entries: [
        { race: 'Dharalion', last_day_killed: 1, last_day_players_killed: 0, last_week_killed: 2 },
        { race: 'Rat', last_day_killed: 0, last_day_players_killed: 3, last_week_killed: 0 },
      ],
    },
  }
  expect(parseTibiamapsDay(file)).toEqual({ world: 'Antica', kills: { Dharalion: 1 }, week: { Dharalion: 2 }, taken: null })
  expect(parseTibiamapsDay({ ...file, information: { timestamp: '2026-12-15T02:55:09Z' } })?.taken).toBe(Date.parse('2026-12-15T02:55:09Z'))
  expect(parseTibiamapsDay({ nope: 1 })).toBeNull()
})

test('reads latest and days from the world folder', async () => {
  const asked: string[] = []
  const source = tibiamapsSource(async (url) => {
    asked.push(url.slice(TIBIAMAPS_RAW.length))
    if (url.endsWith('latest.json')) return new Response('2026-12-10.json\n')
    if (url.endsWith('2026-12-10.json')) return Response.json({ killstatistics: { world: 'Antica', entries: [] } })
    return new Response('', { status: 404 })
  })
  expect(await source.latest('Antica')).toBe('2026-12-10')
  expect(await source.day('Antica', '2026-12-10')).toEqual({})
  expect(await source.day('Antica', '2026-12-09')).toBeNull()
  expect(asked).toEqual(['/antica/latest.json', '/antica/2026-12-10.json', '/antica/2026-12-09.json'])
})

test('a missing day from the next one: its week less the other 6 days', () => {
  // Days 1–5 before it, the missing day 6, and day 7 with its week (days 1–7).
  const before: DayKills[] = [{ Rat: 10 }, { Rat: 12, Dharalion: 1 }, { Rat: 9 }, { Rat: 11 }, { Rat: 10 }]
  const next = { kills: { Rat: 8 }, week: { Rat: 73, Dharalion: 2, Grorlam: 1 } }
  expect(dayFromNextWeek(before, next)).toEqual({ Rat: 13, Dharalion: 1, Grorlam: 1 })
})

test("a day's statistics are out by 03:30 Berlin time, summer or winter", () => {
  expect(new Date(publishedBefore('2026-12-15')).toISOString()).toBe('2026-12-15T02:30:00.000Z')
  expect(new Date(publishedBefore('2026-07-15')).toISOString()).toBe('2026-07-15T01:30:00.000Z')
})
