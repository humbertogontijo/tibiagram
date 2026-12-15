/**
 * The imbuement tool's art, from the official Tibia client's `graphics_resources.rcc`: the
 * imbuing window's icon strip (one 64 px icon per imbuement and tier, indexed as the server's
 * `iconid`), the tier buttons' icons, the imbue button, an empty imbuement slot and the arrow
 * between materials and button.
 *
 * Writes `apps/web/public/imbuing/*.png`.
 *
 * Usage: `bun run imbuing [path to Tibia client or assets dir]`
 *        (default: auto-detected official Tibia client installation, or `TIBIA_CLIENT_DIR`).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveClientAssets } from './clientPath'
import { binaryDir, readRcc } from './qt'

const { assetsDir } = resolveClientAssets(process.argv[2])
const OUT = join(import.meta.dir, '..', '..', '..', 'apps', 'web', 'public', 'imbuing')

const IMAGES = [
  'images/imbuing/imbuement-icons',
  'images/imbuing/icon-imbuementlevel-basic',
  'images/imbuing/icon-imbuementlevel-intricate',
  'images/imbuing/icon-imbuementlevel-powerful',
  'images/imbuing/imbuing-icon-imbue-active',
  'images/imbuing/imbuing-icon-imbue-disabled',
  'images/imbuing/imbuing-slot-empty',
  'images/skin/classic/indicator-arrowright',
]

const rcc = readRcc(readFileSync(join(binaryDir(assetsDir), 'graphics_resources.rcc')))
mkdirSync(OUT, { recursive: true })
for (const path of IMAGES) {
  const file = rcc.get(`${path}.png`)
  if (!file) throw new Error(`${path}.png not in graphics_resources.rcc`)
  writeFileSync(join(OUT, `${path.slice(path.lastIndexOf('/') + 1)}.png`), file)
}
console.log(`${IMAGES.length} images → ${OUT}`)
