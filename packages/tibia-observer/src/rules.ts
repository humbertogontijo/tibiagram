/**
 * Helpers for editing Observer notification rules (`UserSettings`).
 *
 * Rules are stored whole with `/Settings/StoreUserSettings`. Edits spread the existing rule so
 * fields this client does not model survive the round trip.
 */
import type {
  CharacterBazaarNotificationRule,
  DynamicClientSettings,
  EventNotificationRule,
  ForumNotificationRule,
  HouseNotificationRule,
  MiniWorldChangeNotificationRule,
  NewsNotificationRule,
  NotificationSettings,
  OfflineTrainingNotificationRule,
  RaidNotificationRule,
  UserSettings,
} from './types'

export const NOTIFICATION_SETTINGS: NotificationSettings[] = ['none', 'appNotifications', 'appAndPushNotifications']
export const NOTIFICATION_SETTING_LABEL: Record<NotificationSettings, string> = {
  none: 'Off',
  appNotifications: 'In app',
  appAndPushNotifications: 'App + push',
}

export const NEWS_FIELDS: [keyof NewsNotificationRule, string][] = [
  ['cipsoftNews', 'CipSoft news'],
  ['communityNews', 'Community news'],
  ['developmentNews', 'Development news'],
  ['supportNews', 'Support news'],
  ['technicalNews', 'Technical news'],
  ['cipsoftTicker', 'CipSoft ticker'],
  ['communityTicker', 'Community ticker'],
  ['developmentTicker', 'Development ticker'],
  ['supportTicker', 'Support ticker'],
  ['technicalTicker', 'Technical ticker'],
]
export const FORUM_FIELDS: [keyof ForumNotificationRule, string][] = [
  ['communityBoards', 'Community boards'],
  ['supportBoards', 'Support boards'],
  ['tradeBoards', 'Trade boards'],
  ['worldBoards', 'World boards'],
  ['forumTracker', 'CM tracker'],
]
export const EVENT_FIELDS: [keyof EventNotificationRule, string][] = [
  ['globalEventAnnouncements', 'Global event announced'],
  ['globalEventStart', 'Global event starts'],
  ['globalEventEndReminder', 'Global event ending soon'],
  ['worldEventStart', 'World event starts'],
  ['worldEventEnd', 'World event ends'],
]
export const RAID_FIELDS: [keyof RaidNotificationRule & ('areaRevealed' | 'subareaRevealed' | 'raidStarted'), string][] = [
  ['areaRevealed', 'Area revealed'],
  ['subareaRevealed', 'Subarea revealed'],
  ['raidStarted', 'Raid started'],
]
export type TrainingField = Exclude<keyof OfflineTrainingNotificationRule, 'ruleId' | 'ruleName' | 'isEnabled' | 'characterId' | 'characterName'>
export const TRAINING_FIELDS: [TrainingField, string][] = [
  ['sixHoursAscending', '6 h stored'],
  ['oneHourAscending', '1 h to full'],
  ['thirtyMinutesAscending', '30 min to full'],
  ['poolFull', 'Pool full'],
  ['sixHoursDescending', '6 h left'],
  ['oneHourDescending', '1 h left'],
  ['thirtyMinutesDescending', '30 min left'],
  ['poolEmpty', 'Pool empty'],
]
export const VOCATIONS = ['knight', 'paladin', 'sorcerer', 'druid', 'monk'] as const

const ALL: NotificationSettings = 'appAndPushNotifications'
const fill = <K extends string>(fields: [K, string][], v: NotificationSettings) =>
  Object.fromEntries(fields.map(([k]) => [k, v])) as Record<K, NotificationSettings>

/** Settings for an account Observer has none for yet. */
export function emptyUserSettings(): UserSettings {
  return {
    appSetupCompleted: true,
    favouriteCharacters: [],
    newsNotificationRule: fill(NEWS_FIELDS, 'none'),
    raidNotificationRules: [],
    offlineTrainingNotificationRules: [],
    houseNotificationRules: [],
    characterBazaarNotificationRules: [],
    forumNotificationRule: fill(FORUM_FIELDS, 'none'),
    miniWorldChangeNotificationRules: [],
    eventNotificationRule: fill(EVENT_FIELDS, 'none'),
    enablePushNotificationsOverride: false,
  }
}

/** Fill any missing top-level groups so editors can assume they exist. */
export function normalizeUserSettings(s: UserSettings | null | undefined): UserSettings {
  const base = emptyUserSettings()
  if (!s) return base
  return {
    ...base,
    ...s,
    newsNotificationRule: { ...base.newsNotificationRule, ...s.newsNotificationRule },
    forumNotificationRule: { ...base.forumNotificationRule, ...s.forumNotificationRule },
    eventNotificationRule: { ...base.eventNotificationRule, ...s.eventNotificationRule },
    raidNotificationRules: s.raidNotificationRules ?? [],
    offlineTrainingNotificationRules: s.offlineTrainingNotificationRules ?? [],
    houseNotificationRules: s.houseNotificationRules ?? [],
    characterBazaarNotificationRules: s.characterBazaarNotificationRules ?? [],
    miniWorldChangeNotificationRules: s.miniWorldChangeNotificationRules ?? [],
  }
}

const uuid = () => crypto.randomUUID()

