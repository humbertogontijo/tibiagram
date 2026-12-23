/** Adding to a player's day on a world (`kinds/day.ts`): each new thing joins what the post already has. */
import type { GuideReport } from '@tibiagram/shared/worldStatus'
import { eventOn, type EventNotification, type MiniWorldChangeNotification, type RaidAnnouncementNotification } from '@tibiagram/tibia-observer'
import type { DayShare } from './kinds/day'
import type { MarketReading } from './kinds/market'
import { cleanEvent, cleanMwc, cleanRaid, eventKey, idOf } from './kinds/observer'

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
    if (c && c.worldName.toLowerCase() === share.world.toLowerCase()) {
      // A poll that couldn't look its broadcast up doesn't take it out of the post.
      const startMessage = c.startMessage ?? raids.get(stageKey(c))?.startMessage
      raids.set(stageKey(c), startMessage ? { ...c, startMessage } : c)
    }
  }
  const events = new Map(share.events.map((e) => [eventKey(e), e]))
  for (const e of add.events ?? []) {
    const c = cleanEvent(e)
    if (c && eventOn(c, share.world)) events.set(eventKey(c), c)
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
