/**
 * Overview / Healers: emergencies and tank hits (spec screens.md 3.5; encounter.md 8). Pure.
 */
import type { Emergency, EmergencyReaction, Report, TankHitReaction, TankHitRecord } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { average, byName, intPct, median, playerKey, scopedRecords, type InReport } from './common'

// ---------------------------------------------------------------- limits

export interface HealerLimits {
  /** instant-death limit I, seconds */
  instant: number
  /** cast limit C, seconds */
  cast: number
}

export const DEFAULT_LIMITS: HealerLimits = { instant: 0.5, cast: 1.7 }
export const INSTANT_RANGE = { min: 0, max: 5 }
export const CAST_RANGE = { min: 0.1, max: 5 }

const tenths = (value: number) => Math.round(value * 10) / 10
const clamp = (value: number, range: { min: number; max: number }) => Math.min(range.max, Math.max(range.min, value))

/**
 * Set one limit: rounded to tenths and clamped; the pair stays linked (instant ≤ cast):
 * raising the instant limit above the cast limit raises the cast limit, and the other way round.
 */
export function setLimit(limits: HealerLimits, which: keyof HealerLimits, value: number): HealerLimits {
  if (!Number.isFinite(value)) return limits
  if (which === 'instant') {
    const instant = clamp(tenths(value), INSTANT_RANGE)
    return { instant, cast: Math.max(limits.cast, clamp(instant, CAST_RANGE)) }
  }
  const cast = clamp(tenths(value), CAST_RANGE)
  return { cast, instant: Math.min(limits.instant, cast) }
}

export function isDefaultLimits(limits: HealerLimits): boolean {
  return limits.instant === DEFAULT_LIMITS.instant && limits.cast === DEFAULT_LIMITS.cast
}

// ---------------------------------------------------------------- shared

interface Who {
  key: string
  name: string
  playerClass: string
  spec: string
}

function healerOf(report: Report, id: number): Who {
  const who = playerKey(report, id)
  const spec =
    report.healers.find((healer) => healer.id === id)?.spec ?? report.roster.find((player) => player.id === id)?.healerSpec ?? ''
  return { ...who, spec }
}

// ---------------------------------------------------------------- emergencies

export interface JudgedReaction {
  reaction: EmergencyReaction
  instantReady: boolean
  excused: boolean
  missed: boolean
  tooShort: boolean
  missedWhileReady: boolean
}

export interface EmergencyEntry extends InReport<Emergency> {
  reactions: JudgedReaction[]
}

export interface EmergencyLine {
  entry: EmergencyEntry
  judged: JudgedReaction
}

export interface EmergencyHealer extends Who {
  chances: number
  instant: number
  cast: number
  castWithInstantReady: number
  coveredFast: number
  tooShort: number
  missedWhileReady: number
  missedDied: number
  averageMs: number | null
  medianMs: number | null
  lines: EmergencyLine[]
}

export interface EmergencyView {
  /** in scope, instant deaths left out */
  shown: EmergencyEntry[]
  /** instant deaths left out */
  hidden: number
  died: number
  fastestAverageMs: number | null
  fastestMedianMs: number | null
  /** reactions where an instant was ready, and how many of those used an instant */
  readyChances: number
  readyInstant: number
  readyInstantPct: number
  missedWhileReady: number
  healers: EmergencyHealer[]
}

export function judgeReaction(record: Emergency, reaction: EmergencyReaction, limits: HealerLimits): JudgedReaction {
  const instantReady = reaction.readyButtons.length > 0
  const shortLimit = Math.round(Math.max(limits.instant, limits.cast) * 1000)
  const excused =
    reaction.coveredByOther || (!instantReady && record.timeToDeathMs !== null && record.timeToDeathMs < shortLimit)
  const none = reaction.status === 'none'
  const missed = none && !excused
  return {
    reaction,
    instantReady,
    excused,
    missed,
    tooShort: none && excused && !reaction.coveredByOther,
    missedWhileReady: missed && instantReady,
  }
}

