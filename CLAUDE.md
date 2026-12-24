# Dummy Detector

A dashboard for Mythic raid logs from Warcraft Logs (for now: Ula'tek). It shows, per pull and per
player, who failed which mechanic, who sat on their defensives, how healers reacted, and how players
compare with top players of their spec. It runs locally on the Vite dev server, or hosted behind one
shared password (Docker + Caddy, `docs/hosting.md`).

See [README.md](README.md) for use and set-up, [claude-skills.md](claude-skills.md) for the project
skills, and [claude-harness.md](claude-harness.md) for the role harness (orchestrator, architect,
log analyst, workers, reviewer, tester, UI checker, clean-room auditor, docs keeper; start it with
`/orchestrate`).

## Commands

| What | Command |
|---|---|
| Dev server with hot reload (port 5190) | `npm run dev`, or the preview tool with `dummy-detector` from `.claude/launch.json` |
| Unit tests (vitest) | `npm test` |
| Type check | `npm run typecheck` |
| Type check and production build | `npm run build` |
| Hosting server bundle, then run it on 8080 | `npm run build:server`, `npm start` |
| Rebuild the Compare rules after a game patch | `npm run update-rules` (the `patch-update` skill has the whole routine) |
| Find spell / NPC IDs in a log | `node .claude/skills/find-log-ids/scripts/find-log-ids.mjs <code> [words]` |

Before saying a change works, run `npm run typecheck`, `npm test` and `npm run build`; CI
(`.github/workflows/checks.yml`) runs the same plus `build:server`. For anything on screen, also look
at it in the dev server: the log `fixture` shows the fixture data, and stored logs show real data.

## How the code is organised

`docs/architecture.md` section 5 is the full picture. In short:

| Folder | What it holds |
|---|---|
| `src/contracts` | Types only: report, boss plug-in, API, Warcraft Logs, scope. Everything may import it |
| `src/wcl` | Warcraft Logs client and log fetcher (Node, `fetch` only) |
| `src/engine` | Pure TypeScript analysis: encounter model, class catalog, survival, healing, cooldowns, `kit/` mechanic builders |
| `src/bosses/<boss>` | One boss: `definition.ts` (ids, phases, spell and NPC numbers), `engine/` (one file per mechanic), `screens/` (panels and selectors) |
| `src/server` | Node only: log store, analysis runner, live status, Compare data, hosting server |
| `src/ui` | Design tokens and primitives, documented in `docs/ui.md` |
| `src/app`, `src/overview`, `src/panels` | Shell and routes, the boss-independent panels, the panels that match `engine/kit` builders |
| `src/compare` | Compare: pure logic, rules (`rules/data` is generated), panels |
| `tools/simc` | SimulationCraft parser behind `update-rules` |
| `fixtures/` | `fixtureReport` (sample report plus `fixtures/mechanics/<mechanic id>.ts`) and `makeBundle` for engine tests |
| `docs/spec` | What every mechanic and screen does, in plain words, with exact numbers. `rulings.md` wins over a spec |

The layers may only import as `src/architecture.test.ts` allows (table in `docs/build-plan.md` 0.3).
Only the boss folder knows a boss. A new boss is one folder plus one line each in
`src/bosses/registry.ts` and `src/bosses/screens.ts`. The `add-mechanic` skill walks through it.

## Conventions

- **Spec first.** A new or changed behaviour gets its section in `docs/spec/` (plain words, tables,
  exact ids and thresholds, edges, **Open:** for what is unsure) before or with the code.
- **Engine stores facts.** Records extend `Moment` (`{ pull, t, deathsBefore }`, `t` = ms since the
  pull start) and store players and abilities as ids. Thresholds the user can change, rankings and
  texts are computed in the screens, in pure selector functions next to the panel
  (`xInScope(reports, scope)`), tested without React.
- Numbers on screen go through `src/ui/format.ts`; tests compare numbers, not formatted text.
- Spell and NPC numbers come from real logs (find-log-ids), not from memory or Wowhead alone.
- TypeScript, 2-space indent, single quotes, no semicolons, lines up to about 140. No formatter is
  configured: match the file around you.
- Comments and UI text: plain English, short and concrete.
- Engine tests use `makeBundle` / `ev` from `fixtures/bundle.ts` and `buildEncounter`. Panel and
  selector tests use `fixtureReport`.
- The code, design and texts are an independent rewrite of an earlier dashboard. Don't copy code,
  names or UI text from that app or from anything else without a compatible license. Third-party
  data goes in `NOTICE.md`.
- Commit messages: a plain sentence as the title ("Show deaths in the soak tables"), then a short
  list of what changed if needed. No `feat:` prefixes.

## Data and secrets

- `.env` holds the Warcraft Logs keys (and on a server the domain, site password and image tag).
  Never print, read out or commit it. `.env.example` lists the fields.
- `data/` (stored logs: `data/logs/<code>/meta.json`, `report.json`, `wcl/` with gzipped answers
  and `index.json`; Compare downloads) and `parity/` are git-ignored. Read them freely; don't
  delete them.
- A change to the engine changes the engine fingerprint: stored logs are analyzed again from their
  stored answers when opened, and only newly requested events are downloaded.

## Releases

`main` takes changes only through a pull request. On a `release/X.Y.Z` branch, run
`npm version patch -m "Release %s"` (or `minor`), push the branch, and merge its pull request with a
merge commit (not squash or rebase). Then `git push origin vX.Y.Z`. The tag starts
`.github/workflows/release.yml`: checks, the app image on ghcr.io, a GitHub Release. Hosted servers
switch to it by themselves (`docs/hosting.md`, "Making a release"). A push to `main` without a tag
only runs the checks. Make a release only when the user asks for one, with the `release` skill.
