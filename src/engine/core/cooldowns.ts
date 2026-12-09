/**
 * Cooldown kits (once per log) and the cooldown tracker (once per pull per user).
 * Spec encounter.md 3.
 */
import type { CooldownTracker, KickerRef, ReadyState, Roster, School } from '../../contracts/encounter'
import type { WclEvent } from '../../contracts/wcl'
import {
  DEMONIC_HEALTHSTONE_COOLDOWN_MS,
  POTION_COOLDOWN_MS,
  baselineKit,
  defaultInterrupt,
  defensiveNamed,
  defensiveOfId,
  helpsAgainst,
  interruptOfId,
  isDemonicHealthstone,
  isHealthPotion,
  isHealthstone,
  type InterruptEntry,
} from '../catalog'

export interface Kits {
  /** catalog names of the kit defensives each player has */
  defensives: Map<number, Set<string>>
  interrupt: Map<number, InterruptEntry>
}

/**
 * Spec 3.1. `timelines` = every pull's timeline, in pull order. `allTanks` = the log's tank list.
 */
export function buildKits(roster: Roster, timelines: readonly (readonly WclEvent[])[], allTanks: readonly number[]): Kits {
  const defensives = new Map<number, Set<string>>()
  const interrupt = new Map<number, InterruptEntry>()
  const tanks = new Set(allTanks)
  for (const id of roster.playerIds) {
    const cls = roster.classOf(id)
    defensives.set(id, new Set(baselineKit(cls)))
    const def = defaultInterrupt(cls, tanks.has(id))
    if (def) interrupt.set(id, def)
  }
  for (const events of timelines) {
    for (const e of events) {
      if (e.type === 'applybuff' || e.type === 'cast') {
        const d = defensiveOfId(e.abilityGameID)
        if (d && d.kind === 'kit') {
          let player: number | null = null
          if (roster.isPlayer(e.sourceID)) player = e.sourceID!
          else if (e.sourceID == null && roster.isPlayer(e.targetID)) player = e.targetID!
          if (player != null) defensives.get(player)?.add(d.name)
        }
      }
      if ((e.type === 'interrupt' || e.type === 'cast') && roster.isPlayer(e.sourceID)) {
        const i = interruptOfId(e.abilityGameID)
        if (i) interrupt.set(e.sourceID!, i)
      }
    }
  }
  return { defensives, interrupt }
}

interface PlayerState {
  potions: number
  lastPotion: number | null
  healthstones: number
  lastHealthstone: number | null
  lastHealthstoneDemonic: boolean
  /** kit defensive name → last use */
  lastUse: Map<string, number>
  lastInterrupt: number | null
  active: Set<string>
  defensives: number
}

export interface TrackerContext {
  roster: Roster
  kits: Kits
  abilityName(id: number | null | undefined): string | undefined
  isDeadAt(player: number, time: number): boolean
}