export function selectEmergencies(reports: readonly Report[], scope: Scope, limits: HealerLimits): EmergencyView {
  const inScope = scopedRecords(reports, (report) => report.healing?.emergencies, scope)
  const instantLimit = Math.round(limits.instant * 1000)
  const shown: EmergencyEntry[] = inScope
    .filter(({ record }) => !(record.timeToDeathMs !== null && record.timeToDeathMs < instantLimit))
    .map((entry) => ({ ...entry, reactions: entry.record.reactions.map((reaction) => judgeReaction(entry.record, reaction, limits)) }))

  const healers = new Map<string, EmergencyHealer & { order: number; reactionTimes: number[] }>()
  let readyChances = 0
  let readyInstant = 0
  for (const entry of shown) {
    for (const judged of entry.reactions) {
      const who = healerOf(entry.report, judged.reaction.healer)
      let row = healers.get(who.key)
      if (!row) {
        row = {
          ...who,
          order: healers.size,
          chances: 0,
          instant: 0,
          cast: 0,
          castWithInstantReady: 0,
          coveredFast: 0,
          tooShort: 0,
          missedWhileReady: 0,
          missedDied: 0,
          averageMs: null,
          medianMs: null,
          lines: [],
          reactionTimes: [],
        }
        healers.set(who.key, row)
      }
      const { reaction } = judged
      row.chances++
      row.lines.push({ entry, judged })
      if (reaction.status === 'instant') row.instant++
      if (reaction.status === 'cast') {
        row.cast++
        if (judged.instantReady) row.castWithInstantReady++
      }
      if (reaction.status === 'none' && reaction.coveredByOther) row.coveredFast++
      if (judged.tooShort) row.tooShort++
      if (judged.missedWhileReady) row.missedWhileReady++
      if (judged.missed && entry.record.died) row.missedDied++
      if (reaction.status !== 'none' && reaction.reactionMs !== null) row.reactionTimes.push(reaction.reactionMs)
      if (judged.instantReady) {
        readyChances++
        if (reaction.status === 'instant') readyInstant++
      }
    }
  }
  const rows = [...healers.values()].map((row) => ({
    ...row,
    averageMs: average(row.reactionTimes),
    medianMs: median(row.reactionTimes),
  }))
  rows.sort((a, b) => {
    if (a.averageMs === null && b.averageMs === null) return byName(a.name, b.name)
    const byAverage = (a.averageMs ?? 1_000_000_000) - (b.averageMs ?? 1_000_000_000)
    if (byAverage !== 0) return byAverage
    return b.instant + b.cast - (a.instant + a.cast) || a.order - b.order
  })
  const fastest = shown.map(({ record }) => record.fastestMs).filter((ms): ms is number => ms !== null)
  return {
    shown,
    hidden: inScope.length - shown.length,
    died: shown.filter(({ record }) => record.died).length,
    fastestAverageMs: average(fastest),
    fastestMedianMs: median(fastest),
    readyChances,
    readyInstant,
    readyInstantPct: intPct(readyInstant, readyChances),
    missedWhileReady: rows.reduce((sum, row) => sum + row.missedWhileReady, 0),
    healers: rows.map(({ order: _order, reactionTimes: _times, ...row }) => row),
  }
}

export type EmergencyFilter = 'missedReady' | 'died' | 'all'

export function filterEmergencyLines(lines: readonly EmergencyLine[], filter: EmergencyFilter): EmergencyLine[] {
  if (filter === 'missedReady') return lines.filter((line) => line.judged.missedWhileReady)
  if (filter === 'died') return lines.filter((line) => line.entry.record.died)
  return [...lines]
}

// ---------------------------------------------------------------- tank hits

export interface TankHitLine {
  entry: InReport<TankHitRecord>
  reaction: TankHitReaction
}

export interface TankHitHealer extends Who {
  windows: number
  healed: number
  notHealed: number
  healedPct: number
  /** one decimal */
  averageHeals: number
  externals: number
  averageMs: number | null
  medianMs: number | null
  lines: TankHitLine[]
}

export interface TankHitView {
  windows: InReport<TankHitRecord>[]
  /** windows where any healer healed */
  healedAny: number
  healedAnyPct: number
  fastestAverageMs: number | null
  /** windows with the tank's lowest health below 30 % */
  low: number
  died: number
  healers: TankHitHealer[]
}

export const TANK_LOW_PCT = 30

export function selectTankHits(reports: readonly Report[], scope: Scope): TankHitView {
  const windows = scopedRecords(reports, (report) => report.healing?.tankHits, scope)
  const healers = new Map<string, TankHitHealer & { order: number; heals: number; times: number[] }>()
  for (const entry of windows) {
    for (const reaction of entry.record.reactions) {
      const who = healerOf(entry.report, reaction.healer)
      let row = healers.get(who.key)
      if (!row) {
        row = {
          ...who,
          order: healers.size,
          windows: 0,
          healed: 0,
          notHealed: 0,
          healedPct: 0,
          averageHeals: 0,
          externals: 0,
          averageMs: null,
          medianMs: null,
          lines: [],
          heals: 0,
          times: [],
        }
        healers.set(who.key, row)
      }
      row.windows++
      row.lines.push({ entry, reaction })
      if (reaction.healed) {
        row.healed++
        row.heals += reaction.heals
        if (reaction.external) row.externals++
        if (reaction.reactionMs !== null) row.times.push(reaction.reactionMs)
      }
    }
  }
  const rows = [...healers.values()].map((row) => ({
    ...row,
    notHealed: row.windows - row.healed,
    healedPct: intPct(row.healed, row.windows),
    averageHeals: row.healed === 0 ? 0 : Math.round((row.heals / row.healed) * 10) / 10,
    averageMs: average(row.times),
    medianMs: median(row.times),
  }))
  rows.sort(
    (a, b) =>
      b.healedPct - a.healedPct || (a.averageMs ?? 99_999) - (b.averageMs ?? 99_999) || a.order - b.order,
  )
  const healedAny = windows.filter(({ record }) => record.reactions.some((reaction) => reaction.healed)).length
  const fastest = windows.map(({ record }) => record.fastestMs).filter((ms): ms is number => ms !== null)
  return {
    windows,
    healedAny,
    healedAnyPct: intPct(healedAny, windows.length),
    fastestAverageMs: average(fastest),
    low: windows.filter(({ record }) => record.lowestHealthPct !== null && record.lowestHealthPct < TANK_LOW_PCT).length,
    died: windows.filter(({ record }) => record.tankDied).length,
    healers: rows.map(({ order: _order, heals: _heals, times: _times, ...row }) => row),
  }
}

export type TankHitFilter = 'notHealed' | 'healed' | 'all'

export function filterTankHitLines(lines: readonly TankHitLine[], filter: TankHitFilter): TankHitLine[] {
  if (filter === 'notHealed') return lines.filter((line) => !line.reaction.healed)
  if (filter === 'healed') return lines.filter((line) => line.reaction.healed)
  return [...lines]
}
