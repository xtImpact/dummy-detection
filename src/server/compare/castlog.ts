/**
 * The log meta (R3), finding a pull and a player in it (spec compare.md 2.5), the cast-log
 * streams (R4) and their reduction to a `CastLog` (2.6). The reduction is pure.
 */
import type { AuraChange, CastLog } from '../../contracts/api'
import type { Role } from '../../contracts/report'
import type { WclEvent } from '../../contracts/wcl'
import { EXTERNAL_IDS } from '../../compare/logic/specs'
import type { EventsField } from './queries'

export interface MetaFight {
  id: number
  startTime: number
  endTime: number
  kill?: boolean | null
  friendlyPlayers?: number[] | null
  phaseTransitions?: { id: number; startTime: number }[] | null
}

export interface LogMeta {
  startTime: number
  fights: MetaFight[]
  masterData: {
    actors: { id: number; name: string; server?: string | null; type: string; petOwner?: number | null }[]
    abilities: { gameID: number; name: string; icon?: string | null }[]
  }
}

export function fightOf(meta: LogMeta, fightId: number): MetaFight | undefined {
  return meta.fights.find((fight) => fight.id === fightId)
}

/** Players of that name in the fight; the one on the requested server, else the first. */
export function playerIn(meta: LogMeta, fight: MetaFight, name: string, server?: string): number | undefined {
  const present = new Set(fight.friendlyPlayers ?? [])
  const found = meta.masterData.actors.filter((actor) => actor.type === 'Player' && actor.name === name && present.has(actor.id))
  if (!found.length) return undefined
  return (server ? found.find((actor) => actor.server === server) : undefined)?.id ?? found[0].id
}

/** Found, and the meta was fetched more than 5 minutes after the pull ended. */
export function isFinal(meta: LogMeta, fetchedAt: number, fight: MetaFight | undefined): boolean {
  return !!fight && fetchedAt - (meta.startTime + fight.endTime) > 300_000
}

export type Stream = 'casts' | 'damage' | 'buffs' | 'debuffs' | 'deaths' | 'info' | 'healing' | 'given' | 'hits'

/** R4 stream fields of one player in one pull. */
export function castLogFields(fight: MetaFight, player: number, role: Role): EventsField[] {
  const streams: [Stream, string][] = [
    ['casts', `dataType: Casts, sourceID: ${player}`],
    ['damage', `dataType: DamageDone, sourceID: ${player}`],
    ['buffs', `dataType: Buffs, sourceID: ${player}`],
    ['debuffs', `dataType: Debuffs, hostilityType: Enemies, targetID: ${player}`],
    ['deaths', `dataType: Deaths, sourceID: ${player}`],
    ['info', `dataType: CombatantInfo, sourceID: ${player}`],
  ]
  if (role === 'healer') {
    streams.push(['healing', `dataType: Healing, sourceID: ${player}`])
    streams.push(['given', `dataType: Buffs, targetID: ${player}`])
  }
  if (role === 'tank') streams.push(['hits', `dataType: DamageTaken, sourceID: ${player}`])
  return streams.map(([alias, args]) => ({ alias, fights: [fight.id], startTime: fight.startTime, endTime: fight.endTime, args }))
}

const AURA_CHANGES: Record<string, AuraChange> = {
  applybuff: 'apply',
  applydebuff: 'apply',
  applybuffstack: 'stackUp',
  applydebuffstack: 'stackUp',
  removebuffstack: 'stackDown',
  removedebuffstack: 'stackDown',
  removebuff: 'remove',
  removedebuff: 'remove',
  refreshbuff: 'refresh',
  refreshdebuff: 'refresh',
}

export function auraChangeOf(type: string): AuraChange | undefined {
  return AURA_CHANGES[type]
}

function targetString(event: WclEvent): string | null {
  return event.targetID !== undefined && event.targetID > 0 ? `${event.targetID}.${event.targetInstance ?? 0}` : null
}

export interface ReduceInput {
  code: string
  meta: LogMeta
  fight: MetaFight
  player: number
  playerName: string
  role: Role
  streams: Partial<Record<Stream, WclEvent[]>>
}

