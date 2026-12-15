/**
 * The Wheel of Destiny export code, the client's own: `<K|P|S|D|M>1` then the URL-safe base64
 * (no padding) of the raw-deflated 60 bytes (the 36 slices' points, then each of the 8 vessels'
 * basic mod, second basic mod and supreme mod, 0xff for none). `…0` codes carry no gems, and the
 * legacy `EK|RP|MS|ED|EM` + 48 base64 characters only the slices. A code the game exports opens
 * here, and the planner's code imports into the game (Manage Presets → Import).
 */
import { deflateSync, inflateSync } from 'fflate'
import { BASIC_MOD_COUNT, emptyWheel, isValid, SLOT_COUNT, SUPREME_MOD_COUNT, VESSEL_COUNT, VESSEL_QUALITIES, type Gem, type Vocation, type Wheel } from './model'

const CODE_SIZE = SLOT_COUNT + VESSEL_COUNT * 3
const NONE = 0xff
const LETTERS = ['K', 'P', 'S', 'D', 'M'] as const
const LEGACY = ['EK', 'RP', 'MS', 'ED', 'EM'] as const

function toBase64Url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Either base64 alphabet, `=` or `.` padding; null when it isn't base64. */
function fromBase64(text: string): Uint8Array | null {
  let t = text.replace(/-/g, '+').replace(/_/g, '/').replace(/\./g, '=').replace(/=+$/, '')
  if (!/^[A-Za-z0-9+/]*$/.test(t)) return null
  while (t.length % 4) t += '='
  try {
    return Uint8Array.from(atob(t), (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

export function encodeWheel(wheel: Wheel): string {
  const raw = new Uint8Array(CODE_SIZE)
  wheel.points.forEach((p, s) => (raw[s] = Math.max(0, Math.min(0xff, p))))
  for (let v = 0; v < VESSEL_COUNT; v++) {
    const at = SLOT_COUNT + v * 3
    raw[at] = raw[at + 1] = raw[at + 2] = NONE
    const gem = wheel.vessels[v]
    if (!gem) continue
    raw[at] = gem.basic1
    if (gem.quality >= 1) raw[at + 1] = gem.basic2
    if (gem.quality >= 2) raw[at + 2] = gem.supreme
  }
  return `${LETTERS[wheel.vocation]}1${toBase64Url(deflateSync(raw, { level: 9 }))}`
}

/** The code's text, or the code at the end of a planner link (`…&code=` / `?code=`). */
export function codeFromInput(input: string): string {
  const text = input.trim()
  const m = /[?&#]code=([^&#\s]+)/.exec(text)
  return m ? decodeURIComponent(m[1]!) : text
}

/** The wheel a code describes; null when it isn't one, or its grid breaks the rules. */
export function decodeWheel(code: string): Wheel | null {
  const text = codeFromInput(code)
  const legacy = LEGACY.findIndex((p) => text.startsWith(p))
  if (legacy >= 0) {
    if (text.length !== 2 + (SLOT_COUNT * 4) / 3) return null
    const points = fromBase64(text.slice(2))
    if (!points) return null
    const wheel = emptyWheel(legacy as Vocation)
    for (let s = 0; s < SLOT_COUNT && s < points.length; s++) wheel.points[s] = points[s]!
    return isValid(wheel.points) ? wheel : null
  }
  const voc = LETTERS.indexOf(text[0] as (typeof LETTERS)[number])
  if (voc < 0 || (text[1] !== '0' && text[1] !== '1')) return null
  const packed = fromBase64(text.slice(2))
  if (!packed) return null
  let raw: Uint8Array
  try {
    raw = inflateSync(packed, { out: new Uint8Array(CODE_SIZE) })
  } catch {
    return null
  }
  const wheel = emptyWheel(voc as Vocation)
  for (let s = 0; s < SLOT_COUNT; s++) wheel.points[s] = raw[s] ?? 0
  if (text[1] === '1')
    for (let v = 0; v < VESSEL_COUNT; v++) {
      const [b1, b2, sup] = [raw[SLOT_COUNT + v * 3]!, raw[SLOT_COUNT + v * 3 + 1]!, raw[SLOT_COUNT + v * 3 + 2]!]
      if (b1 >= BASIC_MOD_COUNT || (b2 !== NONE && b2 >= BASIC_MOD_COUNT) || (sup !== NONE && (sup >= SUPREME_MOD_COUNT || b2 === NONE))) continue
      const quality = sup !== NONE ? 2 : b2 !== NONE ? 1 : 0
      // The client keeps a gem only in a vessel of its quality.
      if (quality !== VESSEL_QUALITIES[v]) continue
      const gem: Gem = { quality, domain: 0, basic1: b1, basic2: b2 === NONE ? 0 : b2, supreme: sup === NONE ? 0 : sup }
      wheel.vessels[v] = gem
    }
  return isValid(wheel.points) ? wheel : null
}
