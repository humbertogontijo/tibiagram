import { RAID_SEASONS } from '../kept/raidSeasons'
import { expect, test } from 'bun:test'
import mapdata from '@tibiagram/data/tibia-client/mapdata'
import { placedRaids, raidTypeIds } from './raids'

const raids = [
  { slug: 'leopold', messages: ['Once more, the sinister Sir Leopold leads his henchmen out of the book pages to wreak havoc.'] },
  { slug: 'twinA', messages: ['The same words are said about both of these raids.'] },
  { slug: 'twinB', messages: ['The same words are said about both of these raids.'] },
  { slug: 'townA', messages: ['Goblins of the infamous Grynch Clan are invading Thais to steal all presents, beware!'] },
  { slug: 'townB', messages: ['Goblins of the infamous Grynch Clan are invading Carlin to steal all presents, beware!'] },
  { slug: 'quiet', messages: [] },
]

test("Observer's raid types find their raid by its first broadcast, or by hand", () => {
  const types = {
    2257: 'Once more - the sinister Sir Leopold leads his henchmen out of the book pages to wreak havoc!',
    5: 'The same words are said about both of these raids.',
    39: 'Goblins of the infamous Grynch Clan are invading Carlin to steal all presents, beware!',
    6: 'Nothing the wiki knows is happening here.',
  }
  // Said of two raids: neither.
  expect([...raidTypeIds(raids, types, { 165: 'quiet' })]).toEqual([
    ['townB', [39]],
    ['leopold', [2257]],
    ['quiet', [165]],
  ])
  expect(() => raidTypeIds(raids, {}, { 1: 'gone' })).toThrow('gone')
})

test("every raid is in an area and subarea Observer has (the client's map data: same ids and names)", () => {
  const areaOf = new Map(mapdata.area.flatMap((a) => a.subareas.map((id) => [id, a.name] as const)))
  const places = new Set(mapdata.subarea.map((s) => `${areaOf.get(s.id)} · ${s.name}`))
  const areas = new Set(areaOf.values())
  const wrong = placedRaids().filter((r) => (r.subarea ? !places.has(`${r.area} · ${r.subarea}`) : !areas.has(r.area)))
  expect(wrong.map((r) => `${r.slug}: ${r.area} · ${r.subarea}`)).toEqual([])
})

test('every creature with its own dates is one a seasonal raid brings', () => {
  const seasonal = new Set(placedRaids().flatMap((r) => (r.event ? r.creatures : [])))
  expect(Object.keys(RAID_SEASONS).filter((name) => !seasonal.has(name))).toEqual([])
})
