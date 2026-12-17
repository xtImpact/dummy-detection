import { describe, expect, it } from 'vitest'
import { ev } from '../../../fixtures/bundle'
import { eventsBetween } from './timeline'

describe('eventsBetween', () => {
  const list = [ev('cast', 100, 1), ev('cast', 200, 1), ev('cast', 200, 1, { sourceID: 2 }), ev('cast', 300, 1), ev('cast', 400, 1)]

  it('returns the events with from ≤ time ≤ to, in list order', () => {
    expect(eventsBetween(list, 200, 300)).toEqual(list.slice(1, 4))
    expect(eventsBetween(list, 150, 250)).toEqual(list.slice(1, 3))
    expect(eventsBetween(list, 0, 1000)).toEqual(list)
  })

  it('is empty outside the list, for an empty window and for no list', () => {
    expect(eventsBetween(list, 401, 500)).toEqual([])
    expect(eventsBetween(list, 0, 99)).toEqual([])
    expect(eventsBetween(list, 300, 200)).toEqual([])
    expect(eventsBetween(undefined, 0, 1000)).toEqual([])
  })
})
