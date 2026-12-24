#!/usr/bin/env node
/**
 * Checks before a release, and what it would contain. Changes nothing.
 *
 *   node .claude/skills/release/scripts/preflight.mjs
 *
 * Exit code 0 when a release can be made now, 1 when something has to be fixed first.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const run = (cmd, args) => {
  try {
    return { ok: true, out: execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
  } catch (error) {
    return { ok: false, out: String(error.stderr || error.message).trim() }
  }
}
const git = (...args) => run('git', args)

const problems = []
const notes = []

const branch = git('rev-parse', '--abbrev-ref', 'HEAD').out
if (branch !== 'main') problems.push(`On branch ${branch}: releases are made from main.`)

const dirty = git('status', '--porcelain').out
if (dirty) problems.push(`Uncommitted changes (npm version refuses them):\n${dirty.split('\n').map((l) => `    ${l}`).join('\n')}`)

const fetched = git('fetch', '--quiet', '--tags', 'origin')
if (!fetched.ok) notes.push(`Could not fetch from origin: ${fetched.out}`)
const [behind, ahead] = (git('rev-list', '--left-right', '--count', 'origin/main...HEAD').out || '0 0').split(/\s+/).map(Number)
if (behind > 0) problems.push(`main is ${behind} commit(s) behind origin/main (merged pull requests?): run git pull first.`)
if (ahead > 0) problems.push(`${ahead} local commit(s) not on GitHub yet: main takes changes only through a pull request, so merge them that way first.`)

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const lastTag = git('describe', '--tags', '--abbrev=0', '--match', 'v*.*.*').out
if (lastTag && lastTag !== `v${version}`) problems.push(`package.json says ${version} but the last tag is ${lastTag}.`)

const range = lastTag ? `${lastTag}..HEAD` : 'HEAD'
const commits = git('log', '--no-merges', '--format=%h %s', range)
  .out.split('\n')
  .filter(Boolean)
  .filter((line) => !/^\w+ Release v?\d+\.\d+\.\d+$/.test(line))
if (commits.length === 0) problems.push(`Nothing to release: no commits since ${lastTag}.`)

const head = git('rev-parse', 'HEAD').out
const checks = run('gh', ['run', 'list', '--workflow', 'checks.yml', '--branch', 'main', '--limit', '5', '--json', 'headSha,status,conclusion,url'])
if (!checks.ok) notes.push(`Could not ask GitHub for the Checks runs (gh): ${checks.out}`)
else {
  const runOfHead = JSON.parse(checks.out).find((r) => r.headSha === head)
  if (!runOfHead) notes.push('No Checks run on GitHub for this commit yet (not pushed?); the release runs the checks itself first.')
  else if (runOfHead.status !== 'completed') notes.push(`The Checks run of this commit is still ${runOfHead.status}: ${runOfHead.url}`)
  else if (runOfHead.conclusion !== 'success') problems.push(`The Checks run of this commit ended in ${runOfHead.conclusion}: ${runOfHead.url}`)
  else notes.push('Checks passed on GitHub for this commit.')
}

const [major, minor, patch] = version.split('.').map(Number)
console.log(`Version now: ${version} (last tag ${lastTag || 'none'})`)
console.log(`  patch → ${major}.${minor}.${patch + 1}   minor → ${major}.${minor + 1}.0`)
console.log(`\nCommits since ${lastTag || 'the start'} (${commits.length}), which become the release notes:`)
for (const line of commits) console.log(`  ${line}`)
if (notes.length) console.log(`\nNotes:\n${notes.map((n) => `  - ${n}`).join('\n')}`)
if (problems.length) {
  console.log(`\nFix first:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
console.log('\nReady for a release.')
