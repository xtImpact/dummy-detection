import { describe, expect, it } from 'vitest'
import { sortRows } from './DataTable'

describe('sortRows', () => {
  const rows = [
    { id: 'a', v: 3 },
    { id: 'b', v: null },
    { id: 'c', v: 1 },
    { id: 'd', v: 3 },
    { id: 'e', v: undefined },
    { id: 'f', v: 2 },
  ]
  const ids = (r: typeof rows) => r.map((x) => x.id).join('')

  it('sorts ascending and descending, stable, missing values last', () => {
    expect(ids(sortRows(rows, (r) => r.v, 'asc'))).toBe('cfadbe')
    expect(ids(sortRows(rows, (r) => r.v, 'desc'))).toBe('adfcbe')
  })

  it('compares strings naturally and case-insensitively', () => {
    const names = [{ n: 'pull 10' }, { n: 'Pull 2' }, { n: 'pull 1' }]
    expect(sortRows(names, (r) => r.n, 'asc').map((r) => r.n)).toEqual(['pull 1', 'Pull 2', 'pull 10'])
  })

  it('does not mutate the input', () => {
    const copy = [...rows]
    sortRows(rows, (r) => r.v, 'asc')
    expect(rows).toEqual(copy)
  })
})
