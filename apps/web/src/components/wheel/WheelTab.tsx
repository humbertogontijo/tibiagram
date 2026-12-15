/**
 * The wheel tab, laid out like the client's page: on the left the selection (the slice's perks and
 * points with the client's −Max/−1/+1/+Max, or a revelation perk's stages) and the information on
 * what's under the pointer; the wheel in the middle; on the right the summary, split by source in
 * four cards (dedication, conviction, vessels, revelation) or, with the summary button, one list of
 * everything added up.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import {
  activeMods,
  DOMAIN_COUNT,
  domainOfSlot,
  isAugmentedPerk,
  isUnlocked,
  canDecrease,
  largePerk,
  maxPoints,
  MASTERY_INCREASE_PERK,
  mediumPerk,
  mediumPerkCount,
  revelationPoints,
  revelationStage,
  revelationThreshold,
  SLOT_COUNT,
  smallPerk,
  smallPerkTotals,
  smallPerkValue,
  stageDamageHealing,
  stepSlice,
  unlockedVesselCount,
} from '../../lib/wheel/model'
import {
  augmentationDescription,
  augmentationValue,
  basicStatName,
  basicStatValue,
  largePerkDetails,
  largePerkName,
  largePerkShortInfo,
  mediumPerkDescription,
  mediumPerkEffect,
  mediumPerkName,
  mediumPerkTotal,
  richText,
  roman,
  smallPerkName,
  stageName,
  supremeModName,
  tr,
} from '../../lib/wheel/text'
import { SPELLS } from '../../lib/wheel/tables'
import { fmt } from '../../i18n'
import { StripIcon, wheelImage } from './StripIcon'
import { WheelGraphic, type Selection } from './WheelGraphic'
import type { Plan } from './usePlan'
import { ClientHelp, ClientPanel } from '../ClientPanel'

const Rich = ({ html, className }: { html: string; className?: string }) => <div className={className} dangerouslySetInnerHTML={{ __html: richText(html) }} />

const SUMMARY_KEY = 'tibiagram.wheel.fullSummary'

function useFullSummary(): [boolean, () => void] {
  const [full, setFull] = useState(() => {
    try {
      return localStorage.getItem(SUMMARY_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggle = useCallback(() => {
    setFull((f) => {
      try {
        localStorage.setItem(SUMMARY_KEY, f ? '0' : '1')
      } catch {
        // Not remembered.
      }
      return !f
    })
  }, [])
  return [full, toggle]
}

export function WheelTab({ plan, setPlan, left }: { plan: Plan; setPlan: (p: Plan) => void; left: number }) {
  const { wheel, grades } = plan
  const voc = wheel.vocation
  const [selected, setSelected] = useState<Selection>({ kind: 'slice', slot: 14 })
  const [hovered, setHovered] = useState<Selection>(null)
  const [full, toggleFull] = useFullSummary()

  const unlocked = useMemo(() => Array.from({ length: SLOT_COUNT }, (_, s) => isUnlocked(wheel.points, s)), [wheel.points])
  const revelation = useMemo(() => Array.from({ length: DOMAIN_COUNT }, (_, d) => revelationPoints(wheel, grades, d)), [wheel, grades])

  const step = (slot: number, delta: number) => {
    const points = stepSlice(wheel.points, slot, delta, left)
    if (points) setPlan({ ...plan, wheel: { ...wheel, points } })
  }
  const toggleFill = (slot: number) => step(slot, wheel.points[slot]! >= maxPoints(slot) ? -maxPoints(slot) : maxPoints(slot))

  return (
    <div className="wheel-layout">
      <div className="wheel-side">
        <ClientPanel title={tr('skill_wheel_dialog_caption_selection')} className="wheel-fill">
          {selected?.kind === 'slice' && <SliceInfo plan={plan} slot={selected.slot} left={left} onStep={(d) => step(selected.slot, d)} />}
          {selected?.kind === 'corner' && <CornerInfo plan={plan} domain={selected.domain} points={revelation[selected.domain]!} />}
        </ClientPanel>
        <ClientPanel title={tr('skill_wheel_dialog_caption_information')} className="wheel-fixed wheel-hover-only">
          {hovered?.kind === 'slice' && <SliceInfo plan={plan} slot={hovered.slot} left={left} />}
          {hovered?.kind === 'corner' && <CornerInfo plan={plan} domain={hovered.domain} points={revelation[hovered.domain]!} brief />}
          {!hovered && <p className="muted small wheel-hint">{tr('skill_wheel_dialog_right_click_fillorreset_hint')}</p>}
        </ClientPanel>
      </div>

      <div className="wheel-centre">
        <WheelGraphic
          vocation={voc}
          points={wheel.points}
          unlocked={unlocked}
          revelation={revelation}
          selected={selected}
          onSelect={setSelected}
          onToggleFill={toggleFill}
          onHover={setHovered}
        />
      </div>

      <div className="wheel-side">
        {full ? <FullSummary plan={plan} revelation={revelation} onToggle={toggleFull} /> : <SplitSummary plan={plan} revelation={revelation} onToggle={toggleFull} />}
      </div>
    </div>
  )
}

/** A slice's perks; with `onStep`, its points can change (the selection), without it it's the hover information. */
function SliceInfo({ plan, slot, left, onStep }: { plan: Plan; slot: number; left: number; onStep?: (delta: number) => void }) {
  const { wheel } = plan
  const voc = wheel.vocation
  const points = wheel.points[slot]!
  const max = maxPoints(slot)
  const domain = domainOfSlot(slot)
  const medium = mediumPerk(slot, voc)
  const revelationPerk = medium === MASTERY_INCREASE_PERK ? largePerk(domain, voc) : undefined
  const small = smallPerk(slot, voc)
  const open = isUnlocked(wheel.points, slot)
  const down = canDecrease(wheel.points, slot)
  const count = mediumPerkCount(wheel.points, medium, voc)
  const description = mediumPerkDescription(medium)
  const perPoint = smallPerkValue(small, 1, voc)
  const sum = smallPerkValue(small, points, voc)
  const smallText = (v: ReturnType<typeof smallPerkValue>) =>
    [
      v.life != null && `+${fmt(v.life)} ${tr('hit_points')}`,
      v.mana != null && `+${fmt(v.mana)} ${tr('mana')}`,
      v.capacity != null && `+${fmt(v.capacity)} ${tr('capacity')}`,
      v.mitigation != null && `${v.mitigation.toFixed(v.mitigation ? 2 : 0)}% ${tr('mitigation_multiplier')}`,
    ]
      .filter(Boolean)
      .join(' · ')

  const why = !open ? tr('skill_wheel_dialog_why_no_increase') : points > 0 && !down ? tr('skill_wheel_dialog_no_reduction_because_dependent') : null

  return (
    <div className="wheel-info">
      <div className="wheel-info-head">
        <StripIcon strip="mediumperks" index={medium === MASTERY_INCREASE_PERK ? medium + revelationPerk! : medium} />
        <div>
          <div className="muted small">{tr('skill_wheel_dialog_medium_perk')}</div>
          <strong>{mediumPerkName(medium, revelationPerk)[0]}</strong>
        </div>
      </div>
      <div className="wheel-slice-points">
        <div className="wheel-meter" style={{ '--meter': `${(points / max) * 100}%` } as React.CSSProperties}>
          <span>{tr('count_slash_total', points, max)}</span>
        </div>
        {onStep && (
          <>
            <div className="wheel-steps">
              <button type="button" className="btn btn-sm" disabled={!down} onClick={() => onStep(-max)}>{tr('skill_wheel_dialog_button_decrease_max')}</button>
              <button type="button" className="btn btn-sm" disabled={!down} onClick={() => onStep(-1)}>{tr('skill_wheel_dialog_button_decreas')}</button>
              <button type="button" className="btn btn-sm" disabled={!open || points >= max || left <= 0} onClick={() => onStep(1)}>{tr('skill_wheel_dialog_button_increase')}</button>
              <button type="button" className="btn btn-sm" disabled={!open || points >= max || left <= 0} onClick={() => onStep(max)}>{tr('skill_wheel_dialog_button_increase_max')}</button>
            </div>
            {why && <p className="small wheel-warn">{why}</p>}
            {open && points < max && left <= 0 && <p className="small wheel-warn">{tr('skill_wheel_dialog_no_increase_because_no_skill_points')}</p>}
          </>
        )}
      </div>

      <div className="wheel-info-block">
        <div className={points >= max ? 'wheel-on' : 'muted'}>{mediumPerkEffect(medium, revelationPerk)}</div>
        {isAugmentedPerk(medium) ? (
          description.map((line, i) => (
            <div key={i} className={`wheel-aug${count > i ? ' wheel-on' : ' muted'}`}>
              <img src={wheelImage(`icon-augmentation${i + 1}-${count > i ? 'active' : 'inactive'}`)} alt={roman(i + 1)} className="wheel-pixel" />
              <span>{line}</span>
            </div>
          ))
        ) : (
          description.map((line, i) => <Rich key={i} html={line} className="muted small" />)
        )}
        {onStep && isAugmentedPerk(medium) && <p className="muted small">{tr('skill_wheel_dialog_how_augmentatios_unlock_info')}</p>}
        {onStep && !isAugmentedPerk(medium) && <p className="muted small">{tr('skill_wheel_dialog_unlock_medium_perk_info')}</p>}
      </div>

      <div className="wheel-info-block">
        <div className="wheel-info-head">
          <StripIcon strip="smallperks" index={small} />
          <div>
            <div className="muted small">{tr('skill_wheel_dialog_small_perk')}</div>
            <strong>{smallPerkName(small)}</strong>
          </div>
        </div>
        <div className="small">
          {tr('skill_wheel_dialog_small_perk_per_point')} {smallText(perPoint)}
        </div>
        {points > 0 && <div className="small wheel-on">{smallText(sum)}</div>}
        {onStep && small === 4 && <p className="muted small">{tr('skill_wheel_dialog_mitigation_perk_info')}</p>}
      </div>
    </div>
  )
}

