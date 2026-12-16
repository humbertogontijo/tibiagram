/**
 * Reading the official Tibia client's Qt files: its resource bundle (`graphics_resources.rcc`, the
 * client's art) and its translations (`client.<lang>.qm`, texts by `qtTrId` id).
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

/** The client binary's folder (`Contents/MacOS` on macOS, the package root elsewhere), from its assets folder. */
export function binaryDir(assetsDir: string): string {
  const candidates = [join(assetsDir, '..', '..', 'MacOS'), join(assetsDir, '..'), join(assetsDir, '..', 'bin')]
  const dir = candidates.find((d) => existsSync(join(d, 'graphics_resources.rcc')))
  if (!dir) throw new Error(`graphics_resources.rcc not found next to ${assetsDir}`)
  return dir
}

// ---- Qt resource file (.rcc) ----------------------------------------------------------------

/** Every file of a Qt resource bundle, by its path (`images/skillwheel/…`). */
export function readRcc(buf: Buffer): Map<string, Buffer> {
  if (buf.toString('latin1', 0, 4) !== 'qres') throw new Error('not a Qt resource file')
  const version = buf.readUInt32BE(4)
  const tree = buf.readUInt32BE(8)
  const data = buf.readUInt32BE(12)
  const names = buf.readUInt32BE(16)
  const entrySize = version === 1 ? 14 : 22
  const files = new Map<string, Buffer>()
  const name = (off: number) => {
    const n = buf.readUInt16BE(names + off)
    // Copied: swap16 flips the bytes in place, which would garble a name read twice.
    return Buffer.from(buf.subarray(names + off + 6, names + off + 6 + n * 2)).swap16().toString('utf16le')
  }
  const walk = (i: number, path: string) => {
    const e = tree + i * entrySize
    const flags = buf.readUInt16BE(e + 4)
    const here = i === 0 ? '' : path + name(buf.readUInt32BE(e))
    if (flags & 2) {
      const count = buf.readUInt32BE(e + 6)
      const first = buf.readUInt32BE(e + 10)
      for (let c = 0; c < count; c++) walk(first + c, here ? `${here}/` : '')
      return
    }
    const off = data + buf.readUInt32BE(e + 10)
    let raw = Buffer.from(buf.subarray(off + 4, off + 4 + buf.readUInt32BE(off)))
    if (flags & 1) raw = inflateSync(raw.subarray(4))
    else if (flags & 4) raw = Buffer.from(Bun.zstdDecompressSync(raw))
    files.set(here, raw)
  }
  walk(0, '')
  return files
}

// ---- Qt translation file (.qm) ----------------------------------------------------------------

/** Every message of a `qtTrId` translation file: id → text (a numerus message's first form). */
export function readQm(buf: Buffer): Map<string, string> {
  let p = 16
  let messages: Buffer | null = null
  while (p < buf.length) {
    const tag = buf[p]!
    const len = buf.readUInt32BE(p + 1)
    if (tag === 0x69) messages = buf.subarray(p + 5, p + 5 + len)
    p += 5 + len
  }
  if (!messages) throw new Error('no messages in the .qm file')
  const out = new Map<string, string>()
  let q = 0
  let id: string | null = null
  let text: string | null = null
  while (q < messages.length) {
    const tag = messages[q++]!
    if (tag === 1) {
      if (id != null && text != null && !out.has(id)) out.set(id, text)
      id = text = null
      continue
    }
    const len = messages.readUInt32BE(q)
    q += 4
    if (tag === 3 || tag === 6 || tag === 7 || tag === 8) {
      if (len === 0xffffffff) continue
      const bytes = messages.subarray(q, q + len)
      if (tag === 3 && text == null) text = Buffer.from(bytes).swap16().toString('utf16le')
      if (tag === 6) id = bytes.toString('utf8').replace(/\0+$/, '')
      q += len
    }
  }
  return out
}
