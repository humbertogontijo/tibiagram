/**
 * A player's public profile (ADR 0009): `/c/<world>/<name>` for a verified character (found through
 * the signer's labels on the relays), `/p/<npub or hex>` for a key. Readable without a key or any
 * switch on. Shows the character's newest snapshot, its milestones, collections and recent days,
 * followers and standing, and, when its player linked them, their other characters.
 *
 * An unverified key shows nothing it posted: it can only read (ADR 0009).
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, Page, PageHeader } from '../components/ds'
import { useFollowToggle } from '../components/NostrAuthor'
import { PostCard, shownPosts } from '../components/PostCard'
import { IconFollow, IconUser } from '../components/icons'
import { useCatalogState } from '../data/CatalogProvider'
import { characterProfileHref } from '../lib/profileLinks'
import type { Profile } from '../nostr/social'
import { allFollowed, shortKey, useNostrSettings } from '../nostr/settings'
import { KIND } from '../share/event'
import { PageSkeleton } from './Character'
import { useT } from '../i18n'

type Loaded = { profile: Profile; codes: Map<string, string> } | 'failed'

/** Loads `pubkey`'s profile with the links `/n/…` opens its posts by. */
async function load(pubkey: string): Promise<Loaded> {
  const [social, client] = await Promise.all([import('../nostr/social'), import('../nostr/client')])
  const profile = await social.loadProfile(pubkey)
  const codes = new Map([...(profile.snapshot ? [profile.snapshot] : []), ...profile.posts].map((e) => [e.id, client.codeOf(e)]))
  return { profile, codes }
}

/** `/c/<world>/<name>`. */
export function CharacterProfilePage() {
  const { world = '', name = '' } = useParams()
  const t = useT()
  const [pubkey, setPubkey] = useState<string | null | 'failed' | undefined>(undefined)
  useEffect(() => {
    let live = true
    setPubkey(undefined)
    import('../nostr/social')
      .then((m) => m.findCharacter(world, name))
      .then(
        (pk) => live && setPubkey(pk),
        () => live && setPubkey('failed'),
      )
    return () => {
      live = false
    }
  }, [world, name])
  if (pubkey === undefined) return <PageSkeleton />
  if (!pubkey || pubkey === 'failed')
    return (
      <Page narrow>
        <EmptyState icon={<IconUser />} title={t('profile.notFound', { name })}>
          {pubkey === 'failed' ? t('post.failed') : t('profile.notFoundText', { name, world })}
        </EmptyState>
      </Page>
    )
  return <ProfileView pubkey={pubkey} />
}

/** `/p/<npub or hex>`. */
export function KeyProfilePage() {
  const { key = '' } = useParams()
  const t = useT()
  const [pubkey, setPubkey] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void import('../nostr/client').then((c) => live && setPubkey(c.parsePubkey(key)))
    return () => {
      live = false
    }
  }, [key])
  if (pubkey === undefined) return <PageSkeleton />
  if (!pubkey)
    return (
      <Page narrow>
        <EmptyState icon={<IconUser />} title={t('profile.badKey')} />
      </Page>
    )
  return <ProfileView pubkey={pubkey} />
}

function ProfileView({ pubkey }: { pubkey: string }) {
  const t = useT()
  const { catalog } = useCatalogState()
  const settings = useNostrSettings()
  const follow = useFollowToggle()
  const followed = allFollowed(settings).includes(pubkey)
  const [data, setData] = useState<Loaded | null>(null)
  useEffect(() => {
    let live = true
    setData(null)
    load(pubkey).then(
      (d) => live && setData(d),
      () => live && setData('failed'),
    )
    return () => {
      live = false
    }
  }, [pubkey])
  const posts = useMemo(() => {
    if (!data || typeof data === 'string') return []
    const { snapshot, posts } = data.profile
    const snapshots = new Map(snapshot ? [[`${KIND.character}:${snapshot.pubkey}:${snapshot.tags.find((x) => x[0] === 'd')?.[1] ?? ''}`, snapshot]] : [])
    return shownPosts(posts, snapshots, catalog)
  }, [data, catalog])

  if (!data) return <PageSkeleton />
  if (data === 'failed')
    return (
      <Page narrow>
        <EmptyState icon={<IconUser />}>{t('post.failed')}</EmptyState>
      </Page>
    )
  const { profile, codes } = data
  const who = profile.who.get(pubkey)
  if (!who)
    return (
      <Page narrow>
        <PageHeader title={shortKey(pubkey)} sub={t('profile.unverified')} />
      </Page>
    )
  const main = who.characters[0]!
  return (
    <Page narrow>
      <PageHeader
        title={
          <>
            {main.name} <span aria-hidden>✓</span>
          </>
        }
        sub={[main.world, t('profile.followers', { n: profile.followers }), t('profile.score', { n: profile.score })].join(' · ')}
        actions={
          <button type="button" className={followed ? 'btn' : 'btn btn-primary'} onClick={() => follow(pubkey, !followed)}>
            <IconFollow filled={!followed} /> {followed ? t('nostr.unfollow') : t('nostr.follow')}
          </button>
        }
      />
      {(who.characters.length > 1 || profile.linked.length > 0) && (
        <p className="muted small">
          {t('profile.alsoPlays')}{' '}
          {[...who.characters.slice(1).map((c) => ({ ...c, pubkey })), ...profile.linked].map((c, i) => (
            <span key={`${c.pubkey}|${c.name}`}>
              {i > 0 && ', '}
              <Link to={characterProfileHref(c.world, c.name)}>{c.name}</Link>
            </span>
          ))}
        </p>
      )}
      <div className="stack gap-3">
        {profile.snapshot && <PostCard event={profile.snapshot} weighed={profile} catalog={catalog} code={codes.get(profile.snapshot.id)} />}
        {posts.map((e) => (
          <PostCard key={e.id} event={e} weighed={profile} catalog={catalog} code={codes.get(e.id)} />
        ))}
        {!profile.snapshot && !posts.length && <EmptyState plain>{t('profile.nothing', { name: main.name })}</EmptyState>}
      </div>
    </Page>
  )
}
