/**
 * Enforces the import directions of docs/architecture.md 5.1 (with the rulings of section 13).
 * Every non-test source file under src/ is checked: which layers it may import, which
 * packages it may use, and that the pure layers stay pure.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, posix, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = dirname(fileURLToPath(import.meta.url))

/** The parts of `src/app` that panels outside the shell may use ("app hooks"). */
const APP_SURFACE = ['app/context', 'app/scope', 'app/links', 'app/pieces', 'app/settings']

const UI_PACKAGES = ['react', 'react-dom', 'lucide-react']

interface Layer {
  name: string
  /** boss folder for the per-boss layers */
  boss?: string
}

function layerOf(path: string): Layer {
  const parts = path.split('/')
  if (parts.length === 1) {
    if (path.startsWith('main.')) return { name: 'entry' }
    // a file directly in src/ has no layer; a bare folder name is a directory import ('../ui')
    return { name: /\.tsx?$/.test(path) ? 'root' : path }
  }
  const [top, second, third] = parts
  if (top === 'bosses') {
    if (parts.length === 2) {
      const file = second.replace(/\.tsx?$/, '')
      return { name: `bosses/${file}` } // bosses/registry, bosses/screens, bosses/mechanicOf
    }
    if (third === 'definition' || third?.startsWith('definition.')) return { name: 'boss-definition', boss: second }
    if (third === 'engine') return { name: 'boss-engine', boss: second }
    if (third === 'screens') return { name: 'boss-screens', boss: second }
    return { name: 'boss-other', boss: second }
  }
  if (top === 'compare') return { name: second === 'logic' || second === 'rules' ? 'compare-logic' : 'compare-ui' }
  return { name: top }
}

const isAppSurface = (target: string) => APP_SURFACE.some((allowed) => target.replace(/\.tsx?$/, '') === allowed)

/**
 * May a file of layer `from` import the src file `target` (layer `to`)?
 * `typeOnly`: the statement is `import type` / `export type`. Panels may take the kit's record
 * TYPES from `engine/kit` (the kit defines them), but no engine code.
 */
function mayImport(from: Layer, to: Layer, target: string, typeOnly = false): boolean {
  if (typeOnly && ['panels', 'boss-screens'].includes(from.name) && /^engine\/kit(\/|$)/.test(target)) return true
  const sameBoss = from.boss !== undefined && from.boss === to.boss
  const surface = to.name === 'app' && isAppSurface(target)
  switch (from.name) {
    case 'contracts':
      return to.name === 'contracts'
    case 'engine':
      return ['contracts', 'engine'].includes(to.name)
    case 'wcl':
      return ['contracts', 'wcl'].includes(to.name)
    case 'boss-definition':
      return to.name === 'contracts'
    case 'boss-engine':
      return ['contracts', 'engine'].includes(to.name) || (sameBoss && ['boss-definition', 'boss-engine'].includes(to.name))
    case 'boss-screens':
      return (
        ['contracts', 'ui', 'panels', 'bosses/mechanicOf'].includes(to.name) ||
        surface ||
        (sameBoss && ['boss-definition', 'boss-engine', 'boss-screens'].includes(to.name))
      )
    case 'bosses/registry':
      return ['contracts', 'boss-engine'].includes(to.name)
    case 'bosses/screens':
      return ['contracts', 'boss-screens'].includes(to.name)
    case 'bosses/mechanicOf':
      return to.name === 'contracts'
    case 'server':
      return ['contracts', 'wcl', 'engine', 'bosses/registry', 'compare-logic', 'server'].includes(to.name)
    case 'ui':
      return to.name === 'ui'
    case 'app':
      return [
        'contracts', 'ui', 'app', 'overview', 'panels', 'compare-ui', 'compare-logic', 'bosses/screens', 'bosses/mechanicOf',
      ].includes(to.name)
    case 'overview':
      return ['contracts', 'ui', 'overview'].includes(to.name) || surface
    case 'panels':
      return ['contracts', 'ui', 'panels'].includes(to.name) || surface
    case 'compare-logic':
      return ['contracts', 'compare-logic'].includes(to.name)
    case 'compare-ui':
      return ['contracts', 'ui', 'compare-ui', 'compare-logic'].includes(to.name) || surface
    case 'entry':
      return ['app', 'ui'].includes(to.name)
    default:
      return false
  }
}

/** May a file of this layer import that package (or node: module)? */
function mayUsePackage(from: Layer, specifier: string): boolean {
  const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]
  switch (from.name) {
    case 'contracts':
      return name === 'react' // types only
    case 'server':
      return specifier.startsWith('node:')
    case 'ui':
    case 'app':
    case 'overview':
    case 'panels':
    case 'compare-ui':
    case 'boss-screens':
    case 'bosses/screens':
    case 'entry':
      return UI_PACKAGES.includes(name)
    default:
      // engine, wcl, boss engine, definitions, registry, compare logic: no packages, no node:*
      return false
  }
}

