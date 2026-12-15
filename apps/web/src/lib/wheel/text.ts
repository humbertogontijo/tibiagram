/**
 * The Wheel of Destiny's wording, the client's own (`strings.json`, from `client.en.qm`): perk and
 * mod names, their effects at a grade or stage, spell augmentations and the summary's numbers. Some
 * texts carry the client's rich text (`<br>`, `<font color>`, lists, the augmentation icons);
 * `richText` makes them safe to show. Names with a long and a short form come as `[long, short]`.
 */
import { PERK_AUGMENTATIONS, SPELLS, BASIC_MODS } from './tables'
import STRINGS from './strings.json'
import {
  isAugmentedPerk,
  MASTERY_INCREASE_PERK,
  momentumByGrade,
  isMomentumMod,
  revelationMasteryBonus,
  revelationMasteryPerk,
  supremeAugmentations,
  supremeCategory,
  supremeStatValue,
  type Vocation,
} from './model'

const S = STRINGS as Record<string, string>

/** A client string with `%1`… filled in (QString::arg). */
export function tr(id: string, ...args: (string | number)[]): string {
  const text = S[id] ?? S.dummy_unknown ?? '(unknown)'
  return text.replace(/%(\d+)/g, (m, n: string) => {
    const v = args[Number(n) - 1]
    return v == null ? m : String(v)
  })
}

