/**
 * The social side (ADR 0009, docs/social.md): profiles, the feed, comments, reports and linked
 * characters. Every post is structured (a snapshot, a milestone, a collection, a day), with at most a
 * short caption; free text exists only in captions and comments. Nobody moderates: each browser
 * decides what to show from verification, follows, votes and reports. Part of the lazy Nostr bundle.
 *
 * - Only verified characters count: an unverified key's posts, comments, votes and reports are
 *   never shown or counted (it can read, nothing more).
 * - Reports (NIP-56) weigh like votes: 3 from a character the reader follows, 1 from any other
 *   verified one. A post reaching {@link FOLD_POST} is folded ("hidden by reports, show anyway"), and
 *   so is everything by an author with {@link FOLD_AUTHOR_POSTS} folded posts or reports on their key
 *   reaching {@link FOLD_AUTHOR}.
 * - Linked characters (kind 36108): one player's characters show as one only when each key's link
 *   names the other, and then their votes count once.
 */
import type { Votes } from '@tibiagram/tibia-observer'
import { getCharacters } from '../data/characters'
import { isAddressable } from '../data/votes'
import { KIND, seconds, tagValue, tagValues, type ShareEvent, type SignedEvent } from '../share/event'
import { normalizeName } from '../data/lookup'
import { LABEL_KIND, LABEL_NAMESPACE, readCharacterLabel } from '@tibiagram/shared/characterLabel'
import { SIGNER_PUBKEY } from '../lib/workers'
import { myKeys, publish, query, signAs } from './client'
import { actingPoster, asPoster, publishRelayList } from './publishing'
import { context, learnAuthors, newestBy, readVotes, refreshProfileLists, standingOf, verifiedFor, weightOf, type Context } from './shared'
import { standing } from './trust'
import type { VerifiedCharacter } from './verify'

/** The kinds a profile and the feed show. */
export const POST_KINDS = [KIND.character, KIND.milestone, KIND.collection, KIND.day]

/** Report weight that folds a post. */
export const FOLD_POST = 3
/** Report weight on a key that folds everything by it. */
export const FOLD_AUTHOR = 6
/** Folded posts that fold everything by their author. */
export const FOLD_AUTHOR_POSTS = 3
/** How far back the feed and a profile read. */
const WINDOW_DAYS = 45
/** Authors per relay filter (a REQ is capped at 128 KB on most relays: about 1,800 keys). */
const AUTHORS_PER_QUERY = 500
/** The longest comment. */
export const COMMENT_MAX = 500

export type ReportType = 'spam' | 'impersonation' | 'illegal' | 'other'
export const REPORT_TYPES: ReportType[] = ['spam', 'impersonation', 'illegal', 'other']

/** Who someone is, as shown: their verified characters (none: they don't count). */
export type Who = { pubkey: string; characters: VerifiedCharacter[]; followed: boolean }

/** What the reader decides about a set of posts. */
export type Weighed = {
  /** Each counted author. */
  who: Map<string, Who>
  /** Votes on each post (by `addressOf`). */
  votes: Map<string, Votes>
  /** Comments under each post (by id and, for addressable posts, address). */
  comments: Map<string, number>
  /** Posts folded by reports (ids), and authors folded everywhere. */
  folded: Set<string>
  foldedAuthors: Set<string>
}

async function contextFor(authors: string[]): Promise<Context> {
  await refreshProfileLists()
  return context(await verifiedFor(authors))
}

const whoOf = (ctx: Context, pubkey: string): Who | null =>
  ctx.mutes.has(pubkey) || !ctx.verified.get(pubkey)?.length ? null : { pubkey, characters: ctx.verified.get(pubkey)!, followed: ctx.followed.has(pubkey) }

/** What comments and reactions point at: an addressable post's address, any other's id. */
const targetsOf = (e: SignedEvent): string[] => (isAddressable(e.kind) ? [`${e.kind}:${e.pubkey}:${tagValue(e, 'd') ?? ''}`, e.id] : [e.id])

