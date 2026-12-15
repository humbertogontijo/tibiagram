/**
 * The exercise weapons tool: how many charges take a skill from where it is to a target
 * (`@tibiagram/shared/exercise`, TibiaWiki's formulas), the weapons to buy for them, what they cost
 * from an NPC in gold and from the Store in Tibia Coins (turned into gold at the world's Tibia Coin
 * price, as the Market tab shows it), and how long it takes.
 *
 * The bar over it picks the vocation, the skill and where it is now, filled in from the selected
 * character (its vocation from tibia.com, its skills as last typed here); the rest is kept in this
 * browser. Remount when the selected character or its vocation changes (`key` in Tools) so those
 * refresh. Typing skill now / % left / loyalty for the character's own vocation saves them on it, so
 * the next visit (and the next tool) has them.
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
import { saveCharacter, useActiveWorld, type Character, type CharacterSkills } from '../data/characters'
import { useMarketFile } from '../data/market'
import { useMarketPrices } from '../data/marketPrices'
import { ageText, goldShort, isStale } from '../lib/market'
import { Grid, Group, Stat, ToolBar, ToolField } from './ds'
import { fmt, locale, useT } from '../i18n'
import { ItemSlot } from './ItemSlot'

const KEY = 'tibiagram.exercise.v1'
/** The exercise weapon pictured for each skill (melee could be an axe or club too, magic a wand). */
const WEAPON_KIND: Record<Skill, string> = {
  magic: 'rod',
  melee: 'sword',
  fist: 'wraps',
  distance: 'bow',
  shielding: 'shield',
}

type Form = Omit<Training, 'vocation'> & { vocation: Vocation | '' }

/** "Elite Knight" → "Knight"; anything else → ''. */
export function baseVocation(v: string): Vocation | '' {
  return VOCATIONS.find((x) => v.toLowerCase().includes(x.toLowerCase())) ?? ''
}

/** The skill a vocation trains most. */
const MAIN: Record<Vocation, Skill> = {
  Knight: 'melee',
  Paladin: 'distance',
  Sorcerer: 'magic',
  Druid: 'magic',
  Monk: 'fist',
}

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

/** Skill level / % left / loyalty from the character, when recorded. */
function fromCharacter(character: Character | null, skill: Skill): Partial<Form> {
  const skills = character?.skills
  if (!skills) return {}
  const s = skills[skill]
  return {
    ...(s ? { from: s.level, percentLeft: s.percentLeft } : {}),
    ...(skills.loyaltyPoints != null ? { loyaltyPoints: skills.loyaltyPoints } : {}),
  }
}

/**
 * Defaults: the selected character's vocation, main skill and recorded skill values win over what
 * this browser kept. Target and the toggles stay as kept.
 */
function initialForm(character: Character | null): Form {
  const kept = load()
  const charVoc = baseVocation(character?.vocation ?? '')
  const vocation = (charVoc || kept.vocation || 'Knight') as Vocation
  const skill = charVoc && kept.vocation === charVoc && kept.skill ? kept.skill : charVoc ? MAIN[charVoc] : (kept.skill ?? MAIN[vocation])
  const recorded = fromCharacter(character, skill)
  const from = recorded.from ?? kept.from ?? 80
  return {
    from,
    percentLeft: recorded.percentLeft ?? kept.percentLeft ?? 100,
    to: kept.to ?? Math.min(200, from + 10),
    loyaltyPoints: recorded.loyaltyPoints ?? kept.loyaltyPoints ?? 0,
    houseDummy: false,
    doubleEvent: false,
    ...kept,
    vocation,
    skill,
    ...recorded,
  }
}

/** Persist skill-now / % left / loyalty onto the selected character. */
function writeSkills(character: Character, skill: Skill, form: Pick<Form, 'from' | 'percentLeft' | 'loyaltyPoints'>) {
  const skills: CharacterSkills = {
    ...character.skills,
    [skill]: { level: form.from, percentLeft: form.percentLeft },
    loyaltyPoints: form.loyaltyPoints,
  }
  saveCharacter({ ...character, skills })
}

