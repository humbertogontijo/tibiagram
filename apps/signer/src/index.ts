/**
 * Tibiagram's signer: it checks something once and signs a Nostr event saying so, so readers trust
 * one key (served at `/pubkey`, and built into the site) instead of each checking for themselves.
 *
 *  - `POST /v1/character`: a verified Tibia character (./character).
 *  - `/pubkey`: the signer's public key (hex and npub).
 *  - `/version`: the commit this Worker was built from and the GitHub Actions run that deployed it.
 *
 * It keeps nothing and logs nothing (wrangler.jsonc). New things to sign go beside `/v1/character`.
 */
import * as nip19 from 'nostr-tools/nip19'
import { handleCharacter } from './character'
import { CORS, json } from './http'
import { signerKey, signerPubkey } from './sign'

const REPOSITORY = 'https://github.com/humbertogontijo/tibiagram'

export type Env = {
  /** Worker secret: the signer's secret key, 64 hex characters. */
  SIGNER_SECRET_KEY?: string
  RATE_LIMITER?: RateLimit
  /** Set by the deploy workflow; missing on a deploy made by hand. */
  COMMIT?: string
  DEPLOY_RUN?: string
}

export function version(env: Env) {
  const commit = /^[0-9a-f]{40}$/.test(env.COMMIT ?? '') ? env.COMMIT! : null
  const run = /^\d+$/.test(env.DEPLOY_RUN ?? '') ? env.DEPLOY_RUN! : null
  return {
    service: 'tibiagram-signer',
    commit,
    source: `${REPOSITORY}/tree/${commit ?? 'main'}/apps/signer`,
    deploy: commit && run ? `${REPOSITORY}/actions/runs/${run}` : null,
  }
}

/** Whether `request`'s client is over its rate (per IP; `ratelimits` in wrangler.jsonc). A broken limiter lets it through. */
async function overRate(request: Request, env: Env): Promise<boolean> {
  const ip = request.headers.get('cf-connecting-ip')
  if (!env.RATE_LIMITER || !ip) return false
  try {
    return !(await env.RATE_LIMITER.limit({ key: ip })).success
  } catch {
    return false
  }
}

const tibiaFetch = (url: string) => fetch(url, { signal: AbortSignal.timeout(10_000) })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (url.pathname === '/' || url.pathname === '/health') return json(200, { ok: true })
    if (url.pathname === '/version') return json(200, version(env), { 'cache-control': 'no-store' })
    const sk = signerKey(env.SIGNER_SECRET_KEY)
    if (!sk) return json(503, { error: 'no signer key' })
    if (url.pathname === '/pubkey') {
      const pubkey = signerPubkey(sk)
      return json(200, { pubkey, npub: nip19.npubEncode(pubkey) }, { 'cache-control': 'public, max-age=3600' })
    }
    if (url.pathname === '/v1/character') {
      if (request.method !== 'POST') return json(405, { error: 'POST only' }, { allow: 'POST' })
      if (await overRate(request, env)) return json(429, { error: 'busy' }, { 'retry-after': '60' })
      return handleCharacter(request, sk, tibiaFetch, Date.now())
    }
    return json(404, { error: 'unknown path' })
  },
}
