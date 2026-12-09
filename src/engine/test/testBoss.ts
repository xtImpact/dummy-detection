/**
 * A tiny boss for engine tests (not a real encounter). Test-only helper: imported by *.test.ts.
 */
import type { BossModule, MechanicModule } from '../../contracts/boss'

export const TB = {
  bossNpc: 900001,
  melee: 'Test Boss',
  adds: 'Test Guard',
  tankOnly: 7001,
  raidHit: 7002,
  avoidable: 7003,
  phase2Id: 2,
} as const

export function testBoss(mechanics: MechanicModule<any, any>[] = []): BossModule {
  return {
    id: 'testboss',
    name: 'Test Boss',
    encounterId: 9999,
    phases: [
      { key: 'one', wclId: 1, label: 'Phase One', short: 'P1' },
      { key: 'two', wclId: 2, label: 'Phase Two', short: 'P2' },
      { key: 'three', wclId: 3, label: 'Phase Three', short: 'P3' },
    ],
    bossNpcGameIds: [TB.bossNpc],
    tankSignals: { meleeFrom: [TB.melee, TB.adds], tankOnlyAbilities: [TB.tankOnly] },
    unavoidableRaidDamage: [TB.raidHit],
    tankHits: null,
    compareWindows: null,
    mechanics,
  }
}
