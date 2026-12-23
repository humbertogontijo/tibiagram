/**
 * Today's spawn chances on the character's world. The world bosses (the
 * world spawns that take a team: `worldBosses` in `spawn-chances.json`) that are likely today, the
 * likeliest first; then the raids likeliest to come today whose boss the spawn model tracks, leaving
 * out raids that bring a world boss (that boss is already listed). Every other world spawn is on the
 * spawn chances tool. A spawn nobody killed moves the boss on to its next interval, so nothing is
 * ever "overdue".
 *
 * Both use the same card as the raids Observer reports: the creature, today's chance, and whether
 * the character still has that creature's bosstiary or bestiary to do. When Observer saw the raid
 * that brings the creature today, the card says it spawned instead of its chance.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { worldActivity } from '@tibiagram/tibia-observer'
import type { RaidEntry } from '@tibiagram/shared/siteData'
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { useServerDay, useWorldChances } from '../data/spawnChances'
import { raidCreatures, raidOfBoss, todaySpawns, type Spawned } from '../lib/spawnChances'
import { raidInSeason, seenRaids, type Offer, type SeenRaid } from '../lib/observerLinks'
import { useObserverLive } from '../observer/useObserver'
import { PlaceTiles, type PlaceTile } from './PlaceTiles'
import { SpawnChances } from './SpawnChances'
import { Dialog } from './ui'
import { Tile, TileLine, Tiles } from './ds'
import { listedOffers } from './EventCalendar'
import { MonsterArt } from './LookSprite'
import { pct } from './MonsterSpawn'
import { OfferCount } from './OfferCount'
import { openRowProps } from './OpenEntry'
import { monsterMetric, useSpawnDetails } from './SpawnChanceDialog'
import { WhenGroup } from './WhenGroup'
import { locale, useT } from '../i18n'

/** How many raid chances Today shows; the rest are on the spawn chances tool. */
const RAIDS_SHOWN = 6

/** What the character still has to do of the creatures a card is about: their bosstiary or bestiary. */
function creatureOffers(catalog: Catalog, character: Character, keys: readonly string[]): Offer[] {
  return listedOffers(
    catalog,
    {
      bosstiary: keys.filter((k) => monsterMetric(catalog, k) === 'bosstiary'),
      bestiary: keys.filter((k) => monsterMetric(catalog, k) === 'bestiary'),
    },
    character,
  )
}

