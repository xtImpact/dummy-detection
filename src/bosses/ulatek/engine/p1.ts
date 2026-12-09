/**
 * The P1 slice's mechanics, in the order of `P1_MECHANIC_ORDER`
 * (eggCarriers, waves, soaks, tankDuty).
 */
import type { MechanicModule } from '../../../contracts/boss'
import { eggCarriers } from './eggCarriers'
import { soaks } from './soaks'
import { tankDuty } from './tankDuty'
import { waves } from './waves'

export const p1Mechanics: MechanicModule<any, any>[] = [eggCarriers, waves, soaks, tankDuty]
