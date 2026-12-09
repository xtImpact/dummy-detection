/**
 * Boss health when each phase after the first began (spec wcl.md 4, rulings wcl 2, 3, 5).
 * Main boss NPC only (`bossNpcGameIds[0]`). Three widening rounds, each one batched set of fields.
 */
import type { FetchPlan, LogBundle, LogFight, WclEvent } from '../contracts/wcl'
import type { EventsQuery, ReportClient } from './report'
import { roundPct } from './round'

/** Window widths before a transition; after these, back to the previous phase's start. */
export const PHASE_HEALTH_WIDTHS_MS = [5_000, 30_000]

export interface PhaseHealthTarget {
  fight: LogFight
  wclPhaseId: number
  /** transition time (log time) */
  startTime: number
  /** start of the phase before (log time); the pull start when none is listed */
  previousStart: number
}

/**
 * The transitions to ask for: per fight, the first entry of each phase id the boss knows, except
 * the boss's first phase (it starts with the pull; rulings wcl 3).
 */
export function phaseHealthTargets(plan: FetchPlan, fights: LogFight[]): PhaseHealthTarget[] {
  const known = new Set(plan.phases.map((phase) => phase.wclId))
  const firstPhase = plan.phases[0]?.wclId
  const targets: PhaseHealthTarget[] = []
  for (const fight of fights) {
    const seen = new Set<number>()
    let previousStart = fight.startTime
    for (const entry of fight.phaseTransitions) {
      if (!known.has(entry.id) || seen.has(entry.id)) continue
      seen.add(entry.id)
      if (entry.id !== firstPhase) {
        targets.push({ fight, wclPhaseId: entry.id, startTime: entry.startTime, previousStart })
      }
      previousStart = entry.startTime
    }
  }
  return targets
}

/** Does the event's health sample describe the actor that was hit? (rulings wcl 2) */
export function describesTarget(event: WclEvent): boolean {
  if (event.resourceActor === undefined || event.resourceActor === null) return true
  if (event.resourceActor === 2) return true
  // In the stored baseline answers resourceActor 1 occurs only on self-damage (source = target).
  return event.resourceActor === 1 && event.sourceID === event.targetID
}

/** The last usable health sample at or before `at`, as a boss % (spec wcl.md 4.2); null if none. */
export function pickBossPct(events: WclEvent[], at: number): number | null {
  let best: WclEvent | null = null
  for (const event of events) {
    if (event.type !== 'damage' || !(event.timestamp <= at)) continue
    if (typeof event.hitPoints !== 'number' || !Number.isFinite(event.hitPoints)) continue
    if (typeof event.maxHitPoints !== 'number' || !(event.maxHitPoints > 0)) continue
    if (!describesTarget(event)) continue
    if (best === null || event.timestamp >= best.timestamp) best = event
  }
  if (best === null) return null
  return roundPct((Math.max(0, best.hitPoints as number) / (best.maxHitPoints as number)) * 100)
}

/** Window start of round `round` for a target (never before the pull start). */
export function roundStart(target: PhaseHealthTarget, round: number): number {
  const width = PHASE_HEALTH_WIDTHS_MS[round]
  const start = width === undefined ? target.previousStart : target.startTime - width
  return Math.max(target.fight.startTime, start)
}

export async function fetchPhaseHealth(
  report: ReportClient,
  plan: FetchPlan,
  fights: LogFight[],
): Promise<LogBundle['phaseHealth']> {
  const targets = phaseHealthTargets(plan, fights)
  const bossGameId = plan.bossNpcGameIds[0]
  const values: (number | null)[] = targets.map(() => null)
  const lastStart: (number | null)[] = targets.map(() => null)

  if (bossGameId !== undefined) {
    for (let round = 0; round <= PHASE_HEALTH_WIDTHS_MS.length; round++) {
      const asked: { index: number; query: EventsQuery }[] = []
      targets.forEach((target, index) => {
        if (values[index] !== null) return
        const start = roundStart(target, round)
        // a window that is not wider than the one already tried cannot find more
        const previous = lastStart[index]
        if (previous !== null && start >= previous) return
        lastStart[index] = start
        asked.push({
          index,
          query: {
            fightIds: [target.fight.id],
            startTime: start,
            endTime: target.startTime,
            dataType: 'DamageDone',
            includeResources: true,
            filter: { targetGameIdIn: [bossGameId] },
          },
        })
      })
      if (asked.length === 0) continue
      const answers = await report.eventsMany(asked.map((item) => item.query))
      asked.forEach((item, i) => {
        values[item.index] = pickBossPct(answers[i], targets[item.index].startTime)
      })
    }
  }

  return targets.map((target, index) => ({
    fightId: target.fight.id,
    wclPhaseId: target.wclPhaseId,
    startTime: target.startTime,
    bossPct: values[index],
  }))
}
