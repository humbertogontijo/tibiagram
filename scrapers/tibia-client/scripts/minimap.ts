/**
 * The site's floor images, built from a Tibia minimap export: the client's minimap folder format
 * (`Minimap_Color_<x>_<y>_<z>.png`, 256 × 256 tiles each, 1 px per tile), as the client keeps it
 * or as tibiamaps.io's `minimap-*.zip` downloads ship it. Each floor's chunks are stitched into one
 * palette PNG over the export's bounds, unexplored tiles (and missing chunks) black.
 *
 * Writes `data/minimap/floor-ZZ.png` (00..15) and `data/minimap/minimap.json` (bounds, source).
 *
 * Usage: `bun run minimap <minimap folder or .zip>`
 *        (default: `TIBIA_MINIMAP`, else the macOS client's minimap folder).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { decode, encode } from 'fast-png'

const OUT = join(import.meta.dir, '..', '..', '..', 'data', 'minimap')
const FLOORS = 16
const CHUNK = 256
const CHUNK_NAME = /^Minimap_Color_(\d+)_(\d+)_(\d+)\.png$/

const arg = process.argv[2] ?? process.env.TIBIA_MINIMAP ?? join(homedir(), 'Library/Application Support/Tibia/Tibia/minimap')
if (!existsSync(arg)) throw new Error(`${arg}: not found; pass a minimap folder or .zip`)

/** The folder holding the chunks: `arg`, or (a .zip) where it unpacks, searched one level down. */
function chunkDir(): { dir: string; cleanup: () => void } {
  let root = arg
  let cleanup = () => {}
  if (statSync(arg).isFile()) {
    root = mkdtempSync(join(tmpdir(), 'minimap-'))
    const r = spawnSync('unzip', ['-q', '-o', arg, '-d', root], { stdio: 'inherit' })
    if (r.status !== 0) throw new Error(`unzip ${arg} failed`)
    cleanup = () => rmSync(root, { recursive: true, force: true })
  }
  const has = (d: string) => readdirSync(d).some((f) => CHUNK_NAME.test(f))
  if (has(root)) return { dir: root, cleanup }
  const sub = readdirSync(root)
    .map((f) => join(root, f))
    .find((d) => statSync(d).isDirectory() && has(d))
  if (!sub) throw new Error(`${arg}: no Minimap_Color_*.png chunks`)
  return { dir: sub, cleanup }
}

/** A chunk's pixels as 0xrrggbb. */
function pixels(path: string): Uint32Array {
  const png = decode(readFileSync(path))
  if (png.width !== CHUNK || png.height !== CHUNK) throw new Error(`${path}: ${png.width}×${png.height}, not ${CHUNK}×${CHUNK}`)
  const out = new Uint32Array(CHUNK * CHUNK)
  if (png.palette) {
    const pal = png.palette.map(([r, g, b]) => (r! << 16) | (g! << 8) | b!)
    const depth = png.depth
    const perByte = 8 / depth
    const stride = Math.ceil(CHUNK / perByte)
    const max = (1 << depth) - 1
    for (let y = 0; y < CHUNK; y++)
      for (let x = 0; x < CHUNK; x++) {
        const byte = png.data[y * stride + Math.floor(x / perByte)]!
        out[y * CHUNK + x] = pal[depth === 8 ? byte : (byte >> (8 - depth * ((x % perByte) + 1))) & max]!
      }
  } else {
    const ch = png.channels
    for (let i = 0; i < out.length; i++) out[i] = (png.data[i * ch]! << 16) | (png.data[i * ch + 1]! << 8) | png.data[i * ch + 2]!
  }
  return out
}

const { dir, cleanup } = chunkDir()
try {
  const chunks = readdirSync(dir).flatMap((f) => {
    const m = f.match(CHUNK_NAME)
    return m ? [{ file: join(dir, f), x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) }] : []
  })
  const xMin = Math.min(...chunks.map((c) => c.x))
  const yMin = Math.min(...chunks.map((c) => c.y))
  const width = Math.max(...chunks.map((c) => c.x)) + CHUNK - xMin
  const height = Math.max(...chunks.map((c) => c.y)) + CHUNK - yMin

  mkdirSync(OUT, { recursive: true })
  for (let z = 0; z < FLOORS; z++) {
    const floor = new Uint32Array(width * height)
    for (const c of chunks) {
      if (c.z !== z) continue
      const px = pixels(c.file)
      for (let y = 0; y < CHUNK; y++) floor.set(px.subarray(y * CHUNK, (y + 1) * CHUNK), (c.y - yMin + y) * width + c.x - xMin)
    }
    // The minimap's colours are a small fixed set: one palette entry each, black (unexplored) first.
    const index = new Map<number, number>([[0, 0]])
    const data = new Uint8Array(width * height)
    for (let i = 0; i < floor.length; i++) {
      const c = floor[i]!
      let k = index.get(c)
      if (k === undefined) {
        if (index.size === 256) throw new Error(`floor ${z}: more than 256 colours`)
        index.set(c, (k = index.size))
      }
      data[i] = k
    }
    const palette = [...index.keys()].map((c): [number, number, number] => [c >> 16, (c >> 8) & 0xff, c & 0xff])
    writeFileSync(join(OUT, `floor-${String(z).padStart(2, '0')}.png`), encode({ width, height, data, channels: 1, depth: 8, palette }))
  }
  const bounds = { xMin, yMin, width, height }
  writeFileSync(join(OUT, 'minimap.json'), JSON.stringify({ source: basename(arg), chunks: chunks.length, bounds }, null, 2) + '\n')
  console.log(`minimap: ${chunks.length} chunks from ${basename(arg)} → ${FLOORS} floors of ${width}×${height} at (${xMin}, ${yMin})`)
} finally {
  cleanup()
}
