/**
 * Eggs and their carriers (spec ulatek-p1.md section 3): why each Noxious Shell broke, egg
 * fails (wave hits, collisions, bumps), the log's regular carriers, every carry with its
 * timing against the Spectral Coils round, and missed pickups.
 */
import type { MechanicModule } from '../../../contracts/boss'
import type { Attempt, Encounter } from '../../../contracts/encounter'
import type { Moment } from '../../../contracts/report'
import type { WclEvent } from '../../../contracts/wcl'
import { MECHANIC, SPELL } from '../definition'
import { eventsBetween } from '../../../engine/core/timeline'
import { eventsByTarget, isDamageOf, isDirectHit, presentByFriendlyList } from './p1Common'

// ---------------------------------------------------------------- result types

export type EggFailKind = 'wave' | 'collision' | 'bump'

/** Who carried the egg, judged at pickup (spec 3.7 step 3). */
export interface CarrierStanding {
  /** a regular carrier of this log */
  regular: boolean
  /** non-regulars only: every present regular was alive at pickup; null for regulars and unmatched fails */
  allRegularsAlive: boolean | null
  /** non-regulars only: present regulars who were dead at pickup, by name */
  deadRegulars: number[]
}

/** An egg broken on its carrier by a wave, a collision of two carriers, or a lone bump (spec 3.4). */
export interface EggFail extends Moment, CarrierStanding {
  player: number
  kind: EggFailKind
  damage: number
  overkill: number
  lethal: boolean
  /** hit time − shell removal time (may be negative) */
  gapToRemovalMs: number
  hadPutridMembrane: boolean
  hadRancidYolk: boolean
  /** collisions: the other carriers of the cluster, by name; empty otherwise */
  partners: number[]
  /** collisions: smallest gap to another carrier's splash; null otherwise */
  collisionGapMs: number | null
}

export type CarryStatus =
  | 'clean'
  | 'hit'
  | 'pullEndedFirst'
  | 'missedBreak'
  | 'playerDeath'
  | 'missedAlive'
  | 'missedDead'

export type CarryReason = 'spectralCoils' | 'other' | 'wave' | 'collision' | 'missedBreak' | 'playerDeath' | 'pullEndedFirst'

/**
 * One egg pickup, or one regular carrier who picked up nothing in a round (status
 * `missedAlive` / `missedDead`; moment at the round's first cast, `deathsBefore` 5 s earlier).
 */
export interface CarryRecord extends Moment, CarrierStanding {
  player: number
  /** round index + 1; carries outside any round get (number of rounds + 1) */
  round: number
  status: CarryStatus
  /** null for missed pickups */
  reason: CarryReason | null
  pickupT: number
  endT: number
  breakT: number
  durationMs: number
  heldBeforeBreakMs: number
  afterBreakMs: number
  /** all Noxious Shell damage of the carry (± 200 ms), whole numbers */
  shellDamage: number
  /** shell damage per second before the break: index 0 = the last second before it; trailing zeros dropped */
  perSecondDamage: number[]
  damageAfterBreak: number
  /** the shell was still on when the pull ended */
  endedWithPull: boolean
  /** missed pickups: dead 3 s before the round */
  wasDead: boolean
}

export type BreakCause = 'spectralCoils' | 'causticWaves' | 'collision' | 'bump' | 'playerDeath' | 'other'

export interface EggCarriersResult {
  /** pull order, then moment */
  fails: EggFail[]
  /** pull order, then round, moment, player name */
  carries: CarryRecord[]
  /** the log's regular carriers: most pulls first, then name */
  regulars: number[]
  /** why every shell of the log broke (diagnostics; no screen shows it) */
  breakCauses: Record<BreakCause, number>
}

// ---------------------------------------------------------------- requests and declarations

export const EGG_ABILITY_IDS = [
  SPELL.noxiousShell,
  SPELL.noxiousShellDamage,
  SPELL.causticWaves,
  SPELL.noxiousSplash,
  SPELL.spectralCoilsCast,
  SPELL.spectralCoilsDamage,
  SPELL.soulConstrictor,
  SPELL.putridMembrane,
  SPELL.rancidYolk,
  SPELL.mephiticThrash,
]

