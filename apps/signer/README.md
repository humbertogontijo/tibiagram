# Signer

Tibiagram's signer checks something once and signs a Nostr event saying so, with Tibiagram's signer
key. Readers then trust one signature instead of each checking for themselves
([ADR 0008](../../docs/adr/0008-signed-character-labels.md)).

## What it signs

- **`POST /v1/character`** `{ pubkey, name }`: when the character's tibia.com comment (read through
  TibiaData) has the key's `npub`, a NIP-32 label (kind 1985) saying the key owns the character on
  its world, for 30 days. The format is in
  [`packages/shared/src/characterLabel.ts`](../../packages/shared/src/characterLabel.ts). Errors:
  `badRequest` (400), `noProof` (403), `notFound` (404), `busy` (429), `tibiadata` (502).

Also `GET /pubkey` (the signer's key, hex and npub) and `GET /version` (the commit and the
deploy run).

## What it keeps

Nothing. [`wrangler.jsonc`](wrangler.jsonc) binds no storage, only a rate limiter (10 requests per IP
a minute), and logging is off. The signed label goes back to the browser that asked, which
publishes it to the relays.

## The key

The secret key is the repository secret `SIGNER_SECRET_KEY` (64 hex characters). The deploy
workflow ([`.github/workflows/workers.yml`](../../.github/workflows/workers.yml)) uploads it with
each version, then checks that `/pubkey` matches `SIGNER_PUBKEY_HEX` in
[`apps/web/src/lib/workers.ts`](../../apps/web/src/lib/workers.ts), the only key the site trusts.
To rotate it, set a new secret and the matching public key in the site in the same push; every
player then verifies again.

Deployed only by that workflow, never by hand.
