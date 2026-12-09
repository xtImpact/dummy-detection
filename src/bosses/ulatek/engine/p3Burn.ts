/** Damage to Ula'tek from Phase 3 start to the pull end (spec ulatek-rest.md 5.1). */
import { phaseDamageMechanic } from '../../../engine/kit'
import { MECHANIC, NPC, PHASE } from '../definition'

export const p3Burn = phaseDamageMechanic(MECHANIC.p3Burn, { npcGameId: NPC.ulatek, phase: PHASE.p3 })
