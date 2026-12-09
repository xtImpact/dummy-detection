/**
 * Links to Warcraft Logs, built from the log code, the pull and a moment (spec screens.md 1.5).
 * Pure functions. Written with the contracts so that panels have working links from day one;
 * task T5 owns this file from here on (tests, Compare's link shapes).
 *
 * `start` and `end` are log times, clamped to the pull unless noted. Replay `position` is ms
 * since the pull start.
 */
import type { PullSummary, Report } from '../contracts/report'

const BASE = 'https://www.warcraftlogs.com/reports/'

function pullOf(report: Report, pullNumber: number): PullSummary | undefined {
  return report.pulls.find((pull) => pull.n === pullNumber)
}

function build(report: Report, pull: PullSummary, params: Record<string, string | number | undefined>): string {
  let url = `${BASE}${report.log.code}?fight=${pull.fightId}`
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) url += `&${name}=${encodeURIComponent(String(value))}`
  }
  return url
}

function span(pull: PullSummary, fromT: number, toT: number, clamp = true) {
  let start = Math.floor(pull.startMs + fromT)
  let end = Math.floor(pull.startMs + toT)
  if (clamp) {
    start = Math.max(start, pull.startMs)
    end = Math.min(end, pull.endMs)
  }
  return { start, end }
}

/** The pull on Warcraft Logs. */
export function pullLink(report: Report, pullNumber: number): string | undefined {
  const pull = pullOf(report, pullNumber)
  return pull && build(report, pull, {})
}

/** Hits a player took around a moment (default ± 3 s). */
export function playerHitsLink(
  report: Report,
  pullNumber: number,
  t: number,
  player: number,
  window: { beforeMs?: number; afterMs?: number } = {},
): string | undefined {
  const pull = pullOf(report, pullNumber)
  if (!pull) return undefined
  const { start, end } = span(pull, t - (window.beforeMs ?? 3000), t + (window.afterMs ?? 3000))
  return build(report, pull, { type: 'damage-taken', view: 'events', source: player, start, end })
}

/** The replay a little before a moment (default 3 s). */
export function replayLink(report: Report, pullNumber: number, t: number, beforeMs = 3000): string | undefined {
  const pull = pullOf(report, pullNumber)
  return pull && build(report, pull, { view: 'replay', position: Math.max(0, Math.floor(t - beforeMs)) })
}

/** Raid damage done in a span of the pull (`fromT`..`toT`, ms since pull start). */
export function raidDamageLink(report: Report, pullNumber: number, fromT: number, toT: number): string | undefined {
  const pull = pullOf(report, pullNumber)
  if (!pull) return undefined
  return build(report, pull, { type: 'damage-done', ...span(pull, fromT, toT) })
}

/** Hits of one ability around a moment (± 3 s). */
export function abilityHitsLink(report: Report, pullNumber: number, t: number, abilityId: number): string | undefined {
  const pull = pullOf(report, pullNumber)
  if (!pull) return undefined
  return build(report, pull, { type: 'damage-taken', view: 'events', ability: abilityId, ...span(pull, t - 3000, t + 3000) })
}

/** Aura events of one ability from 2 s before to 4 s after a moment (soaks). */
export function auraLink(report: Report, pullNumber: number, t: number, abilityId: number): string | undefined {
  const pull = pullOf(report, pullNumber)
  if (!pull) return undefined
  return build(report, pull, { type: 'auras', ability: abilityId, view: 'events', ...span(pull, t - 2000, t + 4000) })
}

/** Damage done to one add; `firstMs` and `lastMs` are log times (not clamped). */
export function addDamageLink(
  report: Report,
  pullNumber: number,
  addActorId: number,
  firstMs: number,
  lastMs: number,
): string | undefined {
  const pull = pullOf(report, pullNumber)
  if (!pull) return undefined
  return build(report, pull, { type: 'damage-done', target: addActorId, start: Math.floor(firstMs), end: Math.floor(lastMs) + 1 })
}

/** A cast that went off: its damage when the mechanic names a damage ability, else enemy casts. */
export function wentOffLink(
  report: Report,
  pullNumber: number,
  t: number,
  damageAbilityId: number | null,
): string | undefined {
  const pull = pullOf(report, pullNumber)
  if (!pull) return undefined
  const window = span(pull, t - 2000, t + 5000)
  return damageAbilityId !== null
    ? build(report, pull, { type: 'damage-taken', ability: damageAbilityId, ...window })
    : build(report, pull, { type: 'casts', hostility: 1, ...window })
}
