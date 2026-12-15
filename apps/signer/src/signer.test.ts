import { describe, expect, test } from 'bun:test'
import { generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import { bytesToHex } from 'nostr-tools/utils'
import * as nip19 from 'nostr-tools/nip19'
import { readCharacterLabel } from '@tibiagram/shared/characterLabel'
import worker, { type Env } from './index'
import { handleCharacter } from './character'

const sk = generateSecretKey()
const signer = getPublicKey(sk)
const env: Env = { SIGNER_SECRET_KEY: bytesToHex(sk) }
const player = getPublicKey(generateSecretKey())

const tibiadata = (comment: string, status = 200) => async () =>
  new Response(JSON.stringify({ character: { character: { name: 'Knightly', world: 'Antica', comment } } }), { status })

const ask = (body: unknown) => new Request('https://w/v1/character', { method: 'POST', body: JSON.stringify(body) })

describe('character labels', () => {
  test('signs a label when the comment has the npub', async () => {
    const res = await handleCharacter(ask({ pubkey: player, name: 'knightly' }), sk, tibiadata(`hi ${nip19.npubEncode(player)}`), Date.now())
    expect(res.status).toBe(200)
    const { event } = (await res.json()) as { event: Parameters<typeof verifyEvent>[0] }
    expect(verifyEvent(event)).toBe(true)
    expect(readCharacterLabel(event, signer, Date.now())).toMatchObject({ pubkey: player, name: 'Knightly', world: 'Antica' })
  })

  test('refuses without the npub in the comment', async () => {
    const res = await handleCharacter(ask({ pubkey: player, name: 'Knightly' }), sk, tibiadata('nothing'), Date.now())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'noProof' })
  })

  test('an unknown character', async () => {
    const res = await handleCharacter(ask({ pubkey: player, name: 'Nobody' }), sk, tibiadata('', 404), Date.now())
    expect(res.status).toBe(404)
  })

  test('TibiaData down', async () => {
    const res = await handleCharacter(ask({ pubkey: player, name: 'Knightly' }), sk, tibiadata('', 500), Date.now())
    expect(res.status).toBe(502)
  })

  test('bad requests', async () => {
    for (const body of [{ pubkey: 'xyz', name: 'Knightly' }, { pubkey: player }, { pubkey: player, name: 'x'.repeat(41) }]) {
      expect((await handleCharacter(ask(body), sk, tibiadata(''), Date.now())).status).toBe(400)
    }
  })
})

describe('routes', () => {
  test('pubkey', async () => {
    const res = await worker.fetch(new Request('https://w/pubkey'), env)
    expect(await res.json()).toEqual({ pubkey: signer, npub: nip19.npubEncode(signer) })
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
  })

  test('no key: refuses to sign', async () => {
    expect((await worker.fetch(new Request('https://w/pubkey'), {})).status).toBe(503)
  })

  test('preflight', async () => {
    const res = await worker.fetch(new Request('https://w/v1/character', { method: 'OPTIONS' }), env)
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-methods')).toContain('POST')
  })

  test('character takes POST only; over the rate is refused', async () => {
    expect((await worker.fetch(new Request('https://w/v1/character'), env)).status).toBe(405)
    const limited: Env = { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit }
    const res = await worker.fetch(new Request('https://w/v1/character', { method: 'POST', headers: { 'cf-connecting-ip': '1.2.3.4' }, body: '{}' }), limited)
    expect(res.status).toBe(429)
  })

  test('version', async () => {
    const commit = 'a'.repeat(40)
    const v = await (await worker.fetch(new Request('https://w/version'), { ...env, COMMIT: commit, DEPLOY_RUN: '7' })).json()
    expect(v).toMatchObject({ service: 'tibiagram-signer', commit, deploy: 'https://github.com/humbertogontijo/tibiagram/actions/runs/7' })
  })
})
