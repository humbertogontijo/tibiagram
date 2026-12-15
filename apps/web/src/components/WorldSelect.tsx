/**
 * The world a world tool shows (spawn chances, the Market): the selected character's, and then the
 * picker is locked; else the one picked here, kept under the tool's own key; else a world one of the
 * player's characters is on; else the first world.
 */
import { useMemo, useState } from 'react'
import { useCharacters, type Character } from '../data/characters'
import { useWorlds } from '../data/worlds'
import { useT } from '../i18n'

type Prefs = { world: string }

function loadPrefs(key: string): Prefs {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return { world: (JSON.parse(raw) as Partial<Prefs>).world ?? '' }
  } catch {
    /* storage unavailable */
  }
  return { world: '' }
}

function savePrefs(key: string, p: Prefs) {
  try {
    localStorage.setItem(key, JSON.stringify(p))
  } catch {
    /* storage unavailable */
  }
}

export type ToolWorld = {
  world: string
  /** The selected character's world, when it decides (the picker is locked then). */
  charWorld: string
  setWorld: (world: string) => void
  /** Worlds the player's characters are on, and every world. */
  myWorlds: string[]
  allWorlds: string[]
}

/** `prefsKey`: where the tool keeps the world picked by hand (as `{ world }`). */
export function useToolWorld(character: Character | null, prefsKey: string): ToolWorld {
  const characters = useCharacters()
  const [prefs, setPrefs] = useState(() => loadPrefs(prefsKey))
  const myWorlds = useMemo(() => [...new Set(characters.map((c) => c.world.trim()).filter(Boolean))].sort(), [characters])
  const allWorlds = useWorlds()
  const charWorld = character?.world.trim() ?? ''
  const world = charWorld || prefs.world || myWorlds.find((w) => allWorlds.includes(w)) || allWorlds[0] || ''
  const setWorld = (w: string) => {
    const next = { world: w }
    savePrefs(prefsKey, next)
    setPrefs(next)
  }
  return { world, charWorld, setWorld, myWorlds, allWorlds }
}

export function WorldSelect({ state }: { state: ToolWorld }) {
  const t = useT()
  const { world, charWorld, setWorld, myWorlds, allWorlds } = state
  return (
    <label className="filter-select" title={charWorld ? t('tools.worldLocked') : undefined}>
      <span>{t('char.world')}</span>
      <select className="select" value={world} disabled={!!charWorld} onChange={(e) => setWorld(e.target.value)}>
        {charWorld && !allWorlds.includes(charWorld) && <option value={charWorld}>{charWorld}</option>}
        {myWorlds.some((w) => allWorlds.includes(w)) && (
          <optgroup label={t('tools.yourChars')}>
            {myWorlds
              .filter((w) => allWorlds.includes(w))
              .map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
          </optgroup>
        )}
        <optgroup label={t('tools.allWorlds')}>
          {allWorlds
            .filter((w) => !myWorlds.includes(w))
            .map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
        </optgroup>
      </select>
    </label>
  )
}
