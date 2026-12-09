/**
 * Decisions of the open, check and follow flows (spec screens.md 2.3, 2.4; wcl.md 5.3, 5.4,
 * 6.3, 6.4) as pure state functions. `session.ts` carries them out.
 */
import type { LogStatus } from '../contracts/api'

/** What the app knows of the stored copy of a log. */
export interface StoredCopy {
  pulls: number
  /** epoch ms */
  lastPullEndedAt: number
  /** analysed by an older engine */
  outdated: boolean
}

export type StatusAnswer = { ok: true; status: LogStatus } | { ok: false; error: string }

export type OpenDecision =
  /** deleted in this page session: go home and say so */
  | { action: 'deleted' }
  /** ask for the live status (show the stored copy meanwhile, when there is one) */
  | { action: 'check' }
  /** the stored copy is current: mark it opened; re-analyse from stored answers when outdated */
  | { action: 'current'; reanalyze: boolean; follow: boolean }
  /** analyse again with downloads */
  | { action: 'download'; follow: boolean }
  /** the report has no Mythic pulls of the boss */
  | { action: 'noPulls'; keep: boolean }
  /** the check failed: keep the stored copy with an error line (still mark it opened) */
  | { action: 'checkFailed'; error: string }
  /** the check failed and there is nothing to show: home with the error */
  | { action: 'home'; error: string }

export function isCurrent(stored: StoredCopy, status: LogStatus): boolean {
  return stored.pulls === status.pulls && stored.lastPullEndedAt === status.lastPullEndedAt
}

/** The next step of opening (or checking) a log. `status` null = not asked yet. */
export function decideOpen(input: {
  deletedInSession: boolean
  stored: StoredCopy | null
  status: StatusAnswer | null
}): OpenDecision {
  if (input.deletedInSession) return { action: 'deleted' }
  if (input.status === null) return { action: 'check' }
  if (!input.status.ok) {
    return input.stored ? { action: 'checkFailed', error: input.status.error } : { action: 'home', error: input.status.error }
  }
  const status = input.status.status
  if (input.stored && isCurrent(input.stored, status)) {
    return { action: 'current', reanalyze: input.stored.outdated, follow: status.live }
  }
  if (status.pulls <= 0) return { action: 'noPulls', keep: input.stored !== null }
  return { action: 'download', follow: status.live }
}

export interface LiveTick {
  /** download and analyse again */
  reanalyze: boolean
  /** the log is no longer live: stop polling */
  stop: boolean
}

/**
 * One 30 s tick of a followed log. A new version with at least one pull analyses again;
 * the same version (or no pull) only updates the status. A status that is not live stops.
 */
export function decideLiveTick(previousVersion: string | null, status: LogStatus): LiveTick {
  return {
    reanalyze: status.version !== previousVersion && status.pulls > 0,
    stop: !status.live,
  }
}

export const LIVE_POLL_MS = 30_000
