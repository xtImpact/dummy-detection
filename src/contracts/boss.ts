/**
 * The boss plug-in contract: engine half (BossModule, MechanicModule) and UI half
 * (BossScreens, PanelDef, PullColumn). Types only. docs/architecture.md 5.4 with the rulings
 * of docs/spec/rulings.md and architecture section 13.
 */
import type { ComponentType } from 'react'
import type { Attempt, Encounter } from './encounter'
import type { PullSummary, Report } from './report'
import type { Scope } from './scope'
import type { AskReport, EventFilter, EventRequest, WclEvent } from './wcl'

export type { EventRequest } from './wcl'

export interface PhaseDef {
  /** used in routes, scope and records: 'p1', 'p2', 'intermission', 'p3' */
  key: string
  /** id in a fight's `phaseTransitions` */
  wclId: number
  /** 'Phase 1' */
  label: string
  /** 'P1' */
  short: string
}

export type MechanicId = string

/** A tank-hit window offered to core/healing (spec encounter.md 5.6). Log times. */
export interface TankHitWindow {
  tank: number
  start: number
  end: number
  stacks: number
}

// ---------------------------------------------------------------- engine half

export interface MechanicModule<Result = unknown, Extra = undefined> {
  /** key under `report.mechanics` */
  id: MechanicId
  requests?: EventRequest[]
  /** damage no defensive is expected against (deaths to it make no survival check) */
  avoidable?: { ids?: number[]; nameContains?: string[] }
  /** questions that depend on events: damage tables, events in windows */
  fetchExtra?(encounter: Encounter, ask: AskReport): Promise<Extra>
  analyze(encounter: Encounter, extra: Extra): Result
  /**
   * Only on the mechanic named by `BossModule.tankHits`: the tank-hit windows of one
   * attempt, in the order they opened. Called by core/healing before `analyze`.
   */
  tankHits?(attempt: Attempt): TankHitWindow[]
}

export interface BossModule {
  id: string
  name: string
  encounterId: number
  /** in fight order; the first is the phase a pull starts in */
  phases: PhaseDef[]
  /** whose health is "boss %" at a phase change; the first is the main boss */
  bossNpcGameIds: number[]
  tankSignals: { meleeFrom: string[]; tankOnlyAbilities: number[] }
  /** judged by core/survival */
  unavoidableRaidDamage: number[]
  /** which mechanic supplies tank hits to core/healing (its `tankHits`) */
  tankHits: MechanicId | null
  /**
   * Time windows Compare can restrict a comparison to (Ula'tek: heart windows). The server
   * uses it for any log, also a top player's (rulings compare 1): it fetches the fight's
   * events that pass `filter` and gives them to `find`.
   */
  compareWindows: {
    label: string
    filter: EventFilter
    /** `events` in WCL order; returns windows in ms since the fight start, in order */
    find(events: WclEvent[], fight: { startTime: number; endTime: number }): { start: number; end: number }[]
  } | null
  /** run in this order; each writes `report.mechanics[id]` */
  mechanics: MechanicModule<any, any>[]
  /**
   * The boss's own scope limit (Ula'tek: hatched Vipers): from the finished mechanics, the
   * times (ms since the pull start) of the counted events of a pull, for `PullSummary.limitTs`
   */
  scopeLimit?: { times(mechanics: Record<string, unknown>, pull: number): number[] }
}

// ---------------------------------------------------------------- UI half

/** A panel reads the open reports and the scope through the app hooks; it takes no props. */
export interface PanelDef {
  /** route part, unique within its phase (or within Overview) */
  slug: string
  label: string
  Panel: ComponentType
  /** Overview only: the panel honours `scope.phase`, so the phase filter is shown */
  phaseFilter?: boolean
}

export interface PullColumn {
  id: string
  label: string
  /** tooltip on the header */
  hint?: string
  /** how the app formats a number: a plain count, or a damage amount */
  format: 'count' | 'damage'
  /** tone of a value above 0 */
  tone?: 'warn' | 'bad'
  /** null = nothing to show (a dash) */
  value(report: Report, pull: PullSummary, scope: Scope): number | null
  /** a value above 0 links to that panel with only this pull selected */
  linkTo?: { category: 'mechanics'; phase: string; panel: string }
}

/** Words of a boss's own scope limit (Ula'tek: hatched Vipers). */
export interface ScopeLimitText {
  /** the sidebar stepper's label */
  label: string
  /** the stepper's tooltip */
  hint: string
  /** what is counted, one and several: 'hatched Viper', 'hatched Vipers' */
  one: string
  many: string
}

export interface BossScreens {
  /** BossModule.id */
  bossId: string
  name: string
  /** the boss's phases, for labels and filters (same list as BossModule.phases) */
  phases: PhaseDef[]
  overview: {
    /** shown after Pull, Boss % and Duration */
    pullColumns: PullColumn[]
    /** shown after the generic Pulls panel and before Defensives and Healers */
    panels: PanelDef[]
  }
  /** texts for the generic survival and healing panels */
  survival: {
    /** the boss's unavoidable raid damage, as a readable list */
    raidDamageLabel: string
    /** name of the tank-hit mechanic; null = no tank-hit view */
    tankHitLabel: string | null
  }
  /** the sidebar stepper of BossModule.scopeLimit (Scope.maxLimit); absent without one */
  scopeLimit?: ScopeLimitText

  /** one entry per phase that has panels, in phase order */
  mechanics: {
    /** PhaseDef.key */
    phase: string
    /** drawn once above the phase's panels (rulings screens 12) */
    Summary?: ComponentType
    panels: PanelDef[]
  }[]
}