export function ExerciseCalculator({ character }: { character: Character | null }) {
  const t = useT()
  const loc = locale()
  const world = useActiveWorld()
  const { file } = useMarketFile()
  const { prices } = useMarketPrices(world, file)
  const charVoc = baseVocation(character?.vocation ?? '')
  const [form, setForm] = useState<Form>(() => initialForm(character))
  // Skills typed for the character's own vocation are the character's; another vocation is a what-if.
  const ownsSkills = !!character && character.source.kind !== 'shared'
  const set = (patch: Partial<Form>, record = true) =>
    setForm((f) => {
      const next = { ...f, ...patch }
      // Switching skill loads that skill's recorded values from the character.
      if (patch.skill && character && patch.skill !== f.skill) {
        const recorded = fromCharacter(character, patch.skill)
        Object.assign(next, recorded)
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        /* kept for this visit */
      }
      if (
        record &&
        ownsSkills &&
        (!charVoc || next.vocation === charVoc) &&
        (patch.from != null || patch.percentLeft != null || patch.loyaltyPoints != null)
      ) {
        writeSkills(character, next.skill, next)
      }
      return next
    })

  const vocation = (form.vocation || charVoc || 'Knight') as Vocation
  const offCharacter = !!character && !!charVoc && vocation !== charVoc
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
    <div className="stack gap-4">
      <ToolBar
        actions={
          offCharacter && (
            <button
              type="button"
              className="btn"
              onClick={() => set({ vocation: charVoc, skill: MAIN[charVoc as Vocation], ...fromCharacter(character, MAIN[charVoc as Vocation]) }, false)}
            >
              {t('wheel.useCharacter', { name: character!.name })}
            </button>
          )
        }
      >
        <ToolField label={t('ex.vocation')}>
          <select
            className="select"
            value={vocation}
            onChange={(e) => {
              const v = e.target.value as Vocation
              set({ vocation: v, skill: MAIN[v], ...(v === charVoc ? fromCharacter(character, MAIN[v]) : {}) }, false)
            }}
          >
            {VOCATIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </ToolField>
        <ToolField label={t('ex.skill')} title={t(`ex.weapon.${form.skill}`)}>
          <select className="select" value={form.skill} onChange={(e) => set({ skill: e.target.value as Skill })}>
            {SKILLS.map((s) => (
              <option key={s} value={s}>
                {t(`ex.skill.${s}`)}
              </option>
            ))}
          </select>
        </ToolField>
        <ToolField label={t('ex.from')} title={t('ex.fromHint')}>
          <NumberInput className="input tool-settings-num" value={form.from} onChange={(s) => set({ from: num(s, start, 200) })} />
        </ToolField>
        <ToolField label={t('ex.percentLeft')}>
          <NumberInput className="input tool-settings-num" value={form.percentLeft} onChange={(s) => set({ percentLeft: num(s, 0, 100) })} />
        </ToolField>
      </ToolBar>

    <section className="card card-pad stack gap-4">
      <Grid cols={2}>
        {field(
          t('ex.to'),
          numberInput(form.to, (s) => set({ to: num(s, start, 200) })),
          t(`ex.weapon.${form.skill}`),
        )}
        {field(
          t('ex.loyalty'),
          numberInput(form.loyaltyPoints, (s) => set({ loyaltyPoints: num(s, 0, 100_000) })),
          t('ex.loyaltyHint', {
            pct: Math.round((loyaltyBonus(form.loyaltyPoints) - 1) * 100),
          }),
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
                    ≈ {gold(storeGold)} ·{' '}
                    {t('ex.coinAt', {
                      price: goldShort(coinGold!, loc),
                      age: ageText(coin.at, now, loc),
                    })}
                    {storeGold < mix.gold ? ` · ${t('ex.cheaper')}` : ''}
                  </span>
                ) : (
                  t('ex.noCoinPrice')
                )
              }
            />
          </Grid>
          <Group label={t('ex.buy')}>
            <div className="row gap-2 wrap">
              {(['lasting', 'durable', 'regular'] as const).map((tier) =>
                mix[tier] ? <ItemSlot key={tier} name={`${tier === 'regular' ? '' : `${tier} `}exercise ${WEAPON_KIND[form.skill]}`} count={mix[tier]} /> : null,
              )}
            </div>
            <p>
              {[mix.lasting && t('ex.nLasting', { n: mix.lasting }), mix.durable && t('ex.nDurable', { n: mix.durable }), mix.regular && t('ex.nRegular', { n: mix.regular })]
                .filter(Boolean)
                .join(' + ')}{' '}
              <span className="muted small">{t('ex.chargesBought', { n: fmt(mix.charges) })}</span>
            </p>
          </Group>
        </>
      )}
    </section>
    </div>
  )
}

/** A number field that keeps what's typed (an empty field, a half-typed number) until it's left. */
function NumberInput({ value, onChange, className = 'input' }: { value: number; onChange: (s: string) => void; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className={className}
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
