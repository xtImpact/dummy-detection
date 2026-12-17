/**
 * Tank duty (spec ulatek-p1.md section 6): Stone Venom bursts taken low without a defensive,
 * Gore Rattle killing a non-tank, the boss or Gore Rattle hitting the raid untanked, and the
 * Stone Venom windows offered to core/healing.
 */
import type { MechanicModule, TankHitWindow } from '../../../contracts/boss'
import type { Attempt, Encounter } from '../../../contracts/encounter'
import type { Moment } from '../../../contracts/report'
import type { WclEvent } from '../../../contracts/wcl'
import { MECHANIC, NPC_NAME, SPELL } from '../definition'
import { fromGoreRattle, fromUlatek, isMeleeFrom } from './p1Common'

// ---------------------------------------------------------------- result types

export type TankFailKind = 'stoneVenom' | 'goreRattleKill' | 'uncheckedRage' | 'rattlerSlam'

interface TankFailBase extends Moment {
  kind: TankFailKind
  /** the tank held responsible; null when no sign said who it was */
  tank: number | null
  otherTank: number | null
  /**
   * The responsible tank was already dead. The engine skips such cases, so this is false;
   * the screens still drop records with it set (rulings screens 5).
   */
  tankDead: boolean
  lethal: boolean
}

/** A Stone Venom burst in which the tank went below 30 % with no defensive up (6.1). */
export interface StoneVenomFail extends TankFailBase {
  kind: 'stoneVenom'
  tank: number
  lowestHealthPct: number
  stacks: number
  /** ms since pull start of the tank's death in the burst; null when they lived */
  deathT: number | null
  killingAbilityId: number | null
  /** at the first unprotected low hit, against its school */
  readyDefensives: string[]
  potionReady: boolean
  healthstoneReady: boolean
  anyReady: boolean
}

/** A non-tank killed by Gore Rattle melee: the rattle tank lost it (6.2). */
export interface GoreRattleKill extends TankFailBase {
  kind: 'goreRattleKill'
  victim: number
  lethal: true
  /** melee */
  deathAbilityId: number
}

/** Unchecked Rage (boss untanked) or Rattler Slam (Gore Rattle untanked) (6.3). */
export interface UntankedCast extends TankFailBase {
  kind: 'uncheckedRage' | 'rattlerSlam'
  otherTankDead: boolean
  /** |nearest sign − cast| in ms; null without any sign */
  signGapMs: number | null
  playersHit: number[]
  /** amount + absorbed over the players hit */
  damage: number
  /** players this cast killed within 1 s, by name */
  killed: number[]
}

export type TankFail = StoneVenomFail | GoreRattleKill | UntankedCast

// ---------------------------------------------------------------- helpers

const isStackEvent = (event: WclEvent) =>
  (event.abilityGameID === SPELL.stoneVenom && (event.type === 'applydebuff' || event.type === 'applydebuffstack')) ||
  (event.abilityGameID === SPELL.mothersWrathDamage && event.type === 'damage')

// ---------------------------------------------------------------- 6.1 Stone Venom

interface Burst {
  start: number
  lastStack: number
  fail: StoneVenomFail | null
}

function stoneVenomFails(encounter: Encounter, attempt: Attempt): StoneVenomFail[] {
  const tracker = attempt.cooldowns()
  const state = new Map<number, { stacks: number; burst: Burst | null }>()
  for (const tank of attempt.tanks) state.set(tank, { stacks: 0, burst: null })
  const fails: StoneVenomFail[] = []

  const close = (tank: number, burst: Burst) => {
    if (burst.fail) {
      const death = attempt.firstDeathBetween(tank, burst.start, burst.lastStack + 5000)
      if (death) {
        burst.fail.lethal = true
        burst.fail.deathT = death.time - attempt.start
        burst.fail.killingAbilityId = death.killingAbilityId
      }
      fails.push(burst.fail)
    }
    state.get(tank)!.burst = null
  }

  for (const event of attempt.events) {
    tracker.feed(event)
    const tank = event.targetID
    if (tank === undefined) continue
    const own = state.get(tank)
    if (!own) continue
    const time = event.timestamp
    const stackEvent = isStackEvent(event)

    if (stackEvent) {
      if (own.burst && time - own.burst.lastStack > 3000) close(tank, own.burst)
      if (event.abilityGameID === SPELL.stoneVenom) {
        if (typeof event.stack === 'number') own.stacks = event.stack
        else if (own.burst) own.stacks = event.type === 'applydebuffstack' ? own.stacks + 1 : own.stacks || 1
        else own.stacks = 1
      }
      if (own.burst) own.burst.lastStack = time
      else own.burst = { start: time, lastStack: time, fail: null }
    } else if (event.abilityGameID === SPELL.stoneVenom && event.type === 'removedebuff') {
      own.stacks = 0
    }

    const burst = own.burst
    if (!burst) continue
    const current = Math.max(1, own.stacks)
    if (burst.fail && stackEvent) burst.fail.stacks = Math.max(burst.fail.stacks, current)

    if (event.type !== 'damage') continue
    if (time - burst.lastStack > 5000) {
      close(tank, burst)
      continue
    }
    const health = attempt.healthPct(event)
    if (health === null || health >= 30) continue
    const school = encounter.schoolOf(event.abilityGameID)
    if (tracker.activeDefensives(tank, school, { vsTankHit: true }).length > 0) continue
    if (!burst.fail) {
      const ready = tracker.ready(tank, time, school)
      burst.fail = {
        ...attempt.moment(time),
        kind: 'stoneVenom',
        tank,
        otherTank: attempt.otherTank(tank),
        tankDead: false,
        lethal: false,
        lowestHealthPct: health,
        stacks: current,
        deathT: null,
        killingAbilityId: null,
        readyDefensives: ready.defensives, // already in plain order
        potionReady: ready.potion,
        healthstoneReady: ready.healthstone,
        anyReady: ready.defensives.length > 0 || ready.potion || ready.healthstone,
      }
    } else {
      burst.fail.lowestHealthPct = Math.min(burst.fail.lowestHealthPct, health)
      burst.fail.stacks = Math.max(burst.fail.stacks, current)
    }
  }
  for (const [tank, own] of state) if (own.burst) close(tank, own.burst)
  return fails.sort((a, b) => a.t - b.t)
}

