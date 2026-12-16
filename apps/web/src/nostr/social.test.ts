import { describe, expect, test } from 'bun:test'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'
import { newCharacter } from '../data/characters'
import { characterCodec } from '../share/kinds/character'
import { captionOf, CAPTION_MAX, KIND, withCaption, type SignedEvent } from '../share/event'
import { cleanComment, COMMENT_MAX, commentTags } from './social'

const sign = (e: { kind: number; tags: string[][]; content: string }) => finalizeEvent({ ...e, created_at: 1_765_000_000 }, generateSecretKey()) as SignedEvent

describe('social posts', () => {
  test('a snapshot goes out packed, under the 64 KB relays take, and reads back', () => {
    const c = newCharacter({ name: 'Knightly Bob', world: 'Antica', achievement: Array.from({ length: 600 }, (_, i) => String(i)) })
    const e = characterCodec.toEvent(c, Date.now())
    expect(e.tags).toContainEqual(['encoding', 'deflate-base64url'])
    expect(e.content.length).toBeLessThan(64_000)
    expect(characterCodec.fromEvent(e, Date.now())!.achievement).toHaveLength(600)
  })

  test('captions are short plain text', () => {
    const e = withCaption({ kind: KIND.character, created_at: 0, tags: [], content: '' }, `hi\u0007 there${'!'.repeat(400)}`)
    expect(captionOf(e).length).toBe(CAPTION_MAX)
    expect(captionOf(e).startsWith('hi there')).toBe(true)
    expect(withCaption({ kind: 1, created_at: 0, tags: [], content: '' }, '   ').tags).toEqual([])
  })

  test('a comment on an addressable post points at its address (NIP-22), on a regular one at its id', () => {
    const snapshot = sign({ kind: KIND.character, tags: [['d', 'character:knightly bob']], content: '' })
    const tags = commentTags(snapshot)
    expect(tags).toContainEqual(['A', `${KIND.character}:${snapshot.pubkey}:character:knightly bob`])
    expect(tags).toContainEqual(['K', String(KIND.character)])
    const milestone = sign({ kind: KIND.milestone, tags: [], content: '{}' })
    expect(commentTags(milestone)[0]).toEqual(['E', milestone.id, '', milestone.pubkey])
  })

  test('comments are trimmed to plain text', () => {
    expect(cleanComment('  gz!\n\n\n\nnice  ')).toBe('gz!\n\nnice')
    expect(cleanComment('x'.repeat(COMMENT_MAX + 10))).toHaveLength(COMMENT_MAX)
  })
})
