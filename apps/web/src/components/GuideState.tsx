/**
 * A Guide NPC's answer as its state in a few words (`lib/guideStates`), the sentence itself on
 * hover; an answer we don't know shows as said.
 */
import { guideState, guideStateLabel } from '../lib/guideStates'
import { useT } from '../i18n'

export function GuideStateText({ change, says, className }: { change: string; says: string; className?: string }) {
  const t = useT()
  const state = guideState(change, says)
  if (!state) return <q className={className}>{says}</q>
  return (
    <span className={['guide-state', className].filter(Boolean).join(' ')} title={says}>
      {state.mark && <span aria-hidden>{state.mark} </span>}
      {guideStateLabel(state, t)}
    </span>
  )
}
