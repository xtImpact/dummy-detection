import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../../fixtures/bundle'
import type { WclEvent } from '../../contracts/wcl'
import { buildEncounter } from '../encounter'
import { TB, testBoss } from '../test/testBoss'

const players = [
  { id: 1, name: 'Dk', class: 'DeathKnight' },
  { id: 2, name: 'Mage', class: 'Mage' },
  { id: 3, name: 'Monk', class: 'Monk' },
  { id: 4, name: 'Priest', class: 'Priest' },
  { id: 5, name: 'Lock', class: 'Warlock' },
  { id: 6, name: 'Rogue', class: 'Rogue' },
]
const abilities = [
  { id: 1, name: 'Melee', school: 1 },
  { id: TB.raidHit, name: 'Raid Hit', school: 32 },
  { id: 48792, name: 'Icebound Fortitude' },
  { id: 48707, name: 'Anti-Magic Shell' },
  { id: 49088, name: 'Anti-Magic Shell' },
  { id: 55233, name: 'Vampiric Blood' },
  { id: 77535, name: 'Blood Shield' },
  { id: 81256, name: 'Dancing Rune Weapon' },
  { id: 1234768, name: 'Silvermoon Health Potion' },
  { id: 9_000_001, name: 'Some Healing Potion' },
  { id: 6262, name: 'Healthstone' },
  { id: 452930, name: 'Demonic Healthstone' },
  { id: 47528, name: 'Mind Freeze' },
  { id: 2139, name: 'Counterspell' },
  { id: 116705, name: 'Spear Hand Strike' },
  { id: 102342, name: 'Ironbark' },
]

function setup(events: WclEvent[], over: Partial<BundleInput> = {}) {
  const e = buildEncounter(
    makeBundle({ players, abilities, fights: [{ id: 1, start: 0, end: 1_000_000 }], streams: { bossRequested: events }, ...over }),
    testBoss(),
  )
  const a = e.attempt(1)!
  const tr = a.cooldowns()
  for (const x of a.events) tr.feed(x)
  return { e, a, tr }
}

describe('kits', () => {
  it('class baseline, casts and applied auras join the kit; sourceless auras credit the target', () => {
    const { tr } = setup([
      ev('cast', 1000, 1, { sourceID: 1, abilityGameID: 55233 }),
      ev('applybuff', 2000, 1, { targetID: 2, abilityGameID: 81256 }), // no source → target (a mage!)
      ev('removebuff', 2500, 1, { targetID: 2, abilityGameID: 81256 }),
      ev('applybuff', 3000, 1, { sourceID: -1, targetID: 4, abilityGameID: 81256 }), // source -1 → nobody
      ev('cast', 4000, 1, { sourceID: 1, abilityGameID: 77535 }), // active row, never in a kit
    ])
    // ready lists show the kit (nothing used for the mage, priest)
    expect(tr.ready(1, 500_000, 'any').defensives).toEqual(['Anti-Magic Shell', 'Icebound Fortitude', 'Vampiric Blood'])
    expect(tr.ready(2, 500_000, 'any').defensives).toEqual(['Alter Time', 'Dancing Rune Weapon'])
    expect(tr.ready(2, 121_999, 'any').defensives).toEqual(['Alter Time'])
    expect(tr.ready(4, 500_000, 'any').defensives).toEqual(['Desperate Prayer'])
  })

  it('interrupts: class default, tank default only for tanks, last used wins', () => {
    const tanked = setup(
      [
        ev('applydebuff', 10, 1, { sourceID: 50, targetID: 3, abilityGameID: TB.tankOnly }),
        ev('cast', 20, 1, { sourceID: 2, abilityGameID: 47528 }), // the mage used Mind Freeze?!
      ],
      { npcs: [{ id: 50, gameId: TB.bossNpc, name: TB.melee }] },
    )
    expect(tanked.e.interruptOf(3)).toEqual({ spell: 'Spear Hand Strike', cooldownMs: 15_000 })
    expect(tanked.e.interruptOf(2)).toEqual({ spell: 'Mind Freeze', cooldownMs: 15_000 })
    expect(tanked.e.interruptOf(1)).toEqual({ spell: 'Mind Freeze', cooldownMs: 15_000 })
    expect(tanked.e.interruptOf(4)).toBeNull()
    expect(tanked.e.interruptOf(5)).toEqual({ spell: 'Spell Lock', cooldownMs: 24_000 })
    const untanked = setup([])
    expect(untanked.e.interruptOf(3)).toBeNull()
    expect(untanked.e.interruptOf(2)).toEqual({ spell: 'Counterspell', cooldownMs: 24_000 })
  })
})

