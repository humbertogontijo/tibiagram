# Tibiagram as a social network of structured posts: plan

Date: 2026-12-15 · Status: built 2026-12-16 (see What was built); ADR [0009](adr/0009-structured-social-network.md)

Players already share their day on a world over Nostr (docs/nostr.md). This plan makes Nostr the
site's social side: characters with public profiles, a feed of the characters you follow, comments
and votes. Everything posted is something the site can check (a snapshot, a milestone, a day, a
collection), optionally with a short caption. Think of Strava's feed: activities, not a timeline of
free text.

## Ground rules

1. **Decentralized, still works alone.** The site no longer treats "offline" as its base; it is a
   Nostr client for Tibia. But everything still works with no relays: local data, links (`/s#…`),
   the score and the tools. Nostr stays optional and its code a lazy chunk; the site suggests it at
   the right moments instead of hiding it in Account.
2. **No relay of ours.** Public community relays only (`DEFAULT_RELAYS`), the player's own via
   NIP-65. A relay of our own is reconsidered only if relay health (`nostr/relayHealth.ts`) shows the
   public ones aren't enough. No Worker gains storage.
3. **Structured posts only.** No free-text timeline. Free text exists only as a short caption on a
   structured post and as comments under one. This is what makes rules 2 and 4 hold: our own kinds
   find themselves on public relays (no hashtag anyone can spam), and every post but its caption is
   validated against game data.
4. **Nobody moderates.** Each reader's browser decides what to show from verification, follows,
   votes and reports. The signer only attests who owns a character; it never refuses one for
   behaviour.
5. **Unverified keys are read-only** (decided 2026-12-15). Reading needs nothing. Posting, comments,
   votes, follows and reports count only from a verified character: a character costs real
   playtime, a key costs nothing. This replaces proof of work as the way strangers count, day posts
   included (ADR 0007), and the site asks to verify before anything is sent.
6. **One key per character.** Characters of the same player can't be linked from what's published,
   unless the player links them.

## Identity: one key per character

Today one key speaks for the account and verifies every character in it, so every label carries the
same `p` and anyone can see that two characters are the same player.

- **A key on each character.** `Character.nostrKey` (random, made when the character first needs
  one: verifying, posting, following). Random rather than derived from a seed: Tibia names change,
  and the account export already carries every character, so there's nothing extra to back up.
  A renamed character keeps its key and verifies again under the new name.
- **The character you act as** is the one picked site-wide in the account menu (one character
  picker). Following, voting, commenting and posting are done as that character. Pages that act say
  so ("as Knightly").
- **Brought keys** (an `nsec`, a NIP-07 extension, a NIP-46 bunker) are one key: the player assigns
  it to one character. The others get keys made here.
- **The existing account key** becomes the main character's key, so today's day posts, follows and
  votes stay with it. Other characters already verified under it verify again with their own key
  (no migration: the labels just stop matching, ADR 0008 already expects re-verifying).
- **Linking characters is opt-in:** "show these as one player" publishes, for each pair, an event
  signed by both keys (Phase 7). Without it, profiles never point at each other.
- **Day posts** go out under the key of the character on that world, if the account has one there,
  else the main character's.
- **What still links characters, said in the privacy notice:** relays see the IP each key posts
  from, and two characters posting the same guide answers on the same world at the same moment can
  be matched by anyone watching.
- **Follows are per character** (each key's kind 30000 set, as now). What the player reads (the feed,
  the order of sharers) uses the union of all their characters' follows; that is local and leaks
  nothing.

## Posts

All are Nostr events with our codecs (`share/kinds/`), signed by the character's key.

| Post | Kind | Replaces | Notes |
|---|---|---|---|
| **Snapshot** | 36102 (exists, links only today) | The character's previous snapshot (`d` `character:<name>`) | The character's latest progress, what a profile shows. Goes to relays only when the player shares progress |
| **Milestone** | 4102, regular (not replaceable) | Nothing: each is its own post | A thing that happened, found by diffing two snapshots: a category at 100%, a new title, a boss at Mastery, the score crossing a ten. Content: what changed plus the numbers it's checked against, and a snapshot `a` reference |
| **Collection** | 36103 (exists, links only today) | The same collection | Published when the player shares it |
| **Day** | 36107 (exists) | The same world-day | Unchanged; shows in the feed as one card per day |
| **Comment** | 1111 (NIP-22) | Nothing | On any of the above (`A` for addressable, `E` for regular). Plain text, short |
| **Vote** | 7 (NIP-25, exists) | The voter's older vote on the same post | Today only on days; extended to every post. On days it still means right/wrong; elsewhere a like |
| **Report** | 1984 (NIP-56) | Nothing | Phase 6 |

