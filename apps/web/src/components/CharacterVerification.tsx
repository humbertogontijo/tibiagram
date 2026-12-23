/**
 * Account → Characters → Verified: each of the player's characters can be verified. Each character
 * has its own key (ADR 0009), so verifying one never links it to the others. The player puts that
 * key's `npub` in the character's tibia.com comment; Tibiagram's signer (apps/signer)
 * checks it once and signs a label, kept on the character (`data/verification.ts`). Nostr shows
 * verified characters by name beside what the player shares; the label goes to the relays only
 * while they share. It lasts 30 days and renews by itself while the comment still has the npub.
 *
 * Verifying needs the character's key: one made here on its first verification, unless it uses a
 * key brought from elsewhere. Only verified characters post, vote or comment; others only read.
 */
import { useEffect, useState } from 'react'
import { useCharacters, type Character } from '../data/characters'
import { verificationOf } from '../data/verification'
import { shareNow } from '../nostr/hooks'
import { setNostrSettings, useNostrSettings } from '../nostr/settings'
import { Setting } from './ds'
import { IconCheck } from './icons'
import { useToast } from './ui'
import { fmtDate, useT } from '../i18n'

type Mods = [typeof import('../nostr/client'), typeof import('../nostr/verify')]
let loading: Promise<Mods> | null = null
const loadNostr = () => (loading ??= Promise.all([import('../nostr/client'), import('../nostr/verify')]))

export function CharacterVerification() {
  const t = useT()
  const mine = useCharacters().filter((c) => c.source.kind !== 'shared')
  const settings = useNostrSettings()
  const [keys, setKeys] = useState<Record<string, string | null>>({})
  const [open, setOpen] = useState<string | null>(null)
  // Each character's key, to tell a label for it from one for a key no longer used.
  const ids = mine.map((c) => c.id).join()
  useEffect(() => {
    let live = true
    void loadNostr().then(async ([c]) => {
      const out: Record<string, string | null> = {}
      for (const x of mine) out[x.id] = await c.pubkeyOf(x.id)
      if (live) setKeys(out)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the characters or keys change
  }, [ids, settings])
  if (!mine.length) return null
  return (
    <Setting id="verification" label={t('verify.title')} hint={t('verify.sub')}>
      <ul className="notif-chars">
        {mine.map((c) => (
          <VerifyRow key={c.id} character={c} pubkey={keys[c.id] ?? null} open={open === c.id} onOpen={(on) => setOpen(on ? c.id : null)} onKey={(pk) => setKeys((k) => ({ ...k, [c.id]: pk }))} />
        ))}
      </ul>
      <LinkMine />
    </Setting>
  )
}

/**
 * With two or more verified characters: show them as one player (each key links the others, kind
 * 36108), or not. Off by default: keys per character keep them apart (ADR 0009).
 */
function LinkMine() {
  const t = useT()
  const toast = useToast()
  const { linkMine } = useNostrSettings()
  const verified = useCharacters().filter((c) => c.source.kind !== 'shared' && verificationOf(c))
  const [busy, setBusy] = useState(false)
  if (verified.length < 2) return null
  const set = async (on: boolean) => {
    if (on && !window.confirm(t('link.confirm', { names: verified.map((c) => c.name).join(', ') }))) return
    setBusy(true)
    const n = await (await import('../nostr/social')).linkMyCharacters(on).catch(() => 0)
    setBusy(false)
    if (n < 2) return toast(t('post.failed'))
    setNostrSettings({ linkMine: on })
    toast(t(on ? 'link.on' : 'link.off'))
  }
  return (
    <label className="toggle small mt-2">
      <input type="checkbox" checked={linkMine} disabled={busy} onChange={(e) => void set(e.target.checked)} />
      <span>{t('link.label')}</span>
    </label>
  )
}

function VerifyRow({ character: c, pubkey, open, onOpen, onKey }: { character: Character; pubkey: string | null; open: boolean; onOpen: (on: boolean) => void; onKey: (pk: string) => void }) {
  const t = useT()
  const toast = useToast()
  const [npub, setNpub] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const label = pubkey ? verificationOf(c, pubkey) : null
  const otherKey = !label && !!verificationOf(c)
  const start = async () => {
    setBusy(true)
    const [client, verify] = await loadNostr()
    const pk = await verify.keyForVerifying(c.id).catch(() => null)
    setBusy(false)
    if (!pk) return toast(t('nostr.verify_noKey'))
    onKey(pk)
    setNpub(client.npub(pk))
    onOpen(true)
  }
  const check = async () => {
    setBusy(true)
    const r = await (await loadNostr())[1].verifyCharacter(c.id)
    setBusy(false)
    if (r.ok) {
      toast(t('nostr.verifiedOk', { name: r.label.name }))
      onOpen(false)
      // What was input before it was verified goes out now.
      shareNow()
    } else toast(t(`nostr.verify_${r.reason}`, { name: c.name }))
  }
  return (
    <li className="stack min-0">
      <p className="m-0">
        <b>{c.name}</b> <span className="muted small">· {c.world}</span>
        {label ? (
          <span className="small nostr-verified">
            {' '}
            · <IconCheck /> {t('nostr.verified')} <span className="muted">{t('verify.until', { date: fmtDate(label.expiresAt) })}</span>
          </span>
        ) : (
          !open && (
            <>
              {' '}
              <button type="button" className="linkish small" disabled={busy} onClick={() => void start()}>
                {t('verify.start')}
              </button>
              {otherKey && <span className="muted small"> · {t('verify.otherKey')}</span>}
            </>
          )
        )}
      </p>
      {open && npub && !label && (
        <>
          <ol className="small nostr-steps">
            <li>
              {t('nostr.verifyStep1', { name: c.name })} <code className="nostr-npub">{npub}</code>{' '}
              <button type="button" className="linkish small" onClick={() => void navigator.clipboard.writeText(npub).then(() => toast(t('nostr.npubCopied')))}>
                {t('nostr.copy')}
              </button>
            </li>
            <li>{t('nostr.verifyStep2')}</li>
          </ol>
          <div className="row gap-2">
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void check()}>
              {busy ? t('nostr.checking') : t('nostr.check', { name: c.name })}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpen(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </>
      )}
    </li>
  )
}
