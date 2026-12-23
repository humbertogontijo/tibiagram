/**
 * Today's word on the character's world after server save: offline while the server-save watcher
 * still sees it down, then the time it came back. The watcher only watches server save, so nothing
 * here says whether the world went down later in the day.
 */
import { useMonsterChecker } from '../data/monsterChecker'
import { worldBootStatus } from '../lib/monsterChecks'
import { locale, useT } from '../i18n'
import { IconRefresh } from './icons'

const clock = (ms: number, seconds = false) =>
  new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })

/** The boot status of `world` as Today's chip says it, or null when nothing is known. */
export function useWorldBoot(world: string) {
  const { saveData, saveLoading, now } = useMonsterChecker()
  if (!world || (saveLoading && !saveData)) return null
  return worldBootStatus(saveData, world, now)
}

export function ServerBoot({ world }: { world: string }) {
  const t = useT()
  const boot = useWorldBoot(world)
  if (!boot) return null
  if (boot.state === 'offline')
    return (
      <span className="tag tag-danger" title={t('brief.bootOfflineTitle', { world })}>
        <IconRefresh /> {t('brief.bootOffline')}
      </span>
    )
  const title =
    boot.fromMs != null
      ? t('brief.bootTitle', { world, from: clock(boot.fromMs, true), to: clock(boot.toMs, true) })
      : t('brief.bootTitleAt', { world, to: clock(boot.toMs, true) })
  return (
    <span className="tag tag-outline" title={title}>
      <IconRefresh /> {t('brief.booted', { time: clock(boot.toMs) })}
    </span>
  )
}
