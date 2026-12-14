#!/usr/bin/env node
/**
 * Whether the Compare rules are behind SimulationCraft, and what an update would change in the
 * class and spec lists. Reads GitHub only; changes nothing.
 *
 *   node .claude/skills/patch-update/scripts/check-simc.mjs [commit]
 *
 * Without a commit it looks at the newest commit of the branch that tools/simc follows.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const HEADERS = { 'User-Agent': 'dummy-detector-patch-check', Accept: 'application/vnd.github+json' }

async function get(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { ...HEADERS, ...init.headers } })
  if (!res.ok && res.status !== 206) throw new Error(`${url}: HTTP ${res.status}`)
  return res
}

// ---- What the repository pins ---------------------------------------------------------------------

const runTs = read('tools/simc/run.ts')
const pinned = runTs.match(/SIMC_COMMIT\s*=\s*'([0-9a-f]{40})'/)?.[1]
if (!pinned) throw new Error('SIMC_COMMIT not found in tools/simc/run.ts')
const branch = read('docs/spec/compare.md').match(/simulationcraft\/simc\/([\w.-]+)\//)?.[1] ?? 'midnight'

const classes = [...read('tools/simc/classes.ts').matchAll(/\{\s*class:\s*'(\w+)',\s*specs:\s*\[([^\]]*)\]\s*\}/g)].map(
  ([, name, specs]) => ({ name, specs: [...specs.matchAll(/'(\w+)'/g)].map((m) => m[1]) }),
)
const specIds = {}
for (const [, cls, body] of read('src/compare/logic/specs.ts').matchAll(/^\s*(\w+):\s*\{([^}]*)\}/gm)) {
  specIds[cls] = [...body.matchAll(/(\w+):\s*\d+/g)].map((m) => m[1])
}
const pinnedVersion = JSON.parse(read('src/compare/rules/data/Mage.json')).gameVersion

const fileOf = (name) => name.replace(/\s+/g, '').toLowerCase()
const specFile = (name) => name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()

// ---- What SimulationCraft has ---------------------------------------------------------------------

const target = process.argv[2] ?? (await (await get(`https://api.github.com/repos/simulationcraft/simc/commits/${branch}`)).json()).sha
const commit = await (await get(`https://api.github.com/repos/simulationcraft/simc/commits/${target}`)).json()
const head = await (
  await get(`https://raw.githubusercontent.com/simulationcraft/simc/${commit.sha}/SpellDataDump/mage.txt`, { headers: { Range: 'bytes=0-300' } })
).text()
const version = head.match(/World of Warcraft ([\d.]+)/)?.[1] ?? '?'

const aplFilesAt = async (sha) => {
  const listing = await (await get(`https://api.github.com/repos/simulationcraft/simc/contents/ActionPriorityLists/default?ref=${sha}`)).json()
  return new Set(listing.filter((f) => f.name.endsWith('.simc')).map((f) => f.name.replace(/\.simc$/, '')))
}
const aplFiles = await aplFilesAt(commit.sha)

console.log(`Pinned:  ${pinned}  game ${pinnedVersion}`)
console.log(`${target === process.argv[2] ? 'Given: ' : `Newest on ${branch}:`} ${commit.sha}  game ${version}  (${commit.commit.committer.date.slice(0, 10)})`)
if (commit.sha === pinned) {
  console.log('\nThe rules are up to date with this commit.')
  process.exit(0)
}

const problems = []
const known = new Set()
for (const { name, specs } of classes) {
  for (const spec of specs) {
    const file = `${fileOf(name)}_${specFile(spec)}`
    known.add(file)
    if (!aplFiles.has(file)) problems.push(`${name} ${spec}: no priority list ${file}.simc any more; remove it from tools/simc/classes.ts`)
  }
}
const prefixes = new Set(classes.map(({ name }) => fileOf(name)))
const unread = [...aplFiles].filter((f) => !known.has(f) && prefixes.has(f.split('_')[0])).sort()
// Lists that were there at the pinned commit too were left out on purpose (healers: spec compare.md 9)
const before = await aplFilesAt(pinned)
const added = unread.filter((f) => !before.has(f))
const skipped = unread.filter((f) => before.has(f))

console.log(`\nClass and spec lists (tools/simc/classes.ts):`)
if (problems.length === 0 && added.length === 0) console.log('  no change: every listed spec still has its list, and no new list appeared')
for (const p of problems) console.log(`  - ${p}`)
if (added.length) {
  console.log('  New priority lists since the pinned commit (a new spec, or a variant such as a hero-talent or PTR list):')
  for (const f of added) console.log(`    ${f}.simc`)
}
if (skipped.length) console.log(`  Still left out, as before: ${skipped.map((f) => `${f}.simc`).join(', ')}`)

const missingIds = []
for (const { name, specs } of classes) for (const spec of specs) if (!specIds[name]?.includes(spec)) missingIds.push(`${name} ${spec}`)
if (missingIds.length) console.log(`\nSpecs without an id in src/compare/logic/specs.ts SPEC_IDS: ${missingIds.join(', ')}`)

console.log(
  version === pinnedVersion
    ? '\nSame game version: an update brings SimulationCraft fixes and list changes only.'
    : `\nNew game version ${version}: update the rules, and check the class catalog against the new spell dumps.`,
)
