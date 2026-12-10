import { describe, expect, it } from 'vitest'
import { fixtureReport } from '../../../../fixtures/index'
import type { Scope } from '../../../contracts/scope'
import { assignedGroupsNote, selectEggCheck, selectKickOrder, selectSideCheck } from './assignmentsCheck'
import { parseAssignments, resolveAssignments } from './assignmentsNote'
import { noteRoster } from './soaksSelect'

const anyScope: Scope = { pulls: null, maxDeaths: null, stopAtCalledWipe: false, phase: null }
const assignmentsOf = (note: string) => resolveAssignments(parseAssignments(note, noteRoster([fixtureReport])), {})

describe('side check', () => {
  const assignments = assignmentsOf('Left: Brakka Mirelle Oduya Quillon\nRight: Ysolde Sèverine Tavish Kestrel')

  it('matches the note sides to each pull’s Wardens by best fit, and flags who fought on the other side', () => {
    const check = selectSideCheck([fixtureReport], anyScope, assignments)
    expect(check.pulls).toBe(2)
    expect(check.labels).toEqual(['Left', 'Right'])
    const oduya = check.rows.find((r) => r.name === 'Oduya')!
    expect(oduya).toMatchObject({ assigned: 0, right: 1, wrong: 1 })
    expect(oduya.incidents.map((i) => i.item.record.pull)).toEqual([3])
    expect(check.rows.find((r) => r.name === 'Ysolde')).toMatchObject({ assigned: 1, right: 2, wrong: 0 })
    expect(check.rows[0].name).toBe('Oduya')
    expect(check.wrong).toBe(1)
  })

  it('lists players who fought but are not in the note', () => {
    const check = selectSideCheck([fixtureReport], anyScope, assignmentsOf('Left: Brakka\nRight: Ysolde'))
    expect(check.rows.find((r) => r.name === 'Quillon')).toMatchObject({ assigned: null, right: 0, wrong: 0, seen: 2 })
  })
})

describe('egg check', () => {
  it('counts carries of assigned players, pulls they left it to others, and carries by others', () => {
    const check = selectEggCheck([fixtureReport], anyScope, assignmentsOf('Doomscale egg: Quillon Kestrel'), 'big')
    expect(check.pulls).toBe(2)
    expect(check.rows.map((r) => [r.name, r.assigned, r.carried, r.missed])).toEqual([
      ['Kestrel', true, 0, 2],
      ['Quillon', true, 1, 1],
      ['Tavish', false, 1, 0],
    ])
    expect(check.byOthers).toBe(1)
  })

  it('works without assignments: every carrier is listed as not assigned', () => {
    const check = selectEggCheck([fixtureReport], anyScope, assignmentsOf(''), 'small')
    expect(check.rows.map((r) => [r.name, r.assigned, r.carried])).toEqual([['Oduya', false, 2]])
  })
})

describe('kick order check', () => {
  it('numbers the casts per pull and compares each kicker with that line of the order', () => {
    const check = selectKickOrder([fixtureReport], anyScope, assignmentsOf('intstart\nOduya\nSèverine\nBrakka\nintend'))
    expect(check.casts.map((c) => [c.item.record.pull, c.number, c.expected, c.kicker, c.status])).toEqual([
      [2, 1, ['Oduya'], 'Oduya', 'right'],
      [3, 1, ['Oduya'], 'Sèverine', 'wrongKicker'],
      [3, 2, ['Sèverine'], 'Quillon', 'wrongKicker'],
      [3, 3, ['Brakka'], null, 'wentOff'],
    ])
    expect(check).toMatchObject({ right: 1, wrongKicker: 2, wentOff: 1 })
  })

  it('marks kicks beyond the order; a cast that went off stays went off', () => {
    const check = selectKickOrder([fixtureReport], anyScope, assignmentsOf('intstart\nOduya\nintend'))
    expect(check.casts.map((c) => c.status)).toEqual(['right', 'wrongKicker', 'notInOrder', 'wentOff'])
  })
})

describe('Shattering groups from the note', () => {
  it('gives a groups note when any Shattering group is assigned, else null', () => {
    expect(assignedGroupsNote(assignmentsOf('Intermission\n{star} Brakka Mirelle\n{circle} Ysolde'))).toEqual({
      groups: [['Brakka', 'Mirelle'], ['Ysolde'], []],
      unknown: [],
      recognised: 3,
    })
    expect(assignedGroupsNote(assignmentsOf('Left: Brakka'))).toBeNull()
  })
})
