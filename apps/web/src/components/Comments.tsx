/**
 * Comments under a post (NIP-22, ADR 0009): read when opened, from verified characters only (others
 * only read), oldest first. Writing one goes out as the character selected in the account menu,
 * which must be verified. A comment folded by reports shows collapsed; links in it are clickable
 * only from characters the reader follows (`PostText`).
 */
import { useEffect, useState } from 'react'
import type { SignedEvent } from '../share/event'
import type { Weighed } from '../nostr/social'
import { PostAuthor, Folded } from './PostCard'
import { PostText } from './PostText'
import { useActGuard } from './NostrAuthor'
import { useToast } from './ui'
import { useT } from '../i18n'

const social = () => import('../nostr/social')

export function Comments({ target, count }: { target: SignedEvent; count: number }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" className="linkish small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {count ? t('post.comments', { n: count }) : t('post.comment')}
      </button>
      {open && <CommentList target={target} />}
    </div>
  )
}

function CommentList({ target }: { target: SignedEvent }) {
  const t = useT()
  const toast = useToast()
  const guard = useActGuard()
  const [data, setData] = useState<({ list: SignedEvent[] } & Weighed) | null | 'failed'>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [max, setMax] = useState(500)
  const load = () =>
    void social()
      .then((m) => {
        setMax(m.COMMENT_MAX)
        return m.loadComments(target)
      })
      .then(setData, () => setData('failed'))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per post
  useEffect(load, [target.id])
  const send = async () => {
    if (!guard()) return
    setBusy(true)
    const r = await (await social()).postComment(target, text).catch(() => 'queued' as const)
    setBusy(false)
    if (r === 'unverified') return
    if (r !== 'empty') setText('')
    toast(t(r === 'posted' ? 'post.commented' : r === 'queued' ? 'post.commentQueued' : 'post.commentEmpty'))
    load()
  }
  return (
    <div className="stack gap-2 mt-2 pl-3 border-l-2 border-line">
      {data === null && <p className="muted small m-0">{t('post.loading')}</p>}
      {data === 'failed' && <p className="muted small m-0">{t('post.failed')}</p>}
      {data && data !== 'failed' && !data.list.length && <p className="muted small m-0">{t('post.noComments')}</p>}
      {data &&
        data !== 'failed' &&
        data.list.map((c) => {
          const who = data.who.get(c.pubkey)
          if (!who) return null
          const folded = data.folded.has(c.id) || data.foldedAuthors.has(c.pubkey)
          return (
            <div key={c.id} className="flex flex-col gap-1">
              <PostAuthor who={who} event={c} />
              <Folded folded={folded}>
                <PostText text={c.content} trusted={who.followed} className="small" />
              </Folded>
            </div>
          )
        })}
      <form
        className="row gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <input className="input grow" value={text} maxLength={max} onChange={(e) => setText(e.target.value)} placeholder={t('post.commentPh')} aria-label={t('post.comment')} />
        <button type="submit" className="btn btn-sm" disabled={busy || !text.trim()}>
          {t('post.send')}
        </button>
      </form>
    </div>
  )
}
