/** Map floors as the game numbers them (0 highest, 7 ground, 15 deepest), and their names. */
import type { useT } from '../../i18n'
import { MINIMAP_BOUNDS, minimapPath } from '@tibiagram/shared/siteData'
import { assetUrl } from '../../lib/paths'

/** The floor images' top-left tile and size (1 px a tile). */
export const MAP_BOUNDS = MINIMAP_BOUNDS
/** Floor `z`'s minimap image, built from a minimap export (`scrapers/tibia-client`'s `minimap`). */
export const floorImageUrl = (z: number) => assetUrl(minimapPath(z))

export const GROUND = 7

/** "7 · ground", "5 · +2 up", "9 · −2 down". */
export const floorLabel = (t: ReturnType<typeof useT>, z: number) =>
  z === GROUND ? t('map.ground', { z }) : z < GROUND ? t('map.above', { z, n: GROUND - z }) : t('map.below', { z, n: z - GROUND })
