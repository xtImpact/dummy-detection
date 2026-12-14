/**
 * Ula'tek (Mythic): ids, phases, spell and NPC numbers. Facts only, no logic.
 * Sources: docs/spec/ulatek-p1.md section 1, docs/spec/ulatek-rest.md section 1.
 */
import type { PhaseDef } from '../../contracts/boss'

export const ULATEK_ID = 'ulatek'
export const ULATEK_NAME = "Ula'tek"
export const ULATEK_ENCOUNTER_ID = 3492

export const PHASE = {
  p1: 'p1',
  p2: 'p2',
  intermission: 'intermission',
  p3: 'p3',
} as const

export const PHASES: PhaseDef[] = [
  { key: PHASE.p1, wclId: 1, label: 'Phase 1', short: 'P1' },
  { key: PHASE.p2, wclId: 2, label: 'Phase 2', short: 'P2' },
  { key: PHASE.intermission, wclId: 3, label: 'Intermission', short: 'Intermission' },
  { key: PHASE.p3, wclId: 4, label: 'Phase 3', short: 'P3' },
]

/** NPC game ids. */
export const NPC = {
  ulatek: 257758,
  venomousHeart: 267460,
  doomscaleWarden: 264045,
  blightscaleSpawnP1: 265644,
  blightscaleSpawnP2: 268121,
  blightscaleClutch: 263535,
  slitheringClutch: 271194,
} as const

/** NPCs that are matched by actor name. */
export const NPC_NAME = {
  ulatek: "Ula'tek",
  goreRattle: 'Gore Rattle',
  doomscaleWarden: 'Doomscale Warden',
} as const

/** Ability ids. */
export const SPELL = {
  melee: 1,
  // eggs and waves
  noxiousShell: 1307612,
  noxiousShellDamage: 1307617,
  causticWaves: 1292403,
  noxiousSplash: 1307635,
  spectralCoilsCast: 1299010,
  spectralCoilsDamage: 1287265,
  soulConstrictor: 1300685,
  putridMembrane: 1301268,
  putridMembraneDamage: 1308275,
  rancidYolk: 1312150,
  mephiticThrash: 1296301,
  necroticVapors: 1286835,
  // tanks
  stoneVenom: 1298417,
  stoneVenomDamage: 1298418,
  mothersWrathCast: 1298367,
  mothersWrathDamage: 1298369,
  uncheckedRage: 1301007,
  rattlerSlam: 1299206,
  // heart
  venomousHeart: 1299526,
  rageOfTheShackled: 1286860,
  rageOfTheShackledDamage: 1307367,
  fallingDebris: 1286885,
  // phase 2
  graspingFangs: 1311611,
  blightVeinDamage: 1317955,
  malice: 1290779,
  maliceDamage: 1290991,
  acidicBurst: 1301800,
  acidicExpulsion: 1313531,
  petrifyingSting: 1303414,
  virulentSpit: 1302982,
  /** the big egg carried in Phase 2 (a debuff on the carrier) */
  doomscaleShell: 1300312,
} as const

/** Abilities Warcraft Logs only names: matched by a lower-case part of the name. */
export const SPELL_NAME_PART = {
  viciousEchoes: 'vicious echoes',
  serpentsBite: "serpent's bite",
  volatilePurge: 'volatile purge',
  anguishedCry: 'anguished cry',
} as const

export const TANK_SIGNALS = {
  meleeFrom: [NPC_NAME.ulatek, NPC_NAME.goreRattle],
  tankOnlyAbilities: [SPELL.stoneVenom, SPELL.stoneVenomDamage],
}

/** Unavoidable raid damage, judged by core/survival. */
export const UNAVOIDABLE_RAID_DAMAGE: number[] = [
  SPELL.mephiticThrash,
  SPELL.spectralCoilsDamage,
  SPELL.putridMembraneDamage,
  SPELL.necroticVapors,
  SPELL.rageOfTheShackledDamage,
  SPELL.blightVeinDamage,
]

/** Mechanic ids = keys under `report.mechanics`, in the order the mechanics run. */
export const MECHANIC = {
  eggCarriers: 'eggCarriers',
  waves: 'waves',
  soaks: 'soaks',
  tankDuty: 'tankDuty',
  heart: 'heart',
  blightVein: 'blightVein',
  maliceInterrupts: 'maliceInterrupts',
  p2Avoidable: 'p2Avoidable',
  wardens: 'wardens',
  p3Burn: 'p3Burn',
  echoInterrupts: 'echoInterrupts',
  p3Avoidable: 'p3Avoidable',
  eggDamage: 'eggDamage',
  p2EggCarries: 'p2EggCarries',
  anguishedCryInterrupts: 'anguishedCryInterrupts',
  raidCooldowns: 'raidCooldowns',
} as const

export const P1_MECHANIC_ORDER = [MECHANIC.eggCarriers, MECHANIC.waves, MECHANIC.soaks, MECHANIC.tankDuty]
export const REST_MECHANIC_ORDER = [
  MECHANIC.heart,
  MECHANIC.blightVein,
  MECHANIC.maliceInterrupts,
  MECHANIC.p2Avoidable,
  MECHANIC.wardens,
  MECHANIC.p3Burn,
  MECHANIC.echoInterrupts,
  MECHANIC.p3Avoidable,
  MECHANIC.eggDamage,
  MECHANIC.p2EggCarries,
  MECHANIC.anguishedCryInterrupts,
  MECHANIC.raidCooldowns,
]

/** Egg NPCs per phase, with how many of the last to die in each wave are marked. */
export const EGG_GROUPS = [
  { phase: PHASE.p1, npcGameIds: [NPC.blightscaleSpawnP1], lastPerWave: 3 },
  { phase: PHASE.p2, npcGameIds: [NPC.blightscaleSpawnP2, NPC.blightscaleClutch], lastPerWave: 0 },
  { phase: PHASE.p3, npcGameIds: [NPC.slitheringClutch], lastPerWave: 0 },
]

/** Mechanics routes: phase key → panel slugs, in display order (architecture 8.2). */
export const PANEL_SLUG = {
  eggFails: 'egg-fails',
  waveFails: 'wave-fails',
  tankFails: 'tank-fails',
  soaks: 'soaks',
  blightVein: 'blight-vein',
  malice: 'malice',
  wardens: 'wardens',
  avoidables: 'avoidables',
  burn: 'burn',
  echoes: 'echoes',
  eggDamage: 'egg-damage',
  heart: 'heart',
  assignments: 'assignments',
} as const