/** Reports on `events` and their authors, weighed: what's folded. */
async function readReports(ctx: Context, events: SignedEvent[]): Promise<{ folded: Set<string>; foldedAuthors: Set<string> }> {
  const folded = new Set<string>()
  const foldedAuthors = new Set<string>()
  if (!events.length) return { folded, foldedAuthors }
  const ids = events.map((e) => e.id)
  const authors = [...new Set(events.map((e) => e.pubkey))]
  const found = (
    await Promise.all([
      query({ kinds: [KIND.report], '#e': ids }).catch(() => [] as SignedEvent[]),
      query({ kinds: [KIND.report], '#p': authors }).catch(() => [] as SignedEvent[]),
    ])
  ).flat()
  await learnAuthors(ctx, found)
  const onPost = new Map<string, number>()
  const onKey = new Map<string, number>()
  const authorOf = new Map(events.map((e) => [e.id, e.pubkey]))
  const seen = new Set<string>()
  for (const r of found) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    const w = weightOf(ctx, r)
    if (!w) continue
    const post = tagValues(r, 'e').find((id) => authorOf.has(id))
    if (post) {
      // One report per reporter per post; never the author on their own.
      const k = `${r.pubkey}|${post}`
      if (seen.has(k) || authorOf.get(post) === r.pubkey) continue
      seen.add(k)
      onPost.set(post, (onPost.get(post) ?? 0) + w)
    } else {
      const key = tagValues(r, 'p').find((p) => authors.includes(p))
      const k = `${r.pubkey}|${key}`
      if (!key || key === r.pubkey || seen.has(k)) continue
      seen.add(k)
      onKey.set(key, (onKey.get(key) ?? 0) + w)
    }
  }
  const foldedBy = new Map<string, number>()
  for (const [id, w] of onPost)
    if (w >= FOLD_POST) {
      folded.add(id)
      const a = authorOf.get(id)!
      foldedBy.set(a, (foldedBy.get(a) ?? 0) + 1)
    }
  for (const a of authors) if ((onKey.get(a) ?? 0) >= FOLD_AUTHOR || (foldedBy.get(a) ?? 0) >= FOLD_AUTHOR_POSTS) foldedAuthors.add(a)
  return { folded, foldedAuthors }
}

