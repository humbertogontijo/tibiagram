/**
 * Turn Observer's `/Account/allNotifications` into a list of what is active now, and pick out
 * what matters to one world.
 *
 * Observer only returns what is currently active, with no "sent at", so every item gets a stable key.
 */
import type { AllNotifications, EventNotification, RaidAnnouncementNotification, SharedStamp } from './types'

export const DESKTOP_CATEGORIES = [
  'raid',
  'miniWorldChange',
  'bazaar',
  'offlineTraining',
  'house',
  'event',
  'forum',
  'news',
] as const
export type DesktopCategory = (typeof DESKTOP_CATEGORIES)[number]

export const DESKTOP_CATEGORY_LABEL: Record<DesktopCategory, string> = {
  raid: 'Raids',
  miniWorldChange: 'Mini world changes',
  bazaar: 'Char Bazaar',
  offlineTraining: 'Offline training',
  house: 'Houses',
  event: 'Events',
  forum: 'Forum',
  news: 'News',
}

export type DesktopItem = {
  key: string
  category: DesktopCategory
  title: string
  message: string
  url?: string
}

const TIBIA = 'https://www.tibia.com'
const arr = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : [])
const houseUrl = (h: { world?: string; houseId?: number | string }) =>
  h.world && h.houseId != null ? `${TIBIA}/community/?subtopic=houses&page=view&world=${encodeURIComponent(h.world)}&houseid=${encodeURIComponent(h.houseId)}` : undefined
const titleCase = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())

function trainingLeft(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return h ? `${h}h ${m}m` : `${m}m`
}

/** Every active notification as a desktop item. `now` decides whether an announced raid has started. */
export function desktopItems(all: Partial<AllNotifications> | null | undefined, now = Date.now()): DesktopItem[] {
  if (!all) return []
  const out: DesktopItem[] = []

  for (const r of arr(all.raidAnnouncements)) {
    const where = [r.areaName, r.subareaName].filter(Boolean).join(' · ')
    const started = Date.parse(r.startDate) <= now
    out.push({
      key: `raid:${r.raidId}:${r.subareaName || r.areaName}:${started ? 'started' : 'announced'}`,
      category: 'raid',
      title: `${started ? 'Raid started' : 'Raid announced'} on ${r.worldName}`,
      message: [where, r.startMessage].filter(Boolean).join(' · ') || 'Raid',
    })
  }
  for (const m of arr(all.miniWorldChanges)) {
    out.push({
      key: `mwc:${m.notificationId}`,
      category: 'miniWorldChange',
      title: `${m.title} · ${m.world}`,
      message: m.body || 'Mini world change active',
    })
  }
  for (const b of arr(all.characterBazaarNotification)) {
    out.push({
      key: `bazaar:${b.auctionId}`,
      category: 'bazaar',
      title: `Auction: level ${b.characterLevel} ${titleCase(String(b.characterVocation))}`,
      message: `Minimum bid ${b.minimumBid.toLocaleString('en-US')} TC${b.skillName ? ` · ${b.skillName} ${b.skillLevel ?? ''}` : ''}`,
      url: `${TIBIA}/charactertrade/?subtopic=currentcharactertrades&page=details&auctionid=${b.auctionId}`,
    })
  }
  const misc = all.miscNotifications
  for (const t of arr(misc?.offlineTrainingData)) {
    out.push({
      key: `training:${t.notificationId}`,
      category: 'offlineTraining',
      title: t.poolIsGrowing ? 'Offline training pool filling' : 'Offline training running out',
      message: `${t.characterName || titleCase(String(t.vocation))}: ${trainingLeft(t.timeLeftSeconds)} ${t.poolIsGrowing ? 'stored' : 'left'}`,
    })
  }
  for (const h of arr(misc?.houseOwnerChangedData)) {
    out.push({
      key: `houseOwner:${h.houseId}:${h.newOwnerCharacterName}`,
      category: 'house',
      title: `${h.isGuildhall ? 'Guildhall' : 'House'} has a new owner`,
      message: `${[h.houseName, h.town, h.world].filter(Boolean).join(' · ')} → ${h.newOwnerCharacterName}`,
      url: houseUrl(h),
    })
  }
  for (const h of arr(misc?.houseAuctionData)) {
    out.push({
      key: `houseAuction:${h.notificationId ?? h.houseId}`,
      category: 'house',
      title: 'House auctioned',
      message: [h.houseName, h.town, h.world].filter(Boolean).join(' · ') || 'A house you follow is up for auction',
      url: houseUrl(h),
    })
  }
  for (const e of arr(all.events)) {
    out.push({
      key: `event:${e.eventCategory}:${e.eventTitle}:${e.eventSubtitle}:${e.worldName ?? ''}`,
      category: 'event',
      title: e.eventTitle || titleCase(String(e.eventCategory)),
      message: [e.eventSubtitle, e.worldName].filter(Boolean).join(' · '),
      ...(e.linkUrl?.startsWith(`${TIBIA}/`) ? { url: e.linkUrl } : {}),
    })
  }
  for (const f of arr(all.forumActions)) {
    out.push({
      key: `forum:${f.linkUrl}:${f.dateUtc}`,
      category: 'forum',
      title: `${f.forumTitle}: ${f.threadTitle}`,
      message: `New post by ${f.posterCharacterName}`,
      url: f.linkUrl || undefined,
    })
  }
  for (const n of arr(all.news?.newsTickerNotifications)) {
    out.push({
      key: `ticker:${n.newsTickerItemId}`,
      category: 'news',
      title: 'News ticker',
      message: n.content.replace(/<[^>]+>/g, '').slice(0, 200),
      url: `${TIBIA}/news/?subtopic=latestnews`,
    })
  }
  for (const n of arr(all.news?.newsNotifications)) {
    out.push({
      key: `news:${n.newsId}`,
      category: 'news',
      title: n.title || 'New article on tibia.com',
      message: n.category ? `${titleCase(n.category)} news` : 'Open to read it',
      url: `${TIBIA}/news/?subtopic=newsarchive&id=${n.newsId}`,
    })
  }
  for (const c of arr(all.communityManagementTrackerNotifications)) {
    out.push({
      key: `cmTracker:${c.communityManagementTrackerItemId}`,
      category: 'forum',
      title: 'CM Tracker',
      message: c.title || 'New post by a community manager',
    })
  }
  return out
}

