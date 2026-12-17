# Deferred proposals

Proposals from the whole-codebase review and simplify pass of 18 December 2026 that were **not**
applied. Each was skipped because it would change behaviour, needed facts we don't have yet, or was
a redesign larger than a cleanup. Pick them up one at a time; strike out or delete an entry when it
is done or decided against.

## Needs a fact first

1. **NSRT phase numbers in Cooldown timings** (`src/bosses/ulatek/screens/assignmentsCheck.ts`,
   spec screens.md 5.6). A note's `ph:N` is measured from the pull's Nth phase in time order
   (P1, P2, Intermission, P3). If NSRT does not count the intermission, every `ph:3` plan is measured
   from the intermission start and shows as early or late. Check with a real NSRT note that has
   `ph:3` or `ph:4` lines, then map NSRT phase numbers to phase keys in the boss definition.

## Would change behaviour

2. **Kicks beyond the limit ignore the Viper limit** (`wentOffBeyondLimit`, `restSelect.ts`). It lifts
   only the death limit, and it lives in the boss folder although it is generic. Move it next to
   `selectKicks` in `src/panels/kicks.ts` and decide whether it should lift the Viper limit too.
3. **Kick panel texts don't name the Viper limit** (`src/panels/KickPanel.tsx`: "death limit",
   "Raise max deaths"). A `useLimitsText()` hook in `src/app` that reads the scope and the boss's
   `scopeLimit` would give every panel the full limit words without each caller passing them.
4. **A failing pull-table column shows a dash** (`src/overview/pullRows.ts`, try/catch around
   `PullColumn.value`). All columns already return null for no data; removing the catch would make a
   column bug fail a test instead of hiding.
5. **One Compare filter writer** (`src/server/compare/queries.ts` `filterExpression` against
   `src/wcl/filter.ts` `filterText`). The events stay the same, but the filter text changes, so the
   Compare cache keys change and the Compare windows are downloaded once more.
6. **Raid damage labels typed by hand** (`src/bosses/ulatek/screens/layout.ts` `raidDamageLabel`).
   Building them from the ids and `report.abilities` would stop drift; the names would then come
   from the log (a small text change).

## Redesigns

7. **Three "records across nights" helpers** (`src/overview/common.ts`, `src/panels/records.ts`,
   `src/bosses/ulatek/screens/p1Select.ts`). They disagree on unknown players (`#id` collides across
   nights; `name:`/`id:` in the overview). Keep one module and one identity rule; the overview may
   not import `panels`, so the shared part would go to `src/app`.
8. **The Viper default lives in the shared scope contract** (`DEFAULT_MAX_LIMIT = 2` in
   `src/contracts/scope.ts`). Put `default` and `max` on the boss's `ScopeLimitText` and pass it to
   `scopeFromQuery` / `scopeToQuery`, so a second boss doesn't inherit 2.
9. **Hidden side channel in analysis** (`src/engine/analyze.ts` reaches the source bundle through a
   WeakMap for phase boss health and the fight name). Let `buildEncounter` put `bossPct` on the
   phases and the boss name on the encounter.
10. **Raid cooldown spells outside the class catalog** (`RAID_COOLDOWNS` in
    `src/engine/kit/raidCooldowns.ts`). Move them into `src/engine/catalog/classes/*`, so the
    patch-update check covers them.

## Speed

11. **Panels recompute on every session update.** `src/app/Shell.tsx` builds a new `reports` array
    whenever the session changes (live poll, flags, list reloads), and no panel memoizes its
    selector. Depend only on the shown reports, and wrap selectors in `useMemo`.
12. **A stored report is parsed and serialised again on every open** (`GET /api/logs/<code>`,
    `src/server/logs/routes.ts`). Send the file text through unchanged.
13. **Egg breaks are worked out twice per pull** (`src/bosses/ulatek/engine/waves.ts` repeats what
    `eggCarriers.ts` computes). Share the result per attempt.
14. **Compare cache reads and answer writes run one by one, with synchronous gzip**
    (`src/server/compare/service.ts` `windows`, `cache.ts`, `src/server/logs/answers.ts` `commit`).
    Run them in parallel (with a small limit) and use async gzip.
15. Small: `eggPlayerRows` (`eggDamageSelect.ts`) uses `find` per player and egg; a Map per egg
    would do.

## Small tidy-ups

16. The same get-or-create grouping by player name in `waveFailsSelect.ts`, `tankFailsSelect.ts` and
    `eggFailsSelect.ts` (one `rowsByName` helper), and about 14 more get-or-create loops elsewhere.
17. `goodWhenZero` (`p1Pieces.tsx`) exists, but `x > 0 ? 'bad' : 'good'` is written inline about
    14 times; move it to `src/ui` and use it.
18. Thin wrappers: `NameChip` (use `PlayerName`), `SideCard` and `WithSide` (one user each).
19. Compare: the four Casts tables repeat the same header-cell markup (a helper from
    `useSortedRows`), and `Pair` exists twice (`Casts.tsx`, `Drill.tsx`).
20. Small duplicates: the report-link regex in `src/app/api.ts` and `src/wcl/code.ts`; `roster()`
    repeating `reportOf` in `src/server/compare/service.ts`; inline roster lookups in
    `src/overview/Healers.tsx`, `healerRows.ts` and a phase label in `TopBar.tsx`; the roster
    name-spelling lookup in `soaksNote.ts` and `assignmentsNote.ts`.
21. Hand-formatted numbers left: the egg gap in ms (`EggFailsPanel.tsx`), average heals
    (`Healers.tsx`), Compare's one-decimal values (`Casts.tsx`). Tank Fails damage stays in
    millions with one decimal because the spec says so.