// ---------------------------------------------------------------- 6.2 Gore Rattle kills

function goreRattleKills(encounter: Encounter, attempt: Attempt): GoreRattleKill[] {
  const { roster } = encounter
  const tanks = attempt.tanks
  const lastSign = new Map<number, number>()
  const kills: GoreRattleKill[] = []
  for (const event of attempt.events) {
    const target = event.targetID
    if (target !== undefined && attempt.isTank(target)) {
      const sign =
        isMeleeFrom(encounter, event, fromUlatek) ||
        event.abilityGameID === SPELL.stoneVenom ||
        event.abilityGameID === SPELL.stoneVenomDamage
      if (sign) lastSign.set(target, event.timestamp)
    }
    // raw death events: two identical ones give two records (rulings ulatek-p1 2)
    if (event.type !== 'death' || target === undefined || !roster.isPlayer(target) || attempt.isTank(target)) continue
    if (!roster.isNamed(event.killerID, [NPC_NAME.goreRattle]) || event.killingAbilityGameID !== SPELL.melee) continue
    const time = event.timestamp
    let bossTank: number | null = null
    for (const tank of tanks) {
      const sign = lastSign.get(tank)
      if (sign === undefined || sign < time - 8000) continue
      if (bossTank === null || sign > lastSign.get(bossTank)!) bossTank = tank
    }
    const responsible =
      bossTank !== null && tanks.length === 2 ? tanks.find((t) => t !== bossTank)! : (tanks[0] ?? null)
    if (responsible !== null && attempt.isDeadAt(responsible, time)) continue
    kills.push({
      ...attempt.moment(time),
      kind: 'goreRattleKill',
      tank: responsible,
      otherTank: bossTank ?? tanks[1] ?? null,
      tankDead: false,
      lethal: true,
      victim: target,
      deathAbilityId: SPELL.melee,
    })
  }
  return kills
}

// ---------------------------------------------------------------- 6.3 untanked casts

interface Sign {
  time: number
  bossHolder: number | null
  rattleHolder: number | null
}

