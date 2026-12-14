#!/usr/bin/env node
/**
 * What a SimulationCraft update changes for the class catalog's "from the dump" spells
 * (src/engine/catalog/classes/*.ts): for each such name, the ids the old and the new spell dump
 * give it, and whether the catalog has the new ones.
 *
 *   node .claude/skills/patch-update/scripts/catalog-check.mjs <old commit> [new commit]
 *
 * New commit default: SIMC_COMMIT in tools/simc/run.ts. Dumps come from data/simc-cache/<commit>/
 * (written by npm run update-rules), or are downloaded from GitHub. Changes nothing.
 *
 * The catalog may hold more ids than the dump (ids seen in logs, pet spells): only changes
 * between the two dumps matter here.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const pinned = readFileSync(join(root, 'tools/simc/run.ts'), 'utf8').match(/SIMC_COMMIT\s*=\s*'([0-9a-f]{40})'/)?.[1]
const [oldCommit, newCommit = pinned] = process.argv.slice(2)
if (!oldCommit || !newCommit) {
  console.error('Usage: node catalog-check.mjs <old commit> [new commit]')
  process.exit(1)
}
if (oldCommit === newCommit) {
  console.error(`Both commits are ${newCommit}. Give the commit the rules were built from before the update.`)
  process.exit(1)
}

async function dumpOf(commit, className) {
  const file = `${className.toLowerCase()}.txt`
  const cached = join(root, 'data', 'simc-cache', commit, file)
  if (existsSync(cached)) return readFileSync(cached, 'utf8')
  const res = await fetch(`https://raw.githubusercontent.com/simulationcraft/simc/${commit}/SpellDataDump/${file}`)
  if (!res.ok) throw new Error(`${file} at ${commit}: HTTP ${res.status}`)
  return res.text()
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const idsNamed = (dump, name) => [...dump.matchAll(new RegExp(`^Name\\s*: ${escape(name)} \\(id=(\\d+)\\)`, 'gm'))].map((m) => Number(m[1]))

const catalogDir = join(root, 'src/engine/catalog/classes')
let changes = 0
for (const file of readdirSync(catalogDir).filter((f) => f.endsWith('.ts'))) {
  const source = readFileSync(join(catalogDir, file), 'utf8')
  const className = source.match(/className:\s*'(\w+)'/)?.[1]
  const line = source.match(/From the dump:\s*([^\n]*)/)?.[1]
  if (!className || !line) continue
  const names = line
    .replace(/\([^)]*(\)|$)/g, '')
    .replace(/\.\s*$/, '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean)
  const [before, after] = await Promise.all([dumpOf(oldCommit, className), dumpOf(newCommit, className)])
  for (const name of names) {
    const was = idsNamed(before, name)
    const is = idsNamed(after, name)
    const added = is.filter((id) => !was.includes(id))
    const removed = was.filter((id) => !is.includes(id))
    if (!added.length && !removed.length) continue
    changes++
    const entry = source.match(new RegExp(`name:\\s*['"]${escape(name)}['"],\\s*ids:\\s*\\[([^\\]]*)\\]`))
    const catalog = entry ? [...entry[1].matchAll(/\d+/g)].map((m) => Number(m[0])) : []
    const toAdd = added.filter((id) => !catalog.includes(id))
    console.log(
      `${className} ${name}: dump ${was.join(', ') || '–'} → ${is.join(', ') || '–'}` +
        (toAdd.length ? `; add to the catalog: ${toAdd.join(', ')}` : '') +
        (removed.length ? `; gone from the dump: ${removed.join(', ')} (keep them if logs still show them)` : ''),
    )
  }
}
console.log(changes ? `\n${changes} catalog spell(s) changed between the dumps.` : 'No catalog spell changed its ids between the dumps.')
