/**
 * Who counts, and what a world's shared day says (docs/nostr.md, "Trust"). All in this browser:
 * there is no "confirmed" anywhere, only who said it.
 *
 * - Muted authors never count.
 * - Only authors with a verified character on that world (`verify.ts`) count: unverified keys
 *   can read, nothing more (ADR 0009). Followed ones come first.
 *
 * Each player shares a world's day in one post (`share/kinds/day.ts`), and players vote on the
 * day. For guide answers, each author counts once per world change, and the first player in the
 * list wins where players differ (the list weighs follows and votes); without a list, the answer
 * most counted authors read.
 */
import type { GuideReport } from '@tibiagram/shared/worldStatus'
import type { MiniWorldChangeNotification, RaidAnnouncementNotification, SharedRef, SharedStamp } from '@tibiagram/tibia-observer'
import type { SignedEvent } from '../share/event'

/** What the player knows about authors. */
export type TrustContext = {
  followed: ReadonlySet<string>
  mutes: ReadonlySet<string>
  /** The character a key verified on `world` (display name), if any; any world for ''. */
  verifiedOn(pubkey: string, world: string): string | null
}

/** A Nostr author as a stamp on what they shared (with their day's post, to vote on). */
export const stampOf = (a: Author): SharedStamp => ({ via: 'nostr', pubkey: a.pubkey, name: a.name, ...(a.ref ? { ref: a.ref } : {}) })

/** Who said something, as shown beside it; `ref`, their post of that day (to vote on). */
export type Author = { pubkey: string; name: string | null; followed: boolean; ref?: SharedRef }

/** How an author counts on `world` (2 followed, 1 verified there), or null when they don't. */
export function standing(ctx: TrustContext, e: SignedEvent, world: string): { rank: number; author: Author } | null {
  if (ctx.mutes.has(e.pubkey)) return null
  const name = ctx.verifiedOn(e.pubkey, world)
  if (!name) return null
  const followed = ctx.followed.has(e.pubkey)
  return { rank: followed ? 2 : 1, author: { pubkey: e.pubkey, name, followed, ref: refOf(e) } }
}

/** A guide answer other players shared: the newest reading of it, who read it, and how many read something else. */
export type SharedGuide = { report: GuideReport; authors: Author[]; others: number }

type GuideIn = { event: SignedEvent; report: GuideReport }

/**
 * Where an author stands in the Network → Receive list (0 first): when players differ, the first
 * wins. Without one, the answer most counted authors read wins (followed ones weigh first).
 */
export type SharerOrder = (pubkey: string) => number

export const refOf = (e: SignedEvent): SharedRef => ({ id: e.id, pubkey: e.pubkey, kind: e.kind, d: e.tags.find((t) => t[0] === 'd')?.[1] ?? '' })

/**
 * Per world change, the answer to show from what was shared on `world` (counted authors only): the
 * one the first player in the list read (the list weighs votes on players' days), then the one
 * most players read.
 */
export function pickGuide(ctx: TrustContext, world: string, list: GuideIn[], order?: SharerOrder): Record<string, SharedGuide> {
  // Each author once per change: their newest reading.
  const newest = new Map<string, GuideIn & { rank: number; author: Author }>()
  for (const x of list) {
    const s = standing(ctx, x.event, world)
    if (!s) continue
    const k = `${x.report.change}|${x.event.pubkey}`
    const prev = newest.get(k)
    if (!prev || Date.parse(prev.report.at) < Date.parse(x.report.at)) newest.set(k, { ...x, ...s })
  }
  const byChange = new Map<string, Map<string, (GuideIn & { rank: number; author: Author })[]>>()
  for (const x of newest.values()) {
    const groups = byChange.get(x.report.change) ?? new Map()
    groups.set(x.report.says[0]!, [...(groups.get(x.report.says[0]!) ?? []), x])
    byChange.set(x.report.change, groups)
  }
  const out: Record<string, SharedGuide> = {}
  for (const [change, groups] of byChange) {
    const ranked = [...groups.values()].map((g) => ({
      g,
      followed: g.filter((x) => x.author.followed).length,
      newest: Math.max(...g.map((x) => Date.parse(x.report.at))),
      first: order ? Math.min(...g.map((x) => order(x.event.pubkey))) : 0,
    }))
    ranked.sort((a, b) => a.first - b.first || b.followed - a.followed || b.g.length - a.g.length || b.newest - a.newest)
    const best = ranked[0]!
    const latest = best.g.reduce((a, b) => (Date.parse(b.report.at) > Date.parse(a.report.at) ? b : a))
    const total = ranked.reduce((n, r) => n + r.g.length, 0)
    out[change] = {
      report: latest.report,
      authors: best.g.sort((a, b) => (order ? order(a.event.pubkey) - order(b.event.pubkey) : 0) || b.rank - a.rank).map((x) => x.author),
      others: total - best.g.length,
    }
  }
  return out
}

/** Mini world changes and raids shared on a world, from counted authors only, one per fact. */
export function pickFacts(
  ctx: TrustContext,
  mwc: { event: SignedEvent; fact: MiniWorldChangeNotification }[],
  raids: { event: SignedEvent; fact: RaidAnnouncementNotification[] }[],
  order?: SharerOrder,
): { miniWorldChanges: MiniWorldChangeNotification[]; raidAnnouncements: RaidAnnouncementNotification[] } {
  // Each fact stamped with who shared it; the best-standing author's copy wins.
  const miniWorldChanges = new Map<string, MiniWorldChangeNotification & { rank: number }>()
  for (const { event, fact } of mwc) {
    const s = standing(ctx, event, fact.world)
    if (!s) continue
    const k = `${fact.world}|${fact.notificationId}`
    // Higher is better: the list's first player, else the best standing.
    const rank = order ? -order(event.pubkey) : s.rank
    if ((miniWorldChanges.get(k)?.rank ?? -Infinity) < rank) miniWorldChanges.set(k, { ...fact, sharedBy: stampOf(s.author), rank })
  }
  // A raid's stages from every counted author together: one may have seen a stage another didn't.
  const stages = new Map<string, RaidAnnouncementNotification>()
  const byOrder = order ? [...raids].sort((a, b) => order(a.event.pubkey) - order(b.event.pubkey)) : raids
  for (const { event, fact } of byOrder) {
    const s = standing(ctx, event, fact[0]!.worldName)
    if (!s) continue
    for (const r of fact) {
      const k = `${r.worldName}|${r.raidId}|${r.category}`
      const had = stages.get(k)
      if (!had) stages.set(k, { ...r, sharedBy: stampOf(s.author) })
      // The first author's copy may lack the broadcast that names the raid.
      else if (!had.startMessage && r.startMessage && had.raidTypeId === r.raidTypeId) stages.set(k, { ...had, startMessage: r.startMessage })
    }
  }
  return { miniWorldChanges: [...miniWorldChanges.values()].map(({ rank: _, ...m }) => m), raidAnnouncements: [...stages.values()] }
}
