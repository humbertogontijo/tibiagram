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
import { useWorldChances } from '../data/spawnChances'
import { dueToday, worldBossesOf } from '../lib/spawnChances'
import { pct } from './MonsterSpawn'
import { serverWeekday } from '../data/mapNpcs'
import { briefMessage } from '../lib/briefMessage'
import { guideState, guideStateLine } from '../lib/guideStates'
import { miniWorldChange, raidLabel } from '../lib/observerLinks'
import { dreamScarBoss, dromeRotation } from '../lib/rotations'
import { useObserverLive } from '../observer/useObserver'
import { eventRange, useEventCalendar } from './EventCalendar'
import { useYasirToday } from './NpcDetails'
import { useGuideToday } from './WorldReport'
import { IconCheck, IconCopy } from './icons'
import { Dialog } from './ui'
import { fmtDate, useT } from '../i18n'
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
  const { cal } = useEventCalendar(catalog)
  const guide = useGuideToday(world)
  const live = useObserverLive()
  const spawns = useWorldChances(world)
  return useMemo(() => {
    const top = spawns ? dueToday(worldBossesOf(spawns.chances, spawns.worldBosses)) : null
    const spawn = (c: { key: string; chance: number }) => ({ name: spawns?.names[c.key] ?? c.key, chance: pct(c.chance) })
    const now = Date.now()
    const when = (row: EventRow) => {
      if (row.observer) return row.run ? eventRange(row.run) : row.observer.eventSubtitle
      const run = row.run ?? row.next
      return run ? eventRange(run) : ''
    }
    const activity = worldActivity(live.all, world).filter((a) => !a.ended)
    const changes = new Map(catalog.wc.map((w) => [w.name, w]))
    return briefMessage({
      date: fmtDate(new Date(now).toISOString(), { weekday: 'long', month: 'long', day: 'numeric' }),
      world,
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
      due: top?.due.map(spawn) ?? [],
    })
  }, [t, catalog, world, boosted, areas, yasir, scarOffset, cal, guide, live.all, spawns])
}