/** Direct hits that do not count as "something else broke the egg" (spec 3.2 row 3). */
const NOT_OTHER_HIT = new Set<number>([
  SPELL.noxiousSplash,
  SPELL.noxiousShellDamage,
  SPELL.causticWaves,
  SPELL.necroticVapors,
  SPELL.putridMembraneDamage,
  SPELL.stoneVenomDamage,
  SPELL.spectralCoilsDamage,
])

const NEAR_MS = 50
const ROUND_GAP_MS = 20_000
const COLLISION_CHAIN_MS = 250

// ---------------------------------------------------------------- rounds

export interface CoilRound {
  /** log times of the round's Spectral Coils casts, in order */
  casts: number[]
  first: number
  last: number
}

/** Spectral Coils rounds of a pull (spec 3.1). */
export function coilRounds(attempt: Attempt): CoilRound[] {
  const rounds: CoilRound[] = []
  for (const event of attempt.events) {
    if (event.type !== 'cast' || event.abilityGameID !== SPELL.spectralCoilsCast) continue
    const current = rounds[rounds.length - 1]
    if (current && event.timestamp - current.last <= ROUND_GAP_MS) {
      current.casts.push(event.timestamp)
      current.last = event.timestamp
    } else {
      rounds.push({ casts: [event.timestamp], first: event.timestamp, last: event.timestamp })
    }
  }
  return rounds
}

// ---------------------------------------------------------------- breaks (3.2, 3.3)

/** An egg fail before the carry standing is known. */
type RawFail = Omit<EggFail, keyof CarrierStanding> & { time: number }

export interface PullBreaks {
  /** this pull's egg fails in moment order, standing not yet filled */
  fails: RawFail[]
  causes: BreakCause[]
}

/** Why each shell of one pull broke, and the egg fails that follow (spec 3.2 to 3.4). */
export function findEggBreaks(encounter: Encounter, attempt: Attempt, byTarget = eventsByTarget(encounter, attempt)): PullBreaks {
  const coilCasts: number[] = []
  const removals: WclEvent[] = []
  for (const event of attempt.events) {
    if (event.type === 'cast' && event.abilityGameID === SPELL.spectralCoilsCast) coilCasts.push(event.timestamp)
    if (
      event.type === 'removedebuff' &&
      event.abilityGameID === SPELL.noxiousShell &&
      encounter.roster.isPlayer(event.targetID)
    ) {
      removals.push(event)
    }
  }

  const fails: RawFail[] = []
  const causes: BreakCause[] = []
  const splashes: { player: number; removal: number; hit: WclEvent; near: WclEvent[] }[] = []

  for (const removal of removals) {
    const player = removal.targetID!
    const at = removal.timestamp
    const near = eventsBetween(byTarget.get(player), at - NEAR_MS, at + NEAR_MS)

    const byCoils =
      coilCasts.some((cast) => Math.abs(cast - at) <= 5) ||
      near.some(
        (e) =>
          isDamageOf(e, SPELL.spectralCoilsDamage) ||
          (e.type === 'applydebuff' && e.abilityGameID === SPELL.soulConstrictor && e.timestamp >= at),
      )
    if (byCoils) {
      causes.push('spectralCoils')
      continue
    }

    const wave = near.find((e) => isDirectHit(e) && e.abilityGameID === SPELL.causticWaves)
    if (wave) {
      causes.push('causticWaves')
      fails.push(rawFail(attempt, player, 'wave', wave, at, near))
      continue
    }

    const otherHit = near.some(
      (e) =>
        isDirectHit(e) &&
        e.sourceID !== player &&
        typeof e.abilityGameID === 'number' &&
        !NOT_OTHER_HIT.has(e.abilityGameID),
    )
    if (otherHit) {
      causes.push('other')
      continue
    }

    const splash = near.find((e) => isDamageOf(e, SPELL.noxiousSplash))
    if (splash) {
      splashes.push({ player, removal: at, hit: splash, near })
      continue
    }

    causes.push(attempt.diedBetween(player, at - 50, at + 150) ? 'playerDeath' : 'other')
  }

  // Bumps and collisions: chain the splash candidates at 250 ms.
  splashes.sort((a, b) => a.hit.timestamp - b.hit.timestamp)
  const clusters: (typeof splashes)[] = []
  for (const candidate of splashes) {
    const current = clusters[clusters.length - 1]
    const previous = current?.[current.length - 1]
    if (previous && candidate.hit.timestamp - previous.hit.timestamp <= COLLISION_CHAIN_MS) current.push(candidate)
    else clusters.push([candidate])
  }
  for (const cluster of clusters) {
    const players = new Set(cluster.map((c) => c.player))
    const collision = players.size >= 2
    for (const candidate of cluster) {
      const fail = rawFail(attempt, candidate.player, collision ? 'collision' : 'bump', candidate.hit, candidate.removal, candidate.near)
      if (collision) {
        fail.partners = encounter.roster.sortedByName([...players].filter((p) => p !== candidate.player))
        let gap = Infinity
        for (const other of cluster) {
          if (other.player !== candidate.player) gap = Math.min(gap, Math.abs(other.hit.timestamp - candidate.hit.timestamp))
        }
        fail.collisionGapMs = gap
      }
      causes.push(collision ? 'collision' : 'bump')
      fails.push(fail)
    }
  }

  fails.sort((a, b) => a.time - b.time)
  return { fails, causes }
}

