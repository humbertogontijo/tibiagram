/**
 * "Alert me" on a house: keeps an Observer rule that tells about its auctions and new owners on a
 * world. Only shown with Observer linked; the rules it keeps are the ones in the rule editor.
 */
import { useState } from 'react'
import { followHouse, getResource, houseFollowed, normalizeUserSettings, unfollowHouse } from '@tibiagram/tibia-observer'
import { IconBell, IconBellOff } from '../components/icons'
import { useT } from '../i18n'
import { observerSend } from './engine'
import { message } from './observerUi'
import { useObserverLive } from './useObserver'

export function HouseFollow({ houseId, name, town, world }: { houseId: number; name: string; town: string; world: string }) {
  const t = useT()
  const { linked, state } = useObserverLive()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!linked || !state || !world) return null
  const followed = houseFollowed(state.settings, world, houseId)

  const toggle = async () => {
    setBusy(true)
    setError(null)
    try {
      // The account's rules as they are now: they may have changed in the Observer app.
      const now = await observerSend({ type: 'refresh' })
      const settings = normalizeUserSettings(now.settings)
      if (followed) {
        await observerSend({ type: 'saveSettings', settings: unfollowHouse(settings, world, houseId) })
        return
      }
      // Observer's own entry for the house: a rule naming one it doesn't list would be invalid.
      const house = (await getResource(observerSend, 'houses', { world, towns: [town] }))?.find((h) => Number(h.houseId) === houseId)
      if (!house) throw new Error(t('houses.alertUnknown', { name }))
      const next = followHouse(settings, { houseId, world, town: house.town, isGuildHall: house.isGuildHall }, now.limits)
      if (!next) throw new Error(t('houses.alertFull'))
      await observerSend({ type: 'saveSettings', settings: next })
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="btn btn-sm" disabled={busy} title={t('houses.alertHint', { world })} onClick={() => void toggle()}>
        {followed ? <IconBellOff /> : <IconBell />} {t(followed ? 'houses.alertStop' : 'houses.alert')}
      </button>
      {error && (
        <span className="small charm-warn" role="alert">
          {error}
        </span>
      )}
    </>
  )
}
