/** Survival checks and consumable use (spec encounter.md 6). */
import type { Encounter } from '../../contracts/encounter'
import type { ConsumableUse, SurvivalCheck, SurvivalData } from '../../contracts/report'
import { isHealthPotion, isHealthstone } from '../catalog'

const LOW_PCT = 35
const DROP_GAP_MS = 4000

/** Union of the mechanics' avoidable declarations. */
export function avoidableOf(encounter: Encounter): { ids: Set<number>; nameContains: string[] } {
  const ids = new Set<number>()
  const nameContains: string[] = []
  for (const m of encounter.boss.mechanics) {
    for (const id of m.avoidable?.ids ?? []) ids.add(id)
    for (const part of m.avoidable?.nameContains ?? []) nameContains.push(part.toLowerCase())
  }
  return { ids, nameContains }
}

export function runSurvival(encounter: Encounter): SurvivalData {
  const { roster } = encounter
  const raidIds = new Set(encounter.boss.unavoidableRaidDamage)
  const avoidable = avoidableOf(encounter)
  const isAvoidable = (id: number | null) => {
    if (id === null) return false
    if (avoidable.ids.has(id)) return true
    const name = encounter.abilityName(id)?.trim().toLowerCase()
    return name !== undefined && avoidable.nameContains.some((p) => name.includes(p))
  }

  const checks: SurvivalCheck[] = []
  const consumables: ConsumableUse[] = []

  for (const attempt of encounter.attempts) {
    // potion and Healthstone use times, up front over the whole pull
    const potionUses = new Map<number, number[]>()
    const stoneUses = new Map<number, number[]>()
    for (const e of attempt.events) {
      if (e.type !== 'cast') continue
      const user = roster.isPlayer(e.sourceID) ? e.sourceID! : roster.isPlayer(e.targetID) ? e.targetID! : null
      if (user === null) continue
      const name = encounter.abilityName(e.abilityGameID)
      const into = isHealthPotion(e.abilityGameID, name) ? potionUses : isHealthstone(e.abilityGameID, name) ? stoneUses : null
      if (!into) continue
      const list = into.get(user)
      if (list) list.push(e.timestamp)
      else into.set(user, [e.timestamp])
    }
    const usedIn = (uses: Map<number, number[]>, player: number, from: number, to: number) =>
      (uses.get(player) ?? []).some((u) => u >= from && u <= to)

    const tracker = attempt.cooldowns()
    const lastDrop = new Map<number, number>()
    const deathSeen = new Set<string>()

    for (const e of attempt.events) {
      tracker.feed(e)
      if (!roster.isPlayer(e.targetID)) continue
      const player = e.targetID!
      const T = e.timestamp
      let kind: 'drop' | 'death' | null = null
      let abilityId: number | null = null
      let healthPct = 0
      let before = 0
      let after = 0

      if (e.type === 'damage' && e.tick !== true && e.abilityGameID != null && raidIds.has(e.abilityGameID)) {
        // A. health drop
        const pct = attempt.healthPct(e)
        const last = lastDrop.get(player)
        if (pct === null || pct === 0 || pct >= LOW_PCT || (last !== undefined && T - last < DROP_GAP_MS)) continue
        lastDrop.set(player, T)
        kind = 'drop'
        abilityId = e.abilityGameID
        healthPct = pct
        before = 1500
        after = 3500
      } else if (e.type === 'death') {
        // B. death (the first copy per player and ms)
        const key = `${player}:${T}`
        if (deathSeen.has(key)) continue
        deathSeen.add(key)
        abilityId = e.killingAbilityGameID ? e.killingAbilityGameID : null
        if (isAvoidable(abilityId)) continue
        kind = 'death'
        before = 3500
        after = 0
      } else {
        continue
      }

      const school = encounter.schoolOf(abilityId)
      const potionHere = usedIn(potionUses, player, T - before, T + after)
      const healthstoneHere = usedIn(stoneUses, player, T - before, T + after)
      const ready = tracker.ready(player, T, school)
      const counts = tracker.counts(player)
      checks.push({
        ...attempt.moment(T),
        player,
        kind,
        abilityId,
        healthPct,
        activeDefensives: tracker.activeDefensives(player, school),
        potionHere,
        healthstoneHere,
        readyDefensives: ready.defensives,
        potionReady: ready.potion && !potionHere,
        healthstoneReady: ready.healthstone && !healthstoneHere,
        potionUsedSoFar: counts.potions > 0,
        healthstoneUsedSoFar: counts.healthstones > 0,
      })
    }

    for (const player of attempt.players) {
      const c = tracker.counts(player)
      consumables.push({ pull: attempt.n, player, potions: c.potions, healthstones: c.healthstones, defensives: c.defensives })
    }
  }
  return { checks, consumables }
}
