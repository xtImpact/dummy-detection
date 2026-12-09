import { Layers } from 'lucide-react'
import { useReports, useScope } from '../app/context'
import { phaseLabel } from '../app/pieces'
import { Pill } from '../ui'

/** Info pill naming the chosen phase; nothing when every phase is shown (spec screens.md 1.6). */
export function PhaseTag() {
  const { screens } = useReports()
  const { phase } = useScope()
  if (phase === null) return null
  return (
    <Pill tone="info" size="sm" icon={Layers}>
      Only {phaseLabel(screens, phase)}
    </Pill>
  )
}