/** Spec 2.6 "Reduction". `personalDefensiveIds` is filled by the route, not here. */
export function reduceCastLog(input: ReduceInput): CastLog {
  const { fight, player, role } = input
  const at = (event: WclEvent) => event.timestamp - fight.startTime
  const stream = (name: Stream) => input.streams[name] ?? []
  const pets = new Set(input.meta.masterData.actors.filter((actor) => actor.petOwner === player).map((actor) => actor.id))
  const keepOwn = (source: number | undefined, auraId: number | undefined) =>
    role === 'tank' || source === player || (source !== undefined && pets.has(source)) || (auraId !== undefined && EXTERNAL_IDS.has(auraId))
  const durationMs = fight.endTime - fight.startTime

  const casts: CastLog['casts'] = []
  const started = new Map<number, number>()
  for (const event of stream('casts')) {
    const id = event.abilityGameID ?? 0
    const t = at(event)
    if (event.type === 'begincast' || event.type === 'empowerstart') started.set(id, t)
    else if (event.type === 'cast' || event.type === 'empowerend') {
      const begun = started.get(id)
      started.delete(id)
      casts.push({ t, start: begun !== undefined && t - begun <= 10_000 ? begun : null, abilityId: id, target: targetString(event) })
    }
  }

  type Aura = CastLog['auras'][number]
  const auraOf = (event: WclEvent, kind: Aura['kind'], target: string): Aura | undefined => {
    const change = auraChangeOf(event.type)
    if (!change) return undefined
    return { t: at(event), change, auraId: event.abilityGameID ?? 0, stacks: event.stack ?? 0, source: event.sourceID ?? 0, target, kind }
  }
  const own: Aura[] = []
  for (const event of stream('buffs')) {
    if (event.targetID !== player || !keepOwn(event.sourceID, event.abilityGameID)) continue
    const aura = auraOf(event, 'own', '')
    if (aura) own.push(aura)
  }
  const enemy: Aura[] = []
  for (const event of stream('debuffs')) {
    const aura = auraOf(event, 'enemy', targetString(event) ?? '')
    if (aura) enemy.push(aura)
  }
  const ally: Aura[] = []
  if (role === 'healer') {
    for (const event of stream('given')) {
      if (event.targetID === player) continue
      const aura = auraOf(event, 'ally', targetString(event) ?? '')
      if (aura) ally.push(aura)
    }
  }
  // Array.prototype.sort is stable: same-ms events keep their order within each list
  const auras = [...own, ...enemy, ...ally].sort((a, b) => a.t - b.t)

  const damage: CastLog['damage'] = stream('damage')
    .filter((event) => event.type === 'damage')
    .map((event) => ({
      t: at(event),
      abilityId: event.abilityGameID ?? 0,
      amount: (event.amount ?? 0) + (event.absorbed ?? 0),
      tick: event.tick === true,
      pet: event.sourceID !== player,
    }))

  const healing: CastLog['healing'] = stream('healing')
    .filter((event) => event.type === 'heal' || event.type === 'absorbed')
    .map((event) => ({
      t: at(event),
      abilityId: event.abilityGameID ?? 0,
      amount: (event.amount ?? 0) + (event.absorbed ?? 0),
      tick: event.tick === true,
      pet: event.sourceID !== player,
      overheal: typeof event.overheal === 'number' ? event.overheal : 0,
      target: targetString(event) ?? '',
    }))

  const hitsTaken: CastLog['hitsTaken'] = stream('hits')
    .filter((event) => event.type === 'damage')
    .map((event) => {
      const amount = (event.amount ?? 0) + (event.absorbed ?? 0)
      return {
        t: at(event),
        abilityId: event.abilityGameID ?? 0,
        amount,
        tick: event.tick === true,
        unmitigated: typeof event.unmitigatedAmount === 'number' ? event.unmitigatedAmount : amount,
        attacker: `${event.sourceID ?? 0}.${event.sourceInstance ?? 0}`,
      }
    })

  const info = stream('info').find((event) => event.sourceID === player)
  const buffsAtPull: CastLog['buffsAtPull'] = []
  if (info && Array.isArray(info.auras)) {
    for (const entry of info.auras as { source?: number; ability?: number; stacks?: number }[]) {
      if (!entry || typeof entry.ability !== 'number' || !keepOwn(entry.source, entry.ability)) continue
      buffsAtPull.push({ auraId: entry.ability, stacks: typeof entry.stacks === 'number' ? entry.stacks : 1 })
    }
  }
  const specId = info && typeof info.specID === 'number' ? info.specID : 0

  const death = stream('deaths').find((event) => event.type === 'death' && event.targetID === player)
  const aliveUntil = death ? at(death) : durationMs

  const used = new Set<number>()
  for (const cast of casts) used.add(cast.abilityId)
  for (const aura of auras) used.add(aura.auraId)
  for (const buff of buffsAtPull) used.add(buff.auraId)
  for (const list of [damage, healing, hitsTaken]) for (const event of list) used.add(event.abilityId)
  const abilities: CastLog['abilities'] = {}
  for (const ability of input.meta.masterData.abilities) {
    if (used.has(ability.gameID) && !abilities[ability.gameID]) abilities[ability.gameID] = { name: ability.name, icon: ability.icon ?? '' }
  }

  return {
    code: input.code,
    fightId: fight.id,
    fightStart: fight.startTime,
    playerId: player,
    playerName: input.playerName,
    role,
    durationMs,
    kill: fight.kill === true,
    phases: (fight.phaseTransitions ?? []).map((phase) => ({ id: phase.id, t: phase.startTime - fight.startTime })),
    specId,
    aliveUntil,
    casts,
    auras,
    damage,
    healing,
    hitsTaken,
    buffsAtPull,
    abilities,
    personalDefensiveIds: [],
  }
}
