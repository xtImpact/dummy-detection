# Claude skills of this project

Skills are instructions that Claude Code loads by itself when a task matches their description.
The skills of this project live in [.claude/skills/](.claude/skills/) and come with the repository,
so every Claude Code session opened in this folder has them. You can also call one by name, such as
`/add-mechanic`.

| Skill | Use it for | Files |
|---|---|---|
| [add-mechanic](.claude/skills/add-mechanic/SKILL.md) | Tracking something new in a fight (avoidable hits, kicks, add damage, any fail check), adding a panel or a pull-table column, or adding a boss | `SKILL.md` |
| [find-log-ids](.claude/skills/find-log-ids/SKILL.md) | Finding spell, debuff and NPC numbers and phase numbers in a log for `definition.ts` and the specs; checking why a mechanic finds nothing | `SKILL.md`, `scripts/find-log-ids.mjs` |
| [release](.claude/skills/release/SKILL.md) | Making a release: version, tag, the Release run, the published image | `SKILL.md`, `scripts/preflight.mjs` |
| [orchestrate](.claude/skills/orchestrate/SKILL.md) | Running a change through the role harness (architect, workers, reviewer, tester and the other roles) with this session as orchestrator; only when you ask for it. See [claude-harness.md](claude-harness.md) | `SKILL.md` |
| [patch-update](.claude/skills/patch-update/SKILL.md) | After a game patch or SimulationCraft update: moving the pinned commit, regenerating the Compare rules, new specs, catalog ids | `SKILL.md`, `scripts/check-simc.mjs`, `scripts/catalog-check.mjs` |

## add-mechanic

Takes a mechanic from idea to panel in the order the architecture expects:

1. Pin down what counts, in which phase, who is to blame, and the edges.
2. Find the numbers (with find-log-ids) and add them, the mechanic id, its place in the order list
   and the panel slug to `definition.ts`.
3. Write its section in `docs/spec/`.
4. Write the engine file with a `kit` builder (`avoidableHitsMechanic`, `interruptsMechanic`,
   `findAdds`, `phaseDamageMechanic`) or a `MechanicModule` of its own, register it, and test it
   with `makeBundle`.
5. Add a fixture in `fixtures/mechanics/`.
6. Write the selector and the panel, and register the `PanelDef`.
7. Run the type check, tests and build, then look at the `fixture` log and a real one in the dev server.

It also covers adding a boss: definition, `BossModule`, `BossScreens`, both registries and a spec file.

## find-log-ids

A script that lists the abilities and NPCs of a report with their numbers, the kinds of event they
leave (damage, cast, debuff), in how many pulls and which Warcraft Logs phases they appear, and who
cast them.

```powershell
node .claude/skills/find-log-ids/scripts/find-log-ids.mjs HTdZgcaDzBPXJjGM "stone venom" malice
```

- By default it reads only what the app stored in `data/logs/<code>/wcl/`, with no network. That
  has every name and number of the report, but events only for abilities the analysis already asks for.
- `--live` asks Warcraft Logs for the events of the matching abilities, with the keys in `.env`.
  Use it for a new mechanic, or for a log that was never opened.
- `--all` adds player spells and the report's other NPCs. `--data <dir>` (or `DATA_DIR`) points it at
  another data folder, as on a hosted server.

## release

Makes a release the way `docs/hosting.md` describes, with checks around it:

1. `node .claude/skills/release/scripts/preflight.mjs` checks the branch, a clean tree, that `main` is
   not behind GitHub, that `package.json` and the last tag agree, and that Checks passed for this
   commit. It lists the commits that become the release notes, and changes nothing.
2. Runs the type check, tests and both builds locally.
3. Picks `patch` or `minor` from the commits and asks you before tagging, since a release
   updates every hosted server within 15 minutes.
4. `npm version <bump> -m "Release %s"` on a `release/X.Y.Z` branch, a pull request that you merge with a
   merge commit, then `git push origin vX.Y.Z`.
5. Follows the Release run with `gh`, then reports the Release page and the image tag. If the
   run fails, it fixes forward with the next version instead of moving the tag.

## patch-update

Brings the Compare rules and the class catalog up to date after a patch:

1. `node .claude/skills/patch-update/scripts/check-simc.mjs` compares the pinned SimulationCraft
   commit and game version with the newest on the `midnight` branch, and reports specs whose
   priority list appeared or disappeared. It reads GitHub only.
2. Moves `SIMC_COMMIT` in `tools/simc/run.ts`, and updates `tools/simc/classes.ts`, `SPEC_IDS` and
   the spec table when specs changed.
3. `npm run update-rules`, then reviews the changes in `src/compare/rules/data`. If the format
   changed, it fixes the parser instead of editing the JSON.
4. `node .claude/skills/patch-update/scripts/catalog-check.mjs <old commit>` lists catalog spells
   whose ids changed between the old and new spell dumps.
5. Updates `NOTICE.md` and the specs, runs the checks, looks at Compare on a stored log, and asks
   whether to make a release, since servers only get new rules with one.

## Adding or changing a skill

A skill is a folder in `.claude/skills/` with a `SKILL.md`: front matter with `name` and a
`description` that says when to use it, then the instructions. Scripts and longer references go next
to it. Keep the description specific: it is all Claude sees when it decides whether to load the skill.
Tracked in git: `.claude/skills/`, and the role harness (`.claude/agents/`, `.claude/harness/`,
`.claude/settings.json`, see [claude-harness.md](claude-harness.md)). The rest of `.claude/` (local
settings, `launch.json`, the harness board) stays out of git.

Ideas for later skills:

- **write-spec**: write or extend a `docs/spec` section by the rules in `docs/spec/README.md`, with
  numbers checked against a log.