/** Something happening that matters to one world: a raid or mini world change there, or an event. */
export type WorldActivity = {
  key: string
  kind: 'raid' | 'miniWorldChange' | 'event'
  title: string
  detail: string
  /** The name of the thing itself (event or mini world change title), for finding related content. */
  topic: string | null
  /** Everything Observer said about it, for finding names it mentions. */
  text: string
  /** Raids: when it starts (ISO), if it hasn't yet. */
  startsAt: string | null
  /** Raids: the Cyclopedia area and subarea (empty until revealed). */
  area?: string
  subarea?: string
  /** Raids: Observer's id (the same while the area, then the subarea, is revealed) and start (ISO). */
  raidId?: string
  start?: string
  /** Raids: when Observer first announced it (ISO; its earliest stage, usually the area an hour before the start). */
  announced?: string
  /** Raids: where it is now: its area revealed, then its subarea, then started, and (after {@link RAID_ON_MS}) likely over. */
  stage?: RaidStage
  /** Raids: when the area and the subarea were revealed (ISO), as far as Observer says. */
  revealed?: { area?: string; subarea?: string }
  /** Raids: which raid it is (Observer's `raidTypeId`), once it started. */
  raidTypeId?: number
  /** Raids: its first broadcast, once it started and the engine looked it up. */
  message?: string
  /** Raids: started more than {@link RAID_ON_MS} ago. Observer keeps a day's raids; this one is likely over. */
  ended?: boolean
  /** Shared by another player (not this account's Observer): who (with their day's post, to vote on). */
  sharedBy?: SharedStamp
}

export type RaidStage = 'area' | 'subarea' | 'started' | 'over'
export const RAID_STAGES: RaidStage[] = ['area', 'subarea', 'started', 'over']

/** How long after its start a raid still counts as going on. Observer never says when one ends. */
export const RAID_ON_MS = 60 * 60_000
/**
 * How long before its start Observer reveals a raid's subarea (the area an hour before, the
 * subarea 15 minutes before, which raid it is at the start; to the second on 56 raids seen). Not
 * every raid has every stage: one starting within an hour of server save is only reported at its
 * start, and some never have their subarea revealed before it.
 */
export const RAID_SUBAREA_LEAD_MS = 15 * 60_000

/**
 * When the next raid stage Observer will report is due, in ms (null when none is): a known raid's
 * subarea {@link RAID_SUBAREA_LEAD_MS} before its start (to the second, on every raid seen), then its
 * start. A new raid's first announcement can come any time, so it isn't here.
 */
export function nextRaidStageMs(all: Partial<AllNotifications> | null | undefined, now = Date.now()): number | null {
  const byId = new Map<string, RaidAnnouncementNotification[]>()
  for (const r of arr(all?.raidAnnouncements)) byId.set(String(r.raidId), [...(byId.get(String(r.raidId)) ?? []), r])
  let next: number | null = null
  for (const stages of byId.values()) {
    const start = Math.max(...stages.map((r) => Date.parse(r.startDate)).filter(Number.isFinite))
    if (!Number.isFinite(start) || stages.some((r) => r.category === 'raidStarted')) continue
    const sub = start - RAID_SUBAREA_LEAD_MS
    const due = !stages.some((r) => r.subareaName) && sub > now ? sub : start > now ? start : null
    if (due != null && (next == null || due < next)) next = due
  }
  return next
}

