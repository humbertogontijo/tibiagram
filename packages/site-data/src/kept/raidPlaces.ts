/**
 * Where a TibiaWiki raid happens in Observer's terms, for the pages that don't say: their name or
 * broadcast does. By raid slug. Raids whose place is only a guess ("Skunk Raid in Edron") aren't here.
 */
type RaidPlace = { area?: string; subarea: string }

/** The wiki keeps Rookgaard apart; to Observer it is a subarea of Thais. */
const ROOKGAARD: RaidPlace = { area: 'Thais', subarea: 'Rookgaard' }

export const RAID_PLACES: Record<string, RaidPlace> = {
  rookgaardratplagueinrookgaard: ROOKGAARD,
  rookgaardapprenticeshenginminotaurhell: ROOKGAARD,
  rookgaardmunsterinrookgaardsewer: ROOKGAARD,
  rookgaardrottieinthekatanaquestroom: ROOKGAARD,
  rookgaardrottieinpoisonspidercave: ROOKGAARD,
  rookgaardteleskorinpremiumaccountarea: ROOKGAARD,

  edronskunkraidinstonehome: { subarea: 'Stonehome' },
  edronghoulraidinstonehome: { subarea: 'Stonehome' },
  edrondwarfsoldierraidincormaya: { subarea: 'Cormaya' },
  krailoscrystalcrusheranddrillwormraidinthemines: { subarea: 'Krailos Mines' },
  southerndaramadragonraidindragonlair: { subarea: "Kha'zeel Dragon Lairs" },
  thaisinsectoidscoutongreenshorefarms: { subarea: 'Greenshore' },
  vandurathulincalassa: { subarea: 'Calassa' },
  vanduragrandfathertridianinthecultscave: { subarea: 'Vandura Cultist Hideout' },
  vanduradiblisonnargor: { subarea: 'Nargor' },
}
