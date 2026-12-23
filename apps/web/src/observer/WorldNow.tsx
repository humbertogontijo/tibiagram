/**
 * "Now on <world>": raids, mini world changes and events Observer reports for a character's world.
 * Each one is a tile saying how many of the things it offers this character is still missing;
 * selecting a tile opens everything it offers, the ones the character already has marked as such.
 * Shows only while something is going on (or always, given what to say when nothing is) and
 * Observer is linked; until then, a hint to link it.
 *
 * Every tile has two rows: what it is and what it brings, then its details. A raid's details are its
 * stage (area revealed, subarea revealed, started, likely over) and times: the alert (when the alarm
 * sounded, or else when Observer announced it) and when it starts or started; they wrap rather than
 * hide when the tile is narrow. Opened, a raid shows its stages with their times. A raid the alarm sounded for and
 * nobody looked at yet says "New" until opened.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { RaidEntry } from '@tibiagram/shared/siteData'
import { RAID_ON_MS, RAID_SUBAREA_LEAD_MS, worldActivity, type AllNotifications, type RaidStage, type SharedStamp, type WorldActivity } from '@tibiagram/tibia-observer'
import { METRIC_SINGULAR, type AnyEntry, type Catalog, type OutfitEntry } from '../data/catalog'
import { useCharacters, type Character } from '../data/characters'
import { useCatalogState } from '../data/CatalogProvider'
import { activityOffers, miniWorldChange, possibleRaids, possibleSubareas, raidBroadcasts, raidOf, type Offer, type RelatedEntry } from '../lib/observerLinks'
import { completeAddons } from '../lib/insights'
import { useOpenEntry } from '../components/OpenEntry'
import { EntryArt } from '../components/Slot'
import { Group, Tile, TileLine, Tiles } from '../components/ds'
import { IconBell, IconCheck, IconMapPin, IconUser } from '../components/icons'
import { SharedStampLabel } from '../components/NostrAuthor'
import { shortKey } from '../nostr/settings'
import { Dialog } from '../components/ui'
import { OfferCount } from '../components/OfferCount'
import { WhenGroup, type When } from '../components/WhenGroup'
import { ObserverHint } from './ObserverPromo'
import { MapLink, PlaceMapLink } from '../components/map/MapDialog'
import { useObserverLive } from './useObserver'
import { useNotifications } from '../data/notifications'
import { raidKey } from '../lib/raidAlarm'
import type { NotificationEntry } from '../lib/notificationLog'
import { locale, useT, type MessageKey } from '../i18n'
import { worldChances, type SpawnChance } from '../lib/spawnChances'
import { useRecentKills, useServerDay, useSpawnChances } from '../data/spawnChances'
import { pct } from '../components/MonsterSpawn'

const STAGE_LABEL: Record<RaidStage, MessageKey> = {
  area: 'world.stageArea',
  subarea: 'world.stageSubarea',
  started: 'world.stageStarted',
  over: 'world.stageOver',
}

const KINDS: [WorldActivity['kind'], MessageKey][] = [
  ['raid', 'world.raids'],
  ['miniWorldChange', 'world.mwc'],
  ['event', 'world.events'],
]
const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
/** To the second: Observer's raid times are, and so are the game's broadcasts. */
const timeSec = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** "in 23 min", "12 min ago", "3 hr ago" (`narrow`: "in 23m", "12m ago"). */
export function relTime(ms: number, now: number, style: 'short' | 'narrow' = 'short'): string {
  const min = Math.round((ms - now) / 60_000)
  const fmt = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto', style })
  return Math.abs(min) < 90 ? fmt.format(min, 'minute') : fmt.format(Math.round(min / 60), 'hour')
}

/** The clock, ticking every 30 s (for "in 23 min"). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

/**
 * `name`: the TibiaWiki raid a started raid is. A raid without one is a guess: its offers are what
 * any of the `possible` raids (TibiaWiki's, for its subarea or area) could bring.
 */
type Row = { item: WorldActivity; offers: Offer[]; missing: number; name?: string; guess?: boolean; possible?: RaidEntry[]; location?: string }

