/**
 * A side: one player's cast logs plus what is derived from them (spec compare.md 7.1, 7.2):
 * aura tracks, aura meta, Bloodlust intervals and moments with their aura state.
 */
import type { CastLog } from '../../contracts/api'
import type { Role } from '../../contracts/report'
import { BLOODLUST_IDS, EXTERNAL_IDS } from './specs'
import { union, type Interval } from './stats'

export type AuraKind = CastLog['auras'][number]['kind']

/** `${kind}:${auraId}` */
export type Identity = string

export const identityOf = (kind: AuraKind, auraId: number): Identity => `${kind}:${auraId}`

export function parseIdentity(identity: Identity): { kind: AuraKind; auraId: number } {
  const [kind, id] = identity.split(':')
  return { kind: kind as AuraKind, auraId: Number(id) }
}

export interface Point {
  t: number
  v: number
}

export interface Track {
  identity: Identity
  kind: AuraKind
  auraId: number
  /** own buffs: caster id ('whole pull' for buffs only known from the pull start); else the target string */
  sub: string
  /** own buffs: caster actor id; -1 when unknown */
  caster: number
  points: Point[]
}

/** Placeholder name of an ability the log does not name (rulings compare 6: one name per id). */
export function abilityName(log: CastLog, id: number): string {
  return log.abilities[id]?.name ?? `Spell ${id}`
}

/** Aura tracks of one cast log (spec 7.1). */
export function buildTracks(log: CastLog): Track[] {
  const atPull = new Map<number, number>()
  for (const buff of log.buffsAtPull) if (!atPull.has(buff.auraId)) atPull.set(buff.auraId, buff.stacks)
  const tracks = new Map<string, Track>()
  const ownIds = new Set<number>()
  for (const event of log.auras) {
    const sub = event.kind === 'own' ? String(event.source) : event.target
    const identity = identityOf(event.kind, event.auraId)
    const key = `${identity}|${sub}`
    if (event.kind === 'own') ownIds.add(event.auraId)
    let track = tracks.get(key)
    if (!track) {
      track = { identity, kind: event.kind, auraId: event.auraId, sub, caster: event.kind === 'own' ? event.source : -1, points: [] }
      tracks.set(key, track)
      if (event.change !== 'apply') {
        let before: number
        if (event.change === 'stackUp') before = Math.max(1, event.stacks - 1)
        else if (event.change === 'stackDown') before = event.stacks + 1
        else before = atPull.get(event.auraId) ?? 1
        track.points.push({ t: 0, v: before })
      }
    }
    const current = track.points.length ? track.points[track.points.length - 1].v : 0
    let next: number
    switch (event.change) {
      case 'apply':
        next = 1
        break
      case 'remove':
        next = 0
        break
      case 'refresh':
        next = Math.max(current, 1)
        break
      default:
        next = event.stacks
    }
    if (next !== current) track.points.push({ t: event.t, v: next })
  }
  const out = [...tracks.values()]
  for (const [auraId, stacks] of atPull) {
    if (ownIds.has(auraId)) continue
    out.push({ identity: identityOf('own', auraId), kind: 'own', auraId, sub: 'whole pull', caster: -1, points: [{ t: 0, v: stacks }] })
  }
  return out.filter((track) => track.points.length > 0)
}

/** The value of the last point whose time is < t − lead (0 if none). */
export function stacksBefore(track: Track, t: number, lead: number): number {
  const limit = t - lead
  let value = 0
  for (const point of track.points) {
    if (point.t < limit) value = point.v
    else break
  }
  return value
}

/** Min and max of the points with a ≤ time ≤ b; null without points there. */
export function rangeBetween(track: Track, a: number, b: number): { min: number; max: number } | null {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const point of track.points) {
    if (point.t < a) continue
    if (point.t > b) break
    min = Math.min(min, point.v)
    max = Math.max(max, point.v)
  }
  return min === Number.POSITIVE_INFINITY ? null : { min, max }
}

