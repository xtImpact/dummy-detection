/** Healer list, emergencies and tank-hit reactions (spec encounter.md 5). */
import type { TankHitWindow } from '../../contracts/boss'
import type { Attempt, Encounter } from '../../contracts/encounter'
import type { Emergency, EmergencyReaction, HealingData, TankHitReaction, TankHitRecord } from '../../contracts/report'
import type { WclEvent } from '../../contracts/wcl'
import { emergencyButtons, healerSpellOfId } from '../catalog'
import { eventsBetween } from './timeline'

const LOW_PCT = 35

/** Spec 5.1: per healer the most frequent spec (ties: the first seen), and the pulls contributed. */
export function healerList(encounter: Encounter): { id: number; spec: string; pulls: number }[] {
  const seen = new Map<number, { specs: Map<string, number>; pulls: number }>()
  for (const attempt of encounter.attempts) {
    for (const h of attempt.healers) {
      let entry = seen.get(h.id)
      if (!entry) {
        entry = { specs: new Map(), pulls: 0 }
        seen.set(h.id, entry)
      }
      entry.pulls++
      entry.specs.set(h.spec, (entry.specs.get(h.spec) ?? 0) + 1)
    }
  }
  const list = [...seen.entries()].map(([id, { specs, pulls }]) => {
    let spec = ''
    let best = -1
    for (const [s, count] of specs) if (count > best) [spec, best] = [s, count]
    return { id, spec, pulls }
  })
  return list.sort((a, b) => encounter.roster.compareByName(a.id, b.id))
}

interface Heal {
  cast: number
  start: number
  hard: boolean
  external: boolean
  spell: string
}

interface PullHeals {
  /** healer → target → heals in cast order */
  heals: Map<number, Map<number, Heal[]>>
  /** healer → spell name → cast times */
  castTimes: Map<number, Map<string, number[]>>
}

/** Spec 5.3, one pull. */
function pullHeals(encounter: Encounter, casts: readonly WclEvent[]): PullHeals {
  const { roster } = encounter
  const begins = new Map<string, number>()
  const heals = new Map<number, Map<number, Heal[]>>()
  const castTimes = new Map<number, Map<string, number[]>>()
  for (const e of casts) {
    if (e.sourceID == null) continue
    const healer = e.sourceID
    if (e.type === 'begincast') {
      begins.set(`${healer}:${e.abilityGameID}`, e.timestamp)
    } else if (e.type === 'cast') {
      const spell = spellName(encounter, e.abilityGameID)
      let byName = castTimes.get(healer)
      if (!byName) castTimes.set(healer, (byName = new Map()))
      const times = byName.get(spell)
      if (times) times.push(e.timestamp)
      else byName.set(spell, [e.timestamp])

      const entry = healerSpellOfId(e.abilityGameID)
      if (!entry?.heal || !roster.isPlayer(e.targetID)) continue
      const begin = begins.get(`${healer}:${e.abilityGameID}`)
      const hard = begin !== undefined && e.timestamp - begin >= 150 && e.timestamp - begin <= 3500
      let byTarget = heals.get(healer)
      if (!byTarget) heals.set(healer, (byTarget = new Map()))
      const list = byTarget.get(e.targetID!) ?? []
      list.push({ cast: e.timestamp, start: hard ? begin! : e.timestamp, hard, external: entry.external, spell: entry.name })
      byTarget.set(e.targetID!, list)
    }
  }
  return { heals, castTimes }
}

function spellName(encounter: Encounter, id: number | undefined): string {
  return healerSpellOfId(id)?.name ?? encounter.abilityName(id) ?? String(id ?? '')
}

