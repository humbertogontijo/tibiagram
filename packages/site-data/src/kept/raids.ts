/**
 * Raids TibiaWiki doesn't list as a section with creatures on an "<Area> Raids" page, so the scraper
 * doesn't bring them: the ones that come to many towns (its "Raid" page, Global Raids), one per town,
 * and two whose section names the creatures only in prose, or not at all.
 */
import type { WikiRaid } from '@tibiagram/tibia-wiki/raids'

type Town = [town: string, area: string]
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const raid = (area: string, name: string, message: string, creatures: string[], more: Partial<WikiRaid> = {}): WikiRaid => ({
  slug: slug(`${area}${name}`),
  name,
  area,
  subarea: null,
  messages: [message],
  messageAt: [0],
  creatures,
  event: null,
  ...more,
})

const TOWNS: Town[] = [
  ["Ab'Dendriel", "Ab'Dendriel"],
  ['Ankrahmun', 'Southern Darama'],
  ['Carlin', 'Carlin'],
  ['Darashia', 'Northern Darama'],
  ['Edron', 'Edron'],
  ['Kazordoon', 'Kazordoon'],
  ['Liberty Bay', 'Vandura'],
  ['Port Hope', 'Tiquanda'],
  ['Svargrond', 'Hrodmir'],
  ['Thais', 'Thais'],
  ['Yalahar', 'Yalahar'],
]

/** The town itself as Observer names it, as for the wiki's other raids on a town ("Rat Plague in Thais"). Edron has no such subarea. */
const inTown = (town: string): Partial<WikiRaid> => (town === 'Edron' ? {} : { subarea: town === 'Yalahar' ? 'Yalahar Centre' : `${town} City` })

export const KEPT_RAIDS: WikiRaid[] = [
  // December 20 to 28.
  ...[...TOWNS, ['Rathleton', 'Oramond'] as Town, ['Venore', 'Venore'] as Town].map(([town, area]) =>
    raid(area, `Grynch Clan Goblins in ${town}`, `Goblins of the infamous Grynch Clan are invading ${town} to steal all presents, beware!`, ['Grynch Clan Goblin'], { event: 'Christmas', ...inTown(town) }),
  ),
  // April.
  ...TOWNS.map(([town, area]) =>
    raid(area, `Undead Jesters in ${town}`, `Oh no! ${town} beware! All bad entertainers are returning from their graves to haunt their audience once again!`, ['Undead Jester'], { event: 'Month of Pranks', ...inTown(town) }),
  ),
  // June.
  raid('Edron', 'Dryads in Cormaya', 'Dryads have returned to protect their tree gardens underneath Cormaya.', ['Dryad'], { event: 'Flower Month', subarea: 'Dryad Gardens' }),
  raid('Edron', 'Dryads north of Edron', 'Dryads have returned to protect the forest north of Edron.', ['Dryad'], { event: 'Flower Month' }),
  raid('Carlin', 'Dryads in the Fields of Glory', "Dryads have returned to protect the northern forests near Ab'Dendriel.", ['Dryad'], { event: 'Flower Month', subarea: 'Fields of Glory' }),
  raid('Tiquanda', 'Dryads in Tiquanda', 'Dryads have returned to protect the jungle of Tiquanda.', ['Dryad'], { event: 'Flower Month' }),

  raid('Kazordoon', 'Minotaur Raid in Kazordoon Mines', 'Kaplar! Flee before it is too late! Minos in the Kazordoon Mines!', ['Minotaur Archer', 'Minotaur Guard'], { subarea: 'Horned Fox Lair' }),
  // Observer announces it as a raid; the wiki's section lists no creatures.
  raid('Carlin', "Nimmersatt's Lair", 'The dragon Nimmersatt is distracted! Help to breach its lair! Join the heist at the coast north of Carlin!', [], {
    subarea: 'Ice Islands',
    messages: [
      'The dragon Nimmersatt is distracted! Help to breach its lair! Join the heist at the coast north of Carlin!',
      'Nimmersatts lair is opened! The heist has ended!',
    ],
    messageAt: [0, null],
  }),
  // The wiki doesn't say which djinns.
  raid('Northern Darama', 'Djinn Raid', "There is a sudden rise in djinn population in Kha'zeel!", [], {
    subarea: "Ashta'daramai",
    messages: ["There is a sudden rise in djinn population in Kha'zeel!", "Djinnvasion in Ashta'daramai!", "Djinnvasion in Mal'ouquah!"],
    messageAt: [0, 300, 400],
  }),
]
