/**
 * Who shared something on the network: their verified character name, or a short key. A menu followers
 * (public: their shares come first, here and in everyone's ranking) or mutes them (kept here) (`nostr/settings.ts`); both are kept on this device.
 */
import type { SharedStamp } from '@tibiagram/tibia-observer'
import type { Author } from '../nostr/trust'
import { addressOf, useChangedSinceVote, useMyVote, type Vote } from '../data/votes'
import { mutePlayer, followPlayer, voteOn } from '../nostr/hooks'
import { allFollowed, shortKey, useNostrSettings } from '../nostr/settings'
import { getActiveCharacter } from '../data/characters'
import { verificationOf } from '../data/verification'
import { Link } from 'react-router-dom'
import { keyProfileHref } from '../lib/profileLinks'
import { IconBellOff, IconCheck, IconFollow, IconUser } from './icons'
import { Menu, useToast } from './ui'
import { useT } from '../i18n'

/**
 * Whether the player can act on the network now, saying why not: they act as the character selected
 * in the account menu, and only a verified character posts, votes or comments (ADR 0009).
 * `verified: false` asks only for a character (following works before verifying; the list goes out
 * once it is).
 */
export function useActGuard(): (verified?: boolean) => boolean {
  const t = useT()
  const toast = useToast()
  return (verified = true) => {
    const me = getActiveCharacter()
    if (!me || me.source.kind === 'shared') {
      toast(t('act.pickCharacter'))
      return false
    }
    if (verified && !verificationOf(me)) {
      toast(t('act.verifyFirst', { name: me.name }))
      return false
    }
    return true
  }
}

/** Follows or unfollows a player, as the selected character (unfollowing: as none of the player's characters). */
export function useFollowToggle(): (pubkey: string, on: boolean) => void {
  const guard = useActGuard()
  return (pubkey, on) => {
    if (on && !guard(false)) return
    void followPlayer(pubkey, on)
  }
}

/**
 * A player's name; it opens Follow, 👍 Right / 👎 Wrong on their day (when it came from the network,
 * `author.ref`), and Mute.
 */
export function AuthorName({ author }: { author: Author }) {
  const t = useT()
  const follow = useFollowToggle()
  const label = author.name ?? shortKey(author.pubkey)
  const mine = useMyVote(author.ref ? addressOf(author.ref) : '')
  const changed = useChangedSinceVote(author.ref)
  const guard = useActGuard()
  const vote = (v: Vote) => {
    if (!author.ref || !guard()) return
    void voteOn(author.ref, mine === v ? null : v)
  }
  return (
    <Menu
      trigger={(toggle) => (
        <button
          type="button"
          className="link-button author-name"
          onClick={toggle}
          title={author.name ? t('nostr.verifiedAs', { name: author.name }) : t('nostr.unverified')}
        >
          {author.followed && (
            <span className="author-follow" aria-label={t('nostr.following')}>
              <IconFollow filled />{' '}
            </span>
          )}
          {label}
          {author.name && <span aria-hidden> ✓</span>}
        </button>
      )}
    >
      <Link role="menuitem" to={keyProfileHref(author.pubkey)}>
        <IconUser /> {t('profile.open')}
      </Link>
      <button type="button" role="menuitem" onClick={() => follow(author.pubkey, !author.followed)}>
        <IconFollow filled={!author.followed} /> {author.followed ? t('nostr.unfollow') : t('nostr.follow')}
      </button>
      {author.ref &&
        (['right', 'wrong'] as const).map((v) => (
          <button key={v} type="button" role="menuitemcheckbox" aria-checked={mine === v} className={mine === v ? 'on' : undefined} onClick={() => vote(v)} title={t(v === 'right' ? 'vote.rightTitle' : 'vote.wrongTitle')}>
            <span aria-hidden>{v === 'right' ? '👍' : '👎'}</span> {t(v === 'right' ? 'vote.dayRight' : 'vote.dayWrong')}
            {mine === v && <IconCheck />}
            {mine === v && changed && <span className="vote-changed small">{t('vote.changed')}</span>}
          </button>
        ))}
      <button type="button" role="menuitem" className="danger" onClick={() => mutePlayer(author.pubkey)}>
        <IconBellOff /> {t('nostr.mute')}
      </button>
    </Menu>
  )
}

/**
 * The stamp on something another player shared: "shared by Knightly ✓" (their name opens the follow
 * and mute menu), or "from a link" when an unsigned link brought it.
 */
export function SharedStampLabel({ stamp }: { stamp: SharedStamp }) {
  const t = useT()
  const followed = allFollowed(useNostrSettings())
  if (!stamp.pubkey) return <span className="muted shared-by">{t(stamp.via === 'link' ? 'stamp.link' : 'stamp.someone')}</span>
  return (
    <span className="muted shared-by">
      {t(stamp.via === 'link' ? 'stamp.linkBy' : 'stamp.by')} <AuthorName author={{ pubkey: stamp.pubkey, name: stamp.name, followed: followed.includes(stamp.pubkey), ref: stamp.ref }} />
    </span>
  )
}