export interface StackSegment extends Interval {
  value: number
}

/** Stack segments over several tracks up to `end` (spec 7.1); `count` = number of tracks up. */
export function stackSegments(tracks: readonly Track[], end: number, count = false): StackSegment[] {
  const merged: { t: number; track: number; v: number }[] = []
  tracks.forEach((track, index) => {
    for (const point of track.points) merged.push({ t: point.t, track: index, v: point.v })
  })
  merged.sort((a, b) => a.t - b.t)
  const current = new Array<number>(tracks.length).fill(0)
  const out: StackSegment[] = []
  for (let i = 0; i < merged.length; i++) {
    const point = merged[i]
    current[point.track] = point.v
    const nextT = i + 1 < merged.length ? merged[i + 1].t : end
    const start = point.t
    const stop = Math.min(nextT, end)
    const value = count ? current.filter((v) => v > 0).length : Math.max(0, ...current)
    if (value > 0 && stop > start) out.push({ start, end: stop, value })
  }
  return out
}

export function upIntervals(tracks: readonly Track[], end: number): Interval[] {
  return union(stackSegments(tracks, end))
}

// ---------------------------------------------------------------- moments

export interface Moment {
  /** index of the pull in its side */
  pull: number
  t: number
  /** press time: the cast's start if any, else t */
  press: number
  ability: string
  abilityId: number
  /** cast target or attacker; null without one */
  target: string | null
  /** identity → stacks before the moment (only identities above 0) */
  before: Record<Identity, number>
  dropped: Identity[]
  gained: Identity[]
  /** attributed output (casts) or damage taken (hits) */
  amount: number
  hits: number
  /** hits view only */
  unmitigated: number
  kind: 'cast' | 'hit'
}

export interface PullData {
  index: number
  log: CastLog
  /** tracks used by the casts analysis */
  tracks: Track[]
  /** every track (tank hits analysis) */
  allTracks: Track[]
  alive: number
  bloodlust: Interval[]
  casts: Moment[]
  hits: Moment[]
}

export interface AuraMeta {
  identity: Identity
  kind: AuraKind
  auraId: number
  name: string
  icon: string
  debuff: boolean
  maxStacks: number
}

export interface Side {
  /** the role whose output is compared (spec 7.11) */
  outputRole: Role
  pulls: PullData[]
  meta: Map<Identity, AuraMeta>
  /** ability name → icon */
  icons: Map<string, string>
  /** ability name → its lowest spell id, for Wowhead links */
  spellIds: Map<string, number>
}

const LEAD_CAST = 15
const LEAD_HIT = 0
const AFTER = 100

function auraState(tracks: readonly Track[], t: number, lead: number, filter: (track: Track) => boolean) {
  const before: Record<Identity, number> = {}
  const dropped = new Set<Identity>()
  const gained = new Set<Identity>()
  for (const track of tracks) {
    if (!filter(track)) continue
    const value = stacksBefore(track, t, lead)
    if (value > 0 && (before[track.identity] ?? 0) < value) before[track.identity] = value
    const range = rangeBetween(track, t - lead, t + AFTER)
    if (range && range.min < value) dropped.add(track.identity)
    if (range && range.max > value) gained.add(track.identity)
  }
  return { before, dropped: [...dropped], gained: [...gained] }
}

function castTracks(log: CastLog, tracks: Track[]): Track[] {
  if (log.role !== 'tank') return tracks
  return tracks.filter((track) => track.kind !== 'own' || track.caster === log.playerId || EXTERNAL_IDS.has(track.auraId))
}

