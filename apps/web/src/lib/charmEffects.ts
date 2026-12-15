/**
 * What each charm does at grades I–III, from the table compiled into the game client (by client
 * charm id: our catalog's `gid`): the description with `{}` for the grade's percentage, and the
 * percentages (×100) of grades I, II and III.
 */
const EFFECTS: Record<number, readonly [string, readonly [number, number, number]]> = {
  0: ["Your attacks have a {}% chance to deal physical damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  1: ["Your attacks have a {}% chance to deal fire damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  2: ["Your attacks have a {}% chance to deal earth damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  3: ["Your attacks have a {}% chance to deal ice damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  4: ["Your attacks have a {}% chance to deal energy damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  5: ["Your attacks have a {}% chance to deal death damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  6: ['Your attacks have a {}% chance to paralyse the target for 10 seconds.', [600, 900, 1200]],
  7: ['Each time you take damage, you have a {}% chance to reflect it back to the aggressor.', [500, 1000, 1100]],
  8: ['Grants a {}% chance to dodge an attack.', [500, 1000, 1100]],
  9: ["Each time you're hit, you have a {}% chance to trigger a burst of adrenaline, boosting your speed by 150% for 10 seconds.", [600, 900, 1200]],
  10: ['After being attacked, you have a {}% chance to paralyse the aggressor for 10 seconds.', [600, 900, 1200]],
  11: ["Each time you're hit, you have a {}% chance to cleanse one random negative status effect and gain temporary immunity to it for 11 seconds.", [600, 900, 1200]],
  12: ['Blesses you, reducing skill and experience loss by {}% when killed by the chosen creature.', [600, 900, 1200]],
  13: ['Increases your chance of successfully skinning/dusting a skinnable/dustable creature by {}%.', [6000, 9000, 12000]],
  14: ['Gutting the creature yields {}% more creature products.', [600, 900, 1200]],
  15: ['Adds +{}% critical hit chance.', [400, 800, 900]],
  16: ["Your attacks have a {}% chance to deal holy damage equal to 5% of the target's initial hit points.", [500, 1000, 1100]],
  17: ['Increases your current life leech by {}%.', [160, 240, 320]],
  18: ['Increases your current mana leech by {}%.', [80, 120, 160]],
  19: ['Adds +{}% critical extra damage.', [2000, 4000, 4400]],
  20: ['Your attacks have a {}% chance to prevent creatures from fleeing due to low health for 30 seconds.', [3000, 4500, 6000]],
  21: ['{}% chance to gain mana instead of losing it when taking mana drain damage.', [2000, 3000, 4000]],
  22: ['Killing a monster has {}% chance to deal physical damage equal to 15% of its maximum health to all monsters in a small radius.', [1000, 2000, 2200]],
  23: ['Your attacks have a {}% chance to deal damage equal to 5% of your maximum health.', [500, 1000, 1100]],
  24: ['Your attacks have a {}% chance to deal damage equal to 2.5% of your maximum mana.', [500, 1000, 1100]],
}

/** A percentage ×100 as the client writes it: 1100 → "11", 160 → "1.6", 125 → "1.25". */
function percent(x100: number): string {
  const whole = Math.trunc(x100 / 100)
  const rest = x100 % 100
  if (!rest) return String(whole)
  return `${whole}.${rest % 10 === 0 ? rest / 10 : String(rest).padStart(2, '0')}`
}

/** The charm's effect at `grade` (1–3), or null for a charm the client doesn't know. */
export function charmEffect(gid: number | undefined, grade: number): string | null {
  const e = gid == null ? undefined : EFFECTS[gid]
  if (!e) return null
  const g = Math.max(1, Math.min(3, grade))
  return e[0].replace('{}', percent(e[1][g - 1]!))
}
