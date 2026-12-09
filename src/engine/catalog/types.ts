/**
 * Shapes of the class spell catalog (spec encounter.md 2). Engine-internal.
 * Every entry is keyed by its catalog NAME (what records store) and lists the ability ids
 * that count as it (two ids of one name are the same spell). Sources of the ids: the class files.
 */
import type { School } from '../../contracts/encounter'

/** WCL class spelling, as in `LogActor.subType`. */
export type ClassName =
  | 'DeathKnight'
  | 'DemonHunter'
  | 'Druid'
  | 'Evoker'
  | 'Hunter'
  | 'Mage'
  | 'Monk'
  | 'Paladin'
  | 'Priest'
  | 'Rogue'
  | 'Shaman'
  | 'Warlock'
  | 'Warrior'

export interface DefensiveEntry {
  name: string
  ids: number[]
  /**
   * kit = can be in a player's kit and judged ready; active = counts while its aura is up,
   * never judged ready; ext = an external from someone else (active only)
   */
  kind: 'kit' | 'active' | 'ext'
  /** seconds; kit rows only */
  cooldownSec?: number
  protects: School
  /** class baseline: in every kit of the class from the start */
  base?: boolean
  /** does not count as a defensive against tank hits */
  notVsTankHit?: boolean
}

export interface InterruptEntry {
  name: string
  ids: number[]
  cooldownSec: number
  /** the class's default interrupt */
  classDefault?: boolean
  /** the class's default interrupt only for players in the log's tank list */
  tankDefault?: boolean
}

export interface HealEntry {
  name: string
  ids: number[]
}

export interface ButtonEntry {
  /** a heal, an external or a button-only spell (then `ids` says which ids) */
  name: string
  cooldownSec: number
  charges: number
  /** assumed known; otherwise only when the healer cast it somewhere in the log */
  baseline: boolean
}

export interface ClassCatalog {
  className: ClassName
  defensives: DefensiveEntry[]
  interrupts: InterruptEntry[]
  /** direct heals of the class's healers (2.5) */
  heals?: HealEntry[]
  /** healer externals cast by this class; ids come from the defensive rows of the same name unless given */
  externals?: { name: string; ids?: number[] }[]
  /** emergency buttons per healer spec (WCL spec name) */
  buttons?: Record<string, ButtonEntry[]>
  /** ids of button-only spells (not heals, externals or defensives) */
  buttonSpells?: HealEntry[]
}
