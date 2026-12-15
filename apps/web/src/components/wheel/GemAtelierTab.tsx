/**
 * The Gem Atelier tab, laid out like the client's: the eight vessels across the top (two lesser,
 * two regular, four greater, opened in order by the Gem Vessel slices), each with its bezel and
 * its gem's mods at their Fragment Workshop grades; below, the gem being changed (place it in the
 * selected vessel, pick its mods where the client re-rolls them, dismantle it), the plan's gems
 * (search, quality filter, pages of twelve), and the revelation of new gems with the client's
 * costs. A planned gem's mods are chosen, not rolled.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BASIC_MOD_COUNT,
  gemMods,
  grade,
  hasBasicMod,
  reshapeCost,
  revealCost,
  socketGem,
  SUPREME_MOD_COUNT,
  supremeModForVocation,
  unlockedVesselCount,
  VESSEL_COUNT,
  VESSEL_QUALITIES,
  type Gem,
  type Grades,
  type Vocation,
} from '../../lib/wheel/model'
import { basicModLines, basicModName, gemQualityName, supremeModLines, supremeModName, tr } from '../../lib/wheel/text'
import { useT } from '../../i18n'
import { goldShort } from '../../lib/market'
import { gemIndex, StripIcon, wheelImage } from './StripIcon'
import { MAX_LOOSE_GEMS, type Plan } from './usePlan'
import { ClientHelp, ClientPanel } from '../ClientPanel'

const BASIC_MODS = Array.from({ length: BASIC_MOD_COUNT }, (_, m) => m).filter(hasBasicMod)
const PAGE = 12
type Kind = 'basic' | 'supreme'
/** A gem of the plan: in a vessel, or one of the loose gems. */
type Ref = { vessel: number } | { loose: number }
type Entry = { gem: Gem; ref: Ref }

const sameRef = (a: Ref | null, b: Ref | null) =>
  !!a && !!b && ('vessel' in a ? 'vessel' in b && a.vessel === b.vessel : 'loose' in b && a.loose === b.loose)

function modLines(kind: Kind, mod: number, voc: Vocation, grades: Grades): string[] {
  return kind === 'basic' ? basicModLines(mod, voc, grade(grades.basic, mod)) : supremeModLines(mod, grade(grades.supreme, mod))
}

function modName(kind: Kind, mod: number): string {
  return kind === 'basic' ? basicModName(mod) : supremeModName(mod, true)
}

/** A mod in its grade frame, as the client draws it; an empty frame without one. */
function ModSlot({ kind, mod, grades, voc, className }: { kind?: Kind; mod?: number; grades: Grades; voc: Vocation; className?: string }) {
  const has = kind != null && mod != null
  const g = has ? grade(kind === 'basic' ? grades.basic : grades.supreme, mod) : 8
  return (
    <span className={`wheel-modslot${className ? ` ${className}` : ''}`} title={has ? modLines(kind, mod, voc, grades).join('\n') : undefined}>
      <StripIcon strip="modgrades" index={g} />
      {has && <StripIcon strip={kind === 'basic' ? 'basicmods' : 'suprememods'} index={mod} className={kind === 'supreme' ? 'wheel-modslot-supreme' : undefined} />}
    </span>
  )
}