/** Builds a side from cast logs (in pull order of the comparison). */
export function buildSide(logs: readonly CastLog[], outputRole: Role): Side {
  const meta = new Map<Identity, AuraMeta>()
  const icons = new Map<string, string>()
  const spellIds = new Map<string, number>()
  const pulls: PullData[] = logs.map((log, index) => {
    const allTracks = buildTracks(log)
    const tracks = castTracks(log, allTracks)
    const alive = log.aliveUntil
    for (const track of allTracks) {
      const ability = log.abilities[track.auraId]
      const maxSeen = Math.max(1, ...track.points.map((point) => point.v))
      const known = meta.get(track.identity)
      if (known) known.maxStacks = Math.max(known.maxStacks, maxSeen)
      else
        meta.set(track.identity, {
          identity: track.identity,
          kind: track.kind,
          auraId: track.auraId,
          name: ability?.name ?? `Aura ${track.auraId}`,
          icon: ability?.icon ?? '',
          debuff: track.kind === 'enemy',
          maxStacks: maxSeen,
        })
    }
    for (const id of Object.keys(log.abilities)) {
      const ability = log.abilities[Number(id)]
      if (!icons.has(ability.name)) icons.set(ability.name, ability.icon)
      const known = spellIds.get(ability.name)
      if (Number(id) > 0 && (known === undefined || Number(id) < known)) spellIds.set(ability.name, Number(id))
    }
    const bloodlust = upIntervals(
      tracks.filter((track) => track.kind === 'own' && BLOODLUST_IDS.has(track.auraId)),
      log.durationMs,
    )

    const casts: Moment[] = []
    for (const cast of log.casts) {
      if (cast.t > alive) continue
      const target = cast.target
      const state = auraState(tracks, cast.t, LEAD_CAST, (track) => {
        if (track.kind === 'own') return true
        if (track.kind === 'enemy') return target === null || track.sub === target
        return target !== null && track.sub === target
      })
      casts.push({
        pull: index,
        t: cast.t,
        press: cast.start ?? cast.t,
        ability: abilityName(log, cast.abilityId),
        abilityId: cast.abilityId,
        target,
        ...state,
        amount: 0,
        hits: 0,
        unmitigated: 0,
        kind: 'cast',
      })
    }
    // output attribution: to the last cast of the same name within 6 s
    const output = outputRole === 'healer' ? log.healing : log.damage
    const lastByName = new Map<string, Moment[]>()
    for (const moment of casts) {
      const list = lastByName.get(moment.ability) ?? []
      list.push(moment)
      lastByName.set(moment.ability, list)
    }
    for (const event of output) {
      if (event.tick || event.pet) continue
      const list = lastByName.get(abilityName(log, event.abilityId))
      if (!list) continue
      let found: Moment | undefined
      for (const moment of list) {
        if (moment.t <= event.t) found = moment
        else break
      }
      if (found && event.t - found.t <= 6000) {
        found.amount += event.amount
        found.hits++
      }
    }

    const hits: Moment[] = []
    for (const hit of log.hitsTaken) {
      if (hit.tick || hit.unmitigated <= 0 || hit.t > alive) continue
      const state = auraState(allTracks, hit.t, LEAD_HIT, () => true)
      hits.push({
        pull: index,
        t: hit.t,
        press: hit.t,
        ability: abilityName(log, hit.abilityId),
        abilityId: hit.abilityId,
        target: hit.attacker,
        ...state,
        amount: hit.amount,
        hits: 1,
        unmitigated: hit.unmitigated,
        kind: 'hit',
      })
    }
    return { index, log, tracks, allTracks, alive, bloodlust, casts, hits }
  })
  return { outputRole, pulls, meta, icons, spellIds }
}

/** Tracks of a moment's pull that count for an identity at that moment (target rules of 7.2). */
export function tracksAt(pull: PullData, identity: Identity, moment: Pick<Moment, 'target' | 'kind'>): Track[] {
  const source = moment.kind === 'hit' ? pull.allTracks : pull.tracks
  return source.filter((track) => {
    if (track.identity !== identity) return false
    if (moment.kind === 'hit' || track.kind === 'own') return true
    if (track.kind === 'enemy') return moment.target === null || track.sub === moment.target
    return moment.target !== null && track.sub === moment.target
  })
}
