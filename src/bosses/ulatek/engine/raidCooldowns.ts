/** Raid cooldown casts per pull, for the assignments note's cooldown plan (spec ulatek-rest.md 4.8). */
import { raidCooldownsMechanic } from '../../../engine/kit/raidCooldowns'

export { RAID_COOLDOWNS } from '../../../engine/kit/raidCooldowns'
import { MECHANIC } from '../definition'

export const raidCooldowns = raidCooldownsMechanic(MECHANIC.raidCooldowns)
