/**
 * Account → Network (docs/nostr.md): what players input from the game, and what their Observer
 * sees, shared with other players through public Nostr relays. Both ways are by hand by default
 * (Today's Network button: Receive and Send); each can be made automatic here.
 *
 * - Receiving: automatic shows what others share live; off, the player adds it by hand.
 * - Sharing: one switch: the player's day (world changes input from Guide NPCs and, with Observer
 *   linked, its mini world changes, raids and events) goes out by itself as it grows.
 * - The player acts as the character selected in the account menu: others see its name beside
 *   what it shares, and only a verified character posts (verified under Characters,
 *   `CharacterVerification.tsx`).
 * - Keys: one per character (ADR 0009), made here when a character is first verified (kept in this
 *   browser, moved by the account export). One character may use a key brought from elsewhere: an
 *   `nsec`, a browser extension (NIP-07), or a remote signer (NIP-46, `bunker://`). That key also
 *   counts its own Nostr follows and public mutes, and can add the relays from its NIP-65 list; keys
 *   made here publish one.
 * - Followed and muted players (follow by npub too).
 * - A Nostr subsection: the key, and relays (each with how it has been doing in this browser).
 *
 * The Nostr bundle (`nostr/client.ts`, `verify.ts`) loads only once a key is in use or asked for.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getCharacters, useActiveCharacter, useCharacters, type Character } from '../data/characters'
import { verificationOf } from '../data/verification'
import { refreshProfileLists, relaysChanged, resetAutoShareToasts, setAutoPull } from '../nostr/hooks'
import { useProfileLists } from '../nostr/profileLists'
import { relayState, useRelayHealth } from '../nostr/relayHealth'
import { allFollowed, DEFAULT_RELAYS, isRelayUrl, setMuted, setNostrSettings, shortKey, useNostrSettings } from '../nostr/settings'
import { useFollowToggle } from './NostrAuthor'
import { useObserverStatus } from '../observer/ObserverPromo'
import { IconCheck, IconCopy, IconEye, IconKeyboard, IconPlus, IconFollow, IconRefresh, IconTrash, IconX } from './icons'
import { useToast } from './ui'
import { locale, useT } from '../i18n'

type Client = typeof import('../nostr/client')
type Verify = typeof import('../nostr/verify')

let loading: Promise<[Client, Verify]> | null = null
const loadNostr = () => (loading ??= Promise.all([import('../nostr/client'), import('../nostr/verify')]))

/** The Nostr bundle, once loaded; `load` asks for it. */
function useNostrBundle(want: boolean): [[Client, Verify] | null, () => Promise<[Client, Verify]>] {
  const [mods, setMods] = useState<[Client, Verify] | null>(null)
  const load = () => loadNostr().then((m) => (setMods(m), m))
  useEffect(() => {
    if (want && !mods) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when wanted
  }, [want])
  return [mods, load]
}

