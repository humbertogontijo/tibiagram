/**
 * The Cyclopedia's charm tab art, from the official Tibia client's `graphics_resources.rcc`: the
 * charm icon strip (one 32 px icon per charm, indexed as the client's charm id, our catalog's
 * `gid`), the grade frames I–III drawn behind an unlocked charm, the Major / Minor tab icons and the
 * charm point and Minor Charm Echo currency icons.
 *
 * Writes `apps/web/public/charms/*.png`.
 *
 * Usage: `bun run charms [path to Tibia client or assets dir]`
 *        (default: auto-detected official Tibia client installation, or `TIBIA_CLIENT_DIR`).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveClientAssets } from './clientPath'
import { binaryDir, readRcc } from './qt'

const { assetsDir } = resolveClientAssets(process.argv[2])
const OUT = join(import.meta.dir, '..', '..', '..', 'apps', 'web', 'public', 'charms')

const IMAGES = [
  'monster-bonus-effects',
  'backdrop_charmgrade1',
  'backdrop_charmgrade2',
  'backdrop_charmgrade3',
  'icon-charms-major',
  'icon-charms-minor',
  'charm-points',
  'minor-charm-echoes',
]

const rcc = readRcc(readFileSync(join(binaryDir(assetsDir), 'graphics_resources.rcc')))
mkdirSync(OUT, { recursive: true })
for (const name of IMAGES) {
  const file = rcc.get(`images/${name}.png`)
  if (!file) throw new Error(`images/${name}.png not in graphics_resources.rcc`)
  writeFileSync(join(OUT, `${name}.png`), file)
}
console.log(`${IMAGES.length} images → ${OUT}`)