function rawFail(attempt: Attempt, player: number, kind: EggFailKind, hit: WclEvent, removal: number, near: WclEvent[]): RawFail {
  return {
    ...attempt.moment(hit.timestamp),
    time: hit.timestamp,
    player,
    kind,
    damage: hit.amount ?? 0,
    overkill: hit.overkill ?? 0,
    lethal: attempt.isLethal(hit),
    gapToRemovalMs: hit.timestamp - removal,
    hadPutridMembrane: near.some(
      (e) => e.abilityGameID === SPELL.putridMembrane && (e.type === 'applydebuff' || e.type === 'applydebuffstack'),
    ),
    hadRancidYolk: near.some((e) => e.abilityGameID === SPELL.rancidYolk && e.type === 'applydebuff'),
    partners: [],
    collisionGapMs: null,
  }
}

// ---------------------------------------------------------------- regular carriers (3.6)

/** Pickups of one pull: players who got Noxious Shell applied. */
function carriersOfPull(encounter: Encounter, attempt: Attempt): Set<number> {
  const carriers = new Set<number>()
  for (const event of attempt.events) {
    if (
      event.type === 'applydebuff' &&
      event.abilityGameID === SPELL.noxiousShell &&
      encounter.roster.isPlayer(event.targetID)
    ) {
      carriers.add(event.targetID!)
    }
  }
  return carriers
}

export function regularCarriers(encounter: Encounter, roundsOf: (attempt: Attempt) => CoilRound[]): number[] {
  const counts = new Map<number, number>()
  let pulls = 0
  for (const attempt of encounter.attempts) {
    if (roundsOf(attempt).length === 0) continue
    pulls++
    for (const player of carriersOfPull(encounter, attempt)) counts.set(player, (counts.get(player) ?? 0) + 1)
  }
  const threshold = pulls <= 1 ? 1 : Math.max(2, Math.ceil(0.4 * pulls))
  const regulars = [...counts].filter(([, count]) => count >= threshold).map(([player]) => player)
  return regulars.sort((a, b) => counts.get(b)! - counts.get(a)! || encounter.roster.compareByName(a, b))
}

// ---------------------------------------------------------------- carries (3.7, 3.8)

interface OpenCarry {
  player: number
  pickup: number
  end: number
  endedWithPull: boolean
}

