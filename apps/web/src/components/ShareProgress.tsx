/**
 * On the player's own character page: share its progress with other players (ADR 0009). It shows
 * what the character reached since it was last shared (`lib/milestones.ts`), or, the first time, an
 * offer to share at all. Sharing posts the snapshot (the profile shows it) and one post per
 * milestone, under the character's own key (`nostr/progress.ts`). An unverified character can't
 * post: the card points to verifying it instead. "Not now" hides it until something new is reached.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { verificationOf } from '../data/verification'
import { milestoneKey, milestonesBetween, type Milestone } from '../lib/milestones'
import { PART_LABEL } from '../lib/completion'
import { setLastShared, useLastShared } from '../nostr/myProgress'
import { CAPTION_MAX, KIND, PACKED } from '../share/event'
import { characterCodec } from '../share/kinds/character'
import { profileHref } from '../lib/profileLinks'
import { IconNetwork, IconTrophy } from './icons'
import { useToast } from './ui'
import { t as tt, useT } from '../i18n'

/** What a milestone says, in the reader's language. */
export function milestoneLabel(catalog: Catalog | null, m: Milestone): string {
  switch (m.type) {
    case 'complete':
      return tt('ms.complete', { part: PART_LABEL[m.part] })
    case 'score':
      return tt('ms.score', { percent: m.percent })
    case 'title':
      return tt('ms.title', { title: catalog?.titleIndex.get(m.key)?.name ?? m.key })
    case 'boss':
      return tt('ms.boss', { boss: catalog?.index.bosstiary.get(m.key)?.name ?? m.key })
  }
}

/** The character as it was last shared, read back from the packed snapshot kept here. */
function sharedCharacter(content: string | undefined): Character | null {
  if (!content) return null
  return characterCodec.fromEvent({ kind: KIND.character, created_at: 0, tags: [['encoding', PACKED]], content }, Date.now())
}

export function ShareProgress({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const toast = useToast()
  const last = useLastShared(character.id)
  const [open, setOpen] = useState(false)
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const milestones = useMemo(() => milestonesBetween(catalog, sharedCharacter(last?.content), character), [catalog, last?.content, character])
  const verified = !!verificationOf(character)
  const shared = !!last?.content
  const key = shared ? milestones.map(milestoneKey).join() : 'first'
  if ((shared && !milestones.length) || last?.dismissed === key) return null

  const notNow = () => setLastShared(character.id, { dismissed: key })

  if (!verified)
    return (
      <div className="banner mb-5">
        <span className="grow">{t('progress.verifyFirst', { name: character.name })}</span>
        <Link className="btn btn-sm" to="/account#verification">
          {t('nostr.verifyIt')}
        </Link>
        <button type="button" className="btn btn-sm btn-ghost" onClick={notNow}>
          {t('progress.notNow')}
        </button>
      </div>
    )

  const share = async () => {
    setBusy(true)
    const r = await (await import('../nostr/progress')).shareProgress(character.id, caption, milestones).catch(() => 'queued' as const)
    setBusy(false)
    setOpen(false)
    setCaption('')
    toast(t(r === 'posted' ? 'progress.posted' : r === 'queued' ? 'progress.queued' : 'progress.unverified', { name: character.name }))
  }

  return (
    <div className="banner banner-accent mb-5 flex-col items-stretch gap-2">
      <div className="row gap-2 wrap">
        <span className="grow">
          {shared ? t('progress.new', { name: character.name }) : t('progress.first', { name: character.name })}{' '}
          <Link to={profileHref(character)} className="small">
            {t('progress.profile')}
          </Link>
        </span>
        {!open && (
          <>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen(true)}>
              <IconNetwork /> {t('progress.share')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={notNow}>
              {t('progress.notNow')}
            </button>
          </>
        )}
      </div>
      {milestones.length > 0 && (
        <ul className="small m-0 p-0 list-none flex flex-wrap gap-x-3 gap-y-1">
          {milestones.map((m) => (
            <li key={milestoneKey(m)} className="inline-flex items-center gap-1">
              <IconTrophy /> {milestoneLabel(catalog, m)}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <form
          className="stack gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void share()
          }}
        >
          <textarea
            className="input"
            rows={2}
            maxLength={CAPTION_MAX}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t('progress.captionPh')}
            aria-label={t('progress.caption')}
          />
          <p className="muted small m-0">{t('progress.public')}</p>
          <div className="row gap-2">
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              {busy ? t('progress.sharing') : t('progress.share')}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
