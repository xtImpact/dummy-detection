/**
 * Damage to eggs per phase group (spec ulatek-rest.md 6): three add-damage configurations
 * from `EGG_GROUPS`, one result. Kept old behaviour (rulings ulatek-rest 4, 5): first and last
 * hit count every source, and P1 Spawn first hit after P2 start belong to no phase.
 */
import type { MechanicModule } from '../../../contracts/boss'
import { addDamageRequests, findAdds, type AddConfig, type AddRecord } from '../../../engine/kit'
import { EGG_GROUPS, MECHANIC } from '../definition'

/** One egg; moment = its first hit. `phase` = the phase group's key. */
export type EggRecord = AddRecord & { phase: string }

const configs: AddConfig[] = EGG_GROUPS.map((group) => ({
  npcGameIds: [...group.npcGameIds],
  phase: group.phase,
  lastPerWave: group.lastPerWave,
}))

export const eggDamage: MechanicModule<EggRecord[]> = {
  id: MECHANIC.eggDamage,
  requests: configs.flatMap((config) => addDamageRequests(config)),
  analyze(encounter) {
    const eggs = configs.flatMap((config) => findAdds(encounter, config).map((add) => ({ ...add, phase: config.phase })))
    // by pull, then first hit; the sort is stable, so ties inside one phase keep the wave order
    return eggs.sort((a, b) => a.pull - b.pull || a.firstMs - b.firstMs)
  },
}
