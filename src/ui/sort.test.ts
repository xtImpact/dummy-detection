import { describe, expect, it } from 'vitest'
import { nextSort, sortBy } from './sort'

describe('nextSort', () => {
  it('starts with the column first direction, then toggles', () => {
    expect(nextSort(null, 'a')).toEqual({ key: 'a', dir: 'desc' })
    expect(nextSort(null, 'a', 'asc')).toEqual({ key: 'a', dir: 'asc' })
    expect(nextSort({ key: 'a', dir: 'desc' }, 'a')).toEqual({ key: 'a', dir: 'asc' })
    expect(nextSort({ key: 'a', dir: 'asc' }, 'a', 'asc')).toEqual({ key: 'a', dir: 'desc' })
  })

  it('starts over on another column', () => {
    expect(nextSort({ key: 'a', dir: 'asc' }, 'b')).toEqual({ key: 'b', dir: 'desc' })
  })
})

describe('sortBy', () => {
  const rows = [
    { name: 'b', n: 2 },
    { name: 'c', n: 3 },
    { name: 'a', n: 1 },
  ]
  const sorters = { name: { value: (r: (typeof rows)[number]) => r.name, first: 'asc' as const }, n: { value: (r: (typeof rows)[number]) => r.n } }
  const names = (r: readonly (typeof rows)[number][]) => r.map((x) => x.name).join('')

  it('keeps the input order without a sort or for an unknown column', () => {
    expect(names(sortBy(rows, sorters, null))).toBe('bca')
    expect(names(sortBy(rows, sorters, { key: 'gone', dir: 'asc' }))).toBe('bca')
  })

  it('sorts by the chosen column', () => {
    expect(names(sortBy(rows, sorters, { key: 'name', dir: 'asc' }))).toBe('abc')
    expect(names(sortBy(rows, sorters, { key: 'n', dir: 'desc' }))).toBe('cba')
  })
})
