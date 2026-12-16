import { describe, expect, test } from 'bun:test'
import { mapperCoords, sectionText } from './wikiPages'

describe('mapperCoords', () => {
  test('reads positional coordinates', () => {
    expect(mapperCoords('{{Mapper Coords|129.210|126.20|12|4|text=here}}')).toEqual([[33234, 32276, 12]])
  })
  test('skips named arguments written first', () => {
    expect(mapperCoords('{{Mapper Coords|text=here|127.191|123.106|13|2|1|0.50.5}}')).toEqual([[32703, 31594, 13]])
  })
  test('ignores a template without coordinates', () => {
    expect(mapperCoords('{{Mapper Coords|text=here}}')).toEqual([])
  })
  test('reads legacy Mapper?coords URLs with commas, hyphens, or {{=}}', () => {
    expect(mapperCoords('[http://tibia.wikia.com/wiki/Mapper?coords=126.106,122.139,7 here]')).toEqual([[32362, 31371, 7]])
    expect(mapperCoords('[https://tibia.fandom.com/wiki/Mapper?coords=128.247-126.130-11-2-1-1 here]')).toEqual([[33015, 32386, 11]])
    expect(mapperCoords('[http://tibia.wikia.com/wiki/Mapper?coords{{=}}125.183,128.172,9,4,1,1 here]')).toEqual([[32183, 32940, 9]])
  })
})

describe('sectionText', () => {
  const PAGE = `intro
== Fire Section ==
fire body
=== Sub ===
sub body
== Energy Section ==
energy body
`
  test('extracts a section until the next peer heading', () => {
    expect(sectionText(PAGE, 'Fire Section')).toBe('fire body\n=== Sub ===\nsub body')
    expect(sectionText(PAGE, 'energy_section')).toBe('energy body\n')
    expect(sectionText(PAGE, 'Missing')).toBeNull()
  })
})