export function NostrSettings() {
  const t = useT()
  const toast = useToast()
  const s = useNostrSettings()
  const observer = useObserverStatus() === 'linked'
  const acting = useActiveCharacter()
  const me = acting && acting.source.kind !== 'shared' ? acting : null
  const [mods, load] = useNostrBundle(!!me)
  const [pubkey, setPubkey] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    if (mods && me) void mods[0].pubkeyOf(me.id).then((pk) => live && setPubkey(pk))
    else setPubkey(null)
    return () => {
      live = false
    }
  }, [mods, s, me])

  // Only verified characters post: sharing goes out as each world's verified character.
  const setShare = (share: boolean) => {
    if (share) {
      // Catch the usual miss before anything is "shared" with no feedback: need a verified character.
      const verified = getCharacters().some((c) => c.source.kind !== 'shared' && verificationOf(c))
      if (!verified) {
        toast(t('nostr.shareNeedVerify'))
        return
      }
      // The one moment a player agrees to posting: say what posting means.
      if (!window.confirm(t('nostr.shareConfirm'))) return
      resetAutoShareToasts()
      setNostrSettings({ share: true })
      // Labels first: other browsers only show a share from a verified character on the relays.
      void import('../nostr/verify').then((m) => m.publishMyLabels(true)).catch(() => {})
      // Push what's already known (Observer facts, if linked) so turning it on actually shares.
      void import('../observer/engine').then((m) => m.observerSend({ type: 'pollNow' })).catch(() => {})
      return
    }
    setNostrSettings({ share: false })
  }

  // Receiving automatically: relays see this browser ask, and today's hand-picked data gives way.
  const setReceive = (on: boolean) => {
    if (on && !window.confirm(t('st.autoConfirm'))) return
    setAutoPull(on)
  }

  return (
    <>
      <div className="card settings nostr-settings">
        <div className="setting">
          <span className="setting-label">
            {t('net.receive')}
            <span className="muted small">{t('net.receiveSub')}</span>
          </span>
          <label className="toggle nostr-master">
            <input type="checkbox" checked={s.autoPull} onChange={(e) => setReceive(e.target.checked)} />
            <span>
              <b>{t('net.receiveOn')}</b>
            </span>
          </label>
        </div>

        <div className="setting">
          <span className="setting-label">
            {t('nostr.share')}
            <span className="muted small">{t('nostr.shareSub')}</span>
          </span>
          <div className="stack gap-2 min-0">
            <label className="toggle nostr-master">
              <input type="checkbox" checked={s.share} onChange={(e) => setShare(e.target.checked)} />
              <span>
                <b>{t('nostr.shareOn')}</b>
              </span>
            </label>
            {s.share && (
              <ul className="stack gap-1 nostr-kinds">
                <ShareKind source="manual" label={t('nostr.shareGuide')} />
                {observer ? (
                  <>
                    <ShareKind source="observer" label={t('nostr.shareMwc')} />
                    <ShareKind source="observer" label={t('nostr.shareRaids')} />
                    <ShareKind source="observer" label={t('nostr.shareEvents')} />
                  </>
                ) : (
                  <li className="muted small">{t('nostr.observerOnly')}</li>
                )}
              </ul>
            )}
            {s.share && me && pubkey && !verificationOf(me, pubkey) && (
              <p className="muted small m-0">
                {t('nostr.readOnly')} <Link to="/account#verification">{t('nostr.verifyIt')}</Link>
              </p>
            )}
          </div>
        </div>

        <ActingRow character={me} pubkey={pubkey} />
        <PeopleRow mods={mods} load={load} />
      </div>

      <div className="stack gap-2">
        <div>
          <h3 id="nostr" className="subsection-title">
            Nostr
          </h3>
          <p className="muted small mt-1">{t('net.nostrSub')}</p>
        </div>
        <div className="card settings nostr-settings">
          <KeyRow character={me} mods={mods} load={load} pubkey={pubkey} setPubkey={setPubkey} />
          <RelaysRow />
        </div>
      </div>
    </>
  )
}

/** One kind of thing in the day that goes out: its name, and where it comes from (an icon with a tooltip). */
function ShareKind({ source, label }: { source: 'manual' | 'observer'; label: string }) {
  const t = useT()
  const hint = t(source === 'manual' ? 'nostr.fromManual' : 'nostr.fromObserver')
  return (
    <li className="share-kind small">
      <IconCheck />
      <span>{label}</span>
      <span className="share-source" title={hint} aria-label={hint} role="img">
        {source === 'manual' ? <IconKeyboard /> : <IconEye />}
      </span>
    </li>
  )
}