function carriesOfPull(encounter: Encounter, attempt: Attempt): OpenCarry[] {
  const open = new Map<number, OpenCarry>()
  const done: OpenCarry[] = []
  for (const event of attempt.events) {
    if (event.abilityGameID !== SPELL.noxiousShell) continue
    const player = event.targetID
    if (player === undefined || !encounter.roster.isPlayer(player)) continue
    if (event.type === 'applydebuff') {
      if (!open.has(player)) open.set(player, { player, pickup: event.timestamp, end: event.timestamp, endedWithPull: false })
    } else if (event.type === 'removedebuff') {
      const carry = open.get(player)
      if (carry) {
        carry.end = event.timestamp
        done.push(carry)
        open.delete(player)
      }
    }
  }
  for (const carry of open.values()) {
    carry.end = attempt.end
    carry.endedWithPull = true
    done.push(carry)
  }
  return done
}

function standingAt(attempt: Attempt, player: number, time: number, regulars: readonly number[], encounter: Encounter): CarrierStanding {
  if (regulars.includes(player)) return { regular: true, allRegularsAlive: null, deadRegulars: [] }
  const dead = presentByFriendlyList(attempt, regulars).filter((r) => attempt.isDeadAt(r, time))
  return { regular: false, allRegularsAlive: dead.length === 0, deadRegulars: encounter.roster.sortedByName(dead) }
}

const REGULAR_NO_STANDING: CarrierStanding = { regular: true, allRegularsAlive: null, deadRegulars: [] }

function judgePull(
  encounter: Encounter,
  attempt: Attempt,
  rounds: CoilRound[],
  regulars: readonly number[],
  breaks: PullBreaks,
  byTarget: Map<number, WclEvent[]>,
): { fails: EggFail[]; carries: CarryRecord[] } {
  const fails: (RawFail & CarrierStanding)[] = breaks.fails.map((fail) => ({ ...fail, ...REGULAR_NO_STANDING, deadRegulars: [] }))
  const carriersOfRound = rounds.map(() => new Set<number>())
  const carries: CarryRecord[] = []
  const tOf = (time: number) => time - attempt.start

  for (const carry of carriesOfPull(encounter, attempt)) {
    const { player, pickup, end } = carry
    const ticks = (byTarget.get(player) ?? [])
      .filter(
        (e) =>
          isDamageOf(e, SPELL.noxiousShellDamage) &&
          (e.amount ?? 0) > 0 &&
          e.timestamp >= pickup - 200 &&
          e.timestamp <= end + 200,
      )
      .map((e) => ({ time: e.timestamp, amount: Math.round(e.amount ?? 0) }))
    const shellDamage = ticks.reduce((sum, tick) => sum + tick.amount, 0)

    const fail = fails.find(
      (f) => f.player === player && (f.kind === 'wave' || f.kind === 'collision') && Math.abs(f.time - end) <= 150,
    )
    const standing = standingAt(attempt, player, pickup, regulars, encounter)
    if (fail) Object.assign(fail, standing, { deadRegulars: [...standing.deadRegulars] })

    const roundIndex = rounds.findIndex((round) => round.last >= pickup - 2000)
    const round = roundIndex >= 0 ? rounds[roundIndex] : undefined

    let status: CarryStatus = fail ? 'hit' : 'pullEndedFirst'
    let reason: CarryReason = fail ? (fail.kind as 'wave' | 'collision') : 'pullEndedFirst'
    let breakTime = end
    let held = 0
    let afterBreak = 0
    let damageAfterBreak = 0
    let perSecond: number[] = []

    if (round) {
      const coil = round.casts.find((cast) => Math.abs(cast - end) <= 1500)
      breakTime = coil ?? round.first
      held = Math.max(0, Math.min(end, breakTime) - pickup)
      const missedBreak = !fail && end > round.last + 2000
      if (missedBreak) {
        status = 'missedBreak'
        reason = 'missedBreak'
      } else if (!fail && coil !== undefined) {
        status = 'clean'
        reason = 'spectralCoils'
      } else if (!fail && attempt.diedBetween(player, end - 1500, end + 1500)) {
        status = 'playerDeath'
        reason = 'playerDeath'
      } else if (!fail && !carry.endedWithPull) {
        status = 'clean'
        reason = 'other'
      }
      const lateFrom = round.last + 1500
      if (missedBreak) afterBreak = Math.max(0, end - lateFrom)
      const late = (tick: { time: number }) => missedBreak && tick.time > lateFrom
      damageAfterBreak = ticks.filter(late).reduce((sum, tick) => sum + tick.amount, 0)

      const length = Math.min(125, Math.floor(held / 1000) + 2)
      perSecond = new Array<number>(length).fill(0)
      for (const tick of ticks) {
        if (late(tick) || tick.time > breakTime + 200) continue
        const index = Math.min(length - 1, Math.max(0, Math.floor((breakTime - tick.time) / 1000)))
        perSecond[index] += tick.amount
      }
      while (perSecond.length > 0 && perSecond[perSecond.length - 1] === 0) perSecond.pop()
      carriersOfRound[roundIndex].add(player)
    }

    carries.push({
      ...attempt.moment(pickup),
      ...standing,
      player,
      round: round ? roundIndex + 1 : rounds.length + 1,
      status,
      reason,
      pickupT: tOf(pickup),
      endT: tOf(end),
      breakT: tOf(breakTime),
      durationMs: end - pickup,
      heldBeforeBreakMs: held,
      afterBreakMs: afterBreak,
      shellDamage,
      perSecondDamage: perSecond,
      damageAfterBreak,
      endedWithPull: carry.endedWithPull,
      wasDead: false,
    })
  }

  // Missed pickups (3.8).
  const present = presentByFriendlyList(attempt, regulars)
  rounds.forEach((round, index) => {
    for (const player of present) {
      if (carriersOfRound[index].has(player)) continue
      const dead = attempt.isDeadAt(player, round.first - 3000)
      const t = tOf(round.first)
      carries.push({
        pull: attempt.n,
        t,
        deathsBefore: attempt.deathsBefore(round.first - 5000),
        ...REGULAR_NO_STANDING,
        deadRegulars: [],
        player,
        round: index + 1,
        status: dead ? 'missedDead' : 'missedAlive',
        reason: null,
        pickupT: t,
        endT: t,
        breakT: t,
        durationMs: 0,
        heldBeforeBreakMs: 0,
        afterBreakMs: 0,
        shellDamage: 0,
        perSecondDamage: [],
        damageAfterBreak: 0,
        endedWithPull: false,
        wasDead: dead,
      })
    }
  })

  carries.sort((a, b) => a.round - b.round || a.t - b.t || encounter.roster.compareByName(a.player, b.player))
  return { fails: fails.map(({ time: _time, ...fail }) => fail), carries }
}

