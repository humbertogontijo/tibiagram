/**
 * A milestone post (kind 4102, ADR 0009): something a character reached (`lib/milestones.ts`), on its
 * own so the feed can show it. Regular, not replaceable: each is a post. It points at the
 * character's snapshot (`a`, kind 36102), and readers keep it only while that snapshot (the
 * author's newest, by the same key) still shows it.
 *
 *     kind 4102
 *     ["a", "36102:<pubkey>:character:<name>"]   the snapshot it is checked against
 *     ["k", "36102"]
 *     ["name", "<Character>"], ["world", "<World>"]
 *     ["m", "<type>:<what>"]                       the milestone's key, for filters
 *     ["caption", "…"]                             optional
 *     content: the milestone as JSON
 */
import { normalizeName } from '../../data/lookup'
import { coerceMilestone, milestoneKey, type Milestone } from '../../lib/milestones'
import { KIND, seconds, tagValue, type ShareEvent } from '../event'

export type MilestonePost = { milestone: Milestone; name: string; world: string; snapshot: string }

/** The address of `pubkey`'s snapshot of `name` (what milestones and comments point at). */
export const snapshotAddress = (pubkey: string, name: string) => `${KIND.character}:${pubkey}:character:${normalizeName(name)}`

export const milestoneCodec = {
  kind: KIND.milestone,
  toEvent(v: MilestonePost, nowMs: number): ShareEvent {
    return {
      kind: KIND.milestone,
      created_at: seconds(nowMs),
      tags: [
        ['a', v.snapshot],
        ['k', String(KIND.character)],
        ['name', v.name],
        ['world', v.world],
        ['m', milestoneKey(v.milestone)],
        ['alt', `Tibiagram milestone: ${v.name} reached ${milestoneKey(v.milestone)}`],
      ],
      content: JSON.stringify(v.milestone),
    }
  },
  /** What a milestone post says, shape-checked; its snapshot must be the author's own. Null otherwise. */
  fromEvent(e: ShareEvent & { pubkey?: string }): MilestonePost | null {
    if (e.kind !== KIND.milestone) return null
    const snapshot = tagValue(e, 'a') ?? ''
    const name = tagValue(e, 'name')?.trim() ?? ''
    const world = tagValue(e, 'world')?.trim() ?? ''
    if (!name || !e.pubkey || snapshot !== snapshotAddress(e.pubkey, name)) return null
    let milestone: Milestone | null = null
    try {
      milestone = coerceMilestone(JSON.parse(e.content))
    } catch {
      return null
    }
    return milestone ? { milestone, name, world, snapshot } : null
  },
}
