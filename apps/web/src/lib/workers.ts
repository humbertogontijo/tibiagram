/**
 * Tibiagram's Cloudflare Workers, as the site reaches them. Each has a `VITE_…` override (e.g.
 * `wrangler dev` at http://localhost:8787).
 */

/** The Observer proxy (apps/proxy). A player may point the site at their own copy instead (observer/proxy.ts). */
export const PROXY_URL: string = import.meta.env.VITE_PROXY_URL ?? 'https://proxy.tibiagram.workers.dev'

/** Server-save boot times (apps/server-save, the store Worker). */
export const SERVER_SAVE_URL: string = import.meta.env.VITE_SERVER_SAVE_URL ?? 'https://server-save.tibiagram.workers.dev'

/** The signer (apps/signer): it checks a character's tibia.com comment once and signs a label saying so. */
export const SIGNER_URL: string = import.meta.env.VITE_SIGNER_URL ?? 'https://signer.tibiagram.workers.dev'

/** The signer's public key (hex): the only key whose character labels the site trusts. The deploy checks the Worker signs with it. */
const SIGNER_PUBKEY_HEX = 'a7134b3215495a264361fbcede719085147f35f03611258e073a054a65fac0a1'
export const SIGNER_PUBKEY: string = import.meta.env.VITE_SIGNER_PUBKEY ?? SIGNER_PUBKEY_HEX
