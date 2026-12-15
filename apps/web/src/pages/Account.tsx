/**
 * The visitor's "account": everything that is theirs on Tibiagram, kept in this browser. Their
 * saved characters, their preferences (every setting they can tweak elsewhere, in one place), their
 * notifications (each kind with its own sound; raids per character), and Tibia Observer, which
 * watches those characters' worlds, and the Network (sharing what players input from the game
 * with each other, over Nostr). All of it moves to another browser in one encrypted account
 * export; a single character has its own export. (Characters on the
 * Tibia account that aren't on Tibiagram yet are offered on the add page.)
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AccountPreferences } from '../components/AccountPreferences'
import { CharacterCard } from '../components/CharacterBits'
import { CharacterVerification } from '../components/CharacterVerification'
import { MonsterNotifications, RaidNotifications } from '../components/NotificationSettings'
import { NostrSettings } from '../components/NostrSettings'
import { ReceiveBrowserDialog, SendBrowserDialog } from '../components/BrowserTransfer'
import { ExportCharacterDialog, ImportCharacterDialog } from '../components/CharacterTransfer'
import { EmptyState, Grid, Page, PageHeader, Section, Setting, SettingsList } from '../components/ds'
import { IconDownload, IconExport, IconPlus, IconUser } from '../components/icons'
import { useCatalogState } from '../data/CatalogProvider'
import { exportSettings } from '../data/accountSettings'
import { setMainCharacter, useCharacters, useMainCharacter } from '../data/characters'
import { useNostrSettings } from '../nostr/settings'
import { observerSend, onObserverChange } from '../observer/engine'
import { ObserverApp } from '../observer/ObserverApp'
import { ObserverPromo, useObserverStatus } from '../observer/ObserverPromo'
import { useT } from '../i18n'

export function AccountPage() {
  const { catalog } = useCatalogState()
  const characters = useCharacters()
  const status = useObserverStatus()
  const mine = characters.filter((c) => c.source.kind !== 'shared')
  const main = useMainCharacter()
  const t = useT()
  const [dialog, setDialog] = useState<'import' | 'export' | 'sendBrowser' | 'receiveBrowser' | null>(null)
  const hasObserver = status === 'linked'
  // Anything to carry: characters, Observer, or settings (Nostr's key and switches among them).
  // Reading the Nostr settings re-renders this when they change.
  const nostr = useNostrSettings()
  const hasSettings = useMemo(() => Object.keys(exportSettings()).length > 0, [nostr, characters]) // eslint-disable-line react-hooks/exhaustive-deps -- re-read when either changes
  const canSendBrowser = characters.length > 0 || hasObserver || hasSettings
  // Links like /account#notifications: the router doesn't scroll to the hash by itself.
  // `key` too: following the same link again scrolls again.
  const { hash, key } = useLocation()
  useEffect(() => {
    const el = hash ? document.getElementById(hash.slice(1)) : null
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    // A control to change (the main character picker): put the keyboard on it.
    el.querySelector<HTMLElement>('select, input')?.focus({ preventScroll: true })
  }, [hash, key])

  return (
    <Page>
      <PageHeader title={t('acct.yourAccount')} sub={t('account.sub')} />

      <Section
        title={t('account.characters')}
        actions={
          <>
            <button type="button" className="btn btn-sm" onClick={() => setDialog('import')}>
              <IconDownload /> {t('account.import')}
            </button>
            <button type="button" className="btn btn-sm" disabled={mine.length === 0} onClick={() => setDialog('export')}>
              <IconExport /> {t('account.export')}
            </button>
            <Link to="/add" className="btn btn-sm">
              <IconPlus /> {t('acct.addCharacter')}
            </Link>
          </>
        }
      >
        <ImportCharacterDialog open={dialog === 'import'} onClose={() => setDialog(null)} />
        {mine.length > 0 && <ExportCharacterDialog open={dialog === 'export'} onClose={() => setDialog(null)} characters={mine} />}
        {mine.length === 0 && (
          <EmptyState
            icon={<IconUser />}
            actions={
              <Link to="/add" className="btn btn-primary">
                <IconPlus /> {t('acct.addCharacter')}
              </Link>
            }
          >
            {t('account.none')}
          </EmptyState>
        )}
        {mine.length > 0 && (
          <Grid cols={3}>
            {mine.map((c) => (
              <CharacterCard key={c.id} catalog={catalog} character={c} />
            ))}
          </Grid>
        )}
        {mine.length > 0 && (
          <SettingsList>
            {mine.length > 1 && main && (
              <Setting id="main-character" label={t('account.main')} hint={t('account.mainSub')}>
                <select className="select" value={main.id} aria-label={t('account.main')} onChange={(e) => setMainCharacter(e.target.value)}>
                  {mine.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.world}
                    </option>
                  ))}
                </select>
              </Setting>
            )}
            <CharacterVerification />
          </SettingsList>
        )}
      </Section>

      <Section id="preferences" title={t('prefs.title')} sub={t('prefs.sub')}>
        <AccountPreferences />
      </Section>

      <Section id="notifications" title={t('notif.title')} sub={t('notif.sub')}>
        <Grid cols={2}>
          <MonsterNotifications />
          <RaidNotifications />
        </Grid>
      </Section>

      <Section title="Tibia Observer">
        {status !== 'linked' && status !== 'loading' && <ObserverPromo compact />}
        <ObserverApp send={observerSend} listen={onObserverChange} />
      </Section>

      <Section id="network" title={t('net.title')} sub={t('net.sub')}>
        <NostrSettings />
      </Section>

      <Section
        title={t('browserTransfer.title')}
        sub={t('browserTransfer.sub')}
        actions={
          <>
            <button type="button" className="btn btn-sm" disabled={!canSendBrowser} onClick={() => setDialog('sendBrowser')}>
              <IconExport /> {t('browserTransfer.sendBtn')}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setDialog('receiveBrowser')}>
              <IconDownload /> {t('browserTransfer.receiveBtn')}
            </button>
          </>
        }
      >
        <SendBrowserDialog open={dialog === 'sendBrowser'} onClose={() => setDialog(null)} characterCount={characters.length} hasObserver={hasObserver} />
        <ReceiveBrowserDialog open={dialog === 'receiveBrowser'} onClose={() => setDialog(null)} />
      </Section>
    </Page>
  )
}
