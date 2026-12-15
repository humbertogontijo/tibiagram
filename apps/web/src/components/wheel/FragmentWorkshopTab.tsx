/**
 * The Fragment Workshop tab: each mod's grade (I–IV) for the plan, filtered like the client's
 * (in-vessel mods, basic mods, the vocation's supreme mods), with the effect at that grade, what the
 * next grade costs, and the workshop's bonus (+5 hit points, mana and capacity per grade step, a
 * promotion point per grade IV mod) and the fragments and gold the planned grades cost in all.
 */
import { useMemo, useState } from 'react'
import {
  BASIC_MOD_COUNT,
  basicGoldCost,
  fragmentCost,
  gemMods,
  grade,
  hasBasicMod,
  SUPREME_MOD_COUNT,
  supremeGoldCost,
  supremeModForVocation,
  upgradeCost,
  workshopBonus,
  type Grades,
} from '../../lib/wheel/model'
import { basicModLines, basicModName, roman, supremeModLines, supremeModName, tr } from '../../lib/wheel/text'
import { fmt, useT } from '../../i18n'
import { Segmented } from '../ui'
import { goldShort } from '../../lib/market'
import { StripIcon, wheelImage } from './StripIcon'
import type { Plan } from './usePlan'
import { ClientPanel } from '../ClientPanel'

type Filter = 'vessels' | 'basic' | 'supreme'
type Kind = 'basic' | 'supreme'