/** How many counted comments each of `events` has, by id (and address for addressable ones). */
async function countComments(ctx: Context, events: SignedEvent[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const addrs = events.filter((e) => isAddressable(e.kind)).map((e) => targetsOf(e)[0]!)
  const ids = events.filter((e) => !isAddressable(e.kind)).map((e) => e.id)
  const found = (
    await Promise.all([
      addrs.length ? query({ kinds: [KIND.comment], '#A': addrs }).catch(() => [] as SignedEvent[]) : [],
      ids.length ? query({ kinds: [KIND.comment], '#E': ids }).catch(() => [] as SignedEvent[]) : [],
    ])
  ).flat()
  await learnAuthors(ctx, found)
  const seen = new Set<string>()
  for (const c of found) {
    if (seen.has(c.id) || !standing(ctx, c, '')) continue
    seen.add(c.id)
    const root = tagValue(c, 'A') ?? tagValue(c, 'E')
    if (root) out.set(root, (out.get(root) ?? 0) + 1)
  }
  return out
}

/** Weighs `events` for the reader: who counts, votes, comments, reports. */
async function weigh(ctx: Context, events: SignedEvent[]): Promise<Weighed> {
  const who = new Map<string, Who>()
  for (const e of events) {
    const w = whoOf(ctx, e.pubkey)
    if (w) who.set(e.pubkey, w)
  }
  const counted = events.filter((e) => who.has(e.pubkey))
  const [votes, comments, reports] = await Promise.all([readVotes(ctx, counted, playersOf), countComments(ctx, counted), readReports(ctx, counted)])
  return { who, votes, comments, ...reports }
}

// ---- profiles

/** The key a verified character belongs to, from the signer's labels on the relays; null when none. */
export async function findCharacter(world: string, name: string): Promise<string | null> {
  const n = name.trim()
  const titled = n.replace(/\b\w/g, (c) => c.toUpperCase())
  const found = await query({ kinds: [LABEL_KIND], authors: [SIGNER_PUBKEY], '#L': [LABEL_NAMESPACE], '#l': [...new Set([n, titled])] }).catch(() => [] as SignedEvent[])
  const now = Date.now()
  const labels = found
    .map((e) => readCharacterLabel(e, SIGNER_PUBKEY, now))
    .filter((l) => l && normalizeName(l.name) === normalizeName(n) && (!world || l.world.toLowerCase() === world.trim().toLowerCase()))
    .sort((a, b) => b!.issuedAt - a!.issuedAt)
  return labels[0]?.pubkey ?? null
}

export type Profile = Weighed & {
  pubkey: string
  /** The newest snapshot (null when none, or the key isn't verified). */
  snapshot: SignedEvent | null
  /** Milestones, collections and days, newest first (a reader checks milestones against `snapshot`). */
  posts: SignedEvent[]
  followers: number
  score: number
  /** The player's other characters, when both keys link each other. */
  linked: (VerifiedCharacter & { pubkey: string })[]
}

/** Everything `pubkey` posted lately, weighed. Unverified keys show nothing. */
export async function loadProfile(pubkey: string): Promise<Profile> {
  const now = Date.now()
  const ctx = await contextFor([pubkey])
  const empty: Profile = { pubkey, snapshot: null, posts: [], followers: 0, score: 0, linked: [], who: new Map(), votes: new Map(), comments: new Map(), folded: new Set(), foldedAuthors: new Set() }
  if (!whoOf(ctx, pubkey)) return empty
  const found = await query({ kinds: POST_KINDS, authors: [pubkey], since: seconds(now) - WINDOW_DAYS * 86_400, limit: 200 })
  const snapshot = newest(found.filter((e) => e.kind === KIND.character))
  const posts = sortNewest(newestPerAddress(found.filter((e) => e.kind !== KIND.character)))
  const [weighed, { followers, scores }, linked] = await Promise.all([
    weigh(ctx, [...(snapshot ? [snapshot] : []), ...posts]),
    standingOf(ctx, [pubkey], now),
    linkedTo(ctx, pubkey),
  ])
  return { ...weighed, pubkey, snapshot, posts, followers: followers.get(pubkey) ?? 0, score: scores.get(pubkey) ?? 0, linked }
}

const newest = (list: SignedEvent[]) => list.sort((a, b) => b.created_at - a.created_at)[0] ?? null
const sortNewest = (list: SignedEvent[]) => list.sort((a, b) => b.created_at - a.created_at)

/** Each addressable post's newest version; regular posts as they are. */
function newestPerAddress(list: SignedEvent[]): SignedEvent[] {
  const byAddress = new Map<string, SignedEvent>()
  for (const e of list) {
    const k = isAddressable(e.kind) ? targetsOf(e)[0]! : e.id
    if ((byAddress.get(k)?.created_at ?? -1) < e.created_at) byAddress.set(k, e)
  }
  return [...byAddress.values()]
}

// ---- the feed

export type Feed = Weighed & {
  /** Posts by the characters the player follows, newest first. */
  posts: SignedEvent[]
  /** Each author's newest snapshots, by address: what their milestones are checked against. */
  snapshots: Map<string, SignedEvent>
  /** Whether the player follows anyone. */
  following: number
}

/** The newest posts of everyone the player's characters follow (and a brought key's own follows). */
export async function loadFeed(): Promise<Feed> {
  const now = Date.now()
  await refreshProfileLists()
  const ctx = context(new Map())
  const authors = [...ctx.followed].filter((pk) => !ctx.mutes.has(pk))
  const empty: Feed = { posts: [], snapshots: new Map(), following: authors.length, who: new Map(), votes: new Map(), comments: new Map(), folded: new Set(), foldedAuthors: new Set() }
  if (!authors.length) return empty
  for (const [pk, chars] of await verifiedFor(authors)) ctx.verified.set(pk, chars)
  const counted = authors.filter((pk) => whoOf(ctx, pk))
  const found: SignedEvent[] = []
  for (let i = 0; i < counted.length; i += AUTHORS_PER_QUERY)
    found.push(...(await query({ kinds: POST_KINDS, authors: counted.slice(i, i + AUTHORS_PER_QUERY), since: seconds(now) - WINDOW_DAYS * 86_400, limit: 300 }).catch(() => [])))
  const all = newestPerAddress(found)
  const snapshots = new Map(all.filter((e) => e.kind === KIND.character).map((e) => [targetsOf(e)[0]!, e]))
  const posts = sortNewest(all).slice(0, 150)
  return { ...(await weigh(ctx, posts)), posts, snapshots, following: authors.length }
}

/**
 * Who to follow when the feed is empty: verified characters who shared about `world` today
 * (Network → Receive's order), never the player's own.
 */
export async function suggestions(world: string): Promise<{ pubkey: string; name: string; world: string }[]> {
  if (!world.trim()) return []
  const [{ loadSharers }, mine] = await Promise.all([import('./shared'), myKeys()])
  const sharers = await loadSharers(world).catch(() => [])
  return sharers
    .filter((s) => s.from.pubkey && s.from.name && !mine.has(s.from.pubkey) && !s.followed)
    .slice(0, 12)
    .map((s) => ({ pubkey: s.from.pubkey!, name: s.from.name!, world }))
}

// ---- comments (NIP-22)

/** The comments under `target`, oldest first, from counted authors, with who they are and what's folded. */
export async function loadComments(target: SignedEvent): Promise<{ list: SignedEvent[] } & Weighed> {
  const [root] = targetsOf(target)
  const found = await query(isAddressable(target.kind) ? { kinds: [KIND.comment], '#A': [root!] } : { kinds: [KIND.comment], '#E': [target.id] }).catch(() => [] as SignedEvent[])
  const ctx = await contextFor(found.map((e) => e.pubkey))
  const list = found.filter((c) => whoOf(ctx, c.pubkey)).sort((a, b) => a.created_at - b.created_at)
  return { list, ...(await weigh(ctx, list)) }
}

/** A comment's text as kept: plain, at most {@link COMMENT_MAX} characters. */
export const cleanComment = (text: string) =>
  text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, COMMENT_MAX)

