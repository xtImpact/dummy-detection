import { describe, expect, it } from 'vitest'
import { engineFingerprint, fingerprintIncludes, fingerprintOf } from './fingerprint'

describe('fingerprint', () => {
  const files = [
    { path: 'src/engine/b.ts', text: 'export const b = 1\n' },
    { path: 'src/engine/a.ts', text: 'export const a = 1\n' },
  ]

  it('changes when a source text changes; order and line endings do not matter', () => {
    const base = fingerprintOf(files)
    expect(base).toMatch(/^[0-9a-f]{16}$/)
    expect(fingerprintOf([...files].reverse())).toBe(base)
    expect(fingerprintOf(files.map((f) => ({ ...f, text: f.text.replace(/\n/g, '\r\n') })))).toBe(base)
    expect(fingerprintOf([files[0], { ...files[1], text: 'export const a = 2\n' }])).not.toBe(base)
    expect(fingerprintOf([files[0], { ...files[1], path: 'src/engine/c.ts' }])).not.toBe(base)
  })

  it('selects the engine, wcl and one boss engine and definition, no tests', () => {
    expect(fingerprintIncludes('src/engine/encounter/index.ts', 'ulatek')).toBe(true)
    expect(fingerprintIncludes('src/wcl/client.ts', 'ulatek')).toBe(true)
    expect(fingerprintIncludes('src/bosses/ulatek/engine/p1.ts', 'ulatek')).toBe(true)
    expect(fingerprintIncludes('src/bosses/ulatek/definition.ts', 'ulatek')).toBe(true)
    expect(fingerprintIncludes('src/bosses/other/engine/p1.ts', 'ulatek')).toBe(false)
    expect(fingerprintIncludes('src/bosses/ulatek/screens/p1.ts', 'ulatek')).toBe(false)
    expect(fingerprintIncludes('src/engine/kit/kit.test.ts', 'ulatek')).toBe(false)
    expect(fingerprintIncludes('src/engine/test/testBoss.ts', 'ulatek')).toBe(false)
  })

  it('reads the real sources', () => {
    const f = engineFingerprint('ulatek')
    expect(f).toMatch(/^[0-9a-f]{16}$/)
    expect(f).toBe(engineFingerprint('ulatek'))
    expect(f).not.toBe(fingerprintOf([]))
    expect(f).not.toBe(engineFingerprint('nobody'))
  })
})
