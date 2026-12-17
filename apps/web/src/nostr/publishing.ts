/**
 * What this browser publishes: the player's day on a world as one post (`share/kinds/day.ts`), so
 * players vote on the day. What goes in it: the guide answers and Market readings they input and the
 * facts their own Observer reports (never what others shared), automatically when the player turned that on
 * (Account → Network), or by hand from Today's Network → Send ({@link publishByHand}). Also their
 * public follows and their votes, and, for a key made here, its NIP-65 relay list (so other Nostr
 * apps know where its posts are, {@link publishRelayList}). Each event goes through the outbox
 * (`client.ts`). Part of the lazy Nostr bundle.
 *
 * Everything is signed by one of the player's characters (one key each, ADR 0009), and only by a
 * verified one: unverified keys only read. A world's day goes out as the player's verified
 * character on that world (the one selected in the account menu first); follows, votes and the rest
 * as the selected character.
 *
 * What's in each world's post today is kept (`myDay.ts`): each new thing is added to it, and the
 * post goes out again (replacing the last) only when it changed. The player can delete it
 * ({@link deleteDay}); automatic sharing then leaves that world alone until they post by hand.
 */
import type { GuideReport } from '@tibiagram/shared/worldStatus'
import type { AllNotifications, EventNotification, MiniWorldChangeNotification, RaidAnnouncementNotification, SharedRef } from '@tibiagram/tibia-observer'
import { serverDay, worldDayTag, worldKey } from '../share/day'
import { KIND, seconds } from '../share/event'
import { addressOf, isAddressable, myVote, setMyVote, type Vote } from '../data/votes'
export { addressOf }
import { dayCodec, type DayShare } from '../share/kinds/day'
import type { MarketReading } from '../share/kinds/market'
import { myMarketToday } from '../data/marketReadings'
import { cleanEvent, cleanMwc, cleanRaid, eventKey, idOf } from '../share/kinds/observer'
import { getCharacters, type Character } from '../data/characters'
import { verificationOf } from '../data/verification'
import { actingCharacter, broughtKey, pubkeyOf, publish, signAs } from './client'
import { readDays, writeDays } from './myDay'
import { nostrSettings } from './settings'

/** A character that may post: its key and its verified label. */
export type Poster = { character: Character; pubkey: string }

/** `c` as a poster, when it has a key and is verified for it. */
export async function asPoster(c: Character | null): Promise<Poster | null> {
  if (!c) return null
  const pubkey = await pubkeyOf(c.id)
  return pubkey && verificationOf(c, pubkey) ? { character: c, pubkey } : null
}

/** The selected character, when it is verified: what follows, votes and posts are sent as. */
export const actingPoster = (): Promise<Poster | null> => asPoster(actingCharacter())

/** Who posts `world`'s day: the selected character when it is verified there, else another of the player's verified characters on it. */
export async function posterOn(world: string): Promise<Poster | null> {
  const w = worldKey(world)
  const acting = actingCharacter()
  const mine = getCharacters().filter((c) => c.source.kind !== 'shared')
  for (const c of [acting, ...mine.filter((x) => x.id !== acting?.id)]) {
    const p = c ? await asPoster(c) : null
    if (p && worldKey(verificationOf(p.character, p.pubkey)!.world) === w) return p
  }
  return null
}

/** What goes into a world's post. */
export type DayAdd = {
  guide?: GuideReport[]
  miniWorldChanges?: MiniWorldChangeNotification[]
  raidAnnouncements?: RaidAnnouncementNotification[]
  events?: EventNotification[]
  market?: MarketReading[]
}