function CornerInfo({ plan, domain, points, brief }: { plan: Plan; domain: number; points: number; brief?: boolean }) {
  const perk = largePerk(domain, plan.wheel.vocation)
  const stage = revelationStage(points)
  const next = Math.min(stage + 1, 3)
  return (
    <div className="wheel-info">
      <div className="wheel-info-head">
        <StripIcon strip="largeperks" index={perk} />
        <div>
          <div className="muted small">{tr('skill_wheel_dialog_large_perk')}</div>
          <strong>{largePerkName(perk)}</strong>
        </div>
      </div>
      <div className="wheel-slice-points">
        <div className="wheel-meter" style={{ '--meter': `${(Math.min(points, revelationThreshold(next)) / revelationThreshold(next)) * 100}%` } as React.CSSProperties}>
          <span>{stage < 3 ? tr('count_slash_total', points, revelationThreshold(next)) : fmt(points)}</span>
        </div>
        <div className="small">
          <strong className={stage ? 'wheel-on' : 'muted'}>{stageName(stage)}</strong>
          {stage > 0 && ` · +${stageDamageHealing(stage)} ${tr('damage_and_healing')}`}
        </div>
      </div>
      <div className="wheel-info-block">
        <p className="small">{largePerkShortInfo(perk)}</p>
        <Rich html={largePerkDetails(perk, stage)} className="small wheel-rich" />
        {!brief && <Rich html={tr('skill_wheel_dialog_unlock_large_perk_info')} className="muted small wheel-rich" />}
      </div>
    </div>
  )
}

