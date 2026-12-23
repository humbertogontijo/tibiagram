/**
 * When a seasonal raid's creature comes, where that isn't its event's whole run: from TibiaWiki's
 * Raid, Christmas, April's Fools and Kazordoon Raids pages. From the server save of `from` until the server save of `to`, by the creature's wiki name.
 */
import type { EventWindow } from '@tibiagram/shared/events'

export const RAID_SEASONS: Record<string, EventWindow[]> = {
  'Grynch Clan Goblin': [{ kind: 'fixed', from: { month: 12, day: 20 }, to: { month: 12, day: 28 } }],
  'Undead Jester': [{ kind: 'fixed', from: { month: 4, day: 1 }, to: { month: 4, day: 15 } }],
  // One wave, right after server save.
  'The Halloween Hare': [{ kind: 'fixed', from: { month: 10, day: 31 }, to: { month: 11, day: 1 } }],
}