function KeyRow({
  character,
  mods,
  load,
  pubkey,
  setPubkey,
}: {
  character: Character | null
  mods: [Client, Verify] | null
  load: () => Promise<[Client, Verify]>
  pubkey: string | null
  setPubkey: (pk: string | null) => void
}) {
  const t = useT()
  const toast = useToast()
  const { signer: anySigner, keyCharacter } = useNostrSettings()
  const all = useCharacters()
  const [importing, setImporting] = useState<'nsec' | 'bunker' | null>(null)
  const [secret, setSecret] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [bunkerUrl, setBunkerUrl] = useState('')
  // The key brought from elsewhere belongs to one character: this one, another, or none.
  const signer = anySigner && keyCharacter === character?.id ? anySigner : null
  const signerElsewhere = anySigner && keyCharacter !== character?.id ? all.find((c) => c.id === keyCharacter) : undefined
  const connect = async () => {
    if (!character) return
    setConnecting(true)
    try {
      const [c] = await load()
      setPubkey(await c.connectBunker(character.id, bunkerUrl))
      setBunkerUrl('')
      setImporting(null)
    } catch {
      toast(t('nostr.bunkerFailed'))
    } finally {
      setConnecting(false)
    }
  }
  const label = signer === 'nip07' ? t('nostr.keyExtension') : signer === 'nip46' ? t('nostr.keyBunker') : signer === 'local' ? t('nostr.keyBrought') : t('nostr.keyHere')
  const forgetQ = signer === 'nip46' ? 'nostr.stopBunkerQ' : signer === 'nip07' ? 'nostr.stopExtensionQ' : 'nostr.forgetQ'
  const forgetLabel = signer === 'nip46' ? t('nostr.stopBunker') : signer === 'nip07' ? t('nostr.stopExtension') : t('nostr.forget')
  if (!character)
    return (
      <div className="setting">
        <span className="setting-label">
          {t('nostr.key')}
          <span className="muted small">{t('nostr.keySub')}</span>
        </span>
        <p className="muted small m-0">{t('act.pickCharacter')}</p>
      </div>
    )
  // NIP-07 extensions put `window.nostr` there; checked without loading the Nostr bundle.
  const extension = typeof window !== 'undefined' && 'nostr' in window
  const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => toast(done), () => window.prompt('', text))

  return (
    <div className="setting">
      <span className="setting-label">
        {t('nostr.key')}
        <span className="muted small">{t('nostr.keySub')}</span>
      </span>
      <div className="stack gap-2 min-0">
        {pubkey && mods ? (
          <>
            <p className="small">
              <b>{character.name}</b> · {label}: <code className="nostr-npub">{mods[0].shortNpub(pubkey)}</code>
            </p>
            <div className="row gap-1 wrap">
              <button type="button" className="btn btn-sm" onClick={() => copy(mods[0].npub(pubkey), t('nostr.npubCopied'))}>
                <IconCopy /> {t('nostr.copyNpub')}
              </button>
              {(signer === 'local' || !signer) && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    const sk = mods[0].secretHexOf(character.id)
                    if (sk && window.confirm(t('nostr.copyNsecQ'))) copy(mods[0].nsec(sk), t('nostr.nsecCopied'))
                  }}
                >
                  <IconCopy /> {t('nostr.copyNsec')}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-ghost nostr-danger"
                onClick={() => {
                  if (!window.confirm(t(forgetQ, { name: character.name }))) return
                  mods[0].forgetKey(character.id)
                  setPubkey(null)
                }}
              >
                <IconTrash /> {forgetLabel}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small">{t('nostr.noKey', { name: character.name })}</p>
            {signerElsewhere && <p className="muted small m-0">{t('nostr.signerElsewhere', { name: signerElsewhere.name })}</p>}
            <div className="row gap-1 wrap">
              <button type="button" className="btn btn-sm" onClick={() => void load().then(async ([c]) => setPubkey(await c.ensureKey(character.id)))}>
                {t('nostr.makeKey')}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" aria-pressed={importing === 'nsec'} onClick={() => setImporting((v) => (v === 'nsec' ? null : 'nsec'))}>
                {t('nostr.importKey')}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" aria-pressed={importing === 'bunker'} onClick={() => setImporting((v) => (v === 'bunker' ? null : 'bunker'))}>
                {t('nostr.useBunker')}
              </button>
              {extension && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() =>
                    void load().then(async ([c]) => {
                      if (signerElsewhere && !window.confirm(t('nostr.moveSignerQ', { from: signerElsewhere.name, to: character.name }))) return
                      c.chooseExtension(character.id)
                      setPubkey(await c.pubkeyOf(character.id))
                    })
                  }
                >
                  {t('nostr.useExtension')}
                </button>
              )}
            </div>
            {importing === 'bunker' && (
              <form
                className="stack gap-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void connect()
                }}
              >
                <div className="row gap-1">
                  <input
                    className="input grow"
                    autoComplete="off"
                    spellCheck={false}
                    value={bunkerUrl}
                    onChange={(e) => setBunkerUrl(e.target.value)}
                    placeholder="bunker://…"
                    aria-label={t('nostr.useBunker')}
                    disabled={connecting}
                  />
                  <button type="submit" className="btn btn-sm btn-primary" disabled={!bunkerUrl.trim() || connecting}>
                    {connecting ? t('nostr.bunkerConnecting') : t('nostr.bunkerConnect')}
                  </button>
                </div>
                <span className="muted small">{t('nostr.bunkerHint')}</span>
              </form>
            )}
            {importing === 'nsec' && (
              <form
                className="row gap-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void load().then(async ([c]) => {
                    if (signerElsewhere && !window.confirm(t('nostr.moveSignerQ', { from: signerElsewhere.name, to: character.name }))) return
                    if (!c.importLocalKey(character.id, secret)) return toast(t('nostr.badKey'))
                    setSecret('')
                    setImporting(null)
                    setPubkey(await c.pubkeyOf(character.id))
                  })
                }}
              >
                <input className="input grow" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="nsec1…" aria-label={t('nostr.importKey')} />
                <button type="submit" className="btn btn-sm btn-primary" disabled={!secret.trim()}>
                  {t('common.save')}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/**
 * Who the player posts as: the character selected in the account menu, and whether it is verified
 * (only verified characters post, vote or comment; verified under Characters).
 */
