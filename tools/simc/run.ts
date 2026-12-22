/**
 * `npm run update-rules [folder]`: regenerate src/compare/rules/data from SimulationCraft
 * (spec compare.md 9). Downloads the pinned commit into data/simc-cache/<commit>/ (once), or
 * reads the files by name from the given folder. The output is GPL-3.0 data from
 * SimulationCraft.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { SIMC_CLASSES } from './classes.ts'
import { generateRules } from './generate.ts'

/** Pinned commit of the `midnight` branch (rulings compare 4). Change it to update the rules. */
export const SIMC_COMMIT = 'daf8a6c74221c9e67d0d8e9a43a8a86cefb19988'
const SOURCE = `https://raw.githubusercontent.com/simulationcraft/simc/${SIMC_COMMIT}/`

const root = resolve(import.meta.dirname, '..', '..')
const outDir = join(root, 'src', 'compare', 'rules', 'data')
const cacheDir = join(root, 'data', 'simc-cache', SIMC_COMMIT)
const localFolder = process.argv[2] ? resolve(process.argv[2]) : null

async function read(path: string): Promise<string> {
  const name = basename(path)
  if (localFolder) return readFile(join(localFolder, name), 'utf8')
  const cached = join(cacheDir, name)
  if (existsSync(cached)) return readFile(cached, 'utf8')
  const response = await fetch(SOURCE + path)
  if (!response.ok) throw new Error(`download of ${path} failed: HTTP ${response.status}`)
  const text = await response.text()
  await mkdir(cacheDir, { recursive: true })
  await writeFile(cached + '.tmp', text, 'utf8')
  await rename(cached + '.tmp', cached)
  return text
}

async function writeJson(name: string, value: unknown): Promise<void> {
  const path = join(outDir, name)
  await writeFile(path + '.tmp', JSON.stringify(value) + '\n', 'utf8')
  await rename(path + '.tmp', path)
}

async function main() {
  console.log(`SimulationCraft ${SIMC_COMMIT}${localFolder ? ` (files from ${localFolder})` : ''}`)
  const generated = await generateRules(SIMC_COMMIT, SIMC_CLASSES, read)
  await mkdir(outDir, { recursive: true })
  for (const rules of generated.classes) {
    await writeJson(`${rules.class}.json`, rules)
    const specs = Object.keys(rules.specs)
    console.log(
      `${rules.class.padEnd(12)} ${String(Object.keys(rules.affected).length).padStart(4)} affected-spell lists, ` +
        `${specs.length} specs (${specs.join(', ')}), game ${rules.gameVersion}`,
    )
  }
  await writeJson('mitigation.json', generated.mitigation)
  console.log(`${generated.mitigation.ids.length} auras reduce damage taken`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
