import { describe, expect, test } from 'bun:test'
import { cleanSubarea, parseRaidPage, raidEvent, raidMessages, raidTime } from './raids'

const PAGE = `== Announced Raids ==

=== Orshabaal Raid near Edron ===
{{Minimap|x=129.94|y=123.212|z=7|zoom=1}}

Subarea: Edron Surroundings

Events:
{{Raid Message|00:00:00|Orshabaal's minions are working on his return to the World. LEAVE Edron at once, mortals.|00:03:20|Orshabaal is about to make his way into the mortal realm. Run for your lives!}}
{{CreatureList|type=CompactBox2
 |Orshabaal
 |Demon
}}

=== Goblin Raid ===
Subarea: Edron Surroundings (not announced)

{{Raid Message|00:00|Goblins are converging west of [[Edron]].|00:04||notes2=More goblins.|00:05}}
{{Template:CreatureList|type = CompactBox2
 |Goblin
 |Monk (Creature)
}}

== Unannounced Raids ==

=== Skunk Raid in Edron ===
{{Raid Message|00:00}}

==== 4th floor map ====
{{CreatureList|type=CompactBox2
 |Skunk
}}

=== The Mutated Pumpkin ===
This raid has occurred every year since 2008 for [[Halloween]]. Its waves are 4 hours apart.

{{Raid Message|00:00:00|Pumpkins!}}
{{CreatureList|type=CompactBox2
 |The Mutated Pumpkin
}}

=== No creatures ===
Just text.
`

describe('parseRaidPage', () => {
  const raids = parseRaidPage('Edron Raids', PAGE)

  test('one raid per section with creatures, the area from the page', () => {
    expect(raids.map((r) => r.name)).toEqual(['Orshabaal Raid near Edron', 'Goblin Raid', 'Skunk Raid in Edron', 'The Mutated Pumpkin'])
    expect(raids.every((r) => r.area === 'Edron')).toBe(true)
  })

  test('messages without the times, creatures without the options', () => {
    expect(raids[0]).toEqual({
      slug: 'edronorshabaalraidnearedron',
      name: 'Orshabaal Raid near Edron',
      area: 'Edron',
      subarea: 'Edron Surroundings',
      messages: [
        "Orshabaal's minions are working on his return to the World. LEAVE Edron at once, mortals.",
        'Orshabaal is about to make his way into the mortal realm. Run for your lives!',
      ],
      messageAt: [0, 200],
      creatures: ['Orshabaal', 'Demon'],
      event: null,
    })
    expect(raids[1]!.messages).toEqual(['Goblins are converging west of Edron.'])
    expect(raids[1]!.messageAt).toEqual([0])
    expect(raids[1]!.creatures).toEqual(['Goblin', 'Monk (Creature)'])
  })

  test('an unannounced raid has no messages or subarea', () => {
    expect(raids[2]).toMatchObject({ subarea: null, messages: [], creatures: ['Skunk'] })
  })

  test('the event a seasonal raid belongs to', () => {
    expect(raids[3]!.event).toBe('Halloween')
  })
})

test('cleanSubarea', () => {
  expect(cleanSubarea('Edron Surroundings (not announced)')).toBe('Edron Surroundings')
  expect(cleanSubarea('Venore Southern Swamp.')).toBe('Venore Southern Swamp')
  expect(cleanSubarea("[[Ashta'daramai]] (the subarea appears as [[Ashta'daramai]] in-game)")).toBe("Ashta'daramai")
  expect(cleanSubarea('Ice Islands (the Ice Islands subarea only appears in-game, no subarea is announced in the [[Tibia Observer]] app)')).toBe('Ice Islands')
})

test('raidEvent', () => {
  expect(raidEvent("This raid happened during [[Tibia's 10th Anniversary]]. It may happen again.")).toBe("Tibia's 10th Anniversary")
  expect(raidEvent('{{Raid Message|00:00|Hunt for [[Ferumbras]]}} Just a raid.')).toBeNull()
})

describe('broadcast times', () => {
  test('h:m:s; two parts as 00:m or m:s; unknown digits as 0', () => {
    expect(raidTime('00:03:20')).toBe(200)
    expect(raidTime('00:07')).toBe(420)
    expect(raidTime('10:00')).toBe(600)
    expect(raidTime('12:??')).toBe(720)
    expect(raidTime('00:06:??')).toBe(360)
  })

  test('each time goes to the text after it; a wave without a broadcast is skipped', () => {
    expect(
      raidMessages(['00:00:00', 'Orcs assemble.', 'notes1=orcs spawn', '00:06:??', '', 'notes2=more orcs', '00:07:30', 'Orcs attack!', 'Every 15 minutes', 'Again!']),
    ).toEqual([
      { text: 'Orcs assemble.', at: 0 },
      { text: 'Orcs attack!', at: 450 },
      { text: 'Every 15 minutes', at: null },
      { text: 'Again!', at: null },
    ])
  })
})
