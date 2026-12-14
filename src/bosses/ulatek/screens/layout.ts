/**
 * Ula'tek, UI half. Assembled from the two slices; neither slice edits this file.
 * - `./p1` (task T3): P1 panels, Shattering Soaks, the Egg fails and Tank fails pull columns
 * - `./rest` (task T4): P2 and P3 panels with their summary strips, the Overview panels
 *   Egg Damage and Heart, the Heart dmg pull column
 */
import type { BossScreens } from '../../../contracts/boss'
import { PHASE, PHASES, ULATEK_ID, ULATEK_NAME } from '../definition'
import { intermissionPanels, p1Panels, p1PullColumns } from './p1'
import { P2Summary, P3Summary, overviewPanels, p2Panels, p3Panels, restPullColumns } from './rest'

export const ulatekScreens: BossScreens = {
  bossId: ULATEK_ID,
  name: ULATEK_NAME,
  phases: PHASES,
  overview: {
    pullColumns: [...p1PullColumns, ...restPullColumns],
    panels: overviewPanels,
  },
  survival: {
    raidDamageLabel:
      'Mephitic Thrash, Spectral Coils, Putrid Membrane, Necrotic Vapors, Rage of the Shackled, Blight Vein',
    tankHitLabel: "Stone Venom / Mother's Wrath",
  },
  scopeLimit: {
    label: 'Max hatched Vipers',
    hint: 'Leave out what happened after more Vipers hatched in the pull: one per egg fail (a wave through an egg or a collision)',
  },
  mechanics: [
    { phase: PHASE.p1, panels: p1Panels },
    { phase: PHASE.p2, Summary: P2Summary, panels: p2Panels },
    { phase: PHASE.intermission, panels: intermissionPanels },
    { phase: PHASE.p3, Summary: P3Summary, panels: p3Panels },
  ],
}