export function newMwcRule(world: string, catalogIds: number[]): MiniWorldChangeNotificationRule {
  return { ruleId: uuid(), ruleName: `MWCs ${world}`, isEnabled: true, world, miniworldChanges: catalogIds, notifications: ALL }
}

export function newRaidRule(world: string, regionIds: number[]): RaidNotificationRule {
  return { ruleId: uuid(), ruleName: `Raids ${world}`, world, regionIds, ...fill(RAID_FIELDS, ALL) }
}

export function newBazaarRule(): CharacterBazaarNotificationRule {
  return {
    ruleId: uuid(),
    ruleName: 'Char Bazaar',
    isEnabled: true,
    worlds: [],
    worldTypes: [],
    vocations: [],
    battlEyeProtected: true,
    battlEyeInitiallyActive: true,
    notProtected: true,
    characterAuctionStarted: ALL,
  }
}

/** The house a rule or a follow is about, as Observer lists it (`/House/HousesOfTowns`). */
export type HouseRef = { houseId: number; world: string; town: string; isGuildHall: boolean }

export function newHouseRule(world: string, town = '', isGuildHall = false, houseIds: number[] = []): HouseNotificationRule {
  return { ruleId: uuid(), ruleName: `Houses ${town || world}`, isEnabled: true, world, town, isGuildHall, houseIds, houseOwnerChanged: ALL, houseAuctioned: ALL }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** Whether a rule tells about anything at all: enabled, with a notification on. */
const tells = (r: HouseNotificationRule) => r.isEnabled && (r.houseOwnerChanged !== 'none' || r.houseAuctioned !== 'none')
const hasHouse = (r: HouseNotificationRule, world: string, houseId: number) => sameName(r.world, world) && r.houseIds.some((id) => Number(id) === houseId)

/** Whether a rule tells about the house on `world`. */
export function houseFollowed(settings: UserSettings | null | undefined, world: string, houseId: number): boolean {
  return (settings?.houseNotificationRules ?? []).some((r) => tells(r) && hasHouse(r, world, houseId))
}

/**
 * `settings` with the house followed: added to a rule for its world, town and kind that tells about
 * both a new owner and an auction, else in a rule of its own. Null when that needs more rules than allowed.
 */
export function followHouse(settings: UserSettings, house: HouseRef, limits: DynamicClientSettings | null): UserSettings | null {
  if (houseFollowed(settings, house.world, house.houseId)) return settings
  const rules = settings.houseNotificationRules
  const i = rules.findIndex(
    (r) => r.isEnabled && r.houseOwnerChanged !== 'none' && r.houseAuctioned !== 'none' && r.isGuildHall === house.isGuildHall && sameName(r.world, house.world) && sameName(r.town, house.town),
  )
  if (i >= 0) return { ...settings, houseNotificationRules: rules.map((r, j) => (j === i ? { ...r, houseIds: [...r.houseIds, house.houseId] } : r)) }
  if (rules.length >= ruleLimits(limits).house) return null
  const rule = newHouseRule(house.world, house.town, house.isGuildHall, [house.houseId])
  const max = limits?.ruleNameValidationParameters?.maxLength
  return { ...settings, houseNotificationRules: [...rules, max ? { ...rule, ruleName: rule.ruleName.slice(0, max).trim() } : rule] }
}

/** `settings` with the house out of every rule for `world` that tells about it; a rule left with none goes. */
export function unfollowHouse(settings: UserSettings, world: string, houseId: number): UserSettings {
  return {
    ...settings,
    houseNotificationRules: settings.houseNotificationRules.flatMap((r) => {
      if (!tells(r) || !hasHouse(r, world, houseId)) return [r]
      const houseIds = r.houseIds.filter((id) => Number(id) !== houseId)
      return houseIds.length ? [{ ...r, houseIds }] : []
    }),
  }
}

export function newTrainingRule(characterId: number, characterName: string): OfflineTrainingNotificationRule {
  return { ...fill(TRAINING_FIELDS, 'none'), characterId, characterName, poolFull: ALL, thirtyMinutesDescending: ALL }
}

/** Problem with a rule name, per `/Status` validation parameters, or null when fine. */
export function ruleNameProblem(name: string | undefined, limits: DynamicClientSettings | null): string | null {
  const v = limits?.ruleNameValidationParameters
  const n = name ?? ''
  if (!n.trim()) return 'Give the rule a name.'
  if (v?.maxLength && n.length > v.maxLength) return `At most ${v.maxLength} characters.`
  if (v?.validationRegex) {
    try {
      if (!new RegExp(v.validationRegex).test(n)) return 'Only letters, digits, spaces, apostrophes and dashes.'
    } catch {
      /* server sent a pattern JS can't read; let the server judge */
    }
  }
  return null
}

export type RuleLimits = {
  raid: number
  training: number
  house: number
  bazaar: number
  mwc: number
}

export function ruleLimits(limits: DynamicClientSettings | null): RuleLimits {
  return {
    raid: limits?.maximumRaidNotificationRules ?? 15,
    training: limits?.maximumOfflineTrainingNotificationRules ?? 10,
    house: limits?.maximumHouseNotificationRules ?? 20,
    bazaar: limits?.maximumCharBazaarNotificationRules ?? 10,
    mwc: limits?.maximumMiniWorldChangeNotificationRules ?? 5,
  }
}