/** The NIP-22 tags of a comment on `target` (a top-level comment: its root is also its parent). */
export function commentTags(target: SignedEvent): string[][] {
  const k = String(target.kind)
  if (isAddressable(target.kind)) {
    const a = targetsOf(target)[0]!
    return [['A', a], ['K', k], ['P', target.pubkey], ['a', a], ['e', target.id], ['k', k], ['p', target.pubkey]]
  }
  return [['E', target.id, '', target.pubkey], ['K', k], ['P', target.pubkey], ['e', target.id, '', target.pubkey], ['k', k], ['p', target.pubkey]]
}

/** Comments on `target` as the selected character (it must be verified). */
export async function postComment(target: SignedEvent, text: string): Promise<'posted' | 'queued' | 'unverified' | 'empty'> {
  const content = cleanComment(text)
  if (!content) return 'empty'
  const poster = await actingPoster()
  if (!poster) return 'unverified'
  const signed = await signAs(poster.character.id, { kind: KIND.comment, created_at: seconds(Date.now()), tags: commentTags(target), content })
  if (!signed) return 'unverified'
  const label = poster.character.verification ? [poster.character.verification as SignedEvent] : []
  const took = await publish([...label, signed])
  void publishRelayList(poster.character.id)
  return took ? 'posted' : 'queued'
}

// ---- reports (NIP-56)

