import { describe, expect, test } from 'bun:test'

import { creatureDisplayNameToSlug } from '@tibiagram/shared/creatureSlug'

import { creatureSlugFromWiki } from './slug'

describe('creatureSlugFromWiki', () => {
  test('matches shared display-name slug', () => {
    const row = { name: 'Dragon Lord' }
    expect(creatureSlugFromWiki(row)).toBe(creatureDisplayNameToSlug('Dragon Lord'))
  })
})
