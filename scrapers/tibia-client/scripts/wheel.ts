/**
 * The Wheel of Destiny planner's strings and art, from the official Tibia client: the English texts
 * from `client.en.qm` (the client's own wording for perks, mods, augmentations and the dialog) and
 * the wheel's images from `graphics_resources.rcc` (backdrops, vocation outlines, corners, icon
 * strips). The numeric tables are `apps/web/src/lib/wheel/tables.ts`.
 *
 * Writes `apps/web/src/lib/wheel/strings.json` and `apps/web/public/wheel/*.png`.
 *
 * Usage: `bun run wheel [path to Tibia client or assets dir]`
 *        (default: auto-detected official Tibia client installation, or `TIBIA_CLIENT_DIR`).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { resolveClientAssets } from './clientPath'
import { binaryDir, readQm, readRcc } from './qt'

const { assetsDir } = resolveClientAssets(process.argv[2])
const WEB = join(import.meta.dir, '..', '..', '..', 'apps', 'web')
const STRINGS_OUT = join(WEB, 'src', 'lib', 'wheel', 'strings.json')
const IMAGES_OUT = join(WEB, 'public', 'wheel')

/** The ids the planner reads, by prefix or exactly. */
const PREFIXES = [
  'perk_name_',
  'perk_description_',
  'perk_split_name_',
  'spell_name_',
  'augmentation_description_',
  'damagetype_',
  'spellcooldown_spell_',
  'skill_wheel_',
  'skillwheel_',
]
const IDS = [
  'dummy_unknown',
  'count_slash_total',
  'subentry_prefix',
  'resistance_for_damge_type',
  'connecting_and',
  'hit_points',
  'mana',
  'capacity',
  'mitigation_multiplier',
  'mitigation_multiplier_short',
  'dodge',
  'life_leech',
  'mana_leech',
  'momentum_caption',
  'damage_and_healing',
  'distance_fighting',
  'spell_attack',
  'spell_healing',
  'spell_support',
  'time_minutes_short',
  'time_hour_short',
  'time_hours_and_minutes_short',
]

/**
 * The wheel's images (`images/skillwheel/<name>.png`, or a full path for the client's shared
 * ones), served as `wheel/<file name>`.
 */
const IMAGES = [
  'backdrop_skillwheel',
  'backdrop_skillwheel_front_knight',
  'backdrop_skillwheel_front_paladin',
  'backdrop_skillwheel_front_sorc',
  'backdrop_skillwheel_front_druid',
  'backdrop_skillwheel_front_monk',
  ...['TL', 'TR', 'BL', 'BR'].flatMap((q) => [
    `backdrop_skillwheel_largebonus_${q}`,
    `backdrop_skillwheel_largebonus_light_${q}`,
    ...[0, 1, 2, 3].map((s) => `backdrop_skillwheel_largebonus_front${s}_${q}`),
  ]),
  'marker_largeperk',
  'icons-skillwheel-mediumperks',
  'icons-skillwheel-smallperks',
  'icons-skillwheel-largeperks',
  'icons-skillwheel-basicmods',
  'icons-skillwheel-suprememods',
  'icon-augmentation1-active',
  'icon-augmentation1-inactive',
  'icon-augmentation2-active',
  'icon-augmentation2-inactive',
  'icon-modgrade1',
  'icon-modgrade2',
  'icon-modgrade3',
  'icon-modgrade4',
  'icon-gematelier',
  'icon-fragmentworkshop',
  'icon-skillwheel-selection',
  'icon-gem-socketed',
  'icon-fragments-lesser',
  'icon-fragments-greater',
  'backdrop_skillwheel_socket_active',
  'icons-skillwheel-sockets',
  'backdrop_modgrades',
  'icon-spelldamage',
  'icon-jumptargets',
  'icon-cooldown-reduction',
  'icon-range',
  'icon-crit',
  'images/icon-summary',
]

const bin = binaryDir(assetsDir)

const qm = readQm(readFileSync(join(bin, 'client.en.qm')))
const strings: Record<string, string> = {}
for (const [id, text] of [...qm].sort(([a], [b]) => a.localeCompare(b)))
  if (IDS.includes(id) || PREFIXES.some((p) => id.startsWith(p))) strings[id] = text
const missing = IDS.filter((id) => !(id in strings))
if (missing.length) console.warn(`missing strings: ${missing.join(', ')}`)
mkdirSync(dirname(STRINGS_OUT), { recursive: true })
writeFileSync(STRINGS_OUT, JSON.stringify(strings, null, 1) + '\n')
console.log(`${Object.keys(strings).length} strings → ${STRINGS_OUT}`)

const rcc = readRcc(readFileSync(join(bin, 'graphics_resources.rcc')))
mkdirSync(IMAGES_OUT, { recursive: true })
for (const name of IMAGES) {
  const path = name.includes('/') ? `${name}.png` : `images/skillwheel/${name}.png`
  const file = rcc.get(path)
  if (!file) throw new Error(`${path} not in graphics_resources.rcc`)
  writeFileSync(join(IMAGES_OUT, path.slice(path.lastIndexOf('/') + 1)), file)
}
console.log(`${IMAGES.length} images → ${IMAGES_OUT}`)