/** `item` as `character` sees it: what it offers them, and a raid's name (or that it is a guess). */
function rowOf(catalog: Catalog, character: Character, item: WorldActivity): Row {
  const offers = activityOffers(catalog, item, character)
  const row: Row = { item, offers, missing: offers.filter((o) => !o.owned).length }
  if (item.kind === 'miniWorldChange') {
    const location = miniWorldChange(catalog, item)?.location
    // The board's variant ("portal by the river near Drefia") says more than the change's area.
    return { ...row, location: item.key.startsWith('board:') && item.detail ? [item.detail, location].filter(Boolean).join(' · ') : location }
  }
  if (item.kind !== 'raid') return row
  const name = raidOf(catalog, item)?.name
  if (name) return { ...row, name }
  return { ...row, guess: true, possible: possibleRaids(catalog, item) }
}

export function WorldNow({
  catalog,
  character,
  kinds,
  empty,
  extra,
  note,
  preview,
}: {
  catalog: Catalog
  character: Character
  /** Only these kinds (all by default). */
  kinds?: WorldActivity['kind'][]
  /** Shown in the card when nothing is on; without it, nothing renders then. */
  empty?: ReactNode
  /** More of what's on, from elsewhere than Observer (the World Board); with it, the card shows unlinked too. */
  extra?: WorldActivity[]
  /** Below everything, inside the card. */
  note?: ReactNode
  /** Show this instead of Observer's answer (a preview of what another player shared): no "new" marks, no hints. */
  preview?: Partial<AllNotifications>
}) {
  const live = useObserverLive()
  const { linked, state } = preview ? { linked: true, state: null } : live
  const all = (preview as AllNotifications | undefined) ?? live.all
  const [shown, setShown] = useState<string | null>(null)
  const t = useT()
  const now = useNow()
  const { history, markRead } = useNotifications()
  const world = character.world.trim()
  const unread = new Set(preview ? [] : history.filter((e) => !e.read).map((e) => e.key))
  const sounded = new Map(preview ? [] : history.map((e) => [e.key, e.at]))
  const keyOf = (item: WorldActivity) => (item.kind === 'raid' && item.raidId ? raidKey(world, item.raidId) : null)
  const everything = useMemo<Row[]>(
    () =>
      [...worldActivity(all, world), ...(extra ?? [])]
        .filter((item) => !kinds || kinds.includes(item.kind))
        .map((item) => rowOf(catalog, character, item))
        // Chances first, then the rest as they came.
        .sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `kinds?.join()` stands for `kinds`, a new array each render
    [all, world, catalog, character, kinds?.join(), extra],
  )
  // Observer keeps the day's raids; the ones long started go below, as earlier today.
  const rows = everything.filter((r) => !r.item.ended)
  const earlier = everything.filter((r) => r.item.ended).sort((a, b) => (b.item.start ?? '').localeCompare(a.item.start ?? ''))
  if (!world) return null
  // Not linked, `all` is what other players' polls saw: shown when it has something. With nothing,
  // the hint to link, unless the page says what's missing itself (`empty`; it has its own hint).
  if (!linked && !extra && !everything.length && !empty) {
    return (
      <ObserverHint id="world-now">
        {t('world.hint', { world, name: character.name })}
      </ObserverHint>
    )
  }
  const unwatched = state?.watch.skipped.mwc.some((w) => w.toLowerCase() === world.toLowerCase())
  if (!rows.length && !earlier.length && !unwatched && !empty && !note) return null
  const groups = KINDS.filter(([kind]) => !kinds || kinds.includes(kind))
  const toggle = (row: Row) => {
    const key = keyOf(row.item)
    if (key && unread.has(key)) markRead([key])
    setShown((k) => (k === row.item.key ? null : row.item.key))
  }
  const section = (key: string, list: Row[], head: { when?: When; label?: string; prefix?: string }) => {
    const open = list.find((r) => r.item.key === shown)
    return (
      <WhenGroup key={key} {...head}>
        <Tiles panel={open && <PanelBody catalog={catalog} row={open} name={character.name} world={world} />}>
          {list.map((r) => (
            <ActivityTile
              key={r.item.key}
              row={r}
              now={now}
              open={r === open}
              fresh={unread.has(keyOf(r.item) ?? '')}
              sounded={sounded.get(keyOf(r.item) ?? '')}
              onToggle={() => toggle(r)}
            />
          ))}
        </Tiles>
      </WhenGroup>
    )
  }

  // With raids, what to say when none is on goes under On now.
  const hasRaids = groups.some(([kind]) => kind === 'raid')
  return (
    // Its heading is the Today section around it.
    <section className="stack gap-4">
      {!rows.length && empty && !hasRaids && <div>{empty}</div>}
      {groups.flatMap(([kind, label]) => {
        const group = rows.filter((r) => r.item.kind === kind)
        if (kind !== 'raid') {
          if (!group.length) return []
          return [section(kind, group, { label: groups.length > 1 ? t(label) : undefined })]
        }
        // Raids by when: coming up (soonest first), on now and earlier today (latest first).
        const byStart = (a: Row, b: Row) => (a.item.start ?? '').localeCompare(b.item.start ?? '')
        const parts: [When, Row[]][] = [
          ['next', group.filter((r) => r.item.startsAt).sort(byStart)],
          ['now', group.filter((r) => !r.item.startsAt).sort((a, b) => byStart(b, a))],
          ['earlier', earlier],
        ]
        const prefix = groups.length > 1 ? t(label) : undefined
        return parts.flatMap(([when, list]) => {
          if (list.length) return [section(`raid-${when}`, list, { when, prefix })]
          if (when !== 'now' || !empty) return []
          return [
            <WhenGroup key="raid-now" when="now" prefix={prefix}>
              {empty}
            </WhenGroup>,
          ]
        })
      })}
      {unwatched && <p className="muted small">{t('world.unwatched', { world })}</p>}
      {note}
    </section>
  )
}

