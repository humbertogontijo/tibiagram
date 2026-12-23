/**
 * Today as one chat message (`/today` → "Message"): what the page knows about the character's world
 * today, as plain text with emoji headings, the way players post a day's summary in their guild's
 * or world's chat. Only what is known goes in: a section with nothing known is left out rather
 * than marked absent, since what nobody read isn't the same as what isn't on. The page gathers the
 * facts (`components/BriefMessage.tsx`); this only writes them.
 */
import { t } from '../i18n'

export type BriefFacts = {
  /** The server day, as the page shows it ("Monday, December 14"). */
  date: string
  world: string
  boosted: { creature: string | null; boss: string | null } | null
  /** Rashid's town today. */
  rashid: string | null
  /** Yasir: null unknown (Observer not linked), [] not visiting, else the towns he may be in. */
  yasir: string[] | null
  dreamScar: string | null
  /** When the Tibiadrome rotation ends, as the page shows it. */
  dromeEnds: string | null
  /** Events on now and the next ones, each with when ("Dec 12 – Dec 31"), if known. */
  eventsNow: { name: string; when: string }[]
  eventsNext: { name: string; when: string }[]
  /** What a Guide NPC said today about a world change: its state in a few words (`guideStates`), else the sentence. */
  worldChanges: { name: string; says: string; state: string | null; count?: number }[]
  /** As Observer titles it; `name` is the catalog's, for its emoji. */
  miniWorldChanges: { title: string; detail: string; name: string | null }[]
  raids: string[]
  /** World bosses likely today: name and today's chance ("29%"). */
  due: { name: string; chance: string }[]
  /** Raids likely today that don't bring a world boss: the raid's name and today's chance. */
  raidChances?: { name: string; chance: string }[]
  /** The world's boot after server save, or that it is still offline for it, as the page says it. */
  boot?: { offline: boolean; time: string } | null
}

/** Each world change's own emoji, by its name in `worldChanges.data.ts`. */
const WORLD_CHANGE_EMOJI: Record<string, string> = {
  Awash: '💧',
  Deeplings: '🧜',
  'Demon Wars': '😈',
  'Hive Born': '🐜',
  'Horse Station': '🐎',
  'Insectoid Invasion': '🪲',
  Overhunting: '🫎',
  Steamship: '🚢',
  'Swamp Fever': '🧟',
  'The Fire-Feathered Serpent': '🐍',
  "The Mage's Tower": '🧙',
  "The Mummy's Curse": '🏺',
  "Their Master's Voice": '🫧',
  Thornfire: '🥵',
  'Twisted Waters': '🌊',
}

/** Each mini world change's own emoji, by its name in `miniWorldChanges.data.ts`. */
const MINI_WORLD_CHANGE_EMOJI: Record<string, string> = {
  'Bank Robbery': '🏦',
  Bored: '🥱',
  'Chakoya Iceberg': '🧊',
  Chyllfroest: '❄️',
  "Devovorga's Essence": '🌱',
  'Down the Drain': '🐀',
  'Fire from the Earth': '🌋',
  'Fury Gates': '🔥',
  Grimvale: '🌔',
  'Hive Outpost': '🐜',
  'Jungle Camp': '🏕',
  Kingsday: '👑',
  Lumberjack: '🪓',
  'Nightmare Isles': '👹',
  Nomads: '🐪',
  'Noodles is Gone': '🐶',
  'Oriental Trader': '🧞',
  'Poacher Caves': '🪤',
  'River Runs Deep': '🏞',
  'Spider Nest': '🕷️',
  'Spirit Grounds': '👻',
  Stampede: '🐘',
  Thawing: '🌡',
  Warpath: '🐗',
}

