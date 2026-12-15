import { useEffect } from 'react'
import { PROFILE_MAX_AGE_MS, updateCharacter, type Character } from './characters'
import { findOnTibia, normalizeName } from './lookup'

/**
 * Keep a character's details (world, vocation, level, sex) and tibia.com totals (achievement points,
 * unlocked titles) in step with TibiaData: refetch when they are missing or older than
 * `PROFILE_MAX_AGE_MS`. The details are never typed in; TibiaData is their source. Failures are
 * quiet; the character just keeps what it had. Runs for the selected character on every page
 * (`Layout`), so the tools that read its vocation and level (the Wheel of Destiny, exercise weapons)
 * always have them.
 */
export function useProfileRefresh(character: Character | undefined) {
  const id = character?.id
  const name = character?.name
  const stale =
    character != null &&
    character.source.kind !== 'shared' &&
    Date.now() - (Date.parse(character.profile?.checkedAt ?? '') || 0) > PROFILE_MAX_AGE_MS
  useEffect(() => {
    if (!id || !name || !stale) return
    let live = true
    findOnTibia(name).then(
      (t) => {
        if (!live || !t || normalizeName(t.name) !== normalizeName(name)) return
        updateCharacter(id, (c) => ({
          ...c,
          world: t.world || c.world,
          vocation: t.vocation || c.vocation,
          level: t.level || c.level,
          sex: t.sex,
          profile: { achievementPoints: t.achievementPoints, titles: t.unlockedTitles, checkedAt: new Date().toISOString() },
        }))
      },
      () => {},
    )
    return () => {
      live = false
    }
  }, [id, name, stale])
}
