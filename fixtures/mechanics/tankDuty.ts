/** Hand-made `tankDuty` result on the sample report (tanks 1 and 2). Not real data. */
import type { TankFail } from '../../src/bosses/ulatek/engine/tankDuty'

const result: TankFail[] = [
  {
    pull: 1, t: 33_500, deathsBefore: 0, kind: 'stoneVenom', tank: 2, otherTank: 1, tankDead: false, lethal: false,
    lowestHealthPct: 18.4, stacks: 4, deathT: null, killingAbilityId: null,
    readyDefensives: ['Icebound Fortitude', 'Vampiric Blood'], potionReady: true, healthstoneReady: true, anyReady: true,
  },
  {
    pull: 1, t: 47_000, deathsBefore: 1, kind: 'goreRattleKill', tank: 1, otherTank: 2, tankDead: false, lethal: true,
    victim: 6, deathAbilityId: 1,
  },
  {
    pull: 2, t: 88_000, deathsBefore: 0, kind: 'rattlerSlam', tank: 1, otherTank: 2, tankDead: false, lethal: true,
    otherTankDead: false, signGapMs: 24_300, playersHit: [3, 4, 5, 6, 7, 8], damage: 3_600_000, killed: [3],
  },
  {
    pull: 2, t: 120_000, deathsBefore: 4, kind: 'stoneVenom', tank: 1, otherTank: 2, tankDead: false, lethal: true,
    lowestHealthPct: 6.1, stacks: 6, deathT: 123_400, killingAbilityId: 1298418,
    readyDefensives: [], potionReady: false, healthstoneReady: false, anyReady: false,
  },
  {
    pull: 2, t: 252_000, deathsBefore: 5, kind: 'uncheckedRage', tank: 2, otherTank: 1, tankDead: false, lethal: false,
    otherTankDead: true, signGapMs: 1800, playersHit: [3, 4, 5], damage: 900_000, killed: [],
  },
  {
    pull: 3, t: 61_000, deathsBefore: 0, kind: 'uncheckedRage', tank: null, otherTank: null, tankDead: false, lethal: false,
    otherTankDead: false, signGapMs: null, playersHit: [1, 3, 4, 5, 6, 7], damage: 1_100_000, killed: [],
  },
  {
    pull: 3, t: 72_000, deathsBefore: 0, kind: 'rattlerSlam', tank: 2, otherTank: 1, tankDead: true, lethal: false,
    otherTankDead: false, signGapMs: 900, playersHit: [3], damage: 120_000, killed: [],
  },
]

export default result
