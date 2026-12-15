/**
 * The exercise weapons tool: how many charges take a skill from where it is to a target
 * (`@tibiagram/shared/exercise`, TibiaWiki's formulas), the weapons to buy for them, what they cost
 * from an NPC in gold and from the Store in Tibia Coins (turned into gold at the world's Tibia Coin
 * price, as the Market tab shows it), and how long it takes.
 *
 * The form starts from the selected character's vocation and is kept in this browser.
 */
import { useMemo, useState } from 'react'
import {
  chargesNeeded,
  loyaltyBonus,
  SECONDS_PER_CHARGE,
  SKILL_START,
  SKILLS,
  skillAfter,
  VOCATIONS,
  weaponMix,
  type Skill,
  type Training,
  type Vocation,
} from '@tibiagram/shared/exercise'
import type { Character } from '../data/characters'
import { PREFS_KEY, useMarketFile } from '../data/market'
import { useMarketPrices } from '../data/marketPrices'
import { ageText, goldShort, isStale } from '../lib/market'
import { Grid, Group, Stat } from './ds'
import { InfoTip } from './InfoTip'
import { useToolWorld, WorldSelect } from './WorldSelect'
import { fmt, locale, useT } from '../i18n'

const KEY = 'tibiagram.exercise.v1'
type Form = Omit<Training, 'vocation'> & { vocation: Vocation | '' }

/** "Elite Knight" → "Knight"; anything else → ''. */
export function baseVocation(v: string): Vocation | '' {
  return VOCATIONS.find((x) => v.toLowerCase().includes(x.toLowerCase())) ?? ''
}

/** The skill a vocation trains most. */
const MAIN: Record<Vocation, Skill> = { Knight: 'melee', Paladin: 'distance', Sorcerer: 'magic', Druid: 'magic', Monk: 'fist' }

function load(): Partial<Form> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Form>
  } catch {
    return {}
  }
}

