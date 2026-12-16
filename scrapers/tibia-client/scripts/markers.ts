/**
 * The map's markers: the minimap marks (an icon, often a note) from a minimap export's
 * `minimapmarkers.bin`, as the client keeps it or as tibiamaps.io's `minimap-with-markers.zip`
 * ships it, and the client's marker icons (`images/minimap/markers.png` in `graphics_resources.rcc`:
 * one 11 px icon per marker kind, in id order).
 *
 * `minimapmarkers.bin` is a run of length-prefixed protobuf messages, one per marker (field 1):
 * position (1: { 1 x, 2 y, 3 z }), icon (2), note (3).
 *
 * Writes `data/minimap/markers.json` (`[x, y, z, icon, note]`, by floor, row, column) and
 * `apps/web/public/map/markers.png`.
 *
 * Usage: `bun run markers <minimapmarkers.bin, minimap folder or .zip> [path to Tibia client]`
 *        (default: `TIBIA_MINIMAP`, else the macOS client's minimap folder; the client auto-detected).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { resolveClientAssets } from './clientPath'
import { binaryDir, readRcc } from './qt'

const ROOT = join(import.meta.dir, '..', '..', '..')
const OUT = join(ROOT, 'data', 'minimap', 'markers.json')
const ICONS = join(ROOT, 'apps', 'web', 'public', 'map', 'markers.png')
const FILE = 'minimapmarkers.bin'

const arg = process.argv[2] ?? process.env.TIBIA_MINIMAP ?? join(homedir(), 'Library/Application Support/Tibia/Tibia/minimap')
if (!existsSync(arg)) throw new Error(`${arg}: not found; pass ${FILE}, a minimap folder or a .zip`)

/** The marker file's bytes: `arg` itself, the one in the folder, or the one in the .zip. */
function markerBytes(): Buffer {
  if (statSync(arg).isDirectory()) return readFileSync(join(arg, FILE))
  if (!arg.endsWith('.zip')) return readFileSync(arg)
  const dir = mkdtempSync(join(tmpdir(), 'markers-'))
  try {
    const r = spawnSync('unzip', ['-q', '-o', '-j', arg, `*${FILE}`, '-d', dir], { stdio: 'inherit' })
    if (r.status !== 0) throw new Error(`${arg}: no ${FILE}`)
    return readFileSync(join(dir, FILE))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

type Marker = [x: number, y: number, z: number, icon: number, note: string]

/** Every marker in a `minimapmarkers.bin`. */
function readMarkers(buf: Buffer): Marker[] {
  let i = 0
  const varint = (b: Buffer) => {
    let r = 0
    for (let s = 0; ; s += 7) {
      const c = b[i++]!
      r += (c & 0x7f) * 2 ** s
      if (!(c & 0x80)) return r
    }
  }
  /** The fields of the message in `b[from, to)`: varints as numbers, the rest as bytes. */
  const fields = (b: Buffer, from: number, to: number) => {
    const out = new Map<number, number | Buffer>()
    i = from
    while (i < to) {
      const tag = varint(b)
      if ((tag & 7) === 0) out.set(tag >> 3, varint(b))
      else if ((tag & 7) === 2) {
        const len = varint(b)
        out.set(tag >> 3, b.subarray(i, (i += len)))
      } else throw new Error(`${FILE}: wire type ${tag & 7} at ${i}`)
    }
    return out
  }
  const out: Marker[] = []
  let at = 0
  while (at < buf.length) {
    i = at
    const tag = varint(buf)
    const len = varint(buf)
    const start = i
    at = start + len
    if (tag !== ((1 << 3) | 2)) continue
    const m = fields(buf, start, at)
    const pos = m.get(1)
    if (!(pos instanceof Buffer)) continue
    const p = fields(pos, 0, pos.length)
    const note = m.get(3)
    out.push([Number(p.get(1) ?? 0), Number(p.get(2) ?? 0), Number(p.get(3) ?? 0), Number(m.get(2) ?? 0), note instanceof Buffer ? note.toString('utf8').trim() : ''])
  }
  return out
}

const markers = readMarkers(markerBytes()).sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0])
if (markers.length < 100) throw new Error(`${arg}: only ${markers.length} markers`)
mkdirSync(join(ROOT, 'data', 'minimap'), { recursive: true })
writeFileSync(OUT, JSON.stringify({ source: basename(arg), markers }) + '\n')

const { assetsDir } = resolveClientAssets(process.argv[3])
const rcc = readRcc(readFileSync(join(binaryDir(assetsDir), 'graphics_resources.rcc')))
const icons = rcc.get('images/minimap/markers.png')
if (!icons) throw new Error('images/minimap/markers.png not in graphics_resources.rcc')
mkdirSync(join(ICONS, '..'), { recursive: true })
writeFileSync(ICONS, icons)
console.log(`markers: ${markers.length} (${markers.filter((m) => m[4]).length} with a note) from ${basename(arg)}; icons → ${ICONS}`)