function ActingRow({ character, pubkey }: { character: Character | null; pubkey: string | null }) {
  const t = useT()
  const isVerified = !!character && !!pubkey && !!verificationOf(character, pubkey)
  return (
    <div className="setting">
      <span className="setting-label">
        {t('nostr.acting')}
        <span className="muted small">{t('nostr.actingSub')}</span>
      </span>
      <div className="stack gap-2 min-0">
        {!character ? (
          <p className="muted small m-0">
            {t('act.pickCharacter')} <Link to="/add">{t('acct.addCharacter')}</Link>
          </p>
        ) : (
          <p className="m-0">
            <b>{character.name}</b> <span className="muted small">· {character.world}</span>
            {isVerified ? (
              <span className="small nostr-verified">
                {' '}
                · <IconCheck /> {t('nostr.verified')}
              </span>
            ) : (
              <span className="small">
                {' '}
                · {t('nostr.readOnly')} <Link to="/account#verification">{t('nostr.verifyIt')}</Link>
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  )
}

/** Followed and muted players, subscribed lists, and links to share them. */
function PeopleRow({ mods, load }: { mods: [Client, Verify] | null; load: () => Promise<[Client, Verify]> }) {
  const t = useT()
  const toast = useToast()
  const s = useNostrSettings()
  const followed = allFollowed(s)
  const { mutes } = s
  const follow = useFollowToggle()
  const [adding, setAdding] = useState('')
  const add = async () => {
    const [c] = mods ?? (await load())
    const pk = c.parsePubkey(adding)
    if (!pk) return toast(t('nostr.badNpub'))
    follow(pk, true)
    setAdding('')
  }
  return (
    <div className="setting">
      <span className="setting-label">
        {t('nostr.people')}
        <span className="muted small">{t('nostr.peopleSub')}</span>
      </span>
      <div className="stack gap-2 min-0">
        {!followed.length && !mutes.length && <p className="muted small m-0">{t('nostr.peopleNone')}</p>}
        <PeopleList title={t('nostr.followingList')} icon={<IconFollow filled />} keys={followed} onRemove={(k) => follow(k, false)} removeLabel={t('nostr.unfollow')} />
        <PeopleList title={t('nostr.muted')} keys={mutes} onRemove={(k) => setMuted(k, false)} removeLabel={t('nostr.unmute')} />
        <ProfileListsLine />
        <form
          className="row gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input className="input grow" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="npub1…" aria-label={t('nostr.follow')} />
          <button type="submit" className="btn btn-sm" disabled={!adding.trim()}>
            <IconFollow /> {t('nostr.follow')}
          </button>
        </form>
      </div>
    </div>
  )
}

/**
 * A key brought from elsewhere: its own Nostr follows and public mutes count here too (`profileLists.ts`).
 * Says how many, with a way to read them again.
 */
function ProfileListsLine() {
  const t = useT()
  const { signer, madeHere } = useNostrSettings()
  const lists = useProfileLists()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (signer && !madeHere && !lists) void refreshProfileLists()
  }, [signer, madeHere, lists])
  if (!signer || madeHere) return null
  return (
    <p className="muted small m-0 row gap-1 wrap">
      <span>{lists ? t('nostr.profileLists', { f: lists.follows.length, m: lists.mutes.length }) : t('nostr.profileListsNone')}</span>
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        aria-label={t('nostr.profileListsRefresh')}
        title={t('nostr.profileListsRefresh')}
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void refreshProfileLists().finally(() => setBusy(false))
        }}
      >
        <IconRefresh />
      </button>
    </p>
  )
}