/** `share` with `add` in it: a newer reading of a change (or of an item's Market) replaces the older; facts by their id. */
export function mergeDay(share: DayShare, add: DayAdd): DayShare {
  const guide = new Map(share.guide.map((g) => [g.change, g]))
  for (const g of add.guide ?? []) if (!guide.get(g.change) || guide.get(g.change)!.at <= g.at) guide.set(g.change, g)
  const mwc = new Map(share.miniWorldChanges.map((m) => [idOf(m.notificationId), m]))
  for (const m of add.miniWorldChanges ?? []) {
    const c = cleanMwc(m)
    if (c && c.world.toLowerCase() === share.world.toLowerCase()) mwc.set(idOf(c.notificationId), c)
  }
  const stageKey = (r: RaidAnnouncementNotification) => `${idOf(r.raidId)}|${r.category}`
  const raids = new Map(share.raidAnnouncements.map((r) => [stageKey(r), r]))
  for (const r of add.raidAnnouncements ?? []) {
    const c = cleanRaid([r])?.[0]
    if (c && c.worldName.toLowerCase() === share.world.toLowerCase()) raids.set(stageKey(c), c)
  }
  const events = new Map(share.events.map((e) => [eventKey(e), e]))
  for (const e of add.events ?? []) {
    const c = cleanEvent(e)
    if (c) events.set(eventKey(c), c)
  }
  const market = new Map((share.market ?? []).map((r) => [r.item, r]))
  for (const r of add.market ?? []) if (!market.get(r.item) || market.get(r.item)!.at <= r.at) market.set(r.item, r)
  return {
    ...share,
    guide: [...guide.values()],
    miniWorldChanges: [...mwc.values()],
    raidAnnouncements: [...raids.values()],
    events: [...events.values()],
    ...(market.size ? { market: [...market.values()] } : {}),
  }
}

/** The player's own facts in an Observer answer (never what others shared), for `world`. */
export function ownFacts(all: Partial<AllNotifications>, world: string): DayAdd {
  const w = worldKey(world)
  return {
    miniWorldChanges: (all.miniWorldChanges ?? []).filter((m) => !m.shared && worldKey(m.world) === w),
    raidAnnouncements: (all.raidAnnouncements ?? []).filter((r) => !r.shared && worldKey(r.worldName) === w),
    events: (all.events ?? []).filter((e) => !e.shared),
  }
}

let posting: Promise<unknown> = Promise.resolve()
/** Runs `run` after every post or deletion before it: one at a time, so each sees the last one's result. */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = posting.then(run, run)
  posting = next.catch(() => {})
  return next
}

/** A day with nothing in it yet. */
const emptyDay = (world: string, day: string): DayShare => ({ world: world.trim(), day, guide: [], miniWorldChanges: [], raidAnnouncements: [], events: [] })

/** What automatic or hand posting answered: posted, waiting for a relay, unchanged, or no verified character. */
export type ShareOutcome = 'posted' | 'queued' | 'already' | 'unverified'

/**
 * Adds `add` to the player's post of `world`'s day and sends it when that changed it: posted, left in
 * the outbox until a relay answers, or already out as it is. One at a time, so each post has all.
 */
function addToDay(world: string, add: DayAdd, byHand = false): Promise<ShareOutcome> {
  return inTurn(async (): Promise<ShareOutcome> => {
    const poster = await posterOn(world)
    if (!poster) return 'unverified'
    const now = Date.now()
    const day = serverDay(now)
    const k = worldKey(world)
    const days = readDays(day)
    const had = days.worlds[k]
    if (had?.deleted && !byHand) return 'already'
    const was = had && !had.deleted ? had : { share: emptyDay(world, day), sent: null }
    const share = mergeDay(was.share, add)
    const event = dayCodec.toEvent(share, now)
    const empty = share.guide.length + share.miniWorldChanges.length + share.raidAnnouncements.length + share.events.length + (share.market?.length ?? 0) === 0
    if (empty || event.content === was.sent) {
      days.worlds[k] = { share, sent: was.sent }
      writeDays(days)
      return 'already'
    }
    const signed = await signAs(poster.character.id, event)
    if (!signed) return 'already'
    // Readers only count verified authors: the label must be on the relays with the day post.
    void import('./verify').then((m) => m.publishMyLabels(true)).catch(() => {})
    void publishRelayList(poster.character.id)
    const took = await publish([signed])
    // Sent or queued (the outbox sends it by itself): either way it's out as it is now.
    const after = readDays(day)
    after.worlds[k] = { share, sent: event.content }
    writeDays(after)
    return took ? 'posted' : 'queued'
  })
}