/** The summary button in a card's caption: split by source ↔ everything added up. */
function SummaryToggle({ full, onToggle }: { full: boolean; onToggle: () => void }) {
  const label = tr(full ? 'skill_wheel_show_split_summary_info' : 'skill_wheel_show_full_summary_info')
  return (
    <button type="button" className="wheel-summary-toggle" aria-pressed={full} title={label} aria-label={label} onClick={onToggle}>
      <img src={wheelImage('icon-summary')} alt="" className="wheel-pixel" />
    </button>
  )
}

type Row = { key: string; icon?: ReactNode; name: ReactNode; value?: ReactNode; info?: string; head?: boolean }

function Rows({ rows, empty }: { rows: Row[]; empty?: string }) {
  if (!rows.length) return <p className="muted small">{empty ?? '—'}</p>
  return (
    <ul className="wheel-sum">
      {rows.map((r) =>
        r.head ? (
          <li key={r.key} className="wheel-sum-row wheel-sum-sub">
            {r.name}
          </li>
        ) : (
          <li key={r.key} className="wheel-sum-row" title={r.info}>
            {r.icon}
            <span className="grow">{r.name}</span>
            <span className="wheel-sum-value">{r.value}</span>
          </li>
        ),
      )}
    </ul>
  )
}

const trimPct = (v: number) => `+${v.toFixed(2).replace(/\.?0+$/, '')}%`
const AUGMENTATION_ICON: Record<number, string> = { 2: 'icon-spelldamage', 3: 'icon-spelldamage', 5: 'icon-jumptargets', 6: 'icon-cooldown-reduction', 10: 'icon-range', 16: 'icon-crit' }

