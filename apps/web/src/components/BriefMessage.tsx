/**
 * Today's "Message" button: the page as one chat message (`lib/briefMessage`), to look over, edit
 * and copy into a guild's or world's chat. It reads the same sources as the page's sections, so it
 * says no more than the page does.
 */
import { useMemo, useState } from 'react'
import { worldActivity } from '@tibiagram/tibia-observer'
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { useAreas } from '../data/areas'
import { useBoosted } from '../data/boosted'
import { useDreamScarOffset } from '../data/dreamScar'
import { useServerDay, useWorldChances } from '../data/spawnChances'
import { raidOfBoss, todaySpawns } from '../lib/spawnChances'
import { worldBootStatus } from '../lib/monsterChecks'
import { useMonsterChecker } from '../data/monsterChecker'
import { pct } from './MonsterSpawn'
import { serverWeekday } from '../data/mapNpcs'
import { briefMessage } from '../lib/briefMessage'
import { guideState, guideStateLine } from '../lib/guideStates'
import { miniWorldChange, raidLabel, seenRaids } from '../lib/observerLinks'
import { dreamScarBoss, dromeRotation } from '../lib/rotations'
import { useObserverLive } from '../observer/useObserver'
import { eventRange, useEventCalendar } from './EventCalendar'
import { useYasirToday } from './NpcDetails'
import { useGuideToday } from './WorldReport'
import { IconCheck, IconCopy } from './icons'
import { Dialog } from './ui'
import { fmtDate, locale, useT } from '../i18n'
import type { EventRow } from '../lib/eventCalendar'

export function BriefMessageButton({ catalog, character, className = 'btn btn-sm btn-ghost' }: { catalog: Catalog; character: Character; className?: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} title={t('bm.buttonTitle')}>
        <IconCopy /> {t('bm.button')}
      </button>
      {open && <BriefMessageDialog catalog={catalog} character={character} onClose={() => setOpen(false)} />}
    </>
  )
}

function BriefMessageDialog({ catalog, character, onClose }: { catalog: Catalog; character: Character; onClose: () => void }) {
  const t = useT()
  const built = useBriefMessage(catalog, character)
  // Until the player edits it, the text follows what loads (the boosted pair comes from TibiaData).
  const [edited, setEdited] = useState<string | null>(null)
  const text = edited ?? built
  const [copied, setCopied] = useState(false)
  const copy = () =>
    void navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => window.prompt('', text),
    )
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('bm.title', { world: character.world.trim() })}
      subtitle={t('bm.sub')}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setEdited(null)} disabled={edited == null}>
            {t('bm.reset')}
          </button>
          <button type="button" className="btn btn-primary" onClick={copy}>
            {copied ? <IconCheck /> : <IconCopy />} {copied ? t('wr.copied') : t('sd.copy')}
          </button>
        </>
      }
    >
      <textarea
        className="textarea brief-message"
        rows={22}
        value={text}
        onChange={(e) => {
          setEdited(e.target.value)
          setCopied(false)
        }}
        aria-label={t('bm.button')}
      />
    </Dialog>
  )
}

function useBriefMessage(catalog: Catalog, character: Character): string {
  const t = useT()
  const world = character.world.trim()
  const boosted = useBoosted()
  const areas = useAreas()
  const yasir = useYasirToday(world)
  const [scarOffset] = useDreamScarOffset(world)
  const { cal } = useEventCalendar(catalog, world)
  const guide = useGuideToday(world)
  const live = useObserverLive()
  const spawns = useWorldChances(world)
  const today = useServerDay()
  const { saveData } = useMonsterChecker()
  return useMemo(() => {
    const now = Date.now()
    const activity = worldActivity(live.all, world).filter((a) => !a.ended)
    const seen = seenRaids(catalog, worldActivity(live.all, world, now), now)
    const top = spawns ? todaySpawns(catalog.raid ?? [], spawns.chances, spawns.worldBosses, seen, today) : null
    const raidList = top?.raids.slice(0, 6) ?? []
    const chanceOf = (key: string, chance: number) => {
      const s = top?.spawned.get(key)
      if (!s) return pct(chance)
      if (s.at)
        return t(s.state === 'spawned' ? 'due.spawnedAt' : 'due.comingAt', {
          time: new Date(s.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }),
        })
      return t(s.state === 'spawned' ? 'due.spawnedToday' : 'due.coming')
    }
    const spawn = (c: { key: string; chance: number }) => ({ name: spawns?.names[c.key] ?? c.key, chance: chanceOf(c.key, c.chance) })
    const boot = worldBootStatus(saveData, world, now)
    const when = (row: EventRow) => {
      if (row.observer) return row.run ? eventRange(row.run) : row.observer.eventSubtitle
      const run = row.run ?? row.next
      return run ? eventRange(run) : ''
    }
    const changes = new Map(catalog.wc.map((w) => [w.name, w]))
    return briefMessage({
      date: fmtDate(new Date(now).toISOString(), { weekday: 'long', month: 'long', day: 'numeric' }),
      world,
      boot: boot
        ? {
            offline: boot.state === 'offline',
            time: boot.state === 'booted' ? new Date(boot.toMs).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '',
          }
        : null,
      boosted,
      rashid: areas?.travelers.find((x) => x.name === 'Rashid')?.spots.find((s) => s.day === serverWeekday(now))?.town ?? null,
      yasir: yasir && yasir.map((s) => s.town),
      dreamScar: world ? dreamScarBoss(world, now, scarOffset).boss : null,
      dromeEnds: fmtDate(dromeRotation(now).endMs, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      eventsNow: cal.now.map((r) => ({ name: r.name, when: when(r) })),
      eventsNext: cal.next.map((r) => ({ name: r.name, when: when(r) })),
      worldChanges: Object.values(guide)
        .filter((g) => changes.has(g.change))
        .sort((a, b) => a.change.localeCompare(b.change))
        .map((g) => {
          const st = guideState(g.change, g.says[0] ?? '')
          return { name: g.change, says: g.says[0] ?? '', state: st && guideStateLine(st, t), count: g.count }
        }),
      miniWorldChanges: activity.filter((a) => a.kind === 'miniWorldChange').map((a) => ({ title: a.title, detail: a.detail, name: miniWorldChange(catalog, a)?.name ?? null })),
      raids: activity.filter((a) => a.kind === 'raid').map((a) => raidLabel(catalog, a)),
      due: top?.due.map((c) => {
        const raid = raidOfBoss(catalog.raid ?? [], c.key)
        const s = spawn(c)
        return raid && raid.name !== s.name ? { ...s, name: `${s.name} (${raid.name})` } : s
      }) ?? [],
      raidChances: raidList.map((r) => ({ name: r.raid.name, chance: chanceOf(r.boss, r.chance) })),
    })
  }, [t, catalog, world, boosted, areas, yasir, scarOffset, cal, guide, live.all, spawns, saveData, today])
}
