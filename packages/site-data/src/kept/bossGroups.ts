/**
 * Groups of world spawns players look for together, for the spawn chances tool's filter, by the
 * names TibiaWiki gives them. Kept by hand since 2026-12-15, from TibiaWiki:
 * - pits: the Pits of Inferno bosses ("The Pits of Inferno Quest"), linked to that quest.
 * - vampireLords: the bosses that drop a Vampire Lord Token ("Vampire Lord Token", dropped by).
 * - archdemons: the world spawns in "Category:Archdemons".
 * - rookgaard: the bosses whose location is Rookgaard (their pages' location).
 * - vengoth: the shadows summoned in Vengoth Castle (their pages' location).
 * A name the kill statistics don't track is left out when the file is built, and logged.
 */
export const BOSS_GROUPS: readonly { id: string; names: readonly string[]; quest?: string }[] = [
  {
    id: 'pits',
    names: ['Countess Sorrow', 'Dracola', 'Massacre', 'Mr. Punish', 'The Handmaiden', 'The Imperor', 'The Plasmother'],
    quest: 'the_pits_of_inferno',
  },
  { id: 'vampireLords', names: ['Arachir the Ancient One', 'Diblis the Fair', 'Sir Valorcrest', 'The Pale Count', 'Zevelon Duskbringer'] },
  { id: 'archdemons', names: ['Ghazbaran', 'Morgaroth'] },
  { id: 'rookgaard', names: ['Apprentice Sheng', 'Munster', 'Rottie the Rotworm', 'Teleskor'] },
  { id: 'vengoth', names: ['Shadow of Boreth', 'Shadow of Lersatio', 'Shadow of Marziel'] },
]
