/**
 * Ula'tek, engine half. Assembled from the two slices; neither slice edits this file.
 * - `./p1` (task T3): eggCarriers, waves, soaks, tankDuty
 * - `./rest` (task T4): heart, blightVein, maliceInterrupts, p2Avoidable, wardens, p3Burn,
 *   echoInterrupts, p3Avoidable, eggDamage, and the Compare window rule
 */
import type { BossModule } from '../../../contracts/boss'
import {
  MECHANIC,
  NPC,
  PHASES,
  TANK_SIGNALS,
  ULATEK_ENCOUNTER_ID,
  ULATEK_ID,
  ULATEK_NAME,
  UNAVOIDABLE_RAID_DAMAGE,
} from '../definition'
import { hatchedVipers } from './hatchedVipers'
import { p1Mechanics } from './p1'
import { heartCompareWindows, restMechanics } from './rest'

export const ulatek: BossModule = {
  id: ULATEK_ID,
  name: ULATEK_NAME,
  encounterId: ULATEK_ENCOUNTER_ID,
  phases: PHASES,
  bossNpcGameIds: [NPC.ulatek],
  tankSignals: TANK_SIGNALS,
  unavoidableRaidDamage: UNAVOIDABLE_RAID_DAMAGE,
  tankHits: MECHANIC.tankDuty,
  compareWindows: heartCompareWindows,
  mechanics: [...p1Mechanics, ...restMechanics],
  scopeLimit: hatchedVipers,
}
