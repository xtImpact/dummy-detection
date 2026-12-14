---
name: add-mechanic
description: Add a new boss mechanic, fail check, panel, pull-table column, or a whole new boss to Dummy Detector (src/bosses/<boss>/engine and screens, docs/spec). Use this whenever the user wants to track, count, rank or flag something new from a Warcraft Logs fight — avoidable hits, missed kicks/interrupts, add or egg damage, soaks, debuff handling, tank swaps, a phase's damage — or to add a panel to a phase, or to support another raid boss, even if they only describe the mechanic in game terms ("who stood in the pools in P2?", "show who missed Malice kicks", "add the next boss").
---

# Add a mechanic (or a boss)

A boss is one folder, `src/bosses/<boss>/`, with two halves joined by its `definition.ts`:

| Half | Where | Job |
|---|---|---|
| Engine | `engine/`, one file per mechanic | `Encounter` → the mechanic's result under `report.mechanics[id]` |
| Screens | `screens/`, panels and their selectors | report + scope → what the user sees |

`docs/architecture.md` 5.4 is the contract, `docs/spec/` says what every mechanic does, and
`docs/ui.md` lists the UI primitives. Read 5.4 and the spec of the mechanic's neighbours before the
first change of a session. This skill is the working order and the checks.

The import rules are enforced by `src/architecture.test.ts`. In short, `engine/` may use
`contracts`, `engine` and its own `definition.ts`. `screens/` may use `contracts`, `ui`, `panels`,
the app surface (`app/context`, `scope`, `links`, `pieces`, `settings`), its own engine's types and
`bosses/mechanicOf`.

## 0. Pin the mechanic down

Before writing code, be clear on:

- **What counts**: a hit taken, a cast that went off, damage done to an add, a debuff kept too long.
- **In which phase**, and whether the panel should be limited to it.
- **Who is to blame**: the player hit, the side that should have kicked, the tank.
- **Edges**: player dead, pets, absorbed damage, ticks, the pull ending early, the hit that was already deadly.

If the user only named the mechanic, say what you will count and ask only what the log cannot
answer. A wrong rule shows hundreds of false fails.

## 1. Find the numbers

Use the **find-log-ids** skill (`node .claude/skills/find-log-ids/scripts/find-log-ids.mjs <code> <words>`).
It tells which number is the damage, which the debuff and which the cast, and in which phase they
happen. Then, in `src/bosses/<boss>/definition.ts`:

- `SPELL` / `NPC` / `NPC_NAME` / `SPELL_NAME_PART`: the numbers and names.
- `MECHANIC`: a new id. It is the key under `report.mechanics` and the fixture's file name.
- `P1_MECHANIC_ORDER` or `REST_MECHANIC_ORDER`: append it. The order of streams and report keys
  depends on it, and `registry.test.ts` checks the engine lists against it.
- `PANEL_SLUG`: the panel's slug, if it gets a panel. It is part of the route
  (`#/<log>/<boss>/mechanics/<phase>/<slug>`), so keep it short, lower-case and stable.

## 2. Write the spec first

Add a section to the boss's spec (`docs/spec/ulatek-p1.md` or `ulatek-rest.md`) and the panel to
`docs/spec/screens.md`. Follow `docs/spec/README.md`: behaviour in plain words and tables, exact
numbers (ids, ms, %), every edge from step 0, and **Open:** for anything unsure. The spec is the
contract that the code and its tests are checked against, and it is what makes the next boss
cheaper. A ruling on an open point goes into `docs/spec/rulings.md`.

## 3. Engine: one file per mechanic

`src/bosses/<boss>/engine/<mechanicId>.ts` exports the `MechanicModule` and its result type.

| The mechanic is… | Use (from `engine/kit`) |
|---|---|
| Damage nobody needs to take | `avoidableHitsMechanic(MECHANIC.x, { ids, nameContains })`, like `p3Avoidable.ts` |
| A cast to interrupt | `interruptsMechanic(MECHANIC.x, { cast, damageId?, sides })`, like `maliceInterrupts.ts` |
| Adds to kill | `addDamageRequests` + `findAdds({ npcGameIds, phase, lastPerWave })`, like `eggDamage.ts` |
| Damage done to an NPC in a phase | `phaseDamageMechanic(MECHANIC.x, { npcGameId, phase })`, like `p3Burn.ts` |
| Anything else | a `MechanicModule` of its own (`src/contracts/boss.ts`) |

A builder brings the shared rules with it, so use one when it fits. A module of its own has:

- `requests`: the events it needs, as `EventRequest`s (`ability`, `abilityNamed`, `meleeFrom`,
  `npcDeaths`, `damageToNpc`). Deaths, low-health hits, defensives, consumables, interrupts and
  healer casts are always fetched.