**Captions:** an optional `caption` on snapshots, milestones and collections, at most 280
characters, plain text. Links in captions and comments are shown as text, clickable only from
characters the reader follows (phishing is the main abuse in Tibia).

**Validation** as for day posts: a milestone counts only if its numbers agree with the snapshot it
points at and with the catalog (`@tibiagram/shared/completion`); a snapshot's content goes through
`characterFromPayload`. What fails is dropped silently.

**No expiration** on social posts (day posts keep their 45 days). The privacy notice says posts stay.

## Pages

- **Profile:** `/c/<world>/<name>` for a verified character, `/p/<npub>` for anyone (unverified keys
  show the short `npub`, never a claimed name, as now). The character is found by asking relays for
  the signer's labels (`{ kinds: [1985], authors: [signer], "#l": [name] }`). Shows: the latest
  snapshot (score, radar, categories), milestones, collections, recent days, followers and score.
  Follow, mute and report from its menu. Readable without a key.
- **Feed:** `/feed`, in the sidebar. Posts from the characters you follow, newest first, with
  comments and votes. With few follows, it fills its empty state with suggestions: verified
  characters on your world who shared recently (`loadSharers`), ranked like Receive.
- **Post:** `/n/<naddr|nevent>` (exists) shows any of our posts with its comments.
- **Existing places** gain the social bits: Today's Network keeps its job; a character's page gets
  "Share progress"; Collections get "Publish".

## Trust and moderation (all in the browser)

What exists stays: verification, follows weighing 3, mutes on this device, `compareSharers`. Proof
of work no longer lets strangers count (unverified keys are read-only). Added:

- **What reaches a feed:** posts from followed characters. Comments from verified characters only;
  from followed ones first.