/** Spec 3.2. */
export function createTracker(ctx: TrackerContext): CooldownTracker {
  const { roster, kits } = ctx
  const states = new Map<number, PlayerState>()
  const state = (player: number): PlayerState => {
    let s = states.get(player)
    if (!s) {
      s = {
        potions: 0,
        lastPotion: null,
        healthstones: 0,
        lastHealthstone: null,
        lastHealthstoneDemonic: false,
        lastUse: new Map(),
        lastInterrupt: null,
        active: new Set(),
        defensives: 0,
      }
      states.set(player, s)
    }
    return s
  }
  /** catalog name of an aura id, else the log's name */
  const auraName = (id: number | undefined) => defensiveOfId(id)?.name ?? ctx.abilityName(id)

  return {
    feed(e: WclEvent) {
      const now = e.timestamp
      const sourceIsPlayer = roster.isPlayer(e.sourceID)
      if (e.type === 'cast') {
        // 1. consumables
        const user = sourceIsPlayer ? e.sourceID! : roster.isPlayer(e.targetID) ? e.targetID! : null
        if (user != null) {
          const name = ctx.abilityName(e.abilityGameID)
          if (isHealthPotion(e.abilityGameID, name)) {
            const s = state(user)
            s.potions++
            s.lastPotion = now
          } else if (isHealthstone(e.abilityGameID, name)) {
            const s = state(user)
            s.healthstones++
            s.lastHealthstone = now
            s.lastHealthstoneDemonic = isDemonicHealthstone(e.abilityGameID, name)
          }
        }
        // 2. kit defensive cast
        if (sourceIsPlayer) {
          const d = defensiveOfId(e.abilityGameID)
          if (d && d.kind === 'kit') state(e.sourceID!).lastUse.set(d.name, now)
        }
      }
      // 3. interrupts
      if (sourceIsPlayer && (e.type === 'interrupt' || (e.type === 'cast' && interruptOfId(e.abilityGameID)))) {
        state(e.sourceID!).lastInterrupt = now
      }
      // 4.
      if (!roster.isPlayer(e.targetID)) return
      const target = state(e.targetID!)
      // 5.
      if (e.type === 'removebuff') {
        const name = auraName(e.abilityGameID)
        if (name !== undefined) target.active.delete(name)
        return
      }
      // 6.
      if (e.type === 'applybuff' || e.type === 'refreshbuff' || e.type === 'applybuffstack') {
        const d = defensiveOfId(e.abilityGameID)
        if (!d) return
        if (!target.active.has(d.name)) {
          target.defensives++
          if (d.kind === 'kit') target.lastUse.set(d.name, now)
        }
        target.active.add(d.name)
      }
    },

    activeDefensives(player: number, school: School, options?: { vsTankHit?: boolean }) {
      const s = states.get(player)
      if (!s) return []
      const out: string[] = []
      for (const name of s.active) {
        const d = defensiveNamed(name)
        if (!d || !helpsAgainst(d.protects, school)) continue
        if (options?.vsTankHit && d.notVsTankHit) continue
        out.push(name)
      }
      return out.sort(plainOrder)
    },

    ready(player: number, time: number, school: School): ReadyState {
      const s = states.get(player)
      const activeLower = new Set([...(s?.active ?? [])].map((n) => n.toLowerCase()))
      const defensives: string[] = []
      for (const name of kits.defensives.get(player) ?? []) {
        const d = defensiveNamed(name)
        if (!d || activeLower.has(name.toLowerCase()) || !helpsAgainst(d.protects, school)) continue
        const last = s?.lastUse.get(name)
        if (last === undefined || time - last >= (d.cooldownSec ?? 0) * 1000) defensives.push(name)
      }
      defensives.sort(plainOrder)
      const potion = !s || s.lastPotion === null || time - s.lastPotion >= POTION_COOLDOWN_MS
      const healthstone =
        !s ||
        s.lastHealthstone === null ||
        (s.lastHealthstoneDemonic && time - s.lastHealthstone >= DEMONIC_HEALTHSTONE_COOLDOWN_MS)
      return { defensives, potion, healthstone }
    },

    kickers(players: Iterable<number>, time: number) {
      const ready: KickerRef[] = []
      const onCooldown: KickerRef[] = []
      for (const player of roster.sortedByName(players)) {
        const kick = kits.interrupt.get(player)
        if (!kick || ctx.isDeadAt(player, time)) continue
        const last = states.get(player)?.lastInterrupt ?? null
        const ref = { player, spell: kick.name }
        if (last === null || time - last >= kick.cooldownSec * 1000) ready.push(ref)
        else onCooldown.push(ref)
      }
      return { ready, onCooldown }
    },

    counts(player: number) {
      const s = states.get(player)
      return { potions: s?.potions ?? 0, healthstones: s?.healthstones ?? 0, defensives: s?.defensives ?? 0 }
    },
  }
}

/** Plain code-unit order (spec 6.4). */
export function plainOrder(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