/** Adds guide answers just input on `world` to the day's post (nothing unless sharing is automatic). */
export async function publishGuide(world: string, reports: GuideReport[]): Promise<ShareOutcome | null> {
  if (!nostrSettings().share || !reports.length) return null
  return addToDay(world, { guide: reports })
}

/** Adds Market readings just input on `world` to the day's post (nothing unless sharing is automatic). */
export async function publishMarket(world: string, readings: MarketReading[]): Promise<ShareOutcome | null> {
  if (!nostrSettings().share || !readings.length) return null
  return addToDay(world, { market: readings })
}

/** Adds the player's own facts from an Observer poll to each of `worlds`' posts (nothing unless sharing is automatic). */
export async function publishFacts(all: Partial<AllNotifications>, worlds: string[]): Promise<{ world: string; outcome: ShareOutcome }[]> {
  if (!nostrSettings().share) return []
  const out: { world: string; outcome: ShareOutcome }[] = []
  for (const w of new Set(worlds.map((x) => x.trim()).filter(Boolean))) out.push({ world: w, outcome: await addToDay(w, ownFacts(all, w)) })
  return out
}

/**
 * Posts `world`'s day by hand (Network → Send): the guide answers input today, the Market readings
 * input today and the facts in the player's own Observer answer (`all`). Needs a verified character
 * on that world.
 */
export async function publishByHand(world: string, reports: GuideReport[], all: Partial<AllNotifications> | null): Promise<ShareOutcome> {
  return addToDay(world, { guide: reports, market: myMarketToday(world), ...(all ? ownFacts(all, world) : {}) }, true)
}

/**
 * Deletes the player's post of `world`'s day (NIP-09, by its address, so every version goes) and
 * keeps automatic sharing from sending it again today. Deleted, or queued until a relay answers.
 */
export function deleteDay(world: string): Promise<'deleted' | 'queued' | 'none'> {
  return inTurn(async (): Promise<'deleted' | 'queued' | 'none'> => {
    const now = Date.now()
    const day = serverDay(now)
    const k = worldKey(world)
    const poster = await posterOn(world)
    const pubkey = poster?.pubkey
    if (!poster || !pubkey || !readDays(day).worlds[k]?.sent) return 'none'
    const signed = await signAs(poster.character.id, {
      kind: KIND.deletion,
      created_at: seconds(now),
      tags: [['a', `${KIND.day}:${pubkey}:${worldDayTag(world, day)}`], ['k', String(KIND.day)]],
      content: '',
    })
    if (!signed) return 'none'
    const took = await publish([signed])
    const after = readDays(day)
    after.worlds[k] = { share: emptyDay(world, day), sent: null, deleted: true }
    writeDays(after)
    return took ? 'deleted' : 'queued'
  })
}

const SENT_FOLLOWS = 'tibiagram.nostrFollowsSent'
function readSentFollows(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SENT_FOLLOWS) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}
function writeSentFollows(v: Record<string, string>) {
  try {
    localStorage.setItem(SENT_FOLLOWS, JSON.stringify(v))
  } catch {
    // Sent again next time.
  }
}

/** The `d` of the list of players this key followers (NIP-51 follow set): public, so followers rank sharers for everyone. */
export const FOLLOWS_D = 'tibiagram-follows'

let following: Promise<void> | null = null
/**
 * Publishes the players each verified character of the player's follows, as they are now (the
 * newest list replaces the last): each under its own key, so the lists don't link the characters.
 */