- **Reports** (NIP-56, kind 1984, type `spam`, `impersonation`, `illegal`, `other`): weighted like
  votes (3 from someone followed, 1 from another verified character, 0 from the reported author or
  unverified keys). A post or comment whose report weight reaches a threshold is folded ("hidden by
  reports, show anyway"); a character whose posts were hidden often in the last 30 days is folded
  everywhere. Each reader computes this; nobody decides it.
- **Votes from alts.** One player with several verified characters votes several times. Votes and
  reports on a day count only from characters verified on that world (as guide answers already do),
  and one per player when characters are linked. Revisit a minimum level if it's abused.
- **The signer stays neutral:** it signs any character whose comment holds the key. No bans.

## Suggesting Nostr

Nostr stays off until the player acts, but the site offers it where it matters:

- After an import that raised the score or completed something: "Share this milestone?"
- On a character's page: "Share progress" (the snapshot) with the profile preview.
- First share makes the character's key and asks to verify, with the privacy notice once.
- Profiles and the feed are readable without turning anything on (reading is already on).

Privacy notice, updated:

> What you share goes to public relays run by others and stays there. It is linked to the
> character's key, and to the character if you verify it. Your characters can't be linked from what
> you share unless you link them, but relays see your IP address.

## Phases

### Phase 0: Spike and ADR (spike done 2026-12-15)

- ADR 0009 accepted; docs/nostr.md amended where it says "offline is the base" and where proof of
  work lets strangers count.

**Results.** Read-only queries, then test events from a throwaway key, all expiring within the hour.

- **Snapshot size.** `characterPayload` for a character with everything in the catalog (every
  achievement, bestiary and bosstiary entry with kills, every Animus Mastery, Echo Warden, outfit,
  mount, quest and title) is 95 KB of JSON; a mid-game one about 49 KB. Deflated and base64 they
  are 28 KB and 14 KB.
- **What the relays took:**

  | Relay | Up to 50 KB | Over 64 KB | 4102, 1111, 1984 | Notes |
  |---|---|---|---|---|
  | nos.lol | ✓ | ✗ "event too large" | ✓ | strfry, 64 KB events |
  | relay.primal.net | ✓ | ✓ (95 KB) | ✓ | strfry, 1 MB messages |
  | nostr.mom | ✓ | ✗ "event too large" | ✓ | strfry, 64 KB events |
  | offchain.pub | sometimes | ✗ "event too large" | ✓ | Refuses some events from keys outside its web of trust ("Policy violated…"), not by size: a 4 KB snapshot was refused, 8–20 KB ones taken a moment later |

  **Decision:** a snapshot's `content` is deflated and base64 (28 KB at most today), marked with an
  `encoding` tag, so it fits every default's 64 KB with room for the catalog to grow. Links already
  deflate. The outbox retries and relay health reports offchain.pub's refusals; three of four relays
  taking a post is enough.
- **Queries.** `#l` on kind 1985 labels and `#A` on kind 1111 comments answer in 170–520 ms on every
  relay. A filter with 1,000 `authors` answers in 170–320 ms on all four. One REQ is capped by
  `max_message_length` (128 KB on three of them: about 1,800 keys), so the feed splits its authors
  in filters of 500.
- **Feed.** 200 events from 50–200 authors in 0.4–1.2 s per relay.
- **Kinds.** 4102 is free in the registry of kinds (2026-12-15) and outside NIP-90's 5000–6999.
  1111 (NIP-22), 1984 (NIP-56), 1985 (NIP-32) are Nostr's own.

### Phases 1–7: built 2026-12-16

See What was built below.

## What was built (2026-12-16)

**A key per character** (Phase 1). Keys made here are kept per character (`tibiagram.nostrKeys`,
in the account export; the old account key became the old main character's). A brought key (`nsec`,
NIP-07 extension, NIP-46 bunker) belongs to one character (`keyCharacter`); bringing it for another
asks first. The site acts as the active character from the account menu (`actingCharacter()`);
there is no main-character picker any more. Follows are kept per character (`follows`), reading uses
the union, unfollowing removes a key from every character. Day posts are signed by a verified
character on that world (`posterOn`). Each key publishes its own NIP-65 list, label and (for keys
made here) a kind 0 profile.

**Read-only until verified.** Proof of work is gone (`withPow`, the worker). Posting, comments,
votes, follows and reports need the acting character verified; otherwise the site says so
(`useActGuard`). Readers count nothing from unverified keys (`standing()` is null without a verified
name).

**Profiles** (Phase 2): `/c/<world>/<name>` (found by the signer's label, `#l`) and `/p/<npub|hex>`:
the newest snapshot, posts, followers, score, linked characters. "Share progress" on the player's
own character page publishes the label, the snapshot (packed: deflate + base64url, tag `encoding`,
because three of the four default relays take at most 64 KB) and its milestones, with a caption of
at most 280 characters.

**Milestones** (Phase 3, kind 4102, `lib/milestones.ts`): a category at 100%, the score passing a
multiple of ten, a new title, a boss at Mastery; counted with every category, so they mean the same
to every reader. A milestone names its author's snapshot (`a`) and shows only while that snapshot
still holds it. The share card appears after an import when there's something new; dismissing it
hides it until the next milestones.

**Feed** (Phase 4, `/feed`, in the character menu): posts by the characters the player follows
(authors split in filters of 500), newest first; snapshots appear once per author; with no follows,
suggestions from verified characters on the active character's world. Collections can be published
from Collections → "Publish to other players" (caption by a plain prompt).

**Comments and likes** (Phase 5): NIP-22 comments (kind 1111, 500 characters, plain text) under
every post on the feed, profiles and `/n/…`; a like (kind 7) on every post, right/wrong stays on day
posts. Replies to your posts make no sound: they show under the post (notifications stay sound-only
and few).

**Reports** (Phase 6, NIP-56 kind 1984: spam, impersonation, illegal, other) from the menu on a
name or a post, weighted like votes (3 from someone followed, 1 from anyone verified, nothing from
unverified keys). A post at weight 3 is folded ("hidden by reports, show anyway"); an author with 3
folded posts or reports on their key at weight 6 is folded everywhere. Followed authors are never
folded for the reader. Links in captions and comments are clickable only from followed characters;
otherwise plain text.

**Linking characters** (Phase 7, kind 36108): Characters → "Show my characters as one player"
makes each verified key publish a link to each other (`d` per key, `status` on/off). Readers trust a
link only when both keys say so; linked characters show on each other's profile and vote, like and
report as one player (each player's best weight, once).

## Open decisions (taken 2026-12-16)

- Milestones: category complete, score per 10%, new title, boss Mastery.
- Report thresholds: 3 on a post, 6 on a key, 3 folded posts; fixed, not scaled by followers.
- Replies don't notify; they show under the post.