/** Everything the summaries list, worked out once. */
function useSummary(plan: Plan, revelation: number[]) {
  const { wheel, grades } = plan
  const voc = wheel.vocation
  return useMemo(() => {
    const totals = smallPerkTotals(wheel.points, voc)
    const mods = activeMods(wheel, grades)
    const seen = new Map<number, { perk: number; count: number; revelation?: number }>()
    for (let s = 0; s < SLOT_COUNT; s++) {
      const perk = mediumPerk(s, voc)
      if (wheel.points[s]! < maxPoints(s)) continue
      const rev = perk === MASTERY_INCREASE_PERK ? largePerk(domainOfSlot(s), voc) : undefined
      const key = rev != null ? 1000 + rev : perk
      const e = seen.get(key) ?? { perk, count: 0, revelation: rev }
      e.count++
      seen.set(key, e)
    }
    const convictions = [...seen.values()].sort((a, b) => Number(isAugmentedPerk(a.perk)) - Number(isAugmentedPerk(b.perk)) || a.perk - b.perk)
    const stages = revelation.map(revelationStage)
    const stageBonus = stages.reduce<number>((a, st) => a + stageDamageHealing(st), 0)
    const open = unlockedVesselCount(wheel.points, voc)

    const convictionRows: Row[] = convictions.map(({ perk, count, revelation: rev }) => ({
      key: rev != null ? `r${rev}` : `m${perk}`,
      icon: <StripIcon strip="mediumperks" index={perk === MASTERY_INCREASE_PERK ? perk + rev! : perk} className="wheel-strip-sm" />,
      name: mediumPerkName(perk, rev)[1],
      value: mediumPerkTotal(perk, count),
    }))
    const revelationRows: Row[] = stages.map((stage, d) => ({
      key: `l${d}`,
      icon: <StripIcon strip="largeperks" index={largePerk(d, voc)} className="wheel-strip-sm" />,
      name: largePerkName(largePerk(d, voc)),
      value: <span className={stage ? 'wheel-on' : 'muted'}>{stageName(stage)}</span>,
    }))
    const augmentationRows: Row[] = mods.augmentations.map((a) => ({
      key: `a${a.mod}.${a.spellId}.${a.augType}`,
      icon: AUGMENTATION_ICON[a.augType] ? <img src={wheelImage(AUGMENTATION_ICON[a.augType]!)} alt="" className="wheel-pixel wheel-sum-icon" /> : undefined,
      name: SPELLS[a.spellId]?.[0] ?? tr('dummy_unknown'),
      value: augmentationValue(a.augType, a.value),
      info: augmentationDescription(a.value, a.spellId, a.augType, true),
    }))
    const masteryRows: Row[] = mods.revelations.map((r) => ({
      key: `rm${r.perk}`,
      icon: <StripIcon strip="suprememods" index={r.mod} className="wheel-strip-sm" />,
      name: supremeModName(r.mod),
      value: `+${r.bonus}`,
      info: tr('skillwheel_gem_mod_revelation_mastery_info'),
    }))
    const resistances = mods.basicStats.filter(([stat]) => stat < 9)
    const resistanceRows: Row[] = resistances.length
      ? [{ key: 'res', name: tr('skill_wheel_dialog_resistance'), head: true }, ...resistances.map(([stat, v]) => ({ key: `b${stat}`, name: basicStatName(stat), value: basicStatValue(stat, v) }))]
      : []
    const momentumRow: Row[] = mods.momentum > 0 ? [{ key: 'mo', name: tr('momentum_caption'), value: trimPct(mods.momentum), info: tr('skill_wheel_dialog_momentum_mod_grade_bonus_information') }] : []

    const vesselRows: Row[] = [
      ...(open > 0 ? [{ key: 'dh', name: tr('damage_and_healing'), value: `+${mods.damageHealing}` }] : []),
      ...momentumRow,
      ...masteryRows,
      ...augmentationRows,
      ...mods.supremeStats.map(([mod, v]) => ({ key: `s${mod}`, icon: <StripIcon strip="suprememods" index={mod} className="wheel-strip-sm" />, name: supremeModName(mod), value: trimPct(v) })),
      ...mods.basicStats.filter(([stat]) => stat > 8).map(([stat, v]) => ({ key: `b${stat}`, name: basicStatName(stat), value: basicStatValue(stat, v) })),
      ...resistanceRows,
    ]

    // Everything added up: the client's full summary.
    const basic = (stat: number) => mods.basicStats.find(([s]) => s === stat)?.[1] ?? 0
    const supreme = (mod: number) => mods.supremeStats.find(([m]) => m === mod)?.[1] ?? 0
    const convictionCount = (perk: number) => convictions.find((c) => c.perk === perk && c.revelation == null)?.count ?? 0
    const fullGroups: Row[][] = [
      [
        ...(stageBonus + mods.damageHealing > 0 ? [{ key: 'dh', name: tr('damage_and_healing'), value: `+${stageBonus + mods.damageHealing}` }] : []),
        ...momentumRow,
      ],
      [
        { key: 'hp', icon: <StripIcon strip="smallperks" index={0} />, name: tr('hit_points'), value: basicStatValue(10, basic(10) + totals.life) },
        { key: 'mp', icon: <StripIcon strip="smallperks" index={1} />, name: tr('mana'), value: basicStatValue(11, basic(11) + totals.mana) },
        { key: 'cap', icon: <StripIcon strip="smallperks" index={3} />, name: tr('capacity'), value: basicStatValue(12, basic(12) + totals.capacity) },
        { key: 'mit', icon: <StripIcon strip="smallperks" index={4} />, name: tr('mitigation_multiplier'), value: basicStatValue(9, basic(9) + totals.mitigation), info: tr('skill_wheel_dialog_mitigation_perk_info') },
        ...[0, 1, 3, 2]
          .map((mod) => [mod, supreme(mod) + (mod === 3 ? convictionCount(5) * 0.25 : mod === 2 ? convictionCount(6) * 0.75 : 0)] as const)
          .filter(([, v]) => Math.abs(v) > 1e-5)
          .map(([mod, v]) => ({ key: `s${mod}`, icon: <StripIcon strip="suprememods" index={mod} className="wheel-strip-sm" />, name: supremeModName(mod), value: trimPct(v) })),
      ],
      // The leeches and resistances (perks 0..6) are in the totals above, as in the client.
      convictionRows.filter((r) => r.key.startsWith('m') && Number(r.key.slice(1)) > 6),
      augmentationRows,
      [...revelationRows, ...masteryRows],
      resistanceRows,
      convictionRows.filter((r) => r.key.startsWith('r')),
    ]
    const fullRows: Row[] = fullGroups
      .filter((g) => g.length)
      .flatMap((g, i) => (i ? [{ key: `sep${i}`, name: <hr className="wheel-sep" />, head: true }, ...g] : g))

    return {
      dedication: [
        { key: 'hp', icon: <StripIcon strip="smallperks" index={0} />, name: tr('hit_points'), value: `+${fmt(totals.life)}` },
        { key: 'mp', icon: <StripIcon strip="smallperks" index={1} />, name: tr('mana'), value: `+${fmt(totals.mana)}` },
        { key: 'cap', icon: <StripIcon strip="smallperks" index={3} />, name: tr('capacity'), value: `+${fmt(totals.capacity)}` },
        { key: 'mit', icon: <StripIcon strip="smallperks" index={4} />, name: tr('mitigation_multiplier'), value: `${totals.mitigation.toFixed(2)}%`, info: tr('skill_wheel_dialog_mitigation_perk_info') },
      ] as Row[],
      convictionRows,
      vesselRows,
      revelationRows: [{ key: 'dh', name: tr('damage_and_healing'), value: `+${stageBonus}` }, ...revelationRows] as Row[],
      fullRows,
    }
  }, [wheel, grades, voc, revelation])
}