/** Layers that must not call fetch (they get their data handed in). */
const NO_FETCH = ['contracts', 'engine', 'boss-engine', 'boss-definition', 'compare-logic']

function sourceFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) found.push(...sourceFiles(full))
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) && !entry.endsWith('.d.ts')) found.push(full)
  }
  return found
}

function importsOf(text: string): { specifier: string; typeOnly: boolean }[] {
  const specifiers: { specifier: string; typeOnly: boolean }[] = []
  const patterns = [
    /(?:^|\n)\s*(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      specifiers.push({ specifier: match[1], typeOnly: /^\s*(?:import|export)\s+type\b/.test(match[0]) })
    }
  }
  return specifiers
}

function violations(): string[] {
  const problems: string[] = []
  for (const file of sourceFiles(SRC)) {
    const path = relative(SRC, file).split(sep).join('/')
    const from = layerOf(path)
    const text = readFileSync(file, 'utf8')

    if (NO_FETCH.includes(from.name) && /\bfetch\s*\(/.test(text)) problems.push(`${path}: calls fetch`)
    if (from.name === 'root') problems.push(`${path}: source files belong in a layer folder`)

    for (const { specifier, typeOnly } of importsOf(text)) {
      if (/\.(css|svg|png|json)(\?.*)?$/.test(specifier)) {
        if (specifier.endsWith('.json') && !['compare-logic', 'compare-ui'].includes(from.name)) {
          problems.push(`${path}: imports data file ${specifier}`)
        }
        continue
      }
      if (!specifier.startsWith('.')) {
        if (!mayUsePackage(from, specifier)) problems.push(`${path}: may not import package "${specifier}"`)
        continue
      }
      const target = posix.normalize(posix.join(posix.dirname(path), specifier))
      if (target.startsWith('../')) {
        // outside src: only the app shell may load the fixtures (its dev-only fixture log)
        const ok = from.name === 'app' && target.startsWith('../fixtures')
        if (!ok) problems.push(`${path}: imports ${specifier} from outside src`)
        continue
      }
      const to = layerOf(target)
      if (!mayImport(from, to, target, typeOnly)) problems.push(`${path} (${from.name}) may not import ${target} (${to.name})`)
    }
  }
  return problems
}

describe('architecture', () => {
  it('keeps every import inside the allowed directions', () => {
    expect(violations()).toEqual([])
  })

  it('classifies paths into layers', () => {
    expect(layerOf('engine/kit/index.ts').name).toBe('engine')
    expect(layerOf('bosses/registry.ts').name).toBe('bosses/registry')
    expect(layerOf('bosses/ulatek/definition.ts')).toEqual({ name: 'boss-definition', boss: 'ulatek' })
    expect(layerOf('bosses/ulatek/engine/heart.ts')).toEqual({ name: 'boss-engine', boss: 'ulatek' })
    expect(layerOf('bosses/ulatek/screens/Heart.tsx')).toEqual({ name: 'boss-screens', boss: 'ulatek' })
    expect(layerOf('compare/logic/align.ts').name).toBe('compare-logic')
    expect(layerOf('compare/panels/Talents.tsx').name).toBe('compare-ui')
    expect(layerOf('main.tsx').name).toBe('entry')
  })

  it('knows the rules it enforces', () => {
    const engine = layerOf('engine/analyze.ts')
    expect(mayImport(engine, layerOf('contracts/report.ts'), 'contracts/report')).toBe(true)
    expect(mayImport(engine, layerOf('wcl/client.ts'), 'wcl/client')).toBe(false)
    expect(mayUsePackage(engine, 'node:fs')).toBe(false)
    const panel = layerOf('bosses/ulatek/screens/Heart.tsx')
    expect(mayImport(panel, layerOf('app/context.tsx'), 'app/context')).toBe(true)
    expect(mayImport(panel, layerOf('app/Shell.tsx'), 'app/Shell')).toBe(false)
    expect(mayImport(panel, layerOf('engine/kit/index.ts'), 'engine/kit/index')).toBe(false)
    expect(mayImport(panel, layerOf('engine/kit'), 'engine/kit', true)).toBe(true)
    expect(mayImport(panel, layerOf('engine/encounter'), 'engine/encounter', true)).toBe(false)
    expect(layerOf('ui').name).toBe('ui')
    expect(mayImport(panel, layerOf('bosses/ulatek/engine/heart.ts'), 'bosses/ulatek/engine/heart')).toBe(true)
    expect(mayImport(layerOf('server/handle.ts'), layerOf('bosses/registry.ts'), 'bosses/registry')).toBe(true)
    expect(mayImport(layerOf('overview/Pulls.tsx'), layerOf('server/handle.ts'), 'server/handle')).toBe(false)
    expect(mayImport(layerOf('wcl/client.ts'), layerOf('engine/analyze.ts'), 'engine/analyze')).toBe(false)
  })
})