/** Events by a word in their name, since Observer's names and the wiki's differ. */
const EVENT_EMOJI: [RegExp, string][] = [
  [/christmas/i, '🎄'],
  [/halloween/i, '🎃'],
  [/anniversary/i, '🥳'],
  [/xp|experience|skill/i, '🏋'],
  [/rapid respawn/i, '⚡'],
  [/double loot/i, '💎'],
  [/lightbearer/i, '🕯'],
  [/winterlight/i, '❄️'],
  [/orcsoberfest/i, '🍺'],
  [/flower/i, '🌸'],
  [/piece of cake/i, '🎂'],
  [/vintage/i, '🍇'],
  [/bewitched/i, '🧙'],
  [/devovorga/i, '🌱'],
  [/world quest/i, '🌍'],
]

const eventEmoji = (name: string) => EVENT_EMOJI.find(([re]) => re.test(name))?.[1] ?? '•'
const line = (name: string, when: string) => `${eventEmoji(name)} ${name}${when ? ` (${when})` : ''}`

export function briefMessage(f: BriefFacts): string {
  const sections: string[][] = []
  const head = [`📌 ${f.date}`, `🌞 ${t('bm.title', { world: f.world })}`]
  if (f.boot) head.push(f.boot.offline ? `🔌 ${t('bm.bootOffline', { world: f.world })}` : `🔌 ${t('bm.booted', { world: f.world, time: f.boot.time })}`)
  sections.push(head)

  const boosted: string[] = []
  if (f.boosted?.creature) boosted.push(`👾 ${t('bm.creature')}: ${f.boosted.creature}`)
  if (f.boosted?.boss) boosted.push(`👹 ${t('bm.boss')}: ${f.boosted.boss}`)
  if (boosted.length) sections.push(boosted)

  const spawns = (list: { name: string; chance: string }[]) => list.map((c) => `${c.name} ${c.chance}`).join(', ')
  const spawnLines: string[] = []
  if (f.due.length) spawnLines.push(`🔔 ${t('bm.due')}: ${spawns(f.due)}`)
  if (f.raidChances?.length) spawnLines.push(`⚔️ ${t('bm.raidChances')}: ${spawns(f.raidChances)}`)
  if (spawnLines.length) sections.push(spawnLines)

  if (f.eventsNow.length) sections.push([`🌎 ${t('bm.eventsNow')}`, ...f.eventsNow.map((e) => line(e.name, e.when))])
  if (f.eventsNext.length) sections.push([`📅 ${t('bm.eventsNext')}`, ...f.eventsNext.map((e) => line(e.name, e.when))])

  const traders: string[] = []
  if (f.rashid) traders.push(`👳 Rashid: ${f.rashid}`)
  if (f.yasir) traders.push(`💰 Yasir: ${f.yasir.length ? f.yasir.join(t('bm.or')) : '❌'}`)
  if (traders.length) sections.push([`💸 ${t('bm.traders')}`, ...traders])

  const rotations: string[] = []
  if (f.dreamScar) rotations.push(`🧝 ${t('bm.dreamScar')}: ${f.dreamScar}`)
  if (f.dromeEnds) rotations.push(`🎰 ${t('bm.drome', { when: f.dromeEnds })}`)
  if (rotations.length) sections.push(rotations)

  if (f.worldChanges.length)
    sections.push([
      `🎎 ${t('bm.worldChanges')}`,
      ...f.worldChanges.map((w) => `${WORLD_CHANGE_EMOJI[w.name] ?? '•'} ${w.name}: ${w.state ?? w.says}${w.count != null ? ` (${t('wr.actions', { n: w.count })})` : ''}`),
    ])
  if (f.miniWorldChanges.length)
    sections.push([
      `🗺 ${t('bm.miniWorldChanges')}`,
      ...f.miniWorldChanges.map((m) => `${(m.name && MINI_WORLD_CHANGE_EMOJI[m.name]) || '•'} ${m.title}${m.detail ? `: ${m.detail}` : ''}`),
    ])
  if (f.raids.length) sections.push([`⚔️ ${t('bm.raids')}`, ...f.raids.map((r) => `🚨 ${r}`)])

  return sections.map((s) => s.join('\n')).join('\n\n')
}
