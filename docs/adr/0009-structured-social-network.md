# 9. A social network of structured posts, on public relays, with a key per character

Date: 2026-12-15 · Status: accepted 2026-12-16 (amends [0007](0007-share-events-and-nostr.md) and [0008](0008-signed-character-labels.md))

## Context

Nostr carries players' days on a world (ADR 0007) and verified characters (ADR 0008), behind
switches in Account. The pieces of a social network are there (keys, verified names, follows, votes,
mutes, NIP-89), and players would share their progress if sharing were social. A general social
network would need a relay we run (a free-text timeline on public relays is found by hashtag, which
anyone can spam) and someone to moderate it. And one key per account publicly links every character
it verifies, which Tibia players avoid (PvP, makers).

## Decision

- **Decentralized, not offline-first.** The site is a Nostr client for Tibia that still works with
  no relays. Nostr stays optional and lazy, and is suggested where sharing matters.
- **Structured posts only:** snapshots, milestones, collections and days, with an optional short
  caption, and NIP-22 comments under them. No free-text timeline.
- **Public relays only.** No relay of ours, no storage on a Worker.
- **No moderator.** Each browser decides from verification, follows, votes and NIP-56 reports
  weighted like votes. The signer attests ownership and nothing else.
- **Unverified keys are read-only.** Posts, comments, votes, follows and reports count only from a
  verified character. Proof of work no longer lets a stranger count, day posts included.
- **A key per character,** chosen by the site-wide character picker. Characters are linked only
  when the player links them.

The plan: [docs/social.md](../social.md).

## Consequences

- Our kinds find themselves on public relays and are validated, so spam and moderation stay small.
  The cost is no place for general Tibia talk; Discord and Reddit keep that.
- Abuse can still come through captions and comments: short, links clickable only from follows,
  folded by reports.
- Several verified characters give a player several votes; world-scoped counting limits it.
- Brought keys (extension, bunker, `nsec`) belong to one character; the others get keys made here.
- Characters verified under today's shared key, other than the main one, verify again.
- Posts don't expire, and the privacy notice says so.
