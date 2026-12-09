/**
 * The P1 slice's screens: the P1 panels, Shattering Soaks, and the Egg fails and Tank fails
 * pull columns. Slugs: PANEL_SLUG in ../definition.
 */
import type { PanelDef, PullColumn } from '../../../contracts/boss'
import { PANEL_SLUG, PHASE } from '../definition'
import { EggFailsPanel } from './EggFailsPanel'
import { eggFailsOfPull } from './eggFailsSelect'
import { P1SoaksPanel, ShatteringSoaksPanel } from './SoaksPanels'
import { TankFailsPanel } from './TankFailsPanel'
import { tankFailsOfPull } from './tankFailsSelect'
import { WaveFailsPanel } from './WaveFailsPanel'

/** Mechanics / P1, in order: Egg Fails, Wave Fails, Tank Fails, Soaks. */
export const p1Panels: PanelDef[] = [
  { slug: PANEL_SLUG.eggFails, label: 'Egg Fails', Panel: EggFailsPanel },
  { slug: PANEL_SLUG.waveFails, label: 'Wave Fails', Panel: WaveFailsPanel },
  { slug: PANEL_SLUG.tankFails, label: 'Tank Fails', Panel: TankFailsPanel },
  { slug: PANEL_SLUG.soaks, label: 'Soaks', Panel: P1SoaksPanel },
]

/** Mechanics / Intermission: Shattering Soaks. */
export const intermissionPanels: PanelDef[] = [{ slug: PANEL_SLUG.soaks, label: 'Shattering Soaks', Panel: ShatteringSoaksPanel }]

/** Pull table: Egg fails, Tank fails (in this order). */
export const p1PullColumns: PullColumn[] = [
  {
    id: 'eggFails',
    label: 'Egg fails',
    hint: 'Caustic Waves popping an egg on its carrier; bumps and collisions are not counted here',
    format: 'count',
    tone: 'warn',
    value: eggFailsOfPull,
    linkTo: { category: 'mechanics', phase: PHASE.p1, panel: PANEL_SLUG.eggFails },
  },
  {
    id: 'tankFails',
    label: 'Tank fails',
    hint: 'Rattler Slam, tentacle kills and deaths to Stone Venom with no defensive',
    format: 'count',
    tone: 'bad',
    value: tankFailsOfPull,
    linkTo: { category: 'mechanics', phase: PHASE.p1, panel: PANEL_SLUG.tankFails },
  },
]
