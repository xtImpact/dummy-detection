/**
 * The places a route may name, per boss: Overview panels, Mechanics phases and panels,
 * Compare views. Built from the boss screens, the generic Overview panels and Compare.
 */
import type { BossScreens, PanelDef } from '../contracts/boss'
import { bossScreens, screensOf } from '../bosses/screens'
import { compareViews, type CompareView } from '../compare/index'
import { overviewPanelsOf } from '../overview'
import type { Places } from './route'

export const BOSS_IDS: readonly string[] = bossScreens.map((screens) => screens.bossId)

export function screensFor(bossId: string): BossScreens | null {
  return screensOf(bossId) ?? null
}

export function placesOf(bossId: string): Places {
  const screens = screensFor(bossId)
  return {
    overview: overviewPanelsOf(screens).map((panel) => panel.slug),
    mechanics: (screens?.mechanics ?? []).map((entry) => ({ phase: entry.phase, panels: entry.panels.map((panel) => panel.slug) })),
    compare: compareViews.map((view) => view.slug),
    phases: (screens?.phases ?? []).map((phase) => phase.key),
  }
}

export function overviewPanel(screens: BossScreens | null, slug: string): PanelDef | undefined {
  return overviewPanelsOf(screens).find((panel) => panel.slug === slug)
}

export function mechanicsEntry(screens: BossScreens | null, phase: string) {
  return screens?.mechanics.find((entry) => entry.phase === phase)
}

export function compareView(slug: string): CompareView | undefined {
  return compareViews.find((view) => view.slug === slug)
}

export { compareViews }