export async function publishFollows(): Promise<void> {
  // One at a time: quick toggles end with the latest lists.
  await following
  following = (async () => {
    const { follows } = nostrSettings()
    const sent = readSentFollows()
    for (const c of getCharacters().filter((x) => x.source.kind !== 'shared')) {
      const list = follows[c.id] ?? []
      const want = list.join()
      if ((sent[c.id] ?? '') === want) continue
      const poster = await asPoster(c)
      if (!poster) continue
      const signed = await signAs(c.id, {
        kind: KIND.followSet,
        created_at: seconds(Date.now()),
        tags: [['d', FOLLOWS_D], ['title', 'Tibiagram follows'], ...list.map((p) => ['p', p]), ['alt', 'Players followed on Tibiagram']],
        content: '',
      })
      if (!signed) continue
      await publish([signed])
      writeSentFollows({ ...readSentFollows(), [c.id]: want })
      void publishRelayList(c.id)
    }
  })().finally(() => {
    following = null
  })
  return following
}


/**
 * Votes on a player's shared day: "right" (`+`) or "wrong" (`-`), a NIP-25 reaction pointing at
 * their post (`a`, which stays as the post is sent again; `e`, the version seen) and its author, with
 * proof of work. Readers count each voter's newest reaction only, so taking a vote back (null) is a
 * newer one that says nothing (`0`): no deletion needed, and no relay has to honor one. Needs a key.
 */
export async function castVote(ref: SharedRef, vote: Vote | null): Promise<boolean> {
  const poster = await actingPoster()
  if (!poster) return false
  const address = addressOf(ref)
  const prev = myVote(address)
  const now = Date.now()
  // Shown at once.
  setMyVote(address, vote ? { vote, at: now, on: ref.id } : null)
  const e = await signAs(poster.character.id, {
    kind: KIND.reaction,
    created_at: seconds(now),
    tags: [['e', ref.id], ...(isAddressable(ref.kind) ? [['a', address]] : []), ['p', ref.pubkey], ['k', String(ref.kind)]],
    content: vote === 'right' ? '+' : vote === 'wrong' ? '-' : '0',
  })
  if (!e) {
    setMyVote(address, prev ?? null)
    return false
  }
  await publish([e])
  void publishRelayList(poster.character.id)
  return true
}

const RELAY_LIST_SENT = 'tibiagram.nostrRelayListSent'
const listing = new Map<string, Promise<void>>()

/**
 * For a key made here, publishes its relays as its NIP-65 list (kind 10002) when they changed since
 * last sent: other Nostr apps then know where its posts are. A key brought from elsewhere keeps its
 * own list (Account can add its relays here instead). Called after each publish as character `id`,
 * and for every character when the relays change.
 */
export function publishRelayList(id: string): Promise<void> {
  const running = listing.get(id)
  if (running) return running
  const run = (async () => {
    if (broughtKey(id)) return
    const pk = await pubkeyOf(id)
    if (!pk) return
    const want = nostrSettings().relays.join()
    let sent: Record<string, string> = {}
    try {
      const raw = JSON.parse(localStorage.getItem(RELAY_LIST_SENT) ?? '{}') as unknown
      sent = raw && typeof raw === 'object' ? (raw as Record<string, string>) : {}
    } catch {
      sent = {}
    }
    if (sent[pk] === want) return
    const e = await signAs(id, { kind: KIND.relayList, created_at: seconds(Date.now()), tags: nostrSettings().relays.map((r) => ['r', r]), content: '' })
    if (!e) return
    // Queued counts as sent: the outbox sends it by itself.
    await publish([e])
    localStorage.setItem(RELAY_LIST_SENT, JSON.stringify({ ...sent, [pk]: want }))
  })()
    .catch(() => {})
    .finally(() => listing.delete(id))
  listing.set(id, run)
  return run
}

/** The relays changed: every key made here that posted sends its new list. */
export async function publishRelayLists(): Promise<void> {
  for (const c of getCharacters().filter((x) => x.source.kind !== 'shared')) if (await pubkeyOf(c.id)) await publishRelayList(c.id)
}
