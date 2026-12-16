/**
 * One post in the feed or on a profile (ADR 0009): who posted it (a verified character), what it is
 * (a snapshot, a milestone, a collection, a player's day), its caption, likes (on a day, 👍 Right /
 * 👎 Wrong), and its comments. A post folded by reports shows collapsed, with a way to show it anyway.
 */
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Catalog } from '../data/catalog'
import { addressOf } from '../data/votes'
import { characterProfileHref } from '../lib/profileLinks'
import type { Weighed, Who, ReportType } from '../nostr/social'
import { refOf } from '../nostr/trust'
import { captionOf, KIND, tagValue, type SignedEvent } from '../share/event'
import { characterCodec } from '../share/kinds/character'
import { collectionCodec } from '../share/kinds/collection'
import { dayCodec } from '../share/kinds/day'
import { milestoneCodec } from '../share/kinds/milestone'
import { CharacterSummary } from './CharacterBits'
import { Comments } from './Comments'
import { mutePlayer } from '../nostr/hooks'
import { useActGuard, useFollowToggle } from './NostrAuthor'
import { PostText } from './PostText'
import { milestoneLabel } from './ShareProgress'
import { milestoneHolds } from '../lib/milestones'
import { LikeButton, VoteButtons } from './VoteButtons'
import { IconBellOff, IconFollow, IconMore, IconTrophy, IconAlert } from './icons'
import { Menu, useToast } from './ui'
import { fmtDate, useT } from '../i18n'

const REPORTS: ReportType[] = ['spam', 'impersonation', 'illegal', 'other']

/** The character a post speaks as: the one its tags name, when the key is verified for it; else the key's first. */
function characterOf(who: Who, e: SignedEvent): { name: string; world: string } {
  const name = tagValue(e, 'name')
  return who.characters.find((c) => name && c.name.toLowerCase() === name.toLowerCase()) ?? who.characters[0]!
}

/** "Knightly ✓ · Antica · Dec 15": a link to the character's profile, and a menu (follow, mute, report). */
export function PostAuthor({ who, event }: { who: Who; event: SignedEvent }) {
  const t = useT()
  const toast = useToast()
  const follow = useFollowToggle()
  const guard = useActGuard()
  const c = characterOf(who, event)
  const report = async (type: ReportType) => {
    if (!guard() || !window.confirm(t('report.confirm', { name: c.name }))) return
    const ok = await (await import('../nostr/social')).report(event.pubkey, type, event).catch(() => false)
    toast(t(ok ? 'report.sent' : 'report.failed'))
  }
  return (
    <div className="flex flex-wrap items-center gap-1 min-w-0">
      <Link to={characterProfileHref(c.world, c.name)} className="author-name" title={t('nostr.verifiedAs', { name: c.name })}>
        {who.followed && (
          <span className="author-follow" aria-label={t('nostr.following')}>
            <IconFollow filled />{' '}
          </span>
        )}
        <b>{c.name}</b> <span aria-hidden>✓</span>
      </Link>
      <span className="muted small">
        · {c.world} · {fmtDate(event.created_at * 1000)}
      </span>
      <span className="ml-auto">
      <Menu
        trigger={(toggle) => (
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={t('char.more')} title={t('char.more')} onClick={toggle}>
            <IconMore />
          </button>
        )}
      >
        <button type="button" role="menuitem" onClick={() => follow(event.pubkey, !who.followed)}>
          <IconFollow filled={!who.followed} /> {who.followed ? t('nostr.unfollow') : t('nostr.follow')}
        </button>
        <button type="button" role="menuitem" className="danger" onClick={() => mutePlayer(event.pubkey)}>
          <IconBellOff /> {t('nostr.mute')}
        </button>
        {REPORTS.map((r) => (
          <button key={r} type="button" role="menuitem" className="danger" onClick={() => void report(r)}>
            <IconAlert /> {t(`report.${r}`)}
          </button>
        ))}
      </Menu>
      </span>
    </div>
  )
}

