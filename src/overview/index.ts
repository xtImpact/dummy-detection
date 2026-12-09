/**
 * The generic Overview panels and their order: Pulls, the boss's own Overview panels,
 * Defensives, Healers (build plan T5).
 */
import type { BossScreens, PanelDef } from '../contracts/boss'
import { Defensives } from './Defensives'
import { Healers } from './Healers'
import { Pulls } from './Pulls'

export const PULLS_SLUG = 'pulls'

export const pullsPanel: PanelDef = { slug: PULLS_SLUG, label: 'Pulls', Panel: Pulls }
export const defensivesPanel: PanelDef = { slug: 'defensives', label: 'Defensives', Panel: Defensives, phaseFilter: true }
export const healersPanel: PanelDef = { slug: 'healers', label: 'Healers', Panel: Healers, phaseFilter: true }

export function overviewPanelsOf(screens: BossScreens | null): PanelDef[] {
  return [pullsPanel, ...(screens?.overview.panels ?? []), defensivesPanel, healersPanel]
}
