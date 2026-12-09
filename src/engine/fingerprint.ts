/**
 * Engine fingerprint: a hash over the source text of src/engine, src/wcl,
 * src/bosses/<boss>/engine and src/bosses/<boss>/definition.ts, tests left out
 * (architecture 5.3, spec wcl.md 6.6). A stored report with another fingerprint is analysed again.
 *
 * The texts come from `import.meta.glob` (works under vitest and the Vite server; no `node:*`).
 */

const SOURCES = import.meta.glob(
  [
    '/src/engine/**/*.ts',
    '/src/wcl/**/*.ts',
    '/src/bosses/*/engine/**/*.ts',
    '/src/bosses/*/definition.ts',
    '!**/*.test.ts',
    '!/src/engine/test/**',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

export function engineFingerprint(bossId: string): string {
  const files = Object.entries(SOURCES)
    .map(([path, text]) => ({ path: path.replace(/^\//, ''), text }))
    .filter((f) => fingerprintIncludes(f.path, bossId))
  return fingerprintOf(files)
}

/** Whether a repository path (`src/...`) belongs to the fingerprint of that boss. */
export function fingerprintIncludes(path: string, bossId: string): boolean {
  if (/\.test\.ts$/.test(path) || !path.endsWith('.ts')) return false
  if (path.startsWith('src/engine/test/')) return false
  if (path.startsWith('src/engine/') || path.startsWith('src/wcl/')) return true
  return path.startsWith(`src/bosses/${bossId}/engine/`) || path === `src/bosses/${bossId}/definition.ts`
}

/**
 * The pure part: files in sorted path order, each as path + LF + text (CRLF → LF) + LF,
 * hashed with two 32-bit FNV-1a variants → 16 hex digits.
 */
export function fingerprintOf(files: readonly { path: string; text: string }[]): string {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  let h1 = 0x811c9dc5
  let h2 = 0x01000193 ^ 0x5bd1e995
  const feed = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i)
      h1 = Math.imul(h1 ^ c, 0x01000193)
      h2 = Math.imul(h2 ^ c, 0x5bd1e995)
      h2 ^= h2 >>> 15
    }
  }
  for (const f of sorted) {
    feed(f.path)
    feed('\n')
    feed(f.text.replace(/\r\n/g, '\n'))
    feed('\n')
  }
  const hex = (h: number) => (h >>> 0).toString(16).padStart(8, '0')
  return hex(h1) + hex(h2)
}
