/**
 * The rest slice's mechanics, in the order of `REST_MECHANIC_ORDER` (the order of the
 * damage-to-NPC streams and of the report keys depends on it), and the heart window rule
 * for Compare.
 */
import type { BossModule, MechanicModule } from '../../../contracts/boss'
import { blightVein } from './blightVein'
import { anguishedCryInterrupts } from './anguishedCryInterrupts'
import { echoInterrupts } from './echoInterrupts'
import { eggDamage } from './eggDamage'
import { heart, heartCompareWindows as heartWindowsRule } from './heart'
import { maliceInterrupts } from './maliceInterrupts'
import { p2Avoidable } from './p2Avoidable'
import { p2EggCarries } from './p2EggCarries'
import { p3Avoidable } from './p3Avoidable'
import { p3Burn } from './p3Burn'
import { raidCooldowns } from './raidCooldowns'
import { wardens } from './wardens'

export const restMechanics: MechanicModule<any, any>[] = [
  heart,
  blightVein,
  maliceInterrupts,
  p2Avoidable,
  wardens,
  p3Burn,
  echoInterrupts,
  p3Avoidable,
  eggDamage,
  p2EggCarries,
  anguishedCryInterrupts,
  raidCooldowns,
]

/** Heart windows of any fight, from its Venomous Heart / Rage of the Shackled buff events. */
export const heartCompareWindows: BossModule['compareWindows'] = heartWindowsRule