/** What reports folded: collapsed, with "show anyway". */
export function Folded({ folded, children }: { folded: boolean; children: ReactNode }) {
  const t = useT()
  const [shown, setShown] = useState(false)
  if (!folded || shown) return <>{children}</>
  return (
    <p className="muted small m-0">
      {t('post.folded')}{' '}
      <button type="button" className="linkish small" onClick={() => setShown(true)}>
        {t('post.showAnyway')}
      </button>
    </p>
  )
}

/** What the post is, by kind. */
function PostBody({ event, catalog }: { event: SignedEvent; catalog: Catalog | null }) {
  const t = useT()
  if (event.kind === KIND.character) {
    const c = characterCodec.fromEvent(event, Date.now())
    return c ? (
      <div className="char-card p-3 hover:transform-none">
        <CharacterSummary catalog={catalog} character={c} />
      </div>
    ) : null
  }
  if (event.kind === KIND.milestone) {
    const m = milestoneCodec.fromEvent(event)
    return m ? (
      <p className="m-0 flex items-center gap-2">
        <IconTrophy /> <b>{milestoneLabel(catalog, m.milestone)}</b>
      </p>
    ) : null
  }
  if (event.kind === KIND.collection) {
    const c = collectionCodec.fromEvent(event, Date.now())
    if (!c) return null
    const items = c.sections.reduce((n, s) => n + s.items.length, 0)
    return (
      <p className="m-0">
        {t('post.collection')} <b>{c.name}</b> <span className="muted small">· {t('post.items', { n: items })}</span>
      </p>
    )
  }
  if (event.kind === KIND.day) {
    const d = dayCodec.fromEvent(event, Date.now())
    if (!d) return null
    return (
      <p className="m-0">
        {t('post.day', { world: d.world, day: d.day })}{' '}
        <span className="muted small">
          · {t('post.dayCounts', { guide: d.guide.length, raids: d.raidAnnouncements.length, mwc: d.miniWorldChanges.length })}
        </span>
      </p>
    )
  }
  return null
}

/**
 * A post with its author, body, caption, votes and comments. `code` is how `/n/…` opens it (made by
 * the Nostr bundle the page loaded).
 */
export function PostCard({ event, weighed, catalog, code }: { event: SignedEvent; weighed: Weighed; catalog: Catalog | null; code?: string }) {
  const t = useT()
  const who = weighed.who.get(event.pubkey)
  if (!who) return null
  const ref = refOf(event)
  const target = addressOf(ref)
  const folded = weighed.folded.has(event.id) || weighed.foldedAuthors.has(event.pubkey)
  const caption = captionOf(event)
  return (
    <article className="card card-pad stack gap-2">
      <PostAuthor who={who} event={event} />
      <Folded folded={folded}>
        <PostBody event={event} catalog={catalog} />
        {caption && <PostText text={caption} trusted={who.followed} />}
        <div className="row gap-2 wrap items-center">
          {event.kind === KIND.day ? <VoteButtons target={ref} votes={weighed.votes.get(target)} /> : <LikeButton target={ref} votes={weighed.votes.get(target)} />}
          {code && (
            <Link to={`/n/${code}`} className="small">
              {t('post.open')}
            </Link>
          )}
        </div>
        <Comments target={event} count={weighed.comments.get(target) ?? weighed.comments.get(event.id) ?? 0} />
      </Folded>
    </article>
  )
}

/**
 * The posts worth showing: a milestone only while its author's newest snapshot (by address) still
 * shows it; everything else as it is.
 */
export function shownPosts(posts: SignedEvent[], snapshots: Map<string, SignedEvent>, catalog: Catalog | null): SignedEvent[] {
  const read = new Map<string, ReturnType<typeof characterCodec.fromEvent>>()
  const snapshotChar = (address: string) => {
    if (!read.has(address)) {
      const e = snapshots.get(address)
      read.set(address, e ? characterCodec.fromEvent(e, Date.now()) : null)
    }
    return read.get(address) ?? null
  }
  return posts.filter((e) => {
    if (e.kind !== KIND.milestone) return true
    const m = milestoneCodec.fromEvent(e)
    const c = m && snapshotChar(m.snapshot)
    return !!(m && c && catalog && milestoneHolds(catalog, m.milestone, c))
  })
}
