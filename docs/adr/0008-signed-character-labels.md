# 8. Verified characters are labels from Tibiagram's signer

Date: 2026-12-15 · Status: accepted (amends [0007](0007-share-events-and-nostr.md))

## Context

A character was verified NIP-39 style: the player's identities event (kind 10011) claimed
`tibia:<name>`, the character's tibia.com comment held the player's `npub`, and every reader's
browser checked every author it saw against TibiaData, again each day. So each visit sent a burst of
TibiaData lookups, about other players, from every reader. A login provider was considered and
dropped: Google, GitHub or Discord prove an account, not a Tibia character, and none can say whether
someone owns one.

## Decision

- **One check, signed.** A new Worker, the signer (`apps/signer`), reads the comment once and signs a
  NIP-32 label (kind 1985, `@tibiagram/shared/characterLabel`) with Tibiagram's signer key: this
  Nostr key owns this character on this world, for 30 days. Readers fetch labels with the posts and
  check only the signature and the author. They never call TibiaData.
- **The signer keeps nothing.** No storage binding, logging off, a rate limit per IP. It answers the
  label to the browser that asked, which publishes it. It is a general signer: later things to vouch
  for go beside `/v1/character`.
- **Verification belongs to the character.** Any character in the account can be verified, and its
  label is stored on it (`Character.verification`), so it moves with the account export. Labels go
  to the relays only while the player shares.
- **Renewal, not revocation.** The player's browser asks for a new label a week before the old one
  runs out. A removed code or a sold character just stops renewing.
- **Labels only.** The NIP-39 claims and the readers' TibiaData checks are gone; players verify
  again once.

## Consequences

Readers trust one key instead of checking for themselves, which is the part of ADR 0007's "every
check happens in the visitor's browser" this gives up. The key is a repository secret
(`SIGNER_SECRET_KEY`), deployed with the Worker by the workflow, which also checks that the Worker
signs with the key the site trusts (`lib/workers.ts`). Rotating it means a new key in the site and
every player verifying again. A verification outlives a sold character by up to 30 days (it was
about a day). Players can't verify while the signer is down; reading is unaffected.