const clock = (ms: number) => time(new Date(ms).toISOString())

/** A tile for what Observer doesn't report (world changes, the catalog's lists): `Tile`'s look. */
export type PlainTile = {
  key: string
  title: string
  /** Its second line (cut when long); with `pin`, a place. */
  line?: string
  pin?: boolean
  offers: Offer[]
  /** Above its offers when opened. */
  about?: ReactNode
}

/** Tiles like the ones Observer's activity shows, one opened at a time below them. */
export function TileGrid({ catalog, tiles, name }: { catalog: Catalog; tiles: PlainTile[]; name: string }) {
  const t = useT()
  const [shown, setShown] = useState<string | null>(null)
  const open = tiles.find((x) => x.key === shown)
  return (
    <Tiles
      panel={
        open && (
          <>
            {open.about}
            {open.offers.length ? (
              <OfferGrid catalog={catalog} offers={open.offers} name={name} />
            ) : (
              <p className="world-now-about muted">{t('world.nothingListedLong')}</p>
            )}
          </>
        )
      }
    >
      {tiles.map((x) => (
        <Tile
          as="button"
          type="button"
          key={x.key}
          title={x.title}
          muted={!x.offers.some((o) => !o.owned)}
          expanded={x === open}
          aside={<OfferCount offers={x.offers} />}
          onClick={() => setShown((k) => (k === x.key ? null : x.key))}
        >
          <TileLine lead={x.pin ? <IconMapPin /> : undefined} main={x.line} />
        </Tile>
      ))}
    </Tiles>
  )
}

/**
 * A tile, the same for raids, mini world changes and events: what it is and what it brings, then one
 * compact line (see `TileLine`) of what matters about it at a glance. Its description and the rest
 * are a click away, in its panel.
 */
function ActivityTile({
  row,
  now,
  open,
  fresh,
  sounded,
  onToggle,
}: {
  row: Row
  now: number
  open: boolean
  fresh: boolean
  /** When the raid alarm sounded for it (ms), if it did. */
  sounded?: number
  onToggle: () => void
}) {
  const t = useT()
  const { item, offers, missing, name, guess } = row
  const raid = item.kind === 'raid'
  const label = raid ? name || item.detail || item.title : item.title
  // A known raid's place goes on the second row (like a mini world change); before that the place is the title.
  const where = raid && name ? item.detail : ''
  return (
    <Tile
      as="button"
      type="button"
      title={
        <>
          {fresh && <span className="world-now-new">{t('notif.new')}</span>}
          <span title={label}>{label}</span>
        </>
      }
      muted={!missing}
      dashed={guess}
      tone={fresh ? 'accent' : undefined}
      expanded={open}
      aside={
        <>
          {item.sharedBy && <SharedMark stamp={item.sharedBy} />}
          <OfferCount offers={offers} guess={guess} />
        </>
      }
      onClick={onToggle}
    >
      {raid ? (
        <>
          {where && <TileLine lead={<IconMapPin />} main={where} />}
          <RaidLine item={item} now={now} sounded={sounded} />
        </>
      ) : (
        <OtherLine row={row} />
      )}
    </Tile>
  )
}