const CooldownInfo = () => (
  <ClientHelp text={tr('skill_wheel_cooldown_limit_info').replace(/<[^>]+>/g, '')} />
)

function SplitSummary({ plan, revelation, onToggle }: { plan: Plan; revelation: number[]; onToggle: () => void }) {
  const sum = useSummary(plan, revelation)
  return (
    <>
      <ClientPanel title={`${tr('skill_wheel_dialog_small_perk')}s`} className="wheel-fill" actions={<SummaryToggle full={false} onToggle={onToggle} />}>
        <Rows rows={sum.dedication} />
      </ClientPanel>
      <ClientPanel title={`${tr('skill_wheel_dialog_medium_perk')}s`} className="wheel-fill" actions={<CooldownInfo />}>
        <Rows rows={sum.convictionRows} />
      </ClientPanel>
      <ClientPanel title={`${tr('skill_wheel_vessel')}s`} className="wheel-fill">
        <Rows rows={sum.vesselRows} empty={tr('skill_wheel_dialog_no_gem')} />
      </ClientPanel>
      <ClientPanel title={`${tr('skill_wheel_dialog_large_perk')}s`} className="wheel-fill">
        <Rows rows={sum.revelationRows} />
      </ClientPanel>
    </>
  )
}

function FullSummary({ plan, revelation, onToggle }: { plan: Plan; revelation: number[]; onToggle: () => void }) {
  const sum = useSummary(plan, revelation)
  return (
    <ClientPanel
      title={tr('skill_wheel_summary')}
      className="wheel-fill"
      actions={
        <span className="wheel-head-actions">
          <CooldownInfo />
          <SummaryToggle full onToggle={onToggle} />
        </span>
      }
    >
      <Rows rows={sum.fullRows} />
    </ClientPanel>
  )
}
