/**
 * The site's one world (`useActiveWorld`): the selected character's, else the world picked for the
 * site. No page has a world picker of its own. While no character is selected, the account menu
 * changes it (`WorldDialog`), and a page that needs a world asks for one (`RequireWorld`) until
 * there is one.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { setSiteWorld, useActiveWorld, useCharacters, useSiteWorld } from '../data/characters'
import { useWorlds } from '../data/worlds'
import { useT } from '../i18n'
import { EmptyState } from './ds'
import { Dialog } from './ui'

/** A select of every world, the player's characters' worlds first. */
function WorldOptions({ value, onChange, id }: { value: string; onChange: (world: string) => void; id?: string }) {
  const t = useT()
  const characters = useCharacters()
  const allWorlds = useWorlds()
  const mine = useMemo(() => [...new Set(characters.map((c) => c.world.trim()).filter((w) => w && allWorlds.includes(w)))].sort(), [characters, allWorlds])
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        {allWorlds.length ? t('world.choose') : t('common.loading')}
      </option>
      {value && !allWorlds.includes(value) && <option value={value}>{value}</option>}
      {mine.length > 0 && (
        <optgroup label={t('tools.yourChars')}>
          {mine.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label={t('tools.allWorlds')}>
        {allWorlds
          .filter((w) => !mine.includes(w))
          .map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
      </optgroup>
    </select>
  )
}

/** Shows `children` with the site's world; with none (no character, none picked), asks for one. */
export function RequireWorld({ children }: { children: (world: string) => ReactNode }) {
  const t = useT()
  const world = useActiveWorld()
  if (world) return children(world)
  return (
    <EmptyState
      title={t('world.pickTitle')}
      actions={
        <>
          <WorldOptions value="" onChange={setSiteWorld} />
          <Link className="btn" to="/add">
            {t('acct.addCharacter')}
          </Link>
        </>
      }
    >
      {t('world.pickText')}
    </EmptyState>
  )
}

/** The account menu's world, while no character is selected. */
export function WorldDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const site = useSiteWorld()
  const [picked, setPicked] = useState(site)
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('world.dialogTitle')}
      footer={
        <button
          type="button"
          className="btn btn-primary"
          disabled={!picked}
          onClick={() => {
            setSiteWorld(picked)
            onClose()
          }}
        >
          {t('world.use')}
        </button>
      }
    >
      <label className="field">
        <span className="field-label">{t('char.world')}</span>
        <WorldOptions value={picked} onChange={setPicked} />
        <span className="field-hint">{t('world.dialogHint')}</span>
      </label>
    </Dialog>
  )
}
