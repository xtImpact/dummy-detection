/**
 * The rest slice's screens: the Overview panels Egg Damage and Heart, the P2 and P3 panels
 * with their summary strips, and the Heart dmg pull column. Slugs: PANEL_SLUG in ../definition.
 */
import type { ComponentType } from 'react'
import type { PanelDef, PullColumn } from '../../../contracts/boss'
import { PANEL_SLUG } from '../definition'
import { AssignmentsPanel } from './assignmentsPanel'
import { EggDamagePanel } from './eggDamagePanel'
import { HeartPanel } from './heartPanel'
import { heartDamageOfPull } from './heartSelect'
import { BlightVeinPanel, MaliceKicksPanel, P2AvoidablesPanel, P2Summary as P2Strip, WardensPanel } from './phase2'
import { BurnPanel, EchoKicksPanel, P3AvoidablesPanel, P3Summary as P3Strip } from './phase3'

/** Overview, in order: Egg Damage, Heart (both with `phaseFilter: true`). */
export const overviewPanels: PanelDef[] = [
  { slug: PANEL_SLUG.eggDamage, label: 'Egg Damage', Panel: EggDamagePanel, phaseFilter: true },
  { slug: PANEL_SLUG.heart, label: 'Heart', Panel: HeartPanel, phaseFilter: true },
]

/** Mechanics / P2, in order: Blight Vein, Malice Kicks, Wardens, Avoidables, Assignments. */
export const p2Panels: PanelDef[] = [
  { slug: PANEL_SLUG.blightVein, label: 'Blight Vein', Panel: BlightVeinPanel },
  { slug: PANEL_SLUG.malice, label: 'Malice Kicks', Panel: MaliceKicksPanel },
  { slug: PANEL_SLUG.wardens, label: 'Wardens', Panel: WardensPanel },
  { slug: PANEL_SLUG.avoidables, label: 'Avoidables', Panel: P2AvoidablesPanel },
  { slug: PANEL_SLUG.assignments, label: 'Assignments', Panel: AssignmentsPanel },
]

/** Mechanics / P3, in order: Burn, Echo Kicks, Avoidables. */
export const p3Panels: PanelDef[] = [
  { slug: PANEL_SLUG.burn, label: 'Burn', Panel: BurnPanel },
  { slug: PANEL_SLUG.echoes, label: 'Echo Kicks', Panel: EchoKicksPanel },
  { slug: PANEL_SLUG.avoidables, label: 'Avoidables', Panel: P3AvoidablesPanel },
]

/** Summary strips, drawn once above the phase's panels (spec screens.md 5.1 and 7.1). */
export const P2Summary: ComponentType | undefined = P2Strip
export const P3Summary: ComponentType | undefined = P3Strip

/** Pull table: Heart dmg. */
export const restPullColumns: PullColumn[] = [
  {
    id: 'heartDamage',
    label: 'Heart dmg',
    hint: "Damage on the Venomous Heart in this pull's heart windows, as Warcraft Logs shows it (the heart takes double damage). Windows count when their start is within the death and Viper limits and before a called wipe.",
    format: 'damage',
    value: heartDamageOfPull,
  },
]
