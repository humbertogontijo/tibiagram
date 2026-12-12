/**
 * The travelling traders, for Today (`/today`): one card each, as the boosted cards. Rashid's town
 * today, and Yasir's while Tibia Observer reports the Oriental Trader on the character's world (that
 * he isn't there otherwise, or a hint to link Observer). Each opens the NPC's details (with the map).
 */
import { useMemo, type ReactNode } from 'react'
import { Tile, Tiles } from '../ds'
import { LookSprite } from '../LookSprite'
import { useAreas } from '../../data/areas'
import { serverWeekday } from '../../data/mapNpcs'
import { monsterLook } from '../../lib/outfitRender'
import { openRowProps } from '../OpenEntry'
import { useOpenNpc, useYasirToday, yasirText } from '../NpcDetails'
import { useT } from '../../i18n'

export function Traders({ world }: { world: string }) {
  const t = useT()
  const areas = useAreas()
  const yasirAt = useYasirToday(world)
  const rashid = areas?.travelers.find((x) => x.name === 'Rashid')
  const yasir = areas?.travelers.find((x) => x.name === 'Yasir')
  const today = rashid?.spots.find((s) => s.day === serverWeekday())
  if (!rashid || !today) return null
  return (
    <Tiles feature aria-label={t('map.tradersTitle')}>
      <TraderCard look={rashid.look} name={rashid.name} eyebrow={t('map.rashidEyebrow')}>
        {t('map.rashidToday', { town: today.town })}
      </TraderCard>
      {yasir && (
        <TraderCard look={yasir.look} name={yasir.name} eyebrow={t('map.yasirEyebrow')}>
          {yasirText(t, yasirAt, world)}
        </TraderCard>
      )}
    </Tiles>
  )
}

/** A trader's card, laid out as the boosted and rotation cards: look, eyebrow, name, then the rest. */
function TraderCard({ look, name, eyebrow, children }: { look: number[] | null; name: string; eyebrow: string; children: ReactNode }) {
  const open = useOpenNpc()
  return <Tile art={<Look look={look} name={name} />} eyebrow={eyebrow} title={name} sub={children} {...openRowProps(open && (() => open(name)))} />
}

function Look({ look, name }: { look: number[] | null; name: string }) {
  const value = useMemo(() => (look ? monsterLook(look) : null), [look])
  return value && <LookSprite look={value} still fallback={null} alt={name} />
}