const en = (n: number, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
/** `value` with up to `max` decimals, trailing zeros dropped. */
const trimmed = (value: number, max = 2) => en(Math.round(value * 10 ** max) / 10 ** max, max)
const signed = (value: number, text: string) => (value > 0 ? `+${text}` : text)

const ROMAN: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
export function roman(value: number): string {
  let out = ''
  for (const [n, s] of ROMAN) for (; value >= n; value -= n) out += s
  return out
}

/** The client's rich text, with its images pointed at the site's copies. */
export function richText(text: string): string {
  return text
    .replace(/\n/g, '<br>')
    .replace(/(['"])\/images\/skillwheel\//g, `$1${import.meta.env.BASE_URL}wheel/`)
    .replace(/<img /g, '<img alt="" class="wheel-inline-icon" ')
}

// ---- perks --------------------------------------------------------------------------------------

export const SMALL_PERK_KEYS = ['life', 'mana', 'lifeMana', 'capacity', 'mitigation'] as const

export function smallPerkName(perk: number): string {
  if (perk === 0) return tr('hit_points')
  if (perk === 1) return tr('mana')
  if (perk === 2) return `${tr('hit_points')} / ${tr('mana')}`
  if (perk === 3) return tr('capacity')
  return tr('mitigation_multiplier')
}

const DAMAGE_TYPES = ['physical', 'holy', 'death', 'fire', 'earth', 'ice', 'energy', 'manadrain', 'lifeleech'] as const
const PERK_ELEMENTS = [[1], [3], [4], [2], [5, 6]] as const
const ELEMENT_IDS = ['physical', 'fire', 'earth', 'energy', 'ice', 'holy', 'death'] as const

const MEDIUM_PERK_IDS: Record<number, string> = {
  5: 'perk_name_ManaLeech', 6: 'perk_name_LifeLeech', 7: 'perk_name_SkillBonusAxeClubSword', 8: 'perk_name_BattleInstinct',
  9: 'perk_name_BattleHealing', 10: 'spell_name_exori_gran', 11: 'spell_name_exura_gran_ico', 12: 'spell_name_exori_min',
  13: 'spell_name_exori_mas', 14: 'spell_name_exori_scu', 15: 'perk_name_SkillBonusDistance', 16: 'perk_name_BallisticMastery',
  17: 'perk_name_PositionalTactics', 18: 'spell_name_exevo_mas_san', 19: 'spell_name_exori_dir_san', 20: 'spell_name_exana_amp_res',
  21: 'spell_name_exori_gran_con', 22: 'spell_name_exori_dir_moe', 23: 'perk_name_FocusMastery', 24: 'spell_name_exevo_gran_flam_hur',
  25: 'spell_name_exevo_vis_hur', 26: 'perk_name_AugSpecialSpells', 27: 'perk_name_AugFocusSpells', 28: 'perk_name_HealingLink',
  29: 'perk_name_AugForkedSpells', 30: 'spell_name_exevo_tera_hur', 31: 'spell_name_exevo_gran_frigo_hur', 32: 'spell_name_exura_gran_mas_res',
  33: 'spell_name_exura_sio', 34: 'perk_name_SkillBonusMagic', 35: 'perk_name_RunicMastery', 36: 'spell_name_exevo_mort_ora',
  37: 'perk_name_VesselNode', 38: 'perk_name_Sanctuary', 39: 'perk_name_GuidingPresence', 40: 'perk_name_SkillBonusFistFighting',
  41: 'spell_name_exori_mas_amp_pug', 42: 'spell_name_exura_mas_nia', 43: 'spell_name_exori_amp_pug', 44: 'spell_name_exori_med_pug',
  45: 'spell_name_exori_mas_pug', 46: 'perk_name_MasteryIncrease',
}

const LARGE_PERK_IDS = [
  'GiftOfLife', 'ExecutionersThrow', 'CombatMastery', 'AvatarOfSteel', 'DivineGrenade', 'DivineEmpowerment', 'AvatarOfLight',
  'BeamMastery', 'LordOfDestruction', 'AvatarOfStorm', 'TwinBursts', 'BlessingOfTheGrove', 'AvatarOfNature', 'SpiritualOutburst',
  'Ascetic', 'AvatarOfBalance',
] as const

export const largePerkName = (perk: number) => (LARGE_PERK_IDS[perk] ? tr(`perk_name_${LARGE_PERK_IDS[perk]}`) : tr('dummy_unknown'))

export function largePerkShortInfo(perk: number): string {
  const id = LARGE_PERK_IDS[perk]
  if (!id) return tr('dummy_unknown')
  return tr(`perk_description_short_${[3, 6, 9, 12, 15].includes(perk) ? 'AvatarOfVocation' : id}`)
}

/** A conviction perk's name, long and short ("Augmented Fierce Berserk", "Aug. Fierce Berserk"). */
export function mediumPerkName(perk: number, revelation?: number): [string, string] {
  if (perk >= 0 && perk <= 4) {
    const name = tr('resistance_for_damge_type', PERK_ELEMENTS[perk]!.map((e) => tr(`damagetype_${ELEMENT_IDS[e]}`)).join(tr('connecting_and')))
    return [name, name]
  }
  const name = tr(MEDIUM_PERK_IDS[perk] ?? 'dummy_unknown')
  if (isAugmentedPerk(perk)) return [tr('perk_name_prefix_augmentation', name), tr('perk_name_prefix_augmentation_short', name)]
  if (perk === MASTERY_INCREASE_PERK) {
    const r = revelation != null ? largePerkName(revelation) : ''
    return [tr('perk_name_MasteryIncrease', r), tr('perk_name_MasteryIncrease_short', r)]
  }
  return [name, name]
}

/** One full slice's effect ("+1 Weapon Skill Boost"), or the name alone for a perk without a number. */
export function mediumPerkEffect(perk: number, revelation?: number): string {
  const [name] = mediumPerkName(perk, revelation)
  const pct = (v: string | number) => tr('skill_wheel_dialog_perk_percent_bonus_effect_format', v)
  if (perk <= 3) return `${pct(2)} ${name}`
  if (perk === 4) return `${pct(1)} ${tr('perk_split_name_ResistanceHolyDeath_holy')} · ${pct(1)} ${tr('perk_split_name_ResistanceHolyDeath_death')}`
  if (perk === 5) return `${pct('0.25')} ${name}`
  if (perk === 6) return `${pct('0.75')} ${name}`
  if ([7, 15, 34, 37, 40].includes(perk)) return `+1 ${name}`
  if (perk === MASTERY_INCREASE_PERK) return `+125 ${name}`
  return name
}

/** The summed effect of a conviction perk over its `count` full slices (as the summary shows it). */
export function mediumPerkTotal(perk: number, count: number): string {
  if (perk <= 3) return `+${count * 2}%`
  if (perk === 4) return `+${count}% / +${count}%`
  if (perk === 5) return `+${trimmed(count * 0.25)}%`
  if (perk === 6) return `+${trimmed(count * 0.75)}%`
  if ([7, 15, 34, 37, 40].includes(perk)) return `+${count}`
  if (perk === MASTERY_INCREASE_PERK) return `+${count * 125}`
  if (isAugmentedPerk(perk)) return roman(Math.min(count, 2))
  return ''
}

const GROUP_NAMES: Record<number, string> = {
  1: 'spell_attack', 2: 'spell_healing', 3: 'spell_support', 4: 'spellcooldown_spell_special', 5: 'spellcooldown_spell_conjure',
  6: 'spellcooldown_spell_crippling', 7: 'spellcooldown_spell_focus', 8: 'spellcooldown_spell_ultimate_strikes',
  9: 'spellcooldown_spell_great_beams', 10: 'spellcooldown_spell_bursts_of_nature', 11: 'spellcooldown_spell_stance',
}

/** One spell augmentation's line ("+10% Base Damage"). */
export function augmentationDescription(value: number, spellId: number, augType: number, short = false): string {
  const spell = SPELLS[spellId]
  if (!spell) return tr('dummy_unknown')
  const pct = (v: number) => trimmed(v * 100, 2)
  switch (augType) {
    case 1: return tr('augmentation_description_mana_costs', value)
    case 2: return tr('augmentation_description_percentage_damage', pct(value))
    case 3: return tr('augmentation_description_percentage_healing', pct(value))
    case 4: return tr('augmentation_description_duration')
    case 5: return value !== 1 ? tr('augmentation_description_chain_length_plural', value) : tr('augmentation_description_chain_length_singular', 1)
    case 6: return tr('augmentation_description_cooldown', value)
    case 7: return tr('augmentation_description_secondary_group_cooldown', tr(GROUP_NAMES[spell[1]] ?? 'dummy_unknown'), value)
    case 8: case 11: return tr('augmentation_description_affected_area')
    case 9: return tr('augmentation_description_sap_strength', value)
    case 10: return tr('augmentation_description_sap_range', value)
    case 12: return tr('augmentation_description_boosted_effect')
    case 13: return tr('augmentation_description_skill_increase', spellId === 0x139 ? tr('distance_fighting').toLowerCase() : '', value)
    case 14: return tr('augmentation_description_life_leech', value)
    case 15: return tr('augmentation_description_mana_leech', value)
    case 16: return tr(short ? 'augmentation_description_critical_damage_short' : 'augmentation_description_critical_damage', pct(value))
    case 17: return tr('augmentation_description_critical_chance', pct(value))
    case 18: return tr('augmentation_description_mean_damage')
    case 19: return tr('augmentation_description_shape')
    case 20: return tr('augmentation_description_delay', Math.abs(value))
    case 21: return tr('augmentation_description_nextautoattackreduction', pct(-value))
    default: return tr('dummy_unknown')
  }
}

/** An augmented conviction perk's two levels, each its augmentations' lines. */
export function augmentationLevels(perk: number): [string, string] {
  const levels: [string[], string[]] = [[], []]
  for (const [p, level, augType, spellId, value] of PERK_AUGMENTATIONS)
    if (p === perk) levels[level - 1]!.push(augmentationDescription(value, spellId, augType))
  const special = perk === 26 ? 'AugSpecialSpells' : perk === 29 ? 'AugForkedSpells' : perk === 27 ? 'AugFocusSpells' : null
  const tail = special ? ` ${tr(`perk_description_${special}_special`)}` : ''
  return [levels[0].join('; ') + tail, levels[1].join('; ') + tail]
}

/** A conviction perk's description lines (the augmented ones get their two levels). */
export function mediumPerkDescription(perk: number): string[] {
  if (isAugmentedPerk(perk)) return augmentationLevels(perk)
  switch (perk) {
    case 7: return [tr('perk_description_SkillBonusAxeClubSword')]
    case 8: return [tr('perk_description_BattleInstinct', 6, 1, 5, 8)]
    case 9: return [tr('perk_description_BattleHealing', '10')]
    case 16: return [tr('perk_description_BallisticMastery', 10, 4)]
    case 17: return [tr('perk_description_PositionalTactics', 3, 3, 3)]
    case 23: return [tr('perk_description_FocusMastery', 35, 12, 2)]
    case 28: return [tr('perk_description_HealingLink', 25)]
    case 35: return [tr('perk_description_RunicMastery', 25, 10, 20)]
    case 37: return [tr('perk_description_VesselNode', 1)]
    case 38: return [tr('perk_description_Sanctuary', 10, 2)]
    case 39: return [tr('perk_description_GuidingPresence')]
    case MASTERY_INCREASE_PERK: return [tr('perk_description_MasteryIncrease')]
    default: return []
  }
}

/** Three stage values, the reached stage's highlighted (client rich text). */
function stageValues(values: [string | number, string | number, string | number], stage: number): string {
  const c = (s: number) => (stage === s ? '#ffffff' : '#3f3f3f')
  return tr('skill_wheel_dialog_large_perk_effect_values_format', values[0], c(1), values[1], c(2), values[2], c(3))
}
const percents = (a: number, b: number, c: number, stage: number) => stageValues([`${a}%`, `${b}%`, `${c}%`], stage)

function compactMinutes(minutes: number): string {
  if (minutes < 60) return tr('time_minutes_short', minutes)
  if (minutes % 60 < 1) return tr('time_hour_short', minutes / 60)
  return tr('time_hours_and_minutes_short', Math.floor(minutes / 60), minutes % 60)
}

/** A revelation perk's full text with its three stages, the reached one highlighted (client rich text). */
export function largePerkDetails(perk: number, stage: number): string {
  const cd = (spellId: number, step: number) => {
    const s = SPELLS[spellId]?.[2] ?? 0
    return stageValues([s, s - step, s - 2 * step], stage)
  }
  switch (perk) {
    case 0: return tr('perk_description_GiftOfLife', percents(20, 25, 30, stage), 60, stageValues([compactMinutes(1800), compactMinutes(1200), compactMinutes(600)], stage))
    case 1: return tr('perk_description_ExecutionersThrow', stageValues([2, 3, 4], stage), percents(100, 125, 150, stage), 30, cd(0x105, 4))
    case 2: return tr('perk_description_CombatMastery', percents(14, 12, 10, stage), percents(14, 12, 10, stage))
    case 3: case 6: case 9: case 12: case 15: {
      const minutes = Math.floor((SPELLS[0x108]?.[2] ?? 7200) / 60)
      return tr('perk_description_AvatarOfVocation', 15, percents(5, 10, 15, stage), percents(5, 10, 15, stage), stageValues([minutes, minutes - 30, minutes - 60], stage))
    }
    case 4: return tr('perk_description_DivineGrenade', cd(0x102, 6))
    case 5: return tr('perk_description_DivineEmpowerment', cd(0x10c, 4), percents(8, 10, 12, stage))
    case 7: return tr('perk_description_BeamMastery', percents(25, 40, 70, stage), 1, 3, percents(10, 12, 14, stage), percents(30, 36, 42, stage))
    case 8: return tr('perk_description_LordOfDestruction', percents(2, 3, 4, stage), percents(2, 3, 4, stage), percents(15, 25.5, 30, stage))
    case 10: return tr('perk_description_TwinBursts', percents(20, 40, 60, stage), 60, cd(0x106, 4))
    case 11: return tr('perk_description_BlessingOfTheGrove', percents(5, 7.5, 10, stage))
    case 13: return tr('perk_description_SpiritualOutburst', cd(0x127, 4), percents(37.5, 50, 62.5, stage))
    case 14: return tr('perk_description_Ascetic', percents(1, 2, 3, stage), percents(100, 200, 300, stage))
    default: return tr('dummy_unknown')
  }
}

export const stageName = (stage: number) => tr(`skill_wheel_dialog_perk_level_${Math.max(0, Math.min(3, stage))}`)

// ---- mods ---------------------------------------------------------------------------------------

/** A basic stat's name (0..8 resistances, 9 mitigation, 10 hit points, 11 mana, 12 capacity). */
export function basicStatName(stat: number): string {
  if (stat >= 0 && stat < 9) return tr('resistance_for_damge_type', tr(`damagetype_${DAMAGE_TYPES[stat]}`))
  return tr(['mitigation_multiplier', 'hit_points', 'mana', 'capacity'][stat - 9] ?? 'dummy_unknown')
}

/** A basic stat's value as the summary shows it. */
export function basicStatValue(stat: number, value: number): string {
  if (stat < 9) return `${signed(value, trimmed(value))}%`
  if (stat === 9) return `${en(value, 2)}%`
  return signed(value, en(Math.trunc(value)))
}

/** A basic mod's effect lines at a grade for a vocation ("+1% Physical Resistance"). */
export function basicModLines(mod: number, voc: Vocation, grade: number): string[] {
  return (BASIC_MODS[mod] ?? []).map(([stat, values]) => `${basicStatValue(stat, values[voc]![grade]!)} ${basicStatName(stat)}`)
}

/** A basic mod's short name: its stats joined. */
export const basicModName = (mod: number) => (BASIC_MODS[mod] ?? []).map(([stat]) => basicStatName(stat)).join(' / ')

/** A supreme mod's name: the stat, "Aug. <spell>" or "RM <revelation perk>". */
export function supremeModName(mod: number, long = false): string {
  const cat = supremeCategory(mod)
  if (cat === 0) return tr('dodge')
  if (cat === 1) return tr('skill_wheel_critical_extra_damage')
  if (cat === 2) return tr('life_leech')
  if (cat === 3) return tr('mana_leech')
  if (cat === 4) {
    const spell = SPELLS[supremeAugmentations(mod)[0]?.[1] ?? -1]
    if (!spell) return tr('dummy_unknown')
    return tr(long ? 'perk_name_prefix_augmentation' : 'perk_name_prefix_augmentation_short', spell[0])
  }
  if (cat === 5) {
    const perk = largePerkName(revelationMasteryPerk(mod))
    return long ? `${tr('skillwheel_gem_mod_revelation_mastery_label')} ${perk}` : tr('skillwheel_gem_mod_revelation_mastery_prefix_short', perk)
  }
  return tr('dummy_unknown')
}

/** A supreme mod's effect lines at a grade. */
export function supremeModLines(mod: number, grade: number): string[] {
  const cat = supremeCategory(mod)
  if (cat >= 0 && cat <= 3) return [`+${trimmed(supremeStatValue(mod, grade))}% ${supremeModName(mod)}`]
  if (cat === 4) {
    const lines = supremeAugmentations(mod)
      .filter(([, , , values]) => values[grade] !== 0)
      .map(([, spellId, augType, values]) => augmentationDescription(values[grade]!, spellId, augType, true))
    if (isMomentumMod(mod) && momentumByGrade(grade) > 0) lines.push(tr('augmentation_description_momentum', momentumByGrade(grade)))
    return lines
  }
  if (cat === 5) return [tr('skillwheel_gem_mod_revelation_mastery', largePerkName(revelationMasteryPerk(mod)), revelationMasteryBonus(grade))]
  return [tr('dummy_unknown')]
}

/** A summed augmentation's value as the summary shows it. */
export function augmentationValue(augType: number, value: number): string {
  if (augType === 2 || augType === 3 || augType === 16 || augType === 17) return `+${trimmed(value * 100)}%`
  if (augType === 6) return `${value}s`
  if (augType === 1) return `${value}`
  if (augType === 5 || augType === 10) return `+${value}`
  if (augType === 14 || augType === 15) return `+${trimmed(value)}%`
  return roman(Math.max(1, Math.round(value)))
}

export const gemQualityName = (quality: number) =>
  [tr('skill_wheel_atelier_gem_quality_filter_lesser'), tr('skill_wheel_atelier_gem_quality_filter_regular'), tr('skill_wheel_atelier_gem_quality_filter_greater')][quality] ?? ''
