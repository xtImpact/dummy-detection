import { describe, expect, it } from 'vitest'
import { ev, makeBundle } from '../../../fixtures/bundle'
import type { MechanicModule } from '../../contracts/boss'
import type { WclEvent } from '../../contracts/wcl'
import { buildEncounter } from '../encounter'
import { TB, testBoss } from '../test/testBoss'
import { runSurvival } from './survival'

const players = [
  { id: 1, name: 'Dk', class: 'DeathKnight' },
  { id: 2, name: 'Mage', class: 'Mage' },
]
const abilities = [
  { id: TB.raidHit, name: 'Raid Hit', school: 32 },
  { id: TB.avoidable, name: 'Swirly Floor' },
  { id: 7020, name: 'Dodge The Wave' },
  { id: 7021, name: 'Boss Smash', school: 1 },
  { id: 1234768, name: 'Silvermoon Health Potion' },
  { id: 6262, name: 'Healthstone' },
  { id: 48707, name: 'Anti-Magic Shell' },
]
const avoidableMechanic: MechanicModule = {
  id: 'floor',
  avoidable: { ids: [TB.avoidable], nameContains: ['dodge the'] },
  analyze: () => null,
}
const run = (events: WclEvent[], lowHealthHits: WclEvent[] = []) =>
  runSurvival(
    buildEncounter(
      makeBundle({
        players,
        abilities,
        fights: [{ id: 1, start: 0, end: 1_000_000 }],
        streams: { bossRequested: events, lowHealthHits },
      }),
      testBoss([avoidableMechanic]),
    ),
  )
const raid = (t: number, target: number, hp?: number, f: Partial<WclEvent> = {}) =>
  ev('damage', t, 1, { sourceID: 50, targetID: target, abilityGameID: TB.raidHit, hitPoints: hp, maxHitPoints: hp === undefined ? undefined : 1000, ...f })

describe('survival checks', () => {
  it('drop threshold: below 35 %, not 0, health known; ticks and other abilities left out', () => {
    const { checks } = run([
      raid(10_000, 1, 350),
      raid(20_000, 1, 349),
      raid(30_000, 2, 0),
      raid(40_000, 2),
      raid(50_000, 2, 100, { tick: true }),
      ev('damage', 60_000, 1, { targetID: 2, abilityGameID: 7021, hitPoints: 1, maxHitPoints: 1000 }),
    ])
    expect(checks.map((c) => [c.kind, c.player, c.t, c.healthPct])).toEqual([['drop', 1, 20_000, 34.9]])
  })

  it('4 s gap per player since the last drop check; skipped hits do not start one; deaths do not count', () => {
    const { checks } = run([
      raid(10_000, 1, 100),
      raid(13_999, 1, 100),
      raid(13_999, 2, 100),
      ev('death', 14_000, 1, { targetID: 1, killingAbilityGameID: TB.raidHit }),
      raid(14_000, 1, 100),
      raid(17_000, 1, 100),
      raid(18_000, 1, 100),
    ])
    expect(checks.map((c) => `${c.kind}:${c.player}@${c.t}`)).toEqual([
      'drop:1@10000',
      'drop:2@13999',
      'death:1@14000',
      'drop:1@14000',
      'drop:1@18000',
    ])
  })

  it('potion window: drop −1500/+3500, death −3500/0, inclusive; used later counts here', () => {
    const potion = (t: number, who = 1) => ev('cast', t, 1, { sourceID: who, abilityGameID: 1234768 })
    const at = (events: WclEvent[]) => run(events).checks[0]
    expect(at([potion(8500), raid(10_000, 1, 100)]).potionHere).toBe(true)
    expect(at([potion(8499), raid(10_000, 1, 100)]).potionHere).toBe(false)
    expect(at([raid(10_000, 1, 100), potion(13_500)]).potionHere).toBe(true)
    expect(at([raid(10_000, 1, 100), potion(13_501)]).potionHere).toBe(false)
    expect(at([potion(6500), ev('death', 10_000, 1, { targetID: 1 })]).potionHere).toBe(true)
    expect(at([potion(6499), ev('death', 10_000, 1, { targetID: 1 })]).potionHere).toBe(false)
    expect(at([ev('death', 10_000, 1, { targetID: 1 }), potion(10_001)]).potionHere).toBe(false)
  })

  it('ready and used-so-far: a potion used here is not "ready"; used so far counts only up to the event', () => {
    const { checks } = run([
      raid(10_000, 1, 100),
      ev('cast', 10_500, 1, { sourceID: 1, abilityGameID: 1234768 }),
      raid(20_000, 1, 100),
      ev('cast', 30_000, 1, { sourceID: 2, abilityGameID: 6262 }),
      raid(31_000, 2, 100),
    ])
    expect(checks.map((c) => [c.potionHere, c.potionReady, c.potionUsedSoFar])).toEqual([
      [true, false, false],
      [false, false, true],
      [false, true, false],
    ])
    expect(checks[2]).toMatchObject({ healthstoneHere: true, healthstoneReady: false, healthstoneUsedSoFar: true })
  })

  it('defensives against the hit school; ready kit defensives', () => {
    const { checks } = run([
      ev('applybuff', 5000, 1, { sourceID: 1, targetID: 1, abilityGameID: 48707 }),
      raid(10_000, 1, 100),
      ev('death', 20_000, 1, { targetID: 1, killingAbilityGameID: 7021 }),
    ])
    expect(checks[0]).toMatchObject({ activeDefensives: ['Anti-Magic Shell'], readyDefensives: ['Icebound Fortitude'], abilityId: TB.raidHit })
    // Boss Smash is physical: AMS does not help
    expect(checks[1]).toMatchObject({ kind: 'death', healthPct: 0, activeDefensives: [], abilityId: 7021 })
  })

  it('deaths to avoidable damage (id or name part) make no check; one per player and ms', () => {
    const { checks } = run([
      ev('death', 10_000, 1, { targetID: 1, killingAbilityGameID: TB.avoidable }),
      ev('death', 20_000, 1, { targetID: 2, killingAbilityGameID: 7020 }),
      ev('death', 30_000, 1, { targetID: 2 }),
      ev('death', 30_000, 1, { targetID: 2 }),
    ])
    expect(checks.map((c) => [c.player, c.t, c.abilityId])).toEqual([[2, 30_000, null]])
  })

  it('a raid-hit copy without health makes no check, the copy with health does', () => {
    const hit = raid(10_000, 1)
    const { checks } = run([hit], [{ ...hit, hitPoints: 100, maxHitPoints: 1000 }])
    expect(checks).toHaveLength(1)
    expect(checks[0].healthPct).toBe(10)
  })

  it('consumable rows per present player, whole pull', () => {
    const { consumables } = run([
      ev('cast', 10_000, 1, { sourceID: 2, abilityGameID: 1234768 }),
      ev('cast', 20_000, 1, { sourceID: 2, abilityGameID: 6262 }),
      ev('applybuff', 30_000, 1, { sourceID: 1, targetID: 1, abilityGameID: 48707 }),
    ])
    expect(consumables).toEqual([
      { pull: 1, player: 1, potions: 0, healthstones: 0, defensives: 1 },
      { pull: 1, player: 2, potions: 1, healthstones: 1, defensives: 0 },
    ])
  })
})