const sameWorld = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/** Whether an event is on `world`: one there, or a global one (or a shared copy that doesn't say). */
export const eventOn = (e: Pick<EventNotification, 'worldName'>, world: string) => !e.worldName?.trim() || sameWorld(e.worldName, world)

/**
 * Raids, mini world changes and events on `world` (global events are on every one).
 */
export function worldActivity(all: Partial<AllNotifications> | null | undefined, world: string, now = Date.now()): WorldActivity[] {
  if (!all) return []
  const out: WorldActivity[] = []
  for (const m of arr(all.miniWorldChanges)) {
    if (!sameWorld(m.world, world)) continue
    out.push({
      key: `mwc:${m.notificationId}`,
      kind: 'miniWorldChange',
      title: m.title,
      detail: m.body ?? '',
      topic: m.title || null,
      text: [m.title, m.body].filter(Boolean).join(' '),
      startsAt: null,
      ...(m.sharedBy ? { sharedBy: m.sharedBy } : {}),
    })
  }
  // One activity per raid: its stages (area, subarea, started) share the raid id.
  const raids = new Map<string, RaidAnnouncementNotification[]>()
  for (const r of arr(all.raidAnnouncements)) {
    if (!sameWorld(r.worldName, world)) continue
    const id = String(r.raidId)
    raids.set(id, [...(raids.get(id) ?? []), r])
  }
  for (const [id, stages] of raids) {
    const pick = <T>(f: (r: RaidAnnouncementNotification) => T | null | undefined) => stages.map(f).find((v) => v != null && v !== '' && v !== 0) ?? undefined
    const startDate = pick((r) => r.startDate) ?? ''
    const start = Date.parse(startDate)
    const area = pick((r) => r.areaName) ?? ''
    const subarea = pick((r) => r.subareaName) ?? ''
    const message = pick((r) => r.startMessage)
    const raidTypeId = pick((r) => r.raidTypeId)
    const announcedMs = Math.min(...stages.map((r) => Date.parse(r.announcementDate)).filter(Number.isFinite))
    const at = (category: string) => {
      const ms = Math.min(...stages.filter((r) => r.category === category).map((r) => Date.parse(r.announcementDate)).filter(Number.isFinite))
      return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined
    }
    // Only from its own stage: with just a later one (`raidStarted`), the earliest time isn't the area's.
    const areaAt = at('areaRevealed')
    const subareaAt = at('subareaRevealed')
    const stage: RaidStage = now - start > RAID_ON_MS ? 'over' : start <= now ? 'started' : subarea ? 'subarea' : 'area'
    const where = [area, subarea].filter(Boolean).join(' · ')
    out.push({
      key: `raid:${id}`,
      kind: 'raid',
      title: start > now ? 'Raid announced' : 'Raid started',
      detail: where,
      topic: null,
      text: [where, message].filter(Boolean).join(' '),
      startsAt: start > now ? new Date(start).toISOString() : null,
      area,
      subarea,
      raidId: id,
      start: startDate,
      ...(Number.isFinite(announcedMs) ? { announced: new Date(announcedMs).toISOString() } : {}),
      stage,
      revealed: { ...(areaAt ? { area: areaAt } : {}), ...(subareaAt ? { subarea: subareaAt } : {}) },
      ...(raidTypeId ? { raidTypeId } : {}),
      ...(message ? { message } : {}),
      ended: now - start > RAID_ON_MS,
      ...(pick((r) => r.sharedBy) ? { sharedBy: pick((r) => r.sharedBy) } : {}),
    })
  }
  for (const e of arr(all.events)) {
    if (!eventOn(e, world)) continue
    const title = e.eventTitle || titleCase(String(e.eventCategory))
    out.push({
      key: `event:${e.eventCategory}:${e.eventTitle}:${e.eventSubtitle}`,
      kind: 'event',
      title,
      detail: e.eventSubtitle ?? '',
      topic: e.eventTitle || null,
      text: [e.eventTitle, e.eventSubtitle].filter(Boolean).join(' '),
      startsAt: null,
      ...(e.sharedBy ? { sharedBy: e.sharedBy } : {}),
    })
  }
  // Events repeat per notification setting (announced / started / ending); keep one of each.
  return out.filter((a, i) => out.findIndex((b) => b.key === a.key) === i)
}
