import { describe, expect, it } from 'vitest'
import { generateRules } from './generate.ts'

const DUMP = [
  'SimulationCraft for World of Warcraft 12.1.7.71319 Live',
  'Name             : Shield Wall (id=871) [Spell Family (4)] ',
  'Class            : Warrior',
  'Duration         : 8 seconds',
  '#1 (id=1)        : Apply Aura (6) | Modify Damage Taken% (87)',
  '                   Base Value: -40',
  'Tooltip          : Damage taken reduced. Empowers Slam.',
  '',
  'Name             : Slam (id=1464) [Spell Family (4)] ',
  'Class            : Warrior',
  'GCD              : 1.5 seconds',
].join('\n')

describe('generator', () => {
  it('builds class rules and the mitigation list', async () => {
    const files: Record<string, string> = {
      'SpellDataDump/warrior.txt': DUMP,
      'ActionPriorityLists/default/warrior_arms.simc': 'actions=slam,if=buff.shield_wall.up',
    }
    const read = async (path: string) => {
      if (!(path in files)) throw new Error(`missing ${path}`)
      return files[path]
    }
    const result = await generateRules('abc123', [{ class: 'Warrior', specs: ['Arms'] }], read)
    expect(result.classes).toEqual([
      {
        class: 'Warrior',
        gameVersion: '12.1.7.71319',
        simcCommit: 'abc123',
        affected: { '871': ['Slam'] },
        specs: { Arms: { actions: { slam: ['buff.shield_wall.up'] }, variables: {} } },
      },
    ])
    expect(result.mitigation).toEqual({ simcCommit: 'abc123', gameVersion: '12.1.7.71319', ids: [871] })
  })

  it('stops on a list without actions', async () => {
    const read = async (path: string) => (path.endsWith('.txt') ? DUMP : '# nothing')
    await expect(generateRules('abc', [{ class: 'Warrior', specs: ['Fury'] }], read)).rejects.toThrow(/no actions/)
  })
})
