/**
 * Account → Characters → Verified: each of the player's characters can be verified. The player
 * puts their key's `npub` in the character's tibia.com comment; Tibiagram's signer (apps/signer)
 * checks it once and signs a label, kept on the character (`data/verification.ts`). Nostr shows
 * verified characters by name beside what the player shares; the label goes to the relays only
 * while they share. It lasts 30 days and renews by itself while the comment still has the npub.
 *
 * Verifying needs a key: the one in use, or one made here on the first verification.
 */
import { useEffect, useState } from 'react'
import { useCharacters, type Character } from '../data/characters'
import { verificationOf } from '../data/verification'
import { useNostrSettings } from '../nostr/settings'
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
  const { signer } = useNostrSettings()
  const [pubkey, setPubkey] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  // The key in use, to tell a label for it from one for a key no longer used.
  useEffect(() => {
    let live = true
    if (signer || mine.some((c) => c.verification)) void loadNostr().then(([c]) => c.myPubkey().then((pk) => live && setPubkey(pk)))
    else setPubkey(null)
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the key changes, or the first label arrives
  }, [signer, mine.some((c) => c.verification)])
  if (!mine.length) return null
  return (
    <Setting id="verification" label={t('verify.title')} hint={t('verify.sub')}>
      <ul className="notif-chars">
        {mine.map((c) => (
          <VerifyRow key={c.id} character={c} pubkey={pubkey} open={open === c.id} onOpen={(on) => setOpen(on ? c.id : null)} onKey={setPubkey} />
        ))}
      </ul>
    </Setting>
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
    const pk = await verify.keyForVerifying()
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