/** On a tile (a button, so no menu inside): that another player shared it, and who. */
function SharedMark({ stamp }: { stamp: SharedStamp }) {
  const t = useT()
  const who = stamp.name ?? (stamp.pubkey ? shortKey(stamp.pubkey) : t('stamp.aLink'))
  return (
    <span className="world-now-shared" title={t('stamp.tileTitle', { who })}>
      <IconUser /> {who}
    </span>
  )
}

/**
 * A mini world change: where it is (its description when the catalog doesn't say). When it ends is
 * on its group: they all change at server save (Observer's reports drop them then). An event: what
 * Observer says of it ("Starts today").
 */
function OtherLine({ row: { item, location } }: { row: Row }) {
  return (
    <TileLine
     
      lead={location ? <IconMapPin /> : undefined}
      main={(item.kind === 'miniWorldChange' && location) || item.detail || undefined}
    />
  )
}

const STEPS: RaidStage[] = ['area', 'subarea', 'started']

/**
 * A raid's line: its stage as three steps (area, subarea, started), when it starts or started (the
 * group says which) and how long until or since, and its alert: a bell with when the alarm sounded
 * (accent), or when Observer announced it (muted) when it didn't.
 */
function RaidLine({ item, now, sounded }: { item: WorldActivity; now: number; sounded?: number }) {
  const t = useT()
  const start = item.start ? Date.parse(item.start) : NaN
  const announced = item.announced ? Date.parse(item.announced) : NaN
  const alertAt = sounded ?? (Number.isFinite(announced) ? announced : null)
  const current = item.stage === 'over' ? STEPS.length : STEPS.indexOf(item.stage ?? 'area')
  const stageTitle = item.stage ? t(STAGE_LABEL[item.stage]) : undefined
  const alertTitle = [
    Number.isFinite(announced) ? `${t('world.announced', { time: clock(announced) })} (${relTime(announced, now)})` : '',
    sounded != null ? `${t('world.alerted', { time: clock(sounded) })} (${relTime(sounded, now)})` : t('world.noAlarm'),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <TileLine
      lead={
        item.stage && (
          <span className={`world-now-steps stage-${item.stage}`} role="img" aria-label={stageTitle} title={stageTitle}>
            {STEPS.map((s, i) => (
              <span key={s} className={i < current ? 'done' : i === current ? 'now' : undefined} />
            ))}
          </span>
        )
      }
      main={
        Number.isFinite(start) && (
          <span title={t(item.startsAt ? 'world.starts' : 'world.startedAt', { time: clock(start) })}>
            <b>{clock(start)}</b>
            {!item.ended && <span> · {relTime(start, now, 'narrow')}</span>}
          </span>
        )
      }
      end={
        alertAt != null && (
          <span className={sounded != null ? 'world-now-alert rang' : 'world-now-alert'}>
            <IconBell />
            {clock(alertAt)}
          </span>
        )
      }
      endTitle={alertTitle}
    />
  )
}

function PanelBody({
  catalog,
  row: { item, offers, name: raidName, guess, possible },
  name,
  world,
  hideTitle,
}: {
  catalog: Catalog
  row: Row
  name: string
  /** The character's world, for the possible raids' boss chances today. */
  world: string
  /** The host already shows the raid's name (e.g. `RaidDialog`'s title). */
  hideTitle?: boolean
}) {
  const t = useT()
  // A raid's place and times are in its timeline.
  const about = item.kind === 'raid' ? '' : item.detail
  return (
    <>
      {!hideTitle && raidName && <h4 className="world-now-panel-title">{raidName}</h4>}
      {about && <p className="world-now-about">{about}</p>}
      {item.sharedBy && (
        <p className="world-now-about small shared-line">
          <SharedStampLabel stamp={item.sharedBy} />
        </p>
      )}
      {guess && <RaidUnknown />}
      {item.kind === 'raid' && item.stage && <RaidTimeline catalog={catalog} item={item} known={!!raidName} possible={possible} />}
      {item.kind === 'raid' && item.detail && (
        <p className="world-now-about">
          <PlaceMapLink place={item.detail}>{t('map.raidOnMap')}</PlaceMapLink>
        </p>
      )}
      {item.kind === 'miniWorldChange' && /oriental|yasir/i.test(item.text) && (
        <p className="world-now-about">
          <MapLink to={{ n: 'Yasir' }} />
        </p>
      )}
      {guess && possible?.length ? (
        <PossibleRaids catalog={catalog} raids={possible} offers={offers} name={name} world={world} />
      ) : offers.length ? (
        <OfferGrid catalog={catalog} offers={offers} name={name} label={guess ? t('world.couldBring', { n: offers.length }) : undefined} />
      ) : (
        <p className="world-now-about muted">{t('world.nothingListedLong')}</p>
      )}
    </>
  )
}