function PeopleList({ title, icon, keys, onRemove, removeLabel }: { title: string; icon?: React.ReactNode; keys: string[]; onRemove: (k: string) => void; removeLabel: string }) {
  if (!keys.length) return null
  return (
    <div className="stack gap-1">
      <span className="small muted">{title}</span>
      <ul className="setting-list">
        {keys.map((k) => (
          <li key={k}>
            {icon}
            <code>{shortKey(k)}</code>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={removeLabel} title={removeLabel} onClick={() => onRemove(k)}>
              <IconX />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function RelaysRow() {
  const t = useT()
  const toast = useToast()
  const { relays, signer, madeHere } = useNostrSettings()
  const [adding, setAdding] = useState('')
  const [fromProfile, setFromProfile] = useState(false)
  const setRelays = (list: string[]) => {
    setNostrSettings({ relays: list })
    relaysChanged()
  }
  const add = () => {
    const url = adding.trim().replace(/\/+$/, '')
    if (!isRelayUrl(url)) return toast(t('nostr.badRelay', { relay: url }))
    setRelays([...new Set([...relays, url])])
    setAdding('')
  }
  // A key brought from elsewhere: the relays its NIP-65 list names.
  const addFromProfile = async () => {
    setFromProfile(true)
    try {
      const c = await import('../nostr/client')
      const { keyCharacter } = (await import('../nostr/settings')).nostrSettings()
      const pk = keyCharacter ? await c.pubkeyOf(keyCharacter) : null
      const theirs = pk ? await c.relayListOf(pk) : []
      const added = theirs.filter((r) => !relays.includes(r))
      if (added.length) setRelays([...relays, ...added])
      toast(theirs.length ? t('nostr.profileRelaysAdded', { n: added.length }) : t('nostr.profileRelaysNone'))
    } catch {
      toast(t('nostr.profileRelaysNone'))
    } finally {
      setFromProfile(false)
    }
  }
  return (
    <div className="setting">
      <span className="setting-label">
        {t('nostr.relays')}
        <span className="muted small">{t('nostr.relaysSub')}</span>
      </span>
      <div className="stack gap-2 min-0">
        <ul className="setting-list nostr-relays">
          {relays.map((r) => (
            <li key={r}>
              <div className="nostr-relay">
                <code>{r}</code>
                <RelayHealthLine url={r} />
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label={t('nostr.remove')}
                title={t('nostr.remove')}
                disabled={relays.length < 2}
                onClick={() => setRelays(relays.filter((x) => x !== r))}
              >
                <IconX />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="row gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input className="input grow" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="wss://…" aria-label={t('nostr.addRelay')} spellCheck={false} />
          <button type="submit" className="btn btn-sm" disabled={!adding.trim()}>
            <IconPlus /> {t('nostr.addRelay')}
          </button>
        </form>
        {(relays.join() !== DEFAULT_RELAYS.join() || (signer && !madeHere)) && (
          <div className="row gap-1 wrap">
            {signer && !madeHere && (
              <button type="button" className="btn btn-sm btn-ghost" disabled={fromProfile} onClick={() => void addFromProfile()}>
                {t('nostr.profileRelays')}
              </button>
            )}
            {relays.join() !== DEFAULT_RELAYS.join() && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRelays(DEFAULT_RELAYS)}>
                {t('nostr.relaysDefault')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** "5 minutes ago", in the site's language. */
function ago(at: number, now: number): string {
  const s = Math.round((at - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  if (s > -60) return rtf.format(0, 'second')
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute')
  if (s > -86_400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86_400), 'day')
}

/** How a relay has been doing, as this browser saw it: answering or not, and the last post it took or turned down. */
function RelayHealthLine({ url }: { url: string }) {
  const t = useT()
  const h = useRelayHealth(url)
  const now = Date.now()
  const state = relayState(h)
  const parts: string[] = []
  if (state === 'unused') parts.push(t('relay.unused'))
  else if (state === 'down') parts.push(h.okAt ? t('relay.downSince', { when: ago(h.failAt!, now), last: ago(h.okAt, now) }) : t('relay.down', { when: ago(h.failAt!, now) }))
  else parts.push(t('relay.ok', { when: ago(h.okAt!, now) }))
  if (h.expiry === false) parts.push(t('relay.noExpiry'))
  if (h.refusedAt && h.refusedAt > (h.tookAt ?? 0)) parts.push(t('relay.refused', { when: ago(h.refusedAt, now), why: h.refused ?? '' }))
  else if (h.tookAt) parts.push(t('relay.took', { when: ago(h.tookAt, now) }))
  const bad = state === 'down' || (h.refusedAt ?? 0) > (h.tookAt ?? 0)
  return (
    <span className={`relay-health muted small ${bad ? 'bad' : state === 'ok' ? 'good' : ''}`}>
      <span className="relay-dot" aria-hidden="true" />
      {parts.join(' · ')}
    </span>
  )
}