- `avoidable`: ids or name parts against which no defensive is expected.
- `fetchExtra(encounter, ask)`: only for data that isn't events, such as damage tables.
- `analyze(encounter, extra)`: walks `encounter.attempts` and each `attempt.events`, using
  `encounter.roster` (`isPlayer`, `ownerOf`, `gameIdOf`), `encounter.abilityMatches`, and on the
  attempt `phaseAt`, `phaseWindow`, `isDeadAt`, `isLethal`, `isTank`, `deathsBefore` and `moment(time)`.

The data conventions are in `docs/build-plan.md` 0.4:

- Every record that happens at a moment extends `Moment` from `attempt.moment(logTime)`.
- Players and boss abilities are stored as ids. Names come from `report.roster` and `report.abilities`.
- The engine stores raw facts only. Thresholds the user can change, rates, rankings and texts belong in the screens.

Add the module to `p1Mechanics` (`engine/p1.ts`) or `restMechanics` (`engine/rest.ts`), in the
same place as in the order list.

**Test it** next to the file, with `makeBundle` and `ev` from `fixtures/bundle.ts`, then
`buildEncounter(bundle, <boss>)` (see `waves.test.ts`). Cover a hit that counts, one that doesn't,
and each edge from step 0. Tests compare numbers and ids, not texts.

## 4. Fixture

`fixtures/mechanics/<mechanicId>.ts`: a default export of a small made-up result, typed with the
engine's result type (see `fixtures/mechanics/p3Avoidable.ts`). Use made-up ids in the comment.
`fixtures/index.ts` picks it up by file name. It feeds the panel tests and the dev log `fixture`,
so the panel can be built and seen before a real log has the mechanic.

## 5. Screens

- **Selector** in the boss's `screens/*Select.ts`: `xInScope(reports, scope)` built from
  `nightsInScope(reports, (report) => mechanicOf(report, x), scope)`, plus any counting or ranking.
  Pure functions, unit-tested without React against `fixtureReport`.
- **Panel** in the phase's file (`phase2.tsx`, `phase3.tsx`, `p1Panels`…). It reads
  `useReports()` and `useScope()` and passes rows to a ready-made panel from `src/panels`
  (`AvoidablePanel`, `KickPanel`, `DamageRanking`), or builds from `src/ui` primitives (`Card`,
  `KpiGrid`, `DataTable`, `EmptyState`: see `docs/ui.md`). Numbers go through `src/ui/format.ts`.
  Every panel has an empty state that says why it can be empty, and names the death and Viper limits
  when they hide records.
- **Register** a `PanelDef` (`{ slug: PANEL_SLUG.x, label, Panel }`) in `p1Panels`,
  `intermissionPanels`, `p2Panels` or `p3Panels` (`screens/p1.tsx`, `screens/rest.tsx`), in display order.
- Optional: a pull-table column (`PullColumn` in `p1PullColumns` / `restPullColumns`). A `linkTo`
  makes the count open that panel with the pull selected. A phase's summary strip shows counts that
  belong at the top of every panel of the phase.

## 6. Check it

Run these and read the output before saying it works:

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run build
```

`src/architecture.test.ts` catches wrong imports, and `src/bosses/registry.test.ts` catches order
lists, duplicate ids and slugs, and links to panels that don't exist. CI runs the same checks
(`.github/workflows/checks.yml`).

Then look at it. Start the dev server with the preview tool (`dummy-detector` in
`.claude/launch.json`, port 5190), or tell the user to run `npm run dev`:

1. Open the `fixture` log to see the panel with the fixture data.
2. Open a stored real log. The engine fingerprint changed, so stored logs are analyzed again on
   open, and only the newly requested events are downloaded.
3. Check a few records against Warcraft Logs (the panels link to each event).

Tell the user how many records a real log produced and show one or two, so they can tell whether
the rule matches what they saw in the raid.

## Adding a boss

1. `src/bosses/<boss>/definition.ts`: id, name, encounter id, `PHASES` (`key`, Warcraft Logs
   `wclId`, labels; find-log-ids lists the phase numbers of a log), `NPC`, `SPELL`, `MECHANIC`,
   `TANK_SIGNALS` (boss melee by NPC name, tank-only abilities), `UNAVOIDABLE_RAID_DAMAGE`, `PANEL_SLUG`.
2. `engine/index.ts`: a `BossModule` (`bossNpcGameIds`, `tankSignals`, `unavoidableRaidDamage`,
   `tankHits`, `mechanics`). Add it to `src/bosses/registry.ts`.
3. `screens/layout.ts`: a `BossScreens` (`overview`, `survival` texts, `mechanics` per phase). Add it
   to `src/bosses/screens.ts`.
4. A spec file `docs/spec/<boss>.md`, listed in `docs/spec/README.md`.
5. Add the mechanics one at a time with steps 0–6. A boss with only the shared panels (pulls,
   defensives, healers) is useful already, and it shows whether the tank signals and raid damage
   are right before any mechanic depends on them.

Nothing in `engine/`, `app/`, `overview/` or `server/` should need to change for a new boss. If it
does, the contract is missing something: say so instead of working around it.
