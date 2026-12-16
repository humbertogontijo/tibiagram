import { expect, test } from 'bun:test'
import { DOWN, NORTH, parseItems } from './items'

test('reads floor changes and types, for single ids and ranges', () => {
  const xml = `<items>
    <item id="1" name="stairs"><attribute key="floorchange" value="north"/></item>
    <item fromid="10" toid="12" name="hole"><attribute key="floorchange" value="down"/></item>
    <item id="20" name="door"><attribute key="type" value="door"/></item>
    <item id="30" name="plain"/>
  </items>`
  const { floorChange, types } = parseItems(xml)
  expect([...floorChange]).toEqual([[1, NORTH], [10, DOWN], [11, DOWN], [12, DOWN]])
  expect([...types]).toEqual([[20, 'door']])
})

test('closed passages: what an open hole decays back into, unless that is ground', () => {
  const xml = `<items>
    <item id="593" name="stone pile"><attribute key="primarytype" value="rocks"/></item>
    <item id="594" name="hole"><attribute key="floorchange" value="down"/><attribute key="decayTo" value="593"/></item>
    <item fromid="6683" toid="6686" name="ice"/>
    <item id="610" name="hole"><attribute key="floorchange" value="down"/><attribute key="decayTo" value="6683"/></item>
    <item fromid="351" toid="355" name="dirt floor"/>
    <item id="394" name="hole"><attribute key="floorchange" value="down"/><attribute key="decayTo" value="354"/></item>
    <item id="608" name="loose ice pile"/>
    <item id="609" name="hole"><attribute key="floorchange" value="down"/><attribute key="decayTo" value="608"/></item>
  </items>`
  expect([...parseItems(xml).opens]).toEqual([[593, DOWN], [608, DOWN]])
})