const num = (s: string, min: number, max: number) => {
  const n = Number(s.replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}

export function ExerciseCalculator({ character }: { character: Character | null }) {
  const t = useT()
  const loc = locale()
  const worldState = useToolWorld(character, PREFS_KEY)
  const { file } = useMarketFile()
  const { prices } = useMarketPrices(worldState.world, file)
  const [form, setForm] = useState<Form>(() => {
    const kept = load()
    const vocation = kept.vocation || baseVocation(character?.vocation ?? '') || 'Knight'
    const skill = kept.skill ?? MAIN[vocation as Vocation]
    return { vocation, skill, from: 80, percentLeft: 100, to: 90, loyaltyPoints: 0, houseDummy: false, doubleEvent: false, ...kept }
  })
  const set = (patch: Partial<Form>) =>
    setForm((f) => {
      const next = { ...f, ...patch }
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        /* kept for this visit */
      }
      return next
    })

  const vocation = (form.vocation || 'Knight') as Vocation
  const training: Training = { ...form, vocation }
  const charges = chargesNeeded(training)
  const mix = useMemo(() => weaponMix(charges), [charges])
  const reached = skillAfter(training, mix.charges)
  const coinId = file?.items.find((i) => i.name === 'Tibia Coins')?.id
  const coin = coinId != null ? prices.get(coinId) : undefined
  const coinGold = coin?.sell.avg ?? coin?.buy.avg ?? null
  const storeGold = coinGold != null ? mix.coins * coinGold : null
  const now = Date.now()
  const seconds = charges * SECONDS_PER_CHARGE
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.ceil((seconds % 3600) / 60)
  const gold = (n: number) => <span title={`${fmt(n)} gp`}>{goldShort(n, loc)}</span>

  const field = (label: string, input: React.ReactNode, hint?: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      {input}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
  const start = SKILL_START[form.skill]
  const numberInput = (value: number, onChange: (s: string) => void) => <NumberInput value={value} onChange={onChange} />

  return (
    <section className="card card-pad stack gap-4">
      <p className="muted small">
        {t('ex.intro')} <InfoTip>{t('ex.introHelp')}</InfoTip>
      </p>
      <Grid cols={3}>
        {field(
          t('ex.vocation'),
          <select className="select" value={vocation} onChange={(e) => set({ vocation: e.target.value as Vocation, skill: MAIN[e.target.value as Vocation] })}>
            {VOCATIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>,
        )}
        {field(
          t('ex.skill'),
          <select className="select" value={form.skill} onChange={(e) => set({ skill: e.target.value as Skill })}>
            {SKILLS.map((s) => (
              <option key={s} value={s}>
                {t(`ex.skill.${s}`)}
              </option>
            ))}
          </select>,
          t(`ex.weapon.${form.skill}`),
        )}
        {field(
          t('ex.loyalty'),
          numberInput(form.loyaltyPoints, (s) => set({ loyaltyPoints: num(s, 0, 100_000) })),
          t('ex.loyaltyHint', { pct: Math.round((loyaltyBonus(form.loyaltyPoints) - 1) * 100) }),
        )}
        {field(
          t('ex.from'),
          numberInput(form.from, (s) => set({ from: num(s, start, 200) })),
          t('ex.fromHint'),
        )}
        {field(
          t('ex.percentLeft'),
          numberInput(form.percentLeft, (s) => set({ percentLeft: num(s, 0, 100) })),
        )}
        {field(
          t('ex.to'),
          numberInput(form.to, (s) => set({ to: num(s, start, 200) })),
        )}
      </Grid>
      <div className="row gap-4 wrap">
        <label className="toggle">
          <input type="checkbox" checked={form.houseDummy} onChange={(e) => set({ houseDummy: e.target.checked })} />
          <span>{t('ex.houseDummy')}</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={form.doubleEvent} onChange={(e) => set({ doubleEvent: e.target.checked })} />
          <span>{t('ex.doubleEvent')}</span>
        </label>
      </div>

      {charges === 0 ? (
        <p className="muted">{t('ex.nothing')}</p>
      ) : (
        <>
          <Grid cols={4} min={2}>
            <Stat label={t('ex.charges')} value={fmt(charges)} note={t('ex.reaches', { skill: reached.toFixed(1) })} />
            <Stat label={t('ex.time')} value={t('ex.hoursMinutes', { h: hours, m: minutes })} note={t('ex.timeNote')} />
            <Stat label={t('ex.npcCost')} value={gold(mix.gold)} note={storeGold != null && mix.gold <= storeGold ? `${t('ex.npcNote')} · ${t('ex.cheaper')}` : t('ex.npcNote')} />
            <Stat
              label={t('ex.storeCost')}
              value={`${fmt(mix.coins)} TC`}
              note={
                storeGold != null && coin ? (
                  <span className={isStale(coin.at, now) ? 'muted' : undefined}>
                    ≈ {gold(storeGold)} · {t('ex.coinAt', { price: goldShort(coinGold!, loc), age: ageText(coin.at, now, loc) })}
                    {storeGold < mix.gold ? ` · ${t('ex.cheaper')}` : ''}
                  </span>
                ) : (
                  t('ex.noCoinPrice')
                )
              }
            />
          </Grid>
          <Group label={t('ex.buy')}>
            <p>
              {[
                mix.lasting && t('ex.nLasting', { n: mix.lasting }),
                mix.durable && t('ex.nDurable', { n: mix.durable }),
                mix.regular && t('ex.nRegular', { n: mix.regular }),
              ]
                .filter(Boolean)
                .join(' + ')}{' '}
              <span className="muted small">{t('ex.chargesBought', { n: fmt(mix.charges) })}</span>
            </p>
          </Group>
        </>
      )}
      <div className="row gap-2 wrap">
        <WorldSelect state={worldState} />
        <span className="muted small">{t('ex.worldNote')}</span>
      </div>
      <p className="muted small">{t('ex.source')}</p>
    </section>
  )
}

/** A number field that keeps what's typed (an empty field, a half-typed number) until it's left. */
function NumberInput({ value, onChange }: { value: number; onChange: (s: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className="input"
      inputMode="numeric"
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value)
        if (e.target.value.trim()) onChange(e.target.value)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