describe('tracker', () => {
  it('consumables: user is the first player of source and target; potion before Healthstone', () => {
    const { tr } = setup([
      ev('cast', 1000, 1, { sourceID: 1, abilityGameID: 1234768 }),
      ev('cast', 2000, 1, { sourceID: 60, targetID: 2, abilityGameID: 9_000_001 }), // by name part, user = target
      ev('cast', 3000, 1, { sourceID: 4, abilityGameID: 6262 }),
    ])
    expect(tr.counts(1)).toEqual({ potions: 1, healthstones: 0, defensives: 0 })
    expect(tr.counts(2).potions).toBe(1)
    expect(tr.counts(4).healthstones).toBe(1)
    expect(tr.counts(99)).toEqual({ potions: 0, healthstones: 0, defensives: 0 })
  })

  it('potion ready again at exactly 300 s', () => {
    const { tr } = setup([ev('cast', 1000, 1, { sourceID: 1, abilityGameID: 1234768 })])
    expect(tr.ready(1, 300_999, 'any').potion).toBe(false)
    expect(tr.ready(1, 301_000, 'any').potion).toBe(true)
    expect(tr.ready(2, 0, 'any').potion).toBe(true)
  })

  it('normal Healthstone never ready again; demonic after 60 s', () => {
    const normal = setup([ev('cast', 1000, 1, { sourceID: 1, abilityGameID: 6262 })]).tr
    expect(normal.ready(1, 999_999, 'any').healthstone).toBe(false)
    const demonic = setup([ev('cast', 1000, 1, { sourceID: 1, abilityGameID: 452930 })]).tr
    expect(demonic.ready(1, 60_999, 'any').healthstone).toBe(false)
    expect(demonic.ready(1, 61_000, 'any').healthstone).toBe(true)
    expect(demonic.ready(2, 0, 'any').healthstone).toBe(true)
  })

  it('kit cast sets the last use; ready again at exactly the cooldown', () => {
    const { tr } = setup([ev('cast', 1000, 1, { sourceID: 1, abilityGameID: 48792 })])
    expect(tr.ready(1, 120_999, 'any').defensives).not.toContain('Icebound Fortitude')
    expect(tr.ready(1, 121_000, 'any').defensives).toContain('Icebound Fortitude')
  })

  it('auras: count once per activation, removal under another id of the same name, refresh counts', () => {
    const { tr, a } = setup([
      ev('applybuff', 1000, 1, { sourceID: 1, targetID: 1, abilityGameID: 48707 }),
      ev('refreshbuff', 1500, 1, { sourceID: 1, targetID: 1, abilityGameID: 48707 }), // already up: no count
      ev('removebuff', 2000, 1, { sourceID: 1, targetID: 1, abilityGameID: 49088 }),
      ev('refreshbuff', 3000, 1, { sourceID: 1, targetID: 1, abilityGameID: 77535 }), // first seen as refresh: counts
      ev('applybuff', 4000, 1, { sourceID: 4, targetID: 2, abilityGameID: 102342 }), // external, counts for the target
    ])
    expect(tr.counts(1).defensives).toBe(2)
    expect(tr.counts(2).defensives).toBe(1)
    expect(tr.counts(4).defensives).toBe(0)
    expect(tr.activeDefensives(1, 'any')).toEqual(['Blood Shield'])
    expect(tr.activeDefensives(1, 'any', { vsTankHit: true })).toEqual([])
    expect(tr.activeDefensives(2, 'physical')).toEqual(['Ironbark'])
    // AMS (applied at 1000) is on cooldown until 46 s; it is not active any more
    expect(tr.ready(1, 45_999, 'magic').defensives).toEqual(['Icebound Fortitude'])
    expect(tr.ready(1, 46_000, 'magic').defensives).toEqual(['Anti-Magic Shell', 'Icebound Fortitude'])
    void a
  })

  it('active defensives and ready filter by school; active ones are not ready', () => {
    const { tr } = setup([ev('applybuff', 1000, 1, { sourceID: 1, targetID: 1, abilityGameID: 48707 })])
    expect(tr.activeDefensives(1, 'magic')).toEqual(['Anti-Magic Shell'])
    expect(tr.activeDefensives(1, 'physical')).toEqual([])
    expect(tr.activeDefensives(1, 'any')).toEqual(['Anti-Magic Shell'])
    expect(tr.ready(1, 999_999, 'magic').defensives).toEqual(['Icebound Fortitude'])
    expect(tr.ready(1, 999_999, 'physical').defensives).toEqual(['Icebound Fortitude'])
  })

  it('state includes the current event (feed before asking)', () => {
    const { a } = setup([
      ev('applybuff', 5000, 1, { sourceID: 1, targetID: 1, abilityGameID: 48792 }),
    ])
    const tr = a.cooldowns()
    tr.feed(a.events[0])
    expect(tr.activeDefensives(1, 'any')).toEqual(['Icebound Fortitude'])
    // a fresh tracker has nothing
    expect(a.cooldowns().activeDefensives(1, 'any')).toEqual([])
  })

  it('kickers: by name, without interrupt left out, dead left out, ready at exactly the cooldown', () => {
    const { tr } = setup([
      ev('interrupt', 10_000, 1, { sourceID: 6, abilityGameID: 1766, extraAbilityGameID: 123 }),
      ev('cast', 10_000, 1, { sourceID: 2, abilityGameID: 2139 }),
      ev('death', 12_000, 1, { targetID: 1 }),
    ])
    expect(tr.kickers([1, 2, 4, 5, 6], 25_000)).toEqual({
      ready: [{ player: 5, spell: 'Spell Lock' }, { player: 6, spell: 'Kick' }],
      onCooldown: [{ player: 2, spell: 'Counterspell' }],
    })
    expect(tr.kickers([2, 6], 24_999).onCooldown.map((k) => k.player)).toEqual([2, 6])
    expect(tr.kickers([2], 34_000).ready.map((k) => k.player)).toEqual([2])
    // DK alive before the death
    expect(tr.kickers([1], 12_000).ready.map((k) => k.player)).toEqual([1])
  })
})