/** Reports a post (or, without `post`, a key) as the selected character (it must be verified). */
export async function report(pubkey: string, type: ReportType, post?: SignedEvent): Promise<boolean> {
  const poster = await actingPoster()
  if (!poster) return false
  const tags = post ? [['e', post.id, type], ['p', pubkey]] : [['p', pubkey, type]]
  const signed = await signAs(poster.character.id, { kind: KIND.report, created_at: seconds(Date.now()), tags, content: '' })
  if (!signed) return false
  await publish([signed])
  return true
}

// ---- linked characters (kind 36108)

/** The `d` of a link from one key to another. */
const linkD = (other: string) => `tibiagram-link:${other}`

/** The keys `pubkey` links to and that link back (one player's characters), with their verified names. */
async function linkedTo(ctx: Context, pubkey: string): Promise<(VerifiedCharacter & { pubkey: string })[]> {
  const out = await linkGroups([pubkey])
  const keys = [...(out.get(pubkey) ?? [])].filter((k) => k !== pubkey)
  if (!keys.length) return []
  for (const [pk, chars] of await verifiedFor(keys)) ctx.verified.set(pk, chars)
  return keys.flatMap((k) => (ctx.verified.get(k) ?? []).map((c) => ({ ...c, pubkey: k })))
}

/** For each of `pubkeys`, the set of keys it links with both ways (itself included). */
async function linkGroups(pubkeys: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>()
  if (!pubkeys.length) return out
  const from = await query({ kinds: [KIND.characterLink], authors: pubkeys }).catch(() => [] as SignedEvent[])
  const claimed = newestBy(from, (e) => tagValue(e, 'd') ?? '').filter((e) => tagValue(e, 'status') !== 'off')
  const others = [...new Set(claimed.map((e) => tagValue(e, 'p')).filter((p): p is string => !!p))]
  const back = others.length ? await query({ kinds: [KIND.characterLink], authors: others, '#p': pubkeys }).catch(() => [] as SignedEvent[]) : []
  const backOn = new Set(newestBy(back, (e) => tagValue(e, 'd') ?? '').filter((e) => tagValue(e, 'status') !== 'off').map((e) => `${e.pubkey}>${tagValue(e, 'p')}`))
  for (const e of claimed) {
    const p = tagValue(e, 'p')
    if (!p || !backOn.has(`${p}>${e.pubkey}`)) continue
    out.set(e.pubkey, new Set([...(out.get(e.pubkey) ?? [e.pubkey]), p]))
  }
  return out
}

/** Each of `pubkeys`' player: the smallest key among the characters it links with both ways (itself without links). */
export async function playersOf(pubkeys: string[]): Promise<Map<string, string>> {
  const groups = await linkGroups(pubkeys)
  return new Map(pubkeys.map((pk) => [pk, [...(groups.get(pk) ?? [pk])].sort()[0]!]))
}

/**
 * Shows the player's verified characters as one player (`on`), or stops: each key publishes a link
 * to each of the others (kind 36108, `d` per other key, `status` off to stop). Readers show them
 * linked only where both keys say so.
 */
export async function linkMyCharacters(on: boolean): Promise<number> {
  const mine = getCharacters().filter((c) => c.source.kind !== 'shared')
  const posters = (await Promise.all(mine.map((c) => asPoster(c)))).filter((p): p is NonNullable<typeof p> => !!p)
  const now = seconds(Date.now())
  const events: SignedEvent[] = []
  for (const a of posters)
    for (const b of posters) {
      if (a.pubkey === b.pubkey) continue
      const e: ShareEvent = {
        kind: KIND.characterLink,
        created_at: now,
        tags: [['d', linkD(b.pubkey)], ['p', b.pubkey], ['status', on ? 'on' : 'off'], ['alt', on ? 'These Tibiagram characters are one player' : 'No longer linked']],
        content: '',
      }
      const s = await signAs(a.character.id, e)
      if (s) events.push(s)
    }
  if (events.length) await publish(events)
  return posters.length
}