/**
 * A raid from the notification history, as a dialog: its name on top, then what a raid tile opens
 * (`Panel`), as Observer reports it now. Once Observer stops reporting it, the history's details.
 */
export function RaidDialog({ raid, onClose }: { raid: NotificationEntry; onClose: () => void }) {
  const t = useT()
  const { catalog } = useCatalogState()
  const { all } = useObserverLive()
  const characters = useCharacters()
  const now = useNow()
  const sameWorld = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  // The character whose raid alarm wanted it, else one on its world.
  const character =
    characters.find((c) => raid.characters.includes(c.id)) ?? characters.find((c) => c.source.kind !== 'shared' && sameWorld(c.world, raid.world))
  const item = worldActivity(all, raid.world, now).find((i) => i.kind === 'raid' && !!i.raidId && raidKey(raid.world, i.raidId) === raid.key)
  const row = catalog && character && item ? rowOf(catalog, character, item) : undefined
  const where = [raid.area, raid.subarea].filter(Boolean).join(' · ')
  return (
    <Dialog open onClose={onClose} title={row?.name || raid.name || where || t('notif.raidOn', { world: raid.world })} subtitle={raid.world} wide>
      {!item ? (
        <p className="world-now-about muted">{t('notif.raidGone')}</p>
      ) : row && catalog && character ? (
        <div className="stack gap-2">
          <PanelBody catalog={catalog} row={row} name={character.name} world={character.world.trim()} hideTitle />
        </div>
      ) : null}
    </Dialog>
  )
}

type Moment = {
  key: string
  /** When: a time, "~" a time when it's a guess, or "then" for a broadcast Observer doesn't report. */
  at: string
  label?: string
  detail?: string
  quote?: string
  state: 'done' | 'now' | 'next'
}

/**
 * A raid, as it went or will go, one moment a line: its area revealed, its subarea, its start with
 * the first broadcast (the one Observer reports, at the start), the broadcasts after it (TibiaWiki's,
 * in order, with no time: the wiki's timing can be off by minutes), and when it's likely over.
 * Moments still to come are muted; a guessed time has a "~"; a past stage Observer never reported is left out. Until the subarea is revealed, it names
 * the ones the `possible` raids happen in.
 */