export function FragmentWorkshopTab({ plan, setPlan }: { plan: Plan; setPlan: (p: Plan) => void }) {
  const t = useT()
  const { wheel, grades } = plan
  const voc = wheel.vocation
  const inVessels = useMemo(() => {
    const set = new Set<string>()
    for (const gem of wheel.vessels) if (gem) for (const [kind, mod] of gemMods(gem)) set.add(`${kind}:${mod}`)
    return set
  }, [wheel.vessels])
  const [filter, setFilter] = useState<Filter>(inVessels.size ? 'vessels' : 'basic')

  const mods = useMemo(() => {
    const out: [Kind, number][] = []
    if (filter !== 'supreme') for (let m = 0; m < BASIC_MOD_COUNT; m++) if (hasBasicMod(m)) out.push(['basic', m])
    if (filter !== 'basic') for (let m = 0; m < SUPREME_MOD_COUNT; m++) if (supremeModForVocation(m, voc)) out.push(['supreme', m])
    return filter === 'vessels' ? out.filter(([k, m]) => inVessels.has(`${k}:${m}`)) : out
  }, [filter, voc, inVessels])

  const setGrade = (kind: Kind, mod: number, g: number) => {
    const next: Grades = { basic: { ...grades.basic }, supreme: { ...grades.supreme } }
    if (g <= 0) delete next[kind][mod]
    else next[kind][mod] = g
    setPlan({ ...plan, grades: next })
  }

  const bonus = workshopBonus(grades)
  const total = useMemo(() => {
    let lesser = 0
    let greater = 0
    let gold = 0
    for (const [k, g] of Object.entries(grades.basic)) {
      if (!hasBasicMod(Number(k))) continue
      const c = upgradeCost('basic', 0, g)
      lesser += c.fragments
      gold += c.gold
    }
    for (const g of Object.values(grades.supreme)) {
      const c = upgradeCost('supreme', 0, g)
      greater += c.fragments
      gold += c.gold
    }
    return { lesser, greater, gold }
  }, [grades])

  return (
    <div className="wheel-workshop">
      <ClientPanel title={tr('skill_wheel_fragment_workshop_bonus_summary')} className="wheel-side">
        <ul className="wheel-sum">
          <li className="wheel-sum-row">
            <span className="grow">{tr('skill_wheel_fragment_workshop_hit_points')}</span>
            <span className="wheel-sum-value">+{fmt(bonus.stats)}</span>
          </li>
          <li className="wheel-sum-row">
            <span className="grow">{tr('skill_wheel_fragment_workshop_mana')}</span>
            <span className="wheel-sum-value">+{fmt(bonus.stats)}</span>
          </li>
          <li className="wheel-sum-row">
            <span className="grow">{tr('skill_wheel_fragment_workshop_capacity')}</span>
            <span className="wheel-sum-value">+{fmt(bonus.stats)}</span>
          </li>
          <li className="wheel-sum-row">
            <span className="grow">{tr('skill_wheel_fragment_workshop_promotion_points')}</span>
            <span className="wheel-sum-value">+{fmt(bonus.points)}</span>
          </li>
        </ul>
        <p className="muted small">{tr('skill_wheel_fragment_workshop_bonus_summary_info')}</p>
        <h4 className="wheel-sum-head">{t('wheel.plannedCost')}</h4>
        <ul className="wheel-sum">
          <li className="wheel-sum-row">
            <img src={wheelImage('icon-fragments-lesser')} alt="" className="wheel-pixel" />
            <span className="grow">{t('wheel.lesserFragments')}</span>
            <span className="wheel-sum-value">{fmt(total.lesser)}</span>
          </li>
          <li className="wheel-sum-row">
            <img src={wheelImage('icon-fragments-greater')} alt="" className="wheel-pixel" />
            <span className="grow">{t('wheel.greaterFragments')}</span>
            <span className="wheel-sum-value">{fmt(total.greater)}</span>
          </li>
          <li className="wheel-sum-row">
            <span className="grow">{t('wheel.gold')}</span>
            <span className="wheel-sum-value">{goldShort(total.gold)}</span>
          </li>
        </ul>
      </ClientPanel>

      <ClientPanel
        title={tr('skill_wheel_fragment_workshop_enhance_mod_grade_caption')}
        actions={
          <Segmented
            label={tr('skill_wheel_fragment_workshop_enhance_mod_grade_caption')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'vessels', label: tr('skill_wheel_fragment_workshop_mods_filter_socketed') },
              { value: 'basic', label: tr('skill_wheel_fragment_workshop_mods_filter_basic') },
              { value: 'supreme', label: tr('skill_wheel_fragment_workshop_mods_filter_supreme') },
            ]}
          />
        }
      >
        {!mods.length && <p className="muted small">{tr('skill_wheel_fragment_workshop_no_filtered_mods')}</p>}
        <ul className="wheel-mods">
          {mods.map(([kind, mod]) => {
            const g = grade(kind === 'basic' ? grades.basic : grades.supreme, mod)
            const lines = kind === 'basic' ? basicModLines(mod, voc, g) : supremeModLines(mod, g)
            const name = kind === 'basic' ? basicModName(mod) : supremeModName(mod, true)
            return (
              <li key={`${kind}${mod}`} className="wheel-mod">
                <StripIcon strip={kind === 'basic' ? 'basicmods' : 'suprememods'} index={mod} />
                <div className="grow wheel-mod-text">
                  <div>
                    {name}
                    {inVessels.has(`${kind}:${mod}`) && (
                      <img src={wheelImage('icon-gem-socketed')} alt={tr('skill_wheel_fragment_workshop_socketed_tooltip')} title={tr('skill_wheel_fragment_workshop_socketed_tooltip')} className="wheel-pixel wheel-socketed" />
                    )}
                  </div>
                  <div className="small wheel-on">{lines.join(' · ')}</div>
                  {g < 3 && (
                    <div className="muted small">
                      {t('wheel.nextGrade', {
                        grade: roman(g + 2),
                        fragments: fmt(fragmentCost(g)),
                        kind: kind === 'basic' ? t('wheel.lesserFragments') : t('wheel.greaterFragments'),
                        gold: goldShort(kind === 'basic' ? basicGoldCost(g) : supremeGoldCost(g)),
                      })}
                    </div>
                  )}
                </div>
                <div className="wheel-grades" role="group" aria-label={name}>
                  {[0, 1, 2, 3].map((s) => (
                    <button key={s} type="button" aria-pressed={g === s} title={tr(`skill_wheel_atelier_grade_${s + 1}_text`, '')} onClick={() => setGrade(kind, mod, s)}>
                      <img src={wheelImage(`icon-modgrade${s + 1}`)} alt={roman(s + 1)} className="wheel-pixel" />
                    </button>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      </ClientPanel>
    </div>
  )
}
