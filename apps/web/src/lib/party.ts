/**
 * Party experience sharing (TibiaWiki "Shared Experience"): the lowest level in a party must be at
 * least two thirds of the highest.
 */

/** The levels that can share experience with `level`: [lowest, highest]. */
export function shareRange(level: number): [number, number] {
  return [Math.ceil((level * 2) / 3), Math.floor((level * 3) / 2)]
}

/** The game's base vocation of a vocation name ("Elite Knight" → "Knight"; "None" for none). */
export function baseVocationOf(v: string): string {
  return ['Knight', 'Paladin', 'Sorcerer', 'Druid', 'Monk'].find((x) => v.includes(x)) ?? 'None'
}