function RaidTimeline({ catalog, item, known, possible }: { catalog: Catalog; item: WorldActivity; known: boolean; possible?: RaidEntry[] }) {
  const t = useT()
  const start = item.start ? Date.parse(item.start) : NaN
  const hasStart = Number.isFinite(start)
  // Observer's times are to the second; so is everything worked out from them.
  const at = (ms: number, guess = false) => `${guess ? '~' : ''}${timeSec(ms)}`
  const order: RaidStage[] = ['area', 'subarea', 'started', 'over']
  const current = order.indexOf(item.stage!)
  const state = (stage: RaidStage): Moment['state'] => {
    const i = order.indexOf(stage)
    return i < current ? 'done' : i === current ? 'now' : 'next'
  }
  const raid = known ? raidOf(catalog, item) : null
  // The broadcasts after the first, when the wiki says they come (null: it doesn't).
  const later = (raid ? raidBroadcasts(raid).slice(1) : []).map((b) => ({ ...b, ms: hasStart && b.at != null ? start + b.at * 1000 : null }))
  // While it's on, the latest broadcast due is where it is now (the start until the second is due).
  const now = Date.now()
  const reached = item.stage === 'started' ? later.reduce((last, b, i) => (b.ms != null && b.ms <= now ? i : last), -1) : -1
  const laterState = (i: number): Moment['state'] =>
    item.stage !== 'started' ? state('started') : i < reached ? 'done' : i === reached ? 'now' : 'next'
  // A stage Observer never reported isn't listed once the raid has started: it may not have happened
  // (a raid in the first hour after server save is only reported at its start).
  const begun = item.stage === 'started' || item.stage === 'over'
  const areaShown = !!item.revealed?.area
  const subareaShown = !!item.revealed?.subarea || !begun
  const subAt = item.revealed?.subarea ? Date.parse(item.revealed.subarea) : hasStart ? start - RAID_SUBAREA_LEAD_MS : NaN
  const places = item.subarea ? [] : possibleSubareas(possible ?? [])
  const all: (Moment | false)[] = [
    areaShown && {
      key: 'area',
      at: at(Date.parse(item.revealed!.area!)),
      label: t('world.stageArea'),
      detail: item.area,
      state: state('area'),
    },
    subareaShown && {
      key: 'subarea',
      at: Number.isFinite(subAt) ? at(subAt, !item.revealed?.subarea) : '',
      label: t('world.stageSubarea'),
      detail: item.subarea || (places.length ? t('world.knownSubareas', { places: places.join(', ') }) : undefined),
      state: state('subarea'),
    },
    {
      key: 'started',
      at: hasStart ? at(start) : '',
      label: t('world.stageStarted'),
      // Where, when no line above says it.
      detail: [!areaShown && !subareaShown && item.area, !subareaShown && item.subarea].filter(Boolean).join(' · ') || undefined,
      quote: item.message,
      state: reached >= 0 ? 'done' : state('started'),
    },
    // The wiki's times can be off by minutes: "~".
    ...later.map((b, i): Moment => ({ key: `then-${i}`, at: b.ms != null ? at(b.ms, true) : t('world.broadcastLater'), quote: b.text, state: laterState(i) })),
    ...(hasStart
      ? [{ key: 'over', at: at(start + RAID_ON_MS, true), label: t('world.stageOver'), state: state('over') } satisfies Moment]
      : []),
  ]
  const moments = all.filter((m) => m !== false)
  return (
    <div className="world-now-timeline-wrap">
      <ol className="world-now-timeline" aria-label={t('world.stages')}>
        {moments.map((m) => (
          <li key={m.key} className={m.state}>
            <span className="world-now-timeline-at">{m.at}</span>
            <span className="world-now-timeline-dot" aria-hidden />
            <span className="world-now-timeline-what">
              {m.label && (
                <span>
                  <b>{m.label}</b>
                  {m.detail && <span className="muted"> · {m.detail}</span>}
                </span>
              )}
              {m.quote && <span className="world-now-quote">“{m.quote}”</span>}
            </span>
          </li>
        ))}
      </ol>
      {later.length > 0 && <p className="world-now-broadcasts-note muted">{t('world.broadcastsNote')}</p>}
    </div>
  )
}

/** A raid not known yet: says so (its timeline says when the subarea and the start come). */
function RaidUnknown() {
  const t = useT()
  return (
    <Tile dashed title={t('world.raidUnknown')} />
  )
}

/**
 * Each raid a raid not yet known could be, one line each (the ones with most missing first);
 * selecting one opens what it would bring.
 */
function PossibleRaids({ catalog, raids, offers, name, world }: { catalog: Catalog; raids: RaidEntry[]; offers: Offer[]; name: string; world: string }) {
  const t = useT()
  const [open, setOpen] = useState<string | null>(null)
  const chances = useBossChances(world)
  const groups = raids
    .map((r) => {
      const keys = new Set([...(r.bosstiary ?? []).map((k) => `bosstiary:${k}`), ...(r.bestiary ?? []).map((k) => `bestiary:${k}`)])
      const own = offers.filter((o) => keys.has(`${o.metric}:${o.key}`))
      // The likeliest of its bosses the kill statistics track: a boss raid happens about when its boss is killed.
      const boss = (r.bosstiary ?? [])
        .map((k) => chances?.get(k))
        .filter((c): c is SpawnChance => !!c)
        .sort((a, b) => b.chance - a.chance)[0]
      // Its boss came too recently to be back: this raid is all but ruled out today.
      const unlikely = !!boss && boss.phase === 'early' && boss.chance < 0.01
      return { raid: r, offers: own, missing: own.filter((o) => !o.owned).length, boss, unlikely }
    })
    .filter((g) => g.offers.length)
    .sort((a, b) => +a.unlikely - +b.unlikely || b.missing - a.missing || (b.boss?.chance ?? 0) - (a.boss?.chance ?? 0))
  const shown = groups.find((g) => g.raid.key === open)
  return (
    <Group label={t('world.possibleRaids', { n: groups.length })}>
      <Tiles panel={shown && <OfferGrid catalog={catalog} offers={shown.offers} name={name} />}>
        {groups.map((g) => (
          <Tile
            key={g.raid.key}
            as="button"
            type="button"
            title={g.raid.name}
            sub={g.raid.subarea || g.raid.area}
            muted={!g.missing || g.unlikely}
            expanded={g === shown}
            aside={<OfferCount offers={g.offers} />}
            onClick={() => setOpen((k) => (k === g.raid.key ? null : g.raid.key))}
          >
            {g.boss && <SpawnChanceLine chance={g.boss} />}
          </Tile>
        ))}
      </Tiles>
    </Group>
  )
}

