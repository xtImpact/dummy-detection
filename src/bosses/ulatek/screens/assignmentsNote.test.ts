import { describe, expect, it } from 'vitest'
import { parseAssignments, resolveAssignments } from './assignmentsNote'

const roster = ['Brakka', 'Ysolde', 'Mirelle', 'Tavish', 'Quillon', 'Sèverine', 'Oduya', 'Kestrel']

describe('parseAssignments', () => {
  it('reads plain lines: a line without names is the heading of the lines under it', () => {
    const parsed = parseAssignments('Sides\nLeft: Brakka, Mirelle Oduya\nRight - Ysolde severine', roster)
    expect(parsed.lines.map((l) => [l.heading, l.label, l.players])).toEqual([
      ['Sides', 'Left', ['Brakka', 'Mirelle', 'Oduya']],
      ['Sides', 'Right', ['Ysolde', 'Sèverine']],
    ])
  })

  it('reads NSRT reminder lines: tag holds the players, text the label, phase and time the moment', () => {
    const parsed = parseAssignments(
      'EncounterID:3492;Difficulty:Mythic\ntime:260;ph:2;tag:Quillon tavish healer;text:|cff00ff00Far big egg|r;TTS:true\ninvitelist:Brakka Ysolde',
      roster,
    )
    expect(parsed.lines).toHaveLength(1)
    expect(parsed.lines[0]).toMatchObject({ label: 'Far big egg', players: ['Quillon', 'Tavish'], when: 'P2 4:20', guess: 'bigEgg' })
    expect(parsed.unknown).toEqual([])
  })

  it('reads a kick block, one line per cast, and flags names it does not know', () => {
    const parsed = parseAssignments('intstart\n{star} Oduya Nobody\nSèverine\n\nQuillon\nintend', roster)
    expect(parsed.lines.map((l) => [l.label, l.players, l.guess])).toEqual([
      ['Kick 1 Star', ['Oduya'], 'kick'],
      ['Kick 2', ['Sèverine'], 'kick'],
      ['Kick 3', ['Quillon'], 'kick'],
    ])
    expect(parsed.unknown).toEqual(['Nobody'])
  })

  it('guesses the use from the words, eggs before sides', () => {
    const note = [
      'Side Egg Pickups',
      'big egg: Quillon',
      'small eggs: Oduya Kestrel',
      'Sides',
      'Melee side: Brakka Sèverine',
      'Ranged side: Ysolde Quillon',
      'Intermission Positions',
      '{star} Brakka', '{circle} Ysolde', '{diamond} Mirelle',
      'Healing: Tavish',
    ].join('\n')
    expect(parseAssignments(note, roster).lines.map((l) => l.guess)).toEqual([
      'bigEgg', 'smallEgg', 'sideA', 'sideB', 'shattering1', 'shattering2', 'shattering3', 'ignore',
    ])
  })

  it('gives repeated lines their own keys', () => {
    const parsed = parseAssignments('Left: Brakka\nLeft: Mirelle', roster)
    expect(new Set(parsed.lines.map((l) => l.key)).size).toBe(2)
  })
})

describe('resolveAssignments', () => {
  const parsed = parseAssignments('Sides\nLeft: Brakka Mirelle\nRight: Ysolde\nintstart\nOduya\nQuillon Kestrel\nintend\nBackup: Tavish', roster)

  it('collects the players per use, kick lines in note order', () => {
    const resolved = resolveAssignments(parsed, {})
    expect(resolved.sides).toEqual([
      { label: 'Left', players: ['Brakka', 'Mirelle'] },
      { label: 'Right', players: ['Ysolde'] },
    ])
    expect(resolved.kicks).toEqual([['Oduya'], ['Quillon', 'Kestrel']])
    expect(resolved.shattering).toEqual([[], [], []])
  })

  it('lets a chosen use override the guess', () => {
    const backup = parsed.lines.find((l) => l.label === 'Backup')!
    const left = parsed.lines.find((l) => l.label === 'Left')!
    const resolved = resolveAssignments(parsed, { [backup.key]: 'kick', [left.key]: 'ignore' })
    expect(resolved.kicks).toEqual([['Oduya'], ['Quillon', 'Kestrel'], ['Tavish']])
    expect(resolved.sides[0]).toEqual({ label: 'Side A', players: [] })
  })
})
