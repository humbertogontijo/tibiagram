/**
 * `/feed` (ADR 0009): what the characters the player follows posted lately, newest first (their
 * snapshots, milestones, collections and days), with likes and comments. Readable without a key.
 * With few follows, it suggests verified characters who shared about the player's world today.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, Page, PageHeader } from '../components/ds'
import { useFollowToggle } from '../components/NostrAuthor'
import { PostCard, shownPosts } from '../components/PostCard'
import { IconFollow, IconNetwork, IconRefresh } from '../components/icons'
import { useCatalogState } from '../data/CatalogProvider'
import { useActiveWorld } from '../data/characters'
import { characterProfileHref } from '../lib/profileLinks'
import type { Feed } from '../nostr/social'
import { allFollowed, useNostrSettings } from '../nostr/settings'
import { PageSkeleton } from './Character'
import { useT } from '../i18n'

type Loaded = { feed: Feed; codes: Map<string, string> } | 'failed'

async function load(): Promise<Loaded> {
  const [social, client] = await Promise.all([import('../nostr/social'), import('../nostr/client')])
  const feed = await social.loadFeed()
  return { feed, codes: new Map(feed.posts.map((e) => [e.id, client.codeOf(e)])) }
}

export function FeedPage() {
  const t = useT()
  const { catalog } = useCatalogState()
  const following = allFollowed(useNostrSettings()).join()
  const [data, setData] = useState<Loaded | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      (d) => live && setData(d),
      () => live && setData('failed'),
    )
    return () => {
      live = false
    }
  }, [following, round])
  const posts = useMemo(() => (data && data !== 'failed' ? shownPosts(data.feed.posts, data.feed.snapshots, catalog) : []), [data, catalog])

  return (
    <Page narrow>
      <PageHeader
        title={t('feed.title')}
        sub={t('feed.sub')}
        actions={
          <button type="button" className="btn" onClick={() => setRound((n) => n + 1)} aria-label={t('feed.refresh')} title={t('feed.refresh')}>
            <IconRefresh />
          </button>
        }
      />
      {!data ? (
        <PageSkeleton />
      ) : data === 'failed' ? (
        <EmptyState icon={<IconNetwork />}>{t('post.failed')}</EmptyState>
      ) : (
        <div className="stack gap-3">
          {posts.map((e) => (
            <PostCard key={e.id} event={e} weighed={data.feed} catalog={catalog} code={data.codes.get(e.id)} />
          ))}
          {!posts.length && (
            <EmptyState icon={<IconNetwork />} title={data.feed.following ? t('feed.quiet') : t('feed.empty')}>
              {t('feed.emptyText')}
            </EmptyState>
          )}
          {posts.length < 5 && <Suggestions />}
        </div>
      )}
    </Page>
  )
}

/** Verified characters who shared about the player's world today, to follow. */
function Suggestions() {
  const t = useT()
  const world = useActiveWorld()
  const follow = useFollowToggle()
  const [list, setList] = useState<{ pubkey: string; name: string; world: string }[] | null>(null)
  useEffect(() => {
    let live = true
    if (!world) return setList([])
    import('../nostr/social')
      .then((m) => m.suggestions(world))
      .then(
        (l) => live && setList(l),
        () => live && setList([]),
      )
    return () => {
      live = false
    }
  }, [world])
  if (!list?.length) return null
  return (
    <section className="card stack gap-2">
      <h3 className="m-0">{t('feed.suggest', { world })}</h3>
      <ul className="setting-list">
        {list.map((s) => (
          <li key={s.pubkey}>
            <Link to={characterProfileHref(s.world, s.name)} className="grow">
              {s.name} <span aria-hidden>✓</span>
            </Link>
            <button type="button" className="btn btn-sm" onClick={() => follow(s.pubkey, true)}>
              <IconFollow /> {t('nostr.follow')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
