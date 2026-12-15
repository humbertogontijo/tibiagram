/**
 * The Wheel of Destiny planner: the client's three tabs (the wheel, the Gem Atelier, the Fragment
 * Workshop) over one plan, its toolbar (vocation, level, extra promotion points, the points left)
 * and the export code: copy it or a link to the plan, or paste one from the game (Manage Presets →
 * Export) or a planner link. See `usePlan` for where the plan lives.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { codeFromInput, decodeWheel, encodeWheel } from '../../lib/wheel/code'
import { emptyWheel, spentPoints, VOCATIONS, type Vocation } from '../../lib/wheel/model'
import { tr } from '../../lib/wheel/text'
import { useToast } from '../ui'
import { fmt, useT } from '../../i18n'
import { usePlan, wheelVocation } from './usePlan'
import { wheelImage } from './StripIcon'
import { WheelTab } from './WheelTab'
import { GemAtelierTab } from './GemAtelierTab'
import { FragmentWorkshopTab } from './FragmentWorkshopTab'
import './wheel.css'

export type WheelTool = 'wheel' | 'gem-atelier' | 'fragment-workshop'

const TABS: { id: WheelTool; icon: string; label: () => string }[] = [
  { id: 'wheel', icon: 'icon-skillwheel-selection', label: () => tr('skill_wheel_dialog_caption') },
  { id: 'gem-atelier', icon: 'icon-gematelier', label: () => tr('skill_wheel_dialog_gem_atelier_tab_caption') },
  { id: 'fragment-workshop', icon: 'icon-fragmentworkshop', label: () => tr('skill_wheel_dialog_fragment_workshop_tab_caption') },
]

const VOCATION_KEYS = ['wheel.voc.knight', 'wheel.voc.paladin', 'wheel.voc.sorcerer', 'wheel.voc.druid', 'wheel.voc.monk'] as const

export function WheelPlanner({ tool }: { tool: WheelTool }) {
  const t = useT()
  const toast = useToast()
  const { plan, setPlan, available, workshop, query, character } = usePlan()
  const [importing, setImporting] = useState(false)
  const [importText, setImportText] = useState('')
  const spent = spentPoints(plan.wheel.points)
  const left = available - spent
  const code = encodeWheel(plan.wheel)

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(done)
    } catch {
      toast(t('wheel.copyFailed'))
    }
  }

  const setVocation = (v: Vocation) => {
    if (v === plan.wheel.vocation) return
    // Another vocation has other perks and gems: start its wheel empty.
    setPlan({ ...plan, wheel: emptyWheel(v), gems: [] })
  }

  const importCode = () => {
    const wheel = decodeWheel(codeFromInput(importText))
    if (!wheel) {
      toast(tr('skill_wheel_manage_presets_invalid_import_string'))
      return
    }
    setPlan({ ...plan, wheel, gems: wheel.vocation === plan.wheel.vocation ? plan.gems : [] })
    setImporting(false)
    setImportText('')
  }

  const charVoc = character ? wheelVocation(character.vocation) : null

  return (
    <div className="wheel-planner">
      <div className="wheel-bar">
        <label className="wheel-field">
          <span>{t('wheel.vocation')}</span>
          <select className="input input-sm" value={plan.wheel.vocation} onChange={(e) => setVocation(Number(e.target.value) as Vocation)}>
            {VOCATIONS.map((v) => (
              <option key={v} value={v}>
                {t(VOCATION_KEYS[v])}
              </option>
            ))}
          </select>
        </label>
        <label className="wheel-field">
          <span>{t('wheel.level')}</span>
          <input
            className="input input-sm wheel-num"
            type="number"
            min={1}
            max={5000}
            value={plan.level}
            onChange={(e) => setPlan({ ...plan, level: Math.max(1, Math.min(5000, Math.floor(Number(e.target.value) || 1))) })}
          />
        </label>
        <label className="wheel-field" title={t('wheel.extraHint')}>
          <span>{t('wheel.extra')}</span>
          <input
            className="input input-sm wheel-num"
            type="number"
            min={0}
            max={1000}
            value={plan.extra}
            onChange={(e) => setPlan({ ...plan, extra: Math.max(0, Math.min(1000, Math.floor(Number(e.target.value) || 0))) })}
          />
        </label>
        {character?.level != null && charVoc != null && (charVoc !== plan.wheel.vocation || character.level !== plan.level) && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              setPlan(charVoc === plan.wheel.vocation ? { ...plan, level: character.level! } : { ...plan, level: character.level!, wheel: emptyWheel(charVoc), gems: [] })
            }
          >
            {t('wheel.useCharacter', { name: character.name })}
          </button>
        )}
        <div className={`wheel-points${left < 0 ? ' over' : ''}`} title={t('wheel.pointsHint', { level: fmt(Math.max(0, plan.level - 50)), extra: fmt(plan.extra), workshop: fmt(workshop.points) })}>
          <span className="muted small">{tr('skill_wheel_skill_promotion_points_captions')}</span>
          <strong>{tr('count_slash_total', fmt(left), fmt(available))}</strong>
        </div>
        <div className="wheel-actions">
          <button type="button" className="btn btn-sm" onClick={() => copy(code, t('wheel.codeCopied'))} title={tr('skill_wheel_dialog_copy_exportstring_to_clipboard_tooltip')}>
            {t('wheel.copyCode')}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => copy(`${location.origin}${location.pathname}?${query}`, t('wheel.linkCopied'))}>
            {t('wheel.copyLink')}
          </button>
          <button type="button" className="btn btn-sm" aria-expanded={importing} onClick={() => setImporting((x) => !x)}>
            {t('wheel.import')}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setPlan({ ...plan, wheel: emptyWheel(plan.wheel.vocation), gems: [] })} disabled={!spent && !plan.wheel.vessels.some(Boolean) && !plan.gems.length}>
            {t('wheel.reset')}
          </button>
        </div>
      </div>
      {importing && (
        <form
          className="wheel-import"
          onSubmit={(e) => {
            e.preventDefault()
            importCode()
          }}
        >
          <input
            className="input input-sm grow"
            autoFocus
            value={importText}
            placeholder={tr('skill_wheel_manage_presets_import_string_placeholder')}
            onChange={(e) => setImportText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={!importText.trim()}>
            {t('wheel.import')}
          </button>
        </form>
      )}

      <nav className="wheel-tabs" aria-label={tr('skill_wheel_dialog_caption')}>
        {TABS.map((x) => (
          <Link key={x.id} to={`/tools/${x.id}?${query}`} aria-current={x.id === tool ? 'page' : undefined} className="wheel-tab">
            <img src={wheelImage(x.icon)} alt="" className="wheel-pixel" />
            {x.label()}
          </Link>
        ))}
      </nav>

      {tool === 'wheel' && <WheelTab plan={plan} setPlan={setPlan} left={left} />}
      {tool === 'gem-atelier' && <GemAtelierTab plan={plan} setPlan={setPlan} query={query} />}
      {tool === 'fragment-workshop' && <FragmentWorkshopTab plan={plan} setPlan={setPlan} />}
    </div>
  )
}