function untankedCasts(encounter: Encounter, attempt: Attempt): UntankedCast[] {
  const { roster } = encounter
  const signs: Sign[] = []
  const casts: { ability: number; start: number; targets: number[]; damage: number }[] = []
  const lastCast = new Map<number, (typeof casts)[number]>()

  for (const event of attempt.events) {
    const target = event.targetID
    if (target === undefined) continue
    if (attempt.isTank(target)) {
      const holdsBoss =
        isMeleeFrom(encounter, event, fromUlatek) ||
        (event.type === 'cast' && event.abilityGameID === SPELL.mothersWrathCast)
      if (holdsBoss) signs.push({ time: event.timestamp, bossHolder: target, rattleHolder: attempt.otherTank(target) })
      else if (isMeleeFrom(encounter, event, fromGoreRattle)) {
        signs.push({ time: event.timestamp, bossHolder: attempt.otherTank(target), rattleHolder: target })
      }
    }
    const ability = event.abilityGameID
    if (event.type !== 'damage' || (ability !== SPELL.uncheckedRage && ability !== SPELL.rattlerSlam)) continue
    if (!roster.isPlayer(target)) continue
    const amount = (event.amount ?? 0) + (event.absorbed ?? 0)
    if (amount <= 0) continue
    let cast = lastCast.get(ability)
    if (!cast || event.timestamp - cast.start > 1000) {
      cast = { ability, start: event.timestamp, targets: [], damage: 0 }
      casts.push(cast)
      lastCast.set(ability, cast)
    }
    if (!cast.targets.includes(target)) cast.targets.push(target)
    cast.damage += amount
  }

  const records: UntankedCast[] = []
  for (const cast of casts) {
    const at = cast.start
    const tankDeath = attempt.deaths.find((d) => d.time >= at && attempt.isTank(d.player))
    const cutoff = tankDeath ? tankDeath.time : Infinity
    let nearest: Sign | null = null
    for (const sign of signs) {
      if (sign.time > cutoff) continue
      // signs are in time order, so on equal distance the earlier one stays
      if (!nearest || Math.abs(sign.time - at) < Math.abs(nearest.time - at)) nearest = sign
    }
    const rage = cast.ability === SPELL.uncheckedRage
    const tank = nearest ? (rage ? nearest.bossHolder : nearest.rattleHolder) : null
    const otherTank = nearest ? (rage ? nearest.rattleHolder : nearest.bossHolder) : null
    const deadHere = (player: number | null) =>
      player !== null && !cast.targets.includes(player) && attempt.isDeadAt(player, at)
    if (deadHere(tank)) continue
    const killed = new Set<number>()
    for (const death of attempt.deaths) {
      if (death.killingAbilityId === cast.ability && death.time >= at && death.time <= at + 1000) killed.add(death.player)
    }
    records.push({
      ...attempt.moment(at),
      kind: rage ? 'uncheckedRage' : 'rattlerSlam',
      tank,
      otherTank,
      tankDead: false,
      otherTankDead: deadHere(otherTank),
      signGapMs: nearest ? Math.abs(nearest.time - at) : null,
      playersHit: roster.sortedByName(cast.targets),
      damage: cast.damage,
      killed: roster.sortedByName(killed),
      lethal: killed.size > 0,
    })
  }
  return records
}

// ---------------------------------------------------------------- 6.5 tank hits for core/healing

/** Stone Venom / Mother's Wrath windows of one pull (spec 6.5, encounter.md 5.6). Log times. */
export function tankHitWindows(attempt: Attempt): TankHitWindow[] {
  const windows: TankHitWindow[] = []
  const latest = new Map<number, { window: TankHitWindow; lastStack: number }>()
  for (const event of attempt.events) {
    const tank = event.targetID
    if (tank === undefined || !attempt.isTank(tank) || !isStackEvent(event)) continue
    const venom = event.abilityGameID === SPELL.stoneVenom
    const stack = typeof event.stack === 'number' ? event.stack : undefined
    const open = latest.get(tank)
    if (!open || event.timestamp - open.lastStack > 3000) {
      const window: TankHitWindow = { tank, start: event.timestamp, end: event.timestamp + 5000, stacks: venom ? Math.max(1, stack ?? 1) : 1 }
      windows.push(window)
      latest.set(tank, { window, lastStack: event.timestamp })
      continue
    }
    if (venom) {
      // encounter.md 5.6: without a stack value only an applydebuffstack adds one
      if (stack !== undefined) open.window.stacks = Math.max(open.window.stacks, stack)
      else if (event.type === 'applydebuffstack') open.window.stacks += 1
    }
    open.lastStack = event.timestamp
    open.window.end = event.timestamp + 5000
  }
  return windows
}

// ---------------------------------------------------------------- the mechanic

const KIND_ORDER: Record<TankFailKind, number> = { stoneVenom: 0, goreRattleKill: 1, uncheckedRage: 2, rattlerSlam: 2 }

export function analyzeTankDuty(encounter: Encounter): TankFail[] {
  const all: TankFail[] = []
  for (const attempt of encounter.attempts) {
    const pull: TankFail[] = [
      ...stoneVenomFails(encounter, attempt),
      ...goreRattleKills(encounter, attempt),
      ...untankedCasts(encounter, attempt),
    ]
    all.push(...pull.sort((a, b) => a.t - b.t || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]))
  }
  return all
}

export const tankDuty: MechanicModule<TankFail[]> = {
  id: MECHANIC.tankDuty,
  requests: [
    { stream: 'ability', ids: [SPELL.stoneVenom, SPELL.mothersWrathCast, SPELL.rattlerSlam, SPELL.uncheckedRage] },
    { stream: 'ability', ids: [SPELL.stoneVenomDamage, SPELL.mothersWrathDamage], withTargetHealth: true },
    { stream: 'meleeFrom', npcNames: [NPC_NAME.ulatek, NPC_NAME.goreRattle] },
  ],
  avoidable: { ids: [SPELL.rattlerSlam], nameContains: ['rattler slam'] },
  analyze: (encounter) => analyzeTankDuty(encounter),
  tankHits: (attempt) => tankHitWindows(attempt),
}
