/**
 * Sharing progress (ADR 0009): a character's snapshot (kind 36102, which its profile shows), the
 * milestones it reached since it was last shared (kind 4102, `lib/milestones.ts`), and collections
 * (kind 36103). Each goes out under the character's own key, and only from a verified character:
 * its label goes with it, so readers can tell who it is. Part of the lazy Nostr bundle.
 */
import { getCharacters } from '../data/characters'
import type { Collection } from '../data/collections'
import type { Milestone } from '../lib/milestones'
import { withCaption, type SignedEvent } from '../share/event'
import { characterCodec } from '../share/kinds/character'
import { collectionCodec } from '../share/kinds/collection'
import { milestoneCodec, snapshotAddress } from '../share/kinds/milestone'
import { publish, signAs } from './client'
import { setLastShared } from './myProgress'
import { actingPoster, asPoster, publishRelayList, type Poster } from './publishing'

/** The poster's label, so readers who never saw it can tell who posted. */
const labelOf = (p: Poster): SignedEvent[] => (p.character.verification ? [p.character.verification as SignedEvent] : [])

/**
 * Shares `id`'s progress: its snapshot (with `caption`) and `milestones`, each a post. Posted (a
 * relay took it), queued in the outbox, or not sent because the character isn't verified.
 */
export async function shareProgress(id: string, caption: string, milestones: Milestone[]): Promise<'posted' | 'queued' | 'unverified'> {
  const c = getCharacters().find((x) => x.id === id)
  const poster = await asPoster(c ?? null)
  if (!c || !poster) return 'unverified'
  const now = Date.now()
  const snapshot = withCaption(characterCodec.toEvent(c, now), caption)
  const events = [snapshot, ...milestones.map((m) => milestoneCodec.toEvent({ milestone: m, name: c.name, world: c.world, snapshot: snapshotAddress(poster.pubkey, c.name) }, now))]
  const signed: SignedEvent[] = []
  for (const e of events) {
    const s = await signAs(c.id, e)
    if (s) signed.push(s)
  }
  if (!signed.length) return 'unverified'
  const took = await publish([...labelOf(poster), ...signed])
  setLastShared(c.id, { at: now, content: snapshot.content, dismissed: '' })
  void publishRelayList(c.id)
  return took ? 'posted' : 'queued'
}

/** Publishes a collection as the selected character (it replaces the one published before). */
export async function publishCollection(collection: Collection, caption: string): Promise<'posted' | 'queued' | 'unverified'> {
  const poster = await actingPoster()
  if (!poster) return 'unverified'
  const signed = await signAs(poster.character.id, withCaption(collectionCodec.toEvent(collection, Date.now()), caption))
  if (!signed) return 'unverified'
  const took = await publish([...labelOf(poster), signed])
  void publishRelayList(poster.character.id)
  return took ? 'posted' : 'queued'
}

