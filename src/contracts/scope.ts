/**
 * Scope: which records the Overview and Mechanics panels look at. Kept in the URL by the app.
 * Types and defaults only. Behaviour: docs/spec/screens.md 1.1, rulings screens 3.
 * The implementation of the two function types is `src/app/scope.ts`.
 */
import type { Moment, PullSummary } from './report'

export interface Scope {
  /** chosen pull numbers; null = every pull. Always null in "All raid nights" */
  pulls: readonly number[] | null
  /** a record is kept when `deathsBefore <= maxDeaths`; null = any */
  maxDeaths: number | null
  /**
   * The boss's own limit (Ula'tek: hatched Vipers): a record is kept when fewer than or as many
   * of the pull's `limitTs` as this lie strictly before it; null = any. Bosses without one ignore it
   */
  maxLimit: number | null
  /** leave out records after the pull's called wipe */
  stopAtCalledWipe: boolean
  /** Overview phase filter: a phase key; null = all phases. Each panel applies it itself */
  phase: string | null
}

export const DEFAULT_MAX_DEATHS = 3
export const MAX_DEATHS_LIMIT = 10
export const DEFAULT_MAX_LIMIT = 2
export const MAX_LIMIT_LIMIT = 10

export const DEFAULT_SCOPE: Scope = {
  pulls: null,
  maxDeaths: DEFAULT_MAX_DEATHS,
  maxLimit: DEFAULT_MAX_LIMIT,
  stopAtCalledWipe: true,
  phase: null,
}

/**
 * THE scope test. True when all of these hold:
 * - `scope.pulls` is null or contains `moment.pull`;
 * - `scope.maxDeaths` is null or `moment.deathsBefore <= scope.maxDeaths`;
 * - `scope.maxLimit` is null, or the pull has no `limitTs`, or at most that many of them are `< moment.t`;
 * - `scope.stopAtCalledWipe` is off, or `pull.wipeCalledT` is null, or `moment.t <= pull.wipeCalledT`.
 * `pull` is the PullSummary with `n === moment.pull` of the report the record came from.
 * The phase filter is NOT part of it (panels differ; use `PhaseAt`).
 */
export type InScope = (moment: Moment, pull: PullSummary, scope: Scope) => boolean

/** Whether a pull row is shown at all: only the pull selection counts. */
export type PullInScope = (pull: PullSummary, scope: Scope) => boolean

/**
 * Phase key of a moment: the entry of `pull.phases` with the latest start at or before
 * `pull.startMs + t`; the first entry when none is.
 */
export type PhaseAt = (pull: PullSummary, t: number) => string
