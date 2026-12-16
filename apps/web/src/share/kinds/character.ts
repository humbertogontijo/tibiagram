/**
 * A character snapshot (kind 36102): someone else views it and can save a copy to compare. In links,
 * and on relays when the player shares their progress (the profile shows the newest). `content` is
 * the character as `characterPayload` packs it, as JSON deflated in base64url (`encoding` tag: a
 * full character is 95 KB of JSON, past the 64 KB most relays take); `d` is `character:<name>`,
 * lowercase. An optional `caption` says something about it.
 */
import type { Character } from '../../data/characters'
import { normalizeName } from '../../data/lookup'
import { characterFromPayload, characterPayload } from '../../lib/share'
import { contentOf, KIND, PACKED, packContent, seconds, type ShareCodec } from '../event'

export const characterCodec: ShareCodec<Character> = {
  kind: KIND.character,
  toEvent(c, nowMs) {
    return {
      kind: KIND.character,
      created_at: seconds(nowMs),
      tags: [
        ['d', `character:${normalizeName(c.name)}`],
        ['name', c.name],
        ...(c.world ? [['world', c.world]] : []),
        ['encoding', PACKED],
        ['alt', `Tibiagram character snapshot: ${c.name}`],
      ],
      content: packContent(JSON.stringify(characterPayload(c))),
    }
  },
  fromEvent(e) {
    if (e.kind !== KIND.character) return null
    try {
      return characterFromPayload(JSON.parse(contentOf(e)))
    } catch {
      return null
    }
  },
}
