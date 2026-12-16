import { EmptyState } from '../components/ds'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CharacterCollections } from '../components/CharacterCollections'
import { CharacterBody, CharacterView } from '../components/CharacterView'
import { ExploreCategory } from './Explore'
import type { PartKey } from '../lib/completion'
import { partHref } from '../lib/siteNav'
import { localRef } from '../data/lookedUp'
import { IconCompare, IconMore, IconExport, IconTrash, IconUser } from '../components/icons'
import { Dialog, Menu, useToast } from '../components/ui'
import { useCatalogState } from '../data/CatalogProvider'
import {
  deleteCharacter,
  saveCharacter,
  useActiveCharacter,
  useCharacters,
  type Character,
} from '../data/characters'
import { useOpenCharacter } from '../components/OpenCharacter'
import { ShareProgress } from '../components/ShareProgress'

import { savedCopyOf, saveShared } from '../lib/share'
import { ExportCharacterDialog } from '../components/CharacterTransfer'
import { tr, useT } from '../i18n'

/**
 * The character selected in the account menu: its overview (`/character`, `part` null) or one
 * category's list (`/bestiary`…). Without a character, a category is every entry by rarity.
 */
export function CharacterPage({ part }: { part: PartKey | null }) {
  const character = useActiveCharacter()
  const characters = useCharacters()
  const { catalog } = useCatalogState()
  const navigate = useNavigate()
  const toast = useToast()
  const [dialog, setDialog] = useState<'export' | 'delete' | null>(null)
  const t = useT()

  if (!character) {
    if (part) return <ExploreCategory part={part} />
    return (
      <EmptyState
        icon={<IconUser />}
        title={t('char.noneSelected')}
        actions={
          <Link to="/add" className={characters.length ? 'btn' : 'btn btn-primary'}>
            {t('acct.addCharacter')}
          </Link>
        }
      >
        {characters.length ? t('char.noneSelectedText') : t('char.noCharactersText')}
      </EmptyState>
    )
  }
  if (!catalog) return <PageSkeleton />

  const editable = character.source.kind !== 'shared'

  return (
    <>
      <CharacterBody
        key={character.id}
        part={part}
        goPart={(k) => navigate(partHref(k))}
        catalog={catalog}
        character={character}
        editable={editable}
        onChange={(next) => saveCharacter(next)}
        afterSummary={<CharacterCollections catalog={catalog} character={character} canCreate={editable} />}
        banner={
          !editable ? (
            <div className="banner mb-5">
              <span className="grow">{t('char.readOnly')}</span>
            </div>
          ) : (
            <ShareProgress catalog={catalog} character={character} />
          )
        }
        headerActions={
          <>
            <Link to={`/compare?a=${localRef(character.id)}`} className="btn">
              <IconCompare /> <span className="btn-label">{t('nav.compare')}</span>
            </Link>
            {editable && (
              <button type="button" className="btn" onClick={() => setDialog('export')}>
                <IconExport /> <span className="btn-label">{t('share.export')}</span>
              </button>
            )}
            <Menu
              trigger={(toggle) => (
                <button type="button" className="btn btn-icon" aria-label={t('char.more')} title={t('char.more')} onClick={toggle}>
                  <IconMore />
                </button>
              )}
            >
              <button type="button" role="menuitem" className="danger" onClick={() => setDialog('delete')}>
                <IconTrash /> {editable ? t('char.delete') : t('char.removeFromList')}
              </button>
            </Menu>
          </>
        }
      />

      <ExportCharacterDialog open={dialog === 'export'} onClose={() => setDialog(null)} character={character} />
      <Dialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title={t('char.deleteQ', { name: character.name })}
        subtitle={t('char.deleteSub')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDialog(null)}>
              {t('char.keep')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                deleteCharacter(character.id)
                toast(t('char.deleted', { name: character.name }), { label: t('view.undo'), run: () => saveCharacter(character) })
                navigate('/')
              }}
            >
              <IconTrash /> {t('char.deleteBtn')}
            </button>
          </>
        }
      >
        <p className="muted">
          {t('char.willRemove', {
            ach: character.achievement.length,
            bosses: character.bosstiary.length,
            outfits: Object.keys(character.outfit).length,
          })}
        </p>
      </Dialog>
    </>
  )
}

/** A character someone shared (`pages/Share.tsx`). View it, then save it to compare. */
export function SharedCharacterView({ shared }: { shared: Character }) {
  const { catalog } = useCatalogState()
  useCharacters() // re-render when the saved list changes
  const navigate = useNavigate()
  const openCharacter = useOpenCharacter()
  const toast = useToast()
  const t = useT()

  if (!catalog) return <PageSkeleton />

  const existing = savedCopyOf(shared)

  function save() {
    const { character, updated } = saveShared(shared)
    toast(updated ? t('share.updated', { name: character.name }) : t('char.savedToList', { name: character.name }))
    return character
  }

  return (
    <CharacterView
      catalog={catalog}
      character={shared}
      editable={false}
      banner={
        <div className="banner banner-accent mb-5">
          <span className="grow">
            {tr('char.sharedBanner', { name: <b>{shared.name}</b> })}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => openCharacter(save().id)}>
            {existing ? t('share.updateCopy') : t('common.save')}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate(`/compare?b=${localRef(save().id)}`)}>
            {t('char.compareMine')}
          </button>
        </div>
      }
    />
  )
}

export function PageSkeleton() {
  const t = useT()
  return (
    <div className="stack gap-4" aria-busy="true" aria-label={t('details.loading')}>
      <div className="row gap-4">
        <div className="skeleton" style={{ width: 104, height: 104 }} />
        <div className="stack gap-2 grow">
          <div className="skeleton" style={{ width: '40%', height: 28 }} />
          <div className="skeleton" style={{ width: '25%', height: 16 }} />
        </div>
      </div>
      <div className="skeleton" style={{ height: 90 }} />
      <div className="skeleton" style={{ height: 420 }} />
    </div>
  )
}