/** Today's raids Observer saw on `world`, by the creatures each brings. */
function useSeenRaids(catalog: Catalog, world: string): Map<string, SeenRaid> {
  const live = useObserverLive()
  return seenRaids(catalog, worldActivity(live.all, world))
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

/** One card for a world boss or a raid: the creature, today's chance, and what the character still has to do. */
function SpawnTile({
  catalog,
  character,
  creature,
  creatures,
  title,
  line,
  spawned,
  nameOf,
  onOpen,
}: {
  catalog: Catalog
  character: Character
  /** The creature the card is about. */
  creature: string
  /** Every creature the card brings (a raid's), for what the character still has to do. */
  creatures: readonly string[]
  title: string
  line: ReactNode
  spawned: Spawned | null
  nameOf: (key: string) => string
  onOpen: () => void
}) {
  const boss = catalog.index.bosstiary.get(creature)
  const entry = boss ?? catalog.index.bestiary.get(creature)
  const offers = creatureOffers(catalog, character, creatures)
  return (
    <Tile
      as="button"
      type="button"
      art={<MonsterArt metric={boss || !entry ? 'bosstiary' : 'bestiary'} entry={entry ?? { key: creature, name: nameOf(creature) }} />}
      title={title}
      muted={offers.length > 0 && !offers.some((o) => !o.owned)}
      aside={offers.length > 0 && <OfferCount offers={offers} />}
      {...openRowProps(onOpen)}
    >
      <TileLine
        main={
          spawned ? (
            <b className={`spawn-seen spawn-seen-${spawned.state}`}>{line}</b>
          ) : (
            line
          )
        }
      />
    </Tile>
  )
}

/** The card's line once its spawn is known: that it spawned, or that its raid is coming, and when. */
function seenText(t: ReturnType<typeof useT>, spawned: Spawned): string {
  if (spawned.at) return t(spawned.state === 'spawned' ? 'due.spawnedAt' : 'due.comingAt', { time: clock(spawned.at) })
  return t(spawned.state === 'spawned' ? 'due.spawnedToday' : 'due.coming')
}

/**
 * The world bosses on the character's world that are likely today, the likeliest first, and the
 * raids likeliest to come today that don't bring one of those world bosses.
 */
export function SpawnsDue({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const world = character.world.trim()
  const loaded = useWorldChances(world)
  const seen = useSeenRaids(catalog, world)
  const today = useServerDay()
  const name = (key: string) => loaded?.names[key] ?? key
  const spawn = useSpawnDetails({ catalog, world, nameOf: name })
  if (!loaded) return <p className="muted small">{t('common.loading')}</p>
  const catalogRaids = catalog.raid ?? []
  const { spawned: states, due, dueTotal, raids: raidList } = todaySpawns(catalogRaids, loaded.chances, loaded.worldBosses, seen, today)
  const shownRaids = raidList.slice(0, RAIDS_SHOWN)
  const stateOf = (key: string) => states.get(key) ?? null
  const bossLabel = t('due.group')
  const raidByBoss = (key: string) => raidOfBoss(catalogRaids, key) as RaidEntry | undefined

  return (
    <div className="stack gap-4">
      <WhenGroup label={dueTotal > due.length ? t('due.topOf', { label: bossLabel, n: due.length }) : bossLabel} count={dueTotal}>
        <Tiles>
          {due.map((c) => {
            const raid = raidByBoss(c.key)
            const spawned = stateOf(c.key)
            const chance =
              raid && raid.name !== name(c.key)
                ? t('due.chanceRaid', { p: pct(c.chance), raid: raid.name })
                : t('due.chance', { p: pct(c.chance) })
            return (
              <SpawnTile
                key={c.key}
                catalog={catalog}
                character={character}
                creature={c.key}
                creatures={raid ? raidCreatures(raid) : [c.key]}
                title={name(c.key)}
                spawned={spawned}
                line={spawned ? seenText(t, spawned) : chance}
                nameOf={name}
                onOpen={() => spawn.open(c.key)}
              />
            )
          })}
        </Tiles>
      </WhenGroup>
      {!due.length && <p className="muted small">{t('due.none', { world })}</p>}
      <WhenGroup label={t('raidChance.title')} count={shownRaids.length}>
        <Tiles>
          {shownRaids.map((r) => {
            const raid = catalogRaids.find((x) => x.key === r.raid.key)
            const spawned = stateOf(r.boss)
            return (
              <SpawnTile
                key={r.raid.key}
                catalog={catalog}
                character={character}
                creature={r.boss}
                creatures={raid ? raidCreatures(raid) : [r.boss]}
                title={r.raid.name}
                spawned={spawned}
                line={spawned ? seenText(t, spawned) : t('raidChance.sub', { p: pct(r.chance), boss: name(r.boss) })}
                nameOf={name}
                onOpen={() => spawn.open(r.boss)}
              />
            )
          })}
        </Tiles>
        <p className="muted small">{t('raidChance.note')}</p>
      </WhenGroup>
      {spawn.dialog}
    </div>
  )
}

/** "All raids": every raid in a dialog, like "All world changes". */
export function AllRaidsLink({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="linkish small" onClick={() => setOpen(true)}>
        {t('brief.allRaids')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('brief.raidsOn')} subtitle={t('brief.allRaidsSub')} wide>
        {open && <AllRaids catalog={catalog} character={character} />}
      </Dialog>
    </>
  )
}

/**
 * Every raid in season, by area and subarea. The list scrolls in a box of its own; the raid opened
 * shows below that box, so it stays in view however long the list is.
 */
function AllRaids({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const tiles = useMemo<PlaceTile[]>(() => {
    const now = Date.now()
    return (catalog.raid ?? [])
      .filter((r) => raidInSeason(catalog, r, now))
      .map((raid) => ({
        key: raid.key,
        title: raid.name,
        line: raid.subarea ? undefined : raid.area,
        offers: listedOffers(catalog, raid, character),
        place: { area: raid.area, subarea: raid.subarea ?? null },
      }))
  }, [catalog, character])
  return <PlaceTiles catalog={catalog} tiles={tiles} name={character.name || t('events.you')} />
}

/** "All spawn chances": the spawn chances tool's list, in a dialog. */
export function SpawnsDueLink({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="linkish small" onClick={() => setOpen(true)}>
        {t('due.all')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('due.title')} wide>
        {open && <SpawnChances catalog={catalog} character={character} />}
      </Dialog>
    </>
  )
}