export function runHealing(encounter: Encounter): HealingData {
  const { roster } = encounter
  const emergencies: Emergency[] = []
  const tankHits: TankHitRecord[] = []

  // known spells of each healer: every cast in the healer-cast stream of any pull
  const known = new Map<number, Set<string>>()
  for (const attempt of encounter.attempts) {
    for (const e of attempt.healerCasts) {
      if (e.type !== 'cast' || e.sourceID == null) continue
      const set = known.get(e.sourceID) ?? new Set<string>()
      set.add(spellName(encounter, e.abilityGameID))
      known.set(e.sourceID, set)
    }
  }

  const tankMechanic = encounter.boss.tankHits
    ? encounter.boss.mechanics.find((m) => m.id === encounter.boss.tankHits)
    : undefined

  for (const attempt of encounter.attempts) {
    if (attempt.healers.length === 0) continue
    const { heals, castTimes } = pullHeals(encounter, attempt.healerCasts)
    const specOf = new Map(attempt.healers.map((h) => [h.id, h.spec]))
    const aliveHealers = (T: number) => attempt.healers.map((h) => h.id).filter((id) => !attempt.isDeadAt(id, T))
    const healsOn = (healer: number, target: number) => heals.get(healer)?.get(target) ?? []

    /** Spec 5.4. */
    const readyButtons = (healer: number, T: number): string[] => {
      const out: string[] = []
      for (const b of emergencyButtons(roster.classOf(healer), specOf.get(healer) ?? '')) {
        if (!b.baseline && !known.get(healer)?.has(b.name)) continue
        let ends: number[] = []
        for (const c of castTimes.get(healer)?.get(b.name) ?? []) {
          if (c >= T) break
          ends = ends.filter((x) => x > c)
          ends.push((ends.length > 0 ? ends[ends.length - 1] : c) + b.cooldownSec * 1000)
          if (ends.length > b.charges) ends.shift()
        }
        if (ends.filter((x) => x > T).length < b.charges) out.push(b.name)
      }
      return out
    }

    // ---- emergencies (5.5)
    const low = attempt.lowHealthHits.filter((e) => {
      if (e.type !== 'damage' || !roster.isPlayer(e.targetID)) return false
      const pct = attempt.healthPct(e)
      return pct !== null && pct !== 0 && pct < LOW_PCT
    })
    const lastEmergency = new Map<number, number>()
    for (const hit of low) {
      const victim = hit.targetID!
      const T = hit.timestamp
      if (attempt.isTank(victim)) continue
      const concurrent = new Set<number>()
      for (const o of eventsBetween(low, T - 2000, T + 2000)) concurrent.add(o.targetID!)
      const last = lastEmergency.get(victim)
      if (concurrent.size > 3 || (last !== undefined && T - last < 4000)) continue
      lastEmergency.set(victim, T)
      const death = attempt.firstDeathBetween(victim, T, Number.POSITIVE_INFINITY)
      const timeToDeathMs = death ? death.time - T : null
      const died = timeToDeathMs !== null && timeToDeathMs <= 4500

      const healers = aliveHealers(T).filter((h) => h !== victim)
      if (healers.length === 0) continue
      const reactions: EmergencyReaction[] = healers.map((healer) => {
        const heal = healsOn(healer, victim).find((h) => h.cast >= T && h.start >= T - 500 && h.start <= T + 4000)
        return {
          healer,
          status: !heal ? 'none' : heal.hard ? 'cast' : 'instant',
          reactionMs: heal ? Math.max(0, heal.start - T) : null,
          spell: heal ? heal.spell : null,
          external: heal ? heal.external : false,
          readyButtons: readyButtons(healer, T),
          coveredByOther: false,
        }
      })
      const fastest = fastestOf(reactions)
      if (!died && fastest.ms !== null && fastest.ms <= 1200) {
        for (const r of reactions) if (r.status === 'none') r.coveredByOther = true
      }
      emergencies.push({
        ...attempt.moment(T),
        victim,
        abilityId: hit.abilityGameID ?? null,
        healthPct: attempt.healthPct(hit)!,
        concurrentLow: concurrent.size,
        died,
        timeToDeathMs,
        fastestMs: fastest.ms,
        fastestHealer: fastest.healer,
        reactions,
      })
    }

    // ---- tank hits (5.6)
    const windows: TankHitWindow[] = tankMechanic?.tankHits ? tankMechanic.tankHits(attempt) : []
    for (const w of windows) tankHits.push(...tankHitRecord(attempt, w, aliveHealers, healsOn))
  }
  return { emergencies, tankHits }
}

function tankHitRecord(
  attempt: Attempt,
  w: TankHitWindow,
  aliveHealers: (T: number) => number[],
  healsOn: (healer: number, target: number) => Heal[],
): TankHitRecord[] {
  let lowest: number | null = null
  for (const e of [...eventsBetween(attempt.events, w.start, w.end), ...eventsBetween(attempt.lowHealthHits, w.start, w.end)]) {
    if (e.type !== 'damage' || e.targetID !== w.tank) continue
    const pct = attempt.healthPct(e)
    if (pct !== null && (lowest === null || pct < lowest)) lowest = pct
  }
  const healers = aliveHealers(w.start)
  if (healers.length === 0) return []
  const reactions: TankHitReaction[] = healers.map((healer) => {
    const list = healsOn(healer, w.tank).filter((h) => h.cast >= w.start - 1000 && h.cast <= w.end)
    const spells: string[] = []
    for (const h of list) if (!spells.includes(h.spell) && spells.length < 4) spells.push(h.spell)
    return {
      healer,
      healed: list.length > 0,
      reactionMs: list.length > 0 ? Math.max(0, list[0].start - w.start) : null,
      heals: list.length,
      external: list.some((h) => h.external),
      spells,
    }
  })
  const fastest = fastestOf(reactions)
  return [
    {
      ...attempt.moment(w.start),
      tank: w.tank,
      stacks: w.stacks,
      durationMs: w.end - w.start,
      lowestHealthPct: lowest,
      tankDied: attempt.diedBetween(w.tank, w.start, w.end),
      fastestMs: fastest.ms,
      fastestHealer: fastest.healer,
      reactions,
    },
  ]
}

/** Smallest known reaction time; ties go to the earlier healer (reactions are in name order). */
function fastestOf(reactions: { healer: number; reactionMs: number | null }[]): { ms: number | null; healer: number | null } {
  let ms: number | null = null
  let healer: number | null = null
  for (const r of reactions) {
    if (r.reactionMs !== null && (ms === null || r.reactionMs < ms)) {
      ms = r.reactionMs
      healer = r.healer
    }
  }
  return { ms, healer }
}