// ---------------------------------------------------------------- the mechanic

export function analyzeEggCarriers(encounter: Encounter): EggCarriersResult {
  const roundsByPull = new Map<number, CoilRound[]>()
  const roundsOf = (attempt: Attempt) => {
    let rounds = roundsByPull.get(attempt.n)
    if (!rounds) roundsByPull.set(attempt.n, (rounds = coilRounds(attempt)))
    return rounds
  }
  const regulars = regularCarriers(encounter, roundsOf)
  const breakCauses: Record<BreakCause, number> = {
    spectralCoils: 0,
    causticWaves: 0,
    collision: 0,
    bump: 0,
    playerDeath: 0,
    other: 0,
  }
  const fails: EggFail[] = []
  const carries: CarryRecord[] = []
  for (const attempt of encounter.attempts) {
    const byTarget = eventsByTarget(encounter, attempt)
    const breaks = findEggBreaks(encounter, attempt, byTarget)
    for (const cause of breaks.causes) breakCauses[cause]++
    const judged = judgePull(encounter, attempt, roundsOf(attempt), regulars, breaks, byTarget)
    fails.push(...judged.fails)
    carries.push(...judged.carries)
  }
  return { fails, carries, regulars, breakCauses }
}

export const eggCarriers: MechanicModule<EggCarriersResult> = {
  id: MECHANIC.eggCarriers,
  requests: [{ stream: 'ability', ids: EGG_ABILITY_IDS }],
  avoidable: {
    ids: [SPELL.causticWaves, SPELL.noxiousSplash, SPELL.rancidYolk],
    nameContains: ['caustic waves', 'noxious splash', 'rancid yolk'],
  },
  analyze: (encounter) => analyzeEggCarriers(encounter),
}