/**
 * A possible raid's boss today: the chance it is killed (in effect, that the raid comes), and where
 * that stands in its respawn as a badge: too soon, due (in its usual window), overdue (past it: as
 * likely as it gets, though the last kill may have gone unrecorded) or no recent kill.
 */
const PHASE_TONE: Record<SpawnChance['phase'], string> = { early: 'badge-muted', window: 'badge-ok', first: 'badge-muted', unknown: 'badge-muted' }

function SpawnChanceLine({ chance }: { chance: SpawnChance }) {
  const t = useT()
  return (
    <TileLine
      main={
        <>
          {t('world.raidSpawnChance')} <b>{pct(chance.chance)}</b>
        </>
      }
      end={<span className={`badge ${PHASE_TONE[chance.phase]}`}>{t(`world.spawnPhase.${chance.phase}`)}</span>}
      endTitle={t(`spawnCh.phase.${chance.phase}`)}
    />
  )
}

/**
 * Today's chance each world-spawning boss is killed on `world` (`spawn-chances.json` and the kill
 * statistics since), by bosstiary key; null until loaded or without a world.
 */
function useBossChances(world: string): Map<string, SpawnChance> | null {
  const { file } = useSpawnChances()
  const today = useServerDay()
  const recent = useRecentKills(world, file)
  return useMemo(
    () =>
      file && world
        ? new Map(worldChances(file, world, today, recent, (race) => file.races[race]).chances.map((c) => [c.key, c]))
        : null,
    [file, world, today, recent],
  )
}

/** What something offers as thumbnails: the missing ones first, the ones `name` has marked done. */
export function OfferGrid({ catalog, offers, name, label }: { catalog: Catalog; offers: Offer[]; name: string; label?: string }) {
  const t = useT()
  const openEntry = useOpenEntry()
  const missing = offers.filter((o) => !o.owned).length
  return (
    <>
      <div className="world-now-panel-label">
        {label ?? t('world.offers', { n: offers.length })}
        <span className="world-now-legend">
          <span className="missing">{t('world.missingN', { n: missing, name })}</span>
          <span className="owned">{t('world.ownedN', { n: offers.length - missing })}</span>
        </span>
      </div>
      <ul className="world-now-gains">
        {offers.map((r) => (
          <li key={`${r.metric}:${r.key}`} className={r.owned ? 'owned' : 'missing'}>
            <button type="button" onClick={() => openEntry?.({ metric: r.metric, key: r.key })} title={r.owned ? t('cat.youHave') : undefined}>
              <span className="world-now-thumb">
                <Thumb catalog={catalog} entry={r} />
                {r.owned && (
                  <span className="world-now-owned" aria-label={t('cat.youHave')}>
                    <IconCheck />
                  </span>
                )}
              </span>
              <span className="world-now-gain-text">
                <span className="world-now-gain-name">{r.name}</span>
                <span className="world-now-gain-metric">
                  {METRIC_SINGULAR[r.metric]}
                  {r.partial === 'addons' && <span className="world-now-partial"> · {t('world.addonsMissing')}</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Thumb({ catalog, entry: { metric, key, name } }: { catalog: Catalog; entry: RelatedEntry }) {
  const entry = (catalog[metric] as AnyEntry[]).find((e) => e.key === key)
  const addons = entry && metric === 'outfit' ? completeAddons(entry as OutfitEntry) : undefined
  return <EntryArt metric={metric} entry={entry ?? { key, name }} addons={addons} />
}
