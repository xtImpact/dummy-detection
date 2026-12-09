/**
 * Shape of the generated SimulationCraft rule data (spec compare.md 8.1, 9.3). The data in
 * `./data` is GPL-3.0 data derived from SimulationCraft; `npm run update-rules` writes it.
 */

/** One spec's priority list, reduced. */
export interface SpecRules {
  /** spell token → condition texts, one per line that can cast it; '' always holds */
  actions: Record<string, string[]>
  /** constant variables: name → expression text */
  variables: Record<string, string>
}

export interface ClassRules {
  /** WCL spelling: 'DeathKnight' */
  class: string
  gameVersion: string
  simcCommit: string
  /** aura id (as string key) → names of the spells it changes */
  affected: Record<string, string[]>
  /** spec name in WCL spelling ('BeastMastery') → its list */
  specs: Record<string, SpecRules>
}

/** Aura ids that reduce damage taken, all classes together, sorted. */
export interface MitigationData {
  simcCommit: string
  gameVersion: string
  ids: number[]
}
