import { describe, expect, test } from 'bun:test'
import { movedPath, NAV_GROUPS, navPlace, pagePath, sitePageOf, TOOLS } from './siteNav'
import { PARTS } from './completion'

describe('old links', () => {
  test('a character or Explore category opens its page', () => {
    expect(movedPath('/character/bestiary')).toBe('/bestiary')
    expect(movedPath('/character/outfits/')).toBe('/outfits')
    expect(movedPath('/explore/bosstiary')).toBe('/bosstiary')
    expect(movedPath('/explore')).toBe('/bestiary')
  })
  test('the character page itself stays', () => {
    expect(movedPath('/character')).toBeNull()
  })
  test('a tool opens its page', () => {
    expect(movedPath('/tools/map')).toBe('/map')
    expect(movedPath('/tools/spawn-chances')).toBe('/spawn-chances')
    expect(movedPath('/tools')).toBe('/wheel')
    expect(movedPath('/tools/events')).toBe('/today')
    expect(movedPath('/tools/workshop')).toBe('/fragment-workshop')
    expect(movedPath('/tools/nope')).toBe('/wheel')
    expect(movedPath('/tools/party')).toBe('/party')
  })
  test('anything else is not an old link', () => {
    expect(movedPath('/today')).toBeNull()
  })
})

describe('the site map', () => {
  test('every category and every tool but the map sits in exactly one group', () => {
    const listed = NAV_GROUPS.flatMap((g) => g.areas.flatMap((a) => a.parts.map((p) => p.href)))
    expect(new Set(listed).size).toBe(listed.length)
    for (const k of PARTS) expect(listed).toContain(`/${k === 'charm' ? 'bestiary' : k === 'boss' ? 'bosstiary' : k}`)
    for (const x of TOOLS) if (x.id !== 'map') expect(listed).toContain(`/${x.id}`)
  })
  test('pages name their group', () => {
    expect(navPlace('/echo')?.group.key).toBe('bestiary')
    expect(navPlace('/bestiary')?.group.key).toBe('bestiary')
    expect(navPlace('/charms')?.group.key).toBe('tools')
    expect(navPlace('/party')?.group.key).toBe('tools')
    expect(navPlace('/fragment-workshop')?.area.key).toBe('wheel')
    expect(navPlace('/spawn-chances')?.group.key).toBe('bosses')
    expect(navPlace('/map')).toBeNull()
  })
  test('slugs resolve to categories or tools', () => {
    expect(sitePageOf('bestiary')).toEqual({ kind: 'part', part: 'charm' })
    expect(sitePageOf('charms')).toEqual({ kind: 'tool', tool: 'charms' })
    expect(sitePageOf('character')).toBeNull()
  })
  test("a score area's categories are one page for scrolling", () => {
    expect(pagePath('/bestiary')).toBe(pagePath('/echo'))
    expect(pagePath('/bestiary')).not.toBe(pagePath('/outfits'))
    expect(pagePath('/map')).toBe('/map')
  })
})
