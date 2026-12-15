/**
 * Verified Tibia characters (`@tibiagram/shared/characterLabel`). `POST /v1/character` with
 * `{ pubkey, name }`: the Worker reads the character from TibiaData, and when its tibia.com
 * comment has the key's `npub`, answers a label signed by the signer key. The browser that asked
 * publishes it; nothing is kept here.
 *
 * Anyone may ask for any key: the label says only what the comment proves.
 */
import * as nip19 from 'nostr-tools/nip19'
import { characterLabel, commentProves } from '@tibiagram/shared/characterLabel'
import { fetchCharacter, type Fetcher } from '@tibiagram/tibiadata'
import { json } from './http'
import { signEvent } from './sign'

/** Why a character couldn't be verified, as the answer's `error`. */
export type CharacterError = 'badRequest' | 'notFound' | 'noProof' | 'tibiadata'

const MAX_NAME = 40

export async function handleCharacter(request: Request, sk: Uint8Array, get: Fetcher, nowMs: number): Promise<Response> {
  let body: { pubkey?: unknown; name?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return json(400, { error: 'badRequest' satisfies CharacterError })
  }
  const pubkey = typeof body.pubkey === 'string' ? body.pubkey.toLowerCase() : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!/^[0-9a-f]{64}$/.test(pubkey) || !name || name.length > MAX_NAME) return json(400, { error: 'badRequest' satisfies CharacterError })

  let c
  try {
    c = await fetchCharacter(name, get)
  } catch {
    return json(502, { error: 'tibiadata' satisfies CharacterError })
  }
  if (!c) return json(404, { error: 'notFound' satisfies CharacterError })
  if (!commentProves(c.comment, nip19.npubEncode(pubkey))) return json(403, { error: 'noProof' satisfies CharacterError })
  return json(200, { event: signEvent(characterLabel(pubkey, c.name, c.world, nowMs), sk) })
}
