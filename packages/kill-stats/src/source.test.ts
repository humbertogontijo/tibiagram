import { expect, test } from 'bun:test'
import { dayFromNextWeek, parseTibiamapsDay, TIBIAMAPS_RAW, tibiamapsSource, weekFits, type DayKills } from './source'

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
  expect(parseTibiamapsDay(file)).toEqual({ world: 'Antica', kills: { Dharalion: 1 }, week: { Dharalion: 2 } })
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
  expect(asked).toEqual(['/antica/latest.json', '/antica/2026-12-10.json', '/antica/2026-12-09.json', '/antica/2026-12-08.json'])
})

test('a missing day from the next one: its week less the other 6 days', () => {
  // Days 1–5 before it, the missing day 6, and day 7 with its week (days 1–7).
  const before: DayKills[] = [{ Rat: 10 }, { Rat: 12, Dharalion: 1 }, { Rat: 9 }, { Rat: 11 }, { Rat: 10 }]
  const next = { kills: { Rat: 8 }, week: { Rat: 73, Dharalion: 2, Grorlam: 1 } }
  expect(dayFromNextWeek(before, next)).toEqual({ Rat: 13, Dharalion: 1, Grorlam: 1 })
})

test("a day the same as the one before isn't out yet", async () => {
  const file = (kills: DayKills) => ({ killstatistics: { world: 'Antica', entries: Object.entries(kills).map(([race, n]) => ({ race, last_day_killed: n })) } })
  const days: Record<string, DayKills> = { '2026-12-14': { Rat: 40, Dharalion: 1 }, '2026-12-15': { Rat: 40, Dharalion: 1 }, '2026-12-16': { Rat: 41 } }
  const source = tibiamapsSource(async (url) => {
    const d = days[url.slice(-15, -5)]
    return d ? Response.json(file(d)) : new Response('', { status: 404 })
  })
  expect(await source.day('Antica', '2026-12-15')).toBeNull()
  expect(await source.day('Antica', '2026-12-16')).toEqual({ Rat: 41 })
  // No day before to compare with: read as it is.
  expect(await source.day('Antica', '2026-12-14')).toEqual({ Rat: 40, Dharalion: 1 })
})

test("a file saved a day late: its week ends the day before its date", () => {
  // 6 days before the late day (oldest first), then the late day itself.
  const six: DayKills[] = [{ Rat: 10 }, { Rat: 12 }, { Rat: 9 }, { Rat: 11 }, { Rat: 10 }, { Rat: 13 }]
  const late = { kills: { Rat: 8 }, week: { Rat: 73 } }
  expect(weekFits(six, late)).toBe(true)
  // Against the 6 days before its own date (the late day missing, counted as none): off by a day's kills.
  expect(weekFits([...six.slice(1), {}], late)).toBe(false)
})
