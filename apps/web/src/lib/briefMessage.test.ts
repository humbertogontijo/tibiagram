import { describe, expect, test } from 'bun:test'
import { briefMessage, type BriefFacts } from './briefMessage'

const empty: BriefFacts = {
  date: 'Monday, December 14',
  world: 'Gladera',
  boosted: null,
  rashid: null,
  yasir: null,
  dreamScar: null,
  dromeEnds: null,
  eventsNow: [],
  eventsNext: [],
  worldChanges: [],
  miniWorldChanges: [],
  raids: [],
  due: [],
}

describe('briefMessage', () => {
  test('a day with nothing known is just its heading', () => {
    expect(briefMessage(empty)).toBe('📌 Monday, December 14\n🌞 Today on Gladera')
  })

  test('writes each known section, blank lines between', () => {
    const text = briefMessage({
      ...empty,
      boosted: { creature: 'Crusader', boss: 'Megasylvan Yselda' },
      rashid: 'Svargrond',
      yasir: [],
      dreamScar: 'Izcandar the Banished',
      dromeEnds: 'Dec 23, 06:00',
      eventsNow: [{ name: 'Christmas', when: 'Dec 12 – Dec 31' }],
      eventsNext: [{ name: 'Double XP', when: '' }],
      worldChanges: [{ name: 'Hive Born', says: 'The hives defences have fallen.', state: '✅ All open', count: 20 }],
      miniWorldChanges: [{ title: 'Spirit Gate Vengoth', detail: '', name: 'Spirit Grounds' }, { title: 'Something new', detail: '', name: null }],
      raids: ['Ferumbras'],
      due: [{ name: 'Thul', chance: '24%' }, { name: 'Hemming', chance: '22%' }],
    })
    expect(text).toBe(
      [
        '📌 Monday, December 14\n🌞 Today on Gladera',
        '👾 Boosted creature: Crusader\n👹 Boosted boss: Megasylvan Yselda',
        '🔔 World bosses: Thul 24%, Hemming 22%',
        '🌎 Events on now\n🎄 Christmas (Dec 12 – Dec 31)',
        '📅 Next events\n🏋 Double XP',
        '💸 Traders\n👳 Rashid: Svargrond\n💰 Yasir: ❌',
        '🧝 Dream Scar boss: Izcandar the Banished\n🎰 Tibiadrome: rotation ends Dec 23, 06:00',
        '🎎 World changes (Guide NPCs)\n🐜 Hive Born: ✅ All open (20 actions today)',
        '🗺 Mini world changes\n👻 Spirit Gate Vengoth\n• Something new',
        '⚔️ Raids\n🚨 Ferumbras',
      ].join('\n\n'),
    )
  })

  test('the boot and the raid chances go with the day', () => {
    const text = briefMessage({
      ...empty,
      boot: { offline: false, time: '06:04' },
      due: [{ name: 'Ferumbras', chance: '40%' }],
      raidChances: [{ name: 'Midnight Panther in Tiquanda', chance: '25%' }],
    })
    expect(text).toBe(
      [
        '📌 Monday, December 14\n🌞 Today on Gladera\n🔌 Gladera booted at 06:04',
        '🔔 World bosses: Ferumbras 40%\n⚔️ Raid chances: Midnight Panther in Tiquanda 25%',
      ].join('\n\n'),
    )
    expect(briefMessage({ ...empty, boot: { offline: true, time: '' } })).toContain('🔌 Gladera is offline for server save')
  })

  test('Yasir: unknown is left out; several towns are listed as one of them', () => {
    expect(briefMessage(empty)).not.toContain('Yasir')
    expect(briefMessage({ ...empty, yasir: ['Carlin', 'Ankrahmun'] })).toContain('💰 Yasir: Carlin or Ankrahmun')
  })
})
