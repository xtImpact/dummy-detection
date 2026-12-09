/** What the app shell needs from Compare: its three views (architecture 8.1, spec compare.md 11). */
import type { ComponentType } from 'react'
import { CastsView } from './Casts'
import { SimilarView } from './Similar'
import { TalentsView } from './Talents'

export interface CompareView {
  /** route part: 'talents' | 'similar' | 'casts' */
  slug: string
  label: string
  /** reads the open reports through the app hooks; takes no props */
  View: ComponentType
}

export const compareViews: CompareView[] = [
  { slug: 'talents', label: 'Talents', View: TalentsView },
  { slug: 'similar', label: 'Similar player', View: SimilarView },
  { slug: 'casts', label: 'Casts & buffs', View: CastsView },
]
