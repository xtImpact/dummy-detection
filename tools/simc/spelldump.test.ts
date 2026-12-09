import { describe, expect, it } from 'vitest'
import { affectedSpellNames, dumpFacts, effectsOf, mentions, parseSpellDump, tooltipText } from './spelldump.ts'

const DUMP = [
  'SimulationCraft 1210-01 for World of Warcraft 12.1.7.71319 Live',
  'Name             : Frost Bolt (id=100) [Spell Family (3)] ',
  'Class            : Mage',
  'Resource         : 2% Base Mana (0) (id=25)',
  'GCD              : 1.5 seconds',
  'Effects          :',
  '#1 (id=1)        : School Damage (2)',
  '                   Base Value: 10 | Scaled Value: 10',
  'Tooltip          : Nothing.',
  '',
  'Name             : Ice Shield (desc=Rank 1) (id=200) [Spell Family (3)] ',
  'Class            : Mage',
  'GCD              : 1.5 seconds',
  'Cooldown         : 30 seconds',
  'Duration         : 60 seconds',
  'Effects          :',
  '#1 (id=2)        : Apply Aura (6) | Absorb Damage (69)',
  '                   Base Value: 0 | Scaled Value: 0',
  '                   Affected Spells: Frost Bolt (100), Frost Bolt (101), Kill, Shot (300)',
  '#2 (id=3)        : Apply Aura (6) | Modify Damage Taken% (87)',
  '                   Base Value: 5 | Scaled Value: 5',
  "Tooltip          : Absorbs damage. Empowers Glacier's Edge and Frost Bolts.",
  'Shatters into Glacier Spike.',
  '',
  'Name             : Glacier Spike (id=400) [Spell Family (3)] ',
  'Class            : Mage',
  'GCD              : 1.5 seconds',
  'Resource         : 1 Icicle (id=7)',
  'Duration         : 6 seconds',
  'Effects          :',
  '#1 (id=4)        : Apply Aura (6) | Modify Damage Taken% (87)',
  '                   Base Value: -10 | Scaled Value: -10',
  'Tooltip          : Frozen by Ice Shield.',
  'Variables        : $x=1',
  '',
  'Name             : Frozen Core (id=500) [Spell Family (3), Passive] ',
  'Duration         : 6 seconds',
  'Effects          :',
  '#1 (id=5)        : Apply Aura (6) | Modify Armor% (101)',
  '                   Base Value: 5',
  '                   Affected Spells: Frost Bolt (100)',
  '',
  'Name             : Glacier (id=600) [Spell Family (3)] ',
  'Class            : Mage',
  'GCD              : 1.5 seconds',
  "Name             : Glacier's Edge (id=700) [Spell Family (3)] ",
  'GCD              : 1.5 seconds',
].join('\r\n')

describe('spell dump', () => {
  it('splits entries, reads headers, strips desc annotations', () => {
    const { version, spells } = parseSpellDump(DUMP)
    expect(version).toBe('12.1.7.71319')
    expect(spells.map((s) => [s.name, s.id, s.passive])).toEqual([
      ['Frost Bolt', 100, false],
      ['Ice Shield', 200, false],
      ['Glacier Spike', 400, false],
      ['Frozen Core', 500, true],
      ['Glacier', 600, false],
      ["Glacier's Edge", 700, false],
    ])
    expect(spells[1].fields.get('Cooldown')).toEqual(['30 seconds'])
  })

  it('reads affected spells with commas in names, without repeats', () => {
    const ice = parseSpellDump(DUMP).spells[1]
    expect(affectedSpellNames(ice)).toEqual(['Frost Bolt', 'Kill, Shot'])
  })

  it('reads a tooltip up to the next field or blank line', () => {
    const [, ice, spike] = parseSpellDump(DUMP).spells
    expect(tooltipText(ice)).toBe("Absorbs damage. Empowers Glacier's Edge and Frost Bolts.\nShatters into Glacier Spike.")
    expect(tooltipText(spike)).toBe('Frozen by Ice Shield.')
  })

  it('matches names on their own only', () => {
    expect(mentions('Frost Bolts hit', 'Frost Bolt')).toBe(false)
    expect(mentions('a Frost Bolt.', 'Frost Bolt')).toBe(true)
    expect(mentions("Glacier's Edge", 'Glacier')).toBe(false)
    expect(mentions('Glacier', 'Glacier')).toBe(true)
    // only the first occurrence counts
    expect(mentions('Glaciers and Glacier', 'Glacier')).toBe(false)
  })

  it('splits effects', () => {
    const ice = parseSpellDump(DUMP).spells[1]
    const effects = effectsOf(ice)
    expect(effects).toHaveLength(2)
    expect(effects[0]).toContain('Absorb Damage')
    expect(effects[1]).toContain('Base Value: 5')
    expect(effects[1]).not.toContain('Tooltip')
  })

  it('collects affected lists, mitigation and fillers', () => {
    const facts = dumpFacts(DUMP)
    expect(facts.version).toBe('12.1.7.71319')
    expect(facts.affected).toEqual({
      // affected lines, then tooltip names in dump order (own name excluded, "Glacier" only
      // inside "Glacier's Edge" does not count)
      '200': ['Frost Bolt', 'Kill, Shot', 'Glacier Spike', "Glacier's Edge"],
      '400': ['Ice Shield'],
    })
    // 200: absorb with base 0; 400: damage taken with base < 0; 500 is passive
    expect(facts.mitigation).toEqual([200, 400])
    // Frost Bolt costs mana only; Ice Shield has a cooldown; Glacier Spike costs Icicles;
    // Glacier's Edge has no Class field
    expect([...facts.fillers].sort()).toEqual(['frost_bolt', 'glacier'])
  })

  it('clears an affected list longer than 30', () => {
    const items = Array.from({ length: 31 }, (_, i) => `Spell Number${i} (${i + 1})`).join(', ')
    const dump = [
      'Name             : Big Aura (id=9) [Spell Family (3)] ',
      'Duration         : 6 seconds',
      `                   Affected Spells: ${items}`,
    ].join('\n')
    expect(dumpFacts(dump).affected).toEqual({})
  })
})
