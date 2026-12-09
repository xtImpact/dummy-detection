/**
 * Small helpers shared by the P1 mechanics (eggCarriers, waves, soaks, tankDuty).
 * Times are log times unless called `t`.
 */
import type { Attempt, Encounter } from '../../../contracts/encounter'
import type { WclEvent } from '../../../contracts/wcl'
import { NPC_NAME, SPELL } from '../definition'

/** A `damage` event that is not a periodic tick. */
export function isDirectHit(event: WclEvent): boolean {
  return event.type === 'damage' && event.tick !== true
}

/** A `damage` event of this ability, ticks included. */
export function isDamageOf(event: WclEvent, abilityId: number): boolean {
  return event.type === 'damage' && event.abilityGameID === abilityId
}

/** Melee (ability 1) damage from an NPC with one of these names. */
export function isMeleeFrom(encounter: Encounter, event: WclEvent, names: readonly string[]): boolean {
  return event.type === 'damage' && event.abilityGameID === SPELL.melee && encounter.roster.isNamed(event.sourceID, names)
}

export const fromUlatek = [NPC_NAME.ulatek] as const
export const fromGoreRattle = [NPC_NAME.goreRattle] as const

/** The attempt's events whose target is a player, grouped by that player (timeline order). */
export function eventsByTarget(encounter: Encounter, attempt: Attempt): Map<number, WclEvent[]> {
  const byTarget = new Map<number, WclEvent[]>()
  for (const event of attempt.events) {
    const target = event.targetID
    if (target === undefined || !encounter.roster.isPlayer(target)) continue
    let list = byTarget.get(target)
    if (!list) byTarget.set(target, (list = []))
    list.push(event)
  }
  return byTarget
}

/** Events of a time-sorted list with |time − at| ≤ within. */
export function eventsNear(sorted: readonly WclEvent[] | undefined, at: number, within: number): WclEvent[] {
  if (!sorted) return []
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid].timestamp < at - within) lo = mid + 1
    else hi = mid
  }
  const near: WclEvent[] = []
  for (let i = lo; i < sorted.length && sorted[i].timestamp <= at + within; i++) near.push(sorted[i])
  return near
}

/** Players present per the fight's friendly-player list; every candidate when WCL sent none. */
export function presentByFriendlyList(attempt: Attempt, candidates: readonly number[]): number[] {
  const list = attempt.friendlyPlayers
  if (list === null) return [...candidates]
  const present = new Set(list)
  return candidates.filter((id) => present.has(id))
}
