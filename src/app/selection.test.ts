import { describe, expect, it } from 'vitest'
import type { PullSummary } from '../contracts/report'
import { bestWipe, pullSelectionText, stepMaxDeaths, toggleChip } from './selection'

const ALL = [1, 2, 3, 4, 5, 6, 7, 8]

describe('pull chips', () => {
  it('toggles one chip at a time; no chip on means every pull', () => {
    let state = toggleChip(null, { n: 3, shift: false, anchor: null }, ALL)
    expect(state).toEqual({ pulls: [3], anchor: 3 })
    state = toggleChip(state.pulls, { n: 7, shift: false, anchor: state.anchor }, ALL)
    expect(state.pulls).toEqual([3, 7])
    state = toggleChip(state.pulls, { n: 3, shift: false, anchor: state.anchor }, ALL)
    expect(state.pulls).toEqual([7])
    state = toggleChip(state.pulls, { n: 7, shift: false, anchor: state.anchor }, ALL)
    expect(state.pulls).toBeNull()
  })

  it('shift-click turns on the run from the last clicked chip, in either direction', () => {
    expect(toggleChip([2], { n: 5, shift: true, anchor: 2 }, ALL).pulls).toEqual([2, 3, 4, 5])
    expect(toggleChip([7], { n: 4, shift: true, anchor: 7 }, ALL).pulls).toEqual([4, 5, 6, 7])
    // keeps what was on outside the run
    expect(toggleChip([1, 8], { n: 5, shift: true, anchor: 3 }, ALL).pulls).toEqual([1, 3, 4, 5, 8])
    // only pulls that exist
    expect(toggleChip(null, { n: 6, shift: true, anchor: 2 }, [2, 4, 6]).pulls).toEqual([2, 4, 6])
  })

  it('shift-click without an anchor is a plain toggle', () => {
    expect(toggleChip(null, { n: 4, shift: true, anchor: null }, ALL).pulls).toEqual([4])
    expect(toggleChip([4], { n: 4, shift: true, anchor: 4 }, ALL).pulls).toBeNull()
  })
})

describe('best wipe', () => {
  const pull = (n: number, bossPct: number, kill = false) => ({ n, bossPct, kill }) as PullSummary

  it('is the non-kill pull with the lowest boss %, the earlier one on a tie', () => {
    expect(bestWipe([pull(1, 80), pull(2, 41.2), pull(3, 55)])).toBe(2)
    expect(bestWipe([pull(1, 80), pull(2, 41.2), pull(3, 41.2)])).toBe(2)
    expect(bestWipe([pull(3, 41.2), pull(2, 41.2)])).toBe(2)
    expect(bestWipe([pull(1, 50), pull(2, 0, true)])).toBe(1)
    expect(bestWipe([pull(1, 0, true)])).toBeNull()
    expect(bestWipe([])).toBeNull()
  })
})

describe('max-deaths stepper', () => {
  it('goes 0 … 10, then any, and back from any to 10', () => {
    expect(stepMaxDeaths(3, 1)).toBe(4)
    expect(stepMaxDeaths(10, 1)).toBeNull()
    expect(stepMaxDeaths(null, 1)).toBeNull()
    expect(stepMaxDeaths(null, -1)).toBe(10)
    expect(stepMaxDeaths(0, -1)).toBe(0)
    expect(stepMaxDeaths(1, -1)).toBe(0)
  })
})

describe('pull selection text', () => {
  it('reads all or K of N', () => {
    expect(pullSelectionText(null, 33)).toBe('All 33 pulls')
    expect(pullSelectionText([3, 7, 9], 33)).toBe('3 of 33 pulls')
    expect(pullSelectionText(null, 1)).toBe('1 pull')
  })
})