export function GemAtelierTab({ plan, setPlan, query }: { plan: Plan; setPlan: (p: Plan) => void; query: string }) {
  const t = useT()
  const { wheel, grades } = plan
  const voc = wheel.vocation
  const open = unlockedVesselCount(wheel.points, voc)
  const supremes = useMemo(() => Array.from({ length: SUPREME_MOD_COUNT }, (_, m) => m).filter((m) => supremeModForVocation(m, voc)), [voc])

  const [vessel, setVessel] = useState(-1)
  const [selected, setSelected] = useState<Ref | null>(null)
  const [quality, setQuality] = useState(-1)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)

  // The gem grid: the socketed gems, then the loose ones.
  const entries: Entry[] = useMemo(
    () => [
      ...wheel.vessels.flatMap((gem, v) => (gem ? [{ gem, ref: { vessel: v } }] : [])),
      ...plan.gems.map((gem, i) => ({ gem, ref: { loose: i } })),
    ],
    [wheel.vessels, plan.gems],
  )
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entries.filter(
      ({ gem }) => (quality < 0 || gem.quality === quality) && (!q || gemMods(gem).some(([kind, mod]) => modName(kind, mod).toLowerCase().includes(q))),
    )
  }, [entries, quality, search])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const current = Math.min(page, pages - 1)
  const shown = filtered.slice(current * PAGE, current * PAGE + PAGE)

  const selectedGem = selected ? (('vessel' in selected ? wheel.vessels[selected.vessel] : plan.gems[selected.loose]) ?? null) : null
  const vesselGem = vessel >= 0 ? (wheel.vessels[vessel] ?? null) : null

  const pickVessel = (v: number) => {
    if (v === vessel) {
      setVessel(-1)
      setSelected(null)
      setQuality(-1)
      return
    }
    setVessel(v)
    setQuality(VESSEL_QUALITIES[v]!)
    setSelected(wheel.vessels[v] ? { vessel: v } : null)
    setPage(0)
  }
  const pickGem = (ref: Ref) => {
    if (sameRef(ref, selected)) {
      setSelected(null)
      setVessel(-1)
      return
    }
    setSelected(ref)
    if ('vessel' in ref) setVessel(ref.vessel)
  }

  // The client's one button: place the gem in the selected vessel, swap it with the vessel's gem,
  // or take a gem out.
  const mode: 'socket' | 'replace' | 'unsocket' = vesselGem
    ? selected && 'loose' in selected
      ? 'replace'
      : 'unsocket'
    : selected && 'vessel' in selected && (vessel < 0 || selected.vessel === vessel)
      ? 'unsocket'
      : 'socket'
  const fits = !!selectedGem && vessel >= 0 && selectedGem.quality === VESSEL_QUALITIES[vessel]
  const socketEnabled = mode === 'unsocket' || (fits && !!selected && 'loose' in selected && (mode === 'replace' || plan.gems.length <= MAX_LOOSE_GEMS))

  const socketAction = () => {
    if (mode === 'unsocket') {
      const v = vesselGem ? vessel : (selected as { vessel: number }).vessel
      const gem = wheel.vessels[v]!
      setPlan({ ...plan, wheel: socketGem(wheel, v, null), gems: [...plan.gems, gem] })
      setSelected({ loose: plan.gems.length })
      setVessel(-1)
      return
    }
    if (!selected || !('loose' in selected) || !fits) return
    const gem = plan.gems[selected.loose]!
    const gems = plan.gems.filter((_, i) => i !== selected.loose)
    if (mode === 'replace') gems.push(vesselGem!)
    setPlan({ ...plan, wheel: socketGem(wheel, vessel, gem), gems })
    setSelected({ vessel })
  }

  const setMod = (position: number, mod: number) => {
    if (!selected || !selectedGem) return
    const gem: Gem = position === 0 ? { ...selectedGem, basic1: mod } : position === 1 ? { ...selectedGem, basic2: mod } : { ...selectedGem, supreme: mod }
    if ('vessel' in selected) setPlan({ ...plan, wheel: socketGem(wheel, selected.vessel, gem) })
    else setPlan({ ...plan, gems: plan.gems.map((g, i) => (i === selected.loose ? gem : g)) })
  }

  const dismantle = () => {
    if (!selected || !('loose' in selected)) return
    setPlan({ ...plan, gems: plan.gems.filter((_, i) => i !== selected.loose) })
    setSelected(null)
  }

  const reveal = (q: 0 | 1 | 2) => {
    const gem: Gem = { quality: q, domain: 0, basic1: BASIC_MODS[0]!, basic2: BASIC_MODS[1]!, supreme: supremes[0] ?? 0 }
    setPlan({ ...plan, gems: [...plan.gems, gem] })
    setSelected({ loose: plan.gems.length })
    // Show the new gem: drop a filter that hides it and go to the last page.
    if (vessel >= 0 && VESSEL_QUALITIES[vessel] !== q) setVessel(-1)
    const nextQuality = quality < 0 || quality === q ? quality : -1
    setQuality(nextQuality)
    setSearch('')
    const count = entries.filter((e) => nextQuality < 0 || e.gem.quality === nextQuality).length + 1
    setPage(Math.floor((count - 1) / PAGE))
  }

  const planned = [0, 1, 2].map((q) => entries.filter((e) => e.gem.quality === q).length)
  const totalReveal = planned.reduce((sum, n, q) => sum + n * revealCost(q), 0)

  return (
    <div className="wheel-atelier">
      <ClientPanel title={tr('skill_wheel_atelier_vessel_selection')}>
        <ul className="wheel-vessels">
          {Array.from({ length: VESSEL_COUNT }, (_, v) => {
            const gem = wheel.vessels[v]
            const q = VESSEL_QUALITIES[v]!
            const slots = q + 1
            return (
              <li key={v} className={`wheel-vessels-item wheel-slots-${slots}`}>
                <button
                  type="button"
                  className="wheel-vessel"
                  aria-pressed={v === vessel}
                  data-closed={v >= open || undefined}
                  title={`${tr('skill_wheel_vessel')} ${v + 1} · ${gemQualityName(q)}${v >= open ? ` · ${t('wheel.vesselClosed')}` : ''}`}
                  onClick={() => pickVessel(v)}
                >
                  <span className="wheel-socket">
                    <img src={wheelImage('backdrop_skillwheel_socket_active')} alt="" className="wheel-pixel" />
                    <StripIcon strip="sockets" index={gem ? voc * 3 + slots - 1 : slots + 14} />
                    {gem && <StripIcon strip="gems" index={gemIndex(gem.quality, voc, 0)} className="wheel-socket-gem" />}
                  </span>
                  <span className="wheel-vessel-mods">
                    {Array.from({ length: slots }, (_, i) => {
                      const m = gem ? gemMods(gem)[i] : undefined
                      return <ModSlot key={i} kind={m?.[0]} mod={m?.[1]} grades={grades} voc={voc} className="wheel-modslot-sm" />
                    })}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <p className="muted small">{t('wheel.vesselsOpen', { n: open, total: VESSEL_COUNT })}</p>
      </ClientPanel>

      <div className="wheel-atelier-row">
        <ClientPanel
          title={tr('skill_wheel_atelier_gem_modification')}
          className="wheel-atelier-side"
          actions={
            <ClientHelp text={tr('skill_wheel_atelier_reshape_tooltip')} />
          }
        >
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!socketEnabled}
            onClick={socketAction}
            title={!socketEnabled && selectedGem && vessel >= 0 && !fits ? t('wheel.gemWrongQuality') : undefined}
          >
            {tr(`skill_wheel_atelier_${mode}`)}
          </button>
          {vessel >= open && <p className="small wheel-warn">{t('wheel.vesselClosedHint')}</p>}
          {!selectedGem && <p className="muted small">{tr('skill_wheel_atelier_gemdetails_caption')}</p>}
          {selectedGem &&
            gemMods(selectedGem).map(([kind, mod], position) => {
              const cost = reshapeCost(position)
              const other = position === 0 ? selectedGem.basic2 : selectedGem.basic1
              const choices = kind === 'supreme' ? supremes : selectedGem.quality === 0 ? BASIC_MODS : BASIC_MODS.filter((b) => b === mod || b !== other)
              return (
                <div key={position} className="wheel-reshape">
                  <div className="small wheel-reshape-effect">{modLines(kind, mod, voc, grades).join(' · ')}</div>
                  <div className="wheel-reshape-row">
                    <Link to={`/tools/fragment-workshop?${query}`} title={tr('skill_wheel_dialog_fragment_workshop_tab_caption')}>
                      <ModSlot kind={kind} mod={mod} grades={grades} voc={voc} />
                    </Link>
                    <div className="wheel-reshape-pick">
                      <select className="input input-sm" value={mod} aria-label={tr('skill_wheel_atelier_reshape')} onChange={(e) => setMod(position, Number(e.target.value))}>
                        {choices.map((c) => (
                          <option key={c} value={c}>
                            {modName(kind, c)}
                          </option>
                        ))}
                      </select>
                      <span className="muted small wheel-reshape-cost" title={tr('skill_wheel_atelier_reshape')}>
                        {goldShort(cost.gold)} · {cost.fragments}
                        <img
                          src={wheelImage(kind === 'basic' ? 'icon-fragments-lesser' : 'icon-fragments-greater')}
                          alt={t(kind === 'basic' ? 'wheel.lesserFragments' : 'wheel.greaterFragments')}
                          className="wheel-pixel"
                        />
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          <button
            type="button"
            className="btn btn-sm"
            disabled={!selected || !('loose' in selected)}
            onClick={dismantle}
            title={selected && 'vessel' in selected ? tr('skill_wheel_atelier_dismantle_still_socketed') : undefined}
          >
            {tr('skill_wheel_atelier_dismantle')}
          </button>
        </ClientPanel>

        <div className="wheel-inventory">
          <div className="wheel-inventory-bar">
            <input
              type="search"
              className="input input-sm"
              value={search}
              placeholder={t('wheel.searchMods')}
              aria-label={t('wheel.searchMods')}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
            <select
              className="input input-sm"
              value={quality}
              aria-label={tr('skill_wheel_atelier_gem_quality_filter_all')}
              onChange={(e) => {
                setQuality(Number(e.target.value))
                setVessel(-1)
                setPage(0)
              }}
            >
              <option value={-1}>{tr('skill_wheel_atelier_gem_quality_filter_all')}</option>
              {[0, 1, 2].map((q) => (
                <option key={q} value={q}>
                  {gemQualityName(q)}
                </option>
              ))}
            </select>
            <span className="wheel-pager">
              <button type="button" className="btn btn-sm" disabled={current <= 0} onClick={() => setPage(current - 1)} aria-label={t('wheel.prevPage')}>
                ‹
              </button>
              <span className="small">{tr('skill_wheel_atelier_page_count_total', current + 1, pages, filtered.length)}</span>
              <button type="button" className="btn btn-sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label={t('wheel.nextPage')}>
                ›
              </button>
            </span>
          </div>
          {shown.length ? (
            <ul className="wheel-gems">
              {shown.map(({ gem, ref }) => (
                <li key={'vessel' in ref ? `v${ref.vessel}` : `l${ref.loose}`}>
                  <button type="button" className="wheel-gem" aria-pressed={sameRef(ref, selected)} onClick={() => pickGem(ref)}>
                    {'vessel' in ref && (
                      <img src={wheelImage('icon-gem-socketed')} alt={tr('skill_wheel_fragment_workshop_socketed_tooltip')} className="wheel-pixel wheel-gem-socketed" />
                    )}
                    <StripIcon strip="gems" index={gemIndex(gem.quality, voc, 0)} title={gemQualityName(gem.quality)} />
                    <span className="wheel-gem-mods">
                      {gemMods(gem).map(([kind, mod], i) => (
                        <ModSlot key={i} kind={kind} mod={mod} grades={grades} voc={voc} className="wheel-modslot-sm" />
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small wheel-gems-empty">{tr('skill_wheel_atelier_no_gem_selection')}</p>
          )}
        </div>

        <ClientPanel
          title={tr('skill_wheel_atelier_relevation_caption')}
          className="wheel-atelier-side"
          actions={
            <ClientHelp text={tr('skill_wheel_atelier_reveal_tooltip')} />
          }
        >
          {([0, 1, 2] as const).map((q) => (
            <div key={q} className="wheel-reveal">
              <StripIcon strip="gems" index={gemIndex(q, voc, 0)} title={gemQualityName(q)} />
              <span className="small">{tr('skill_wheel_atelier_reveal_name_count', gemQualityName(q), planned[q]!)}</span>
              <span className="wheel-reveal-row">
                <button type="button" className="btn btn-sm" disabled={plan.gems.length >= MAX_LOOSE_GEMS} onClick={() => reveal(q)}>
                  {tr('skill_wheel_atelier_reveal')}
                </button>
                <span className="small wheel-sum-value">{goldShort(revealCost(q))}</span>
              </span>
            </div>
          ))}
          <p className="muted small">{t('wheel.revealTotal', { gold: goldShort(totalReveal) })}</p>
        </ClientPanel>
      </div>
    </div>
  )
}
