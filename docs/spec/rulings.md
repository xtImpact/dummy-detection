# Rulings on open spec items

Decisions on the **Open:** items the spec writers raised. Where a ruling and a spec disagree, the ruling wins. "Keep" means: do what the old app did, so that the parity check can be exact.

## wcl.md

1. **Page cap.** Page until Warcraft Logs reports no next page. No 40-page cap; log a warning past 100 pages of one stream.
2. **`resourceActor` on damage events.** Check it against the stored baseline answers in `parity/baseline/raw`. The health sample to use is the one that describes the **target** of the damage event.
3. **Phase 1 in `phaseTransitions`.** Do not rely on it. The first phase starts at the pull start whether or not it is listed.
4. **`wipeCalledTime`.** Report-relative ms. Store it as `wipeCalledT` (ms since pull start) only when it falls inside the pull. Otherwise, and on kills, store `null`.
5. **Boss % at a phase change.**
   - The first phase has `bossPct: null` (100 % is implied, and it is not shown).
   - Use the main boss NPC only (Ula'tek: 257758), as named by `BossModule.bossNpcGameIds[0]`.
6. **Rate limits.** At most 4 requests in flight. On 429, wait and retry up to 3 times, with back-off of 2, 5 and 15 s. Point cost is not tracked.

## ulatek-rest.md

1. **Heart column in the pull table.**
   - The column sums the **amplified** heart damage of the pull's windows that pass the scope. The scope is tested at the window start: `deathsBefore` ≤ the limit and, with the switch on, not after the called wipe.
   - If no window passes, show `–`.
2. **Window phase.** The phase at window start, as proposed.
3. **Heart events.** Page them (new). Any parity difference this causes goes into `parity/accepted.md`.
4. **Keep:** an egg's first and last hit times count non-player sources.
5. **Keep:** P1 eggs first hit in the intermission are left out, and Warden damage runs to pull end.
6. **Keep:** pets are ignored for Warden sides, kicks and heart switches.
7. **Boss health:** use NPC 257758 (see wcl 5).

## ulatek-p1.md

1. **Damage events.** The request planner must fetch the same set of damage events as listed in section 3.2. That set is a parity requirement.
2. **Gore Rattle kills.** Keep the old behaviour: duplicates are not removed.
3. **A carry that matches no coil round.** Keep the "pull ended first" status.
4. **Break-cause counts and the Putrid Membrane / Rancid Yolk flags.** Keep them in the engine result; they are not shown on any screen.
5. **Warden groups.** They belong to the `wardens` mechanic, which is built in the P2 slice. Their rules stay in `ulatek-p1.md`, and the P2 builder reads them there.
6. **Regular carriers across logs ("All raid nights").** Match players by name, as before.

## encounter.md

1. **Catalog names with no id in a baseline log.** Take the ids from the SimulationCraft data that `tools/simc` writes. If a name cannot be resolved, leave it out and list it in a comment in the catalog file.
2. Keep: Create Healthstone (6201) counts as a Healthstone use.
3. Keep: the duplicate copies of events stay in, as specified.
4. Keep: a healer who was absent still gets a no-heal reaction.
5. Keep: a begincast is never cleared.
6. Keep: the 4 s emergency gap is set even when no healer is alive.
7. Keep: a player who is both tank and healer counts as a tank.
8. Keep: survival and healing never resolve pets to their owners.
9. **Stone Venom windows.** They have one definition, in the `tankDuty` mechanic, which offers them to `core/healing` through `BossModule.tankHits`.

## screens.md

1. **Number formats.** Use `docs/ui.md` / `src/ui/format.ts`. Screen goldens compare numbers, not formatted strings.
2. **Healer limits** (the egg window went with the carrier view, ruling 15). They persist in `localStorage`, one key per setting.
3. **Max-deaths stepper.**
   - Values go from 0 to 10.
   - `+` at 10 gives "any", and `−` at "any" gives 10.
   - The default is 3.
4. **Best-wipe chip.** The lowest boss % wins; on a tie, the earlier pull.
5. **Pull table tank fails.** Use the same rule as the Tank Fails panel: records whose tank was already dead are dropped. This is a deliberate change, recorded in `parity/accepted.md`.
6. **"Deaths without potion/Healthstone" column.** Dropped. It is not in the user's list.
7. **Heart dmg when all windows are filtered out.** Show `–`.
8. **Egg Damage with Intermission chosen.**
   - Show an empty state saying eggs are not tracked in the intermission.
   - The P2 and P3 tiles show the egg count, average time alive and total damage. There is no "last 3" tile for them.
9. **Falling Debris.** No list of individual hits; show a count per player, as today.
10. **Combat time for egg uptime.** With the called-wipe switch on, it stops at the called wipe.
11. **P1 "group override".** Dropped; it has no old counterpart.
12. **P2 and P3 summary strip.** Shown once per phase, above that phase's panels.
13. Keep: in the Shattering note, a player listed in several groups ends up in the last one.
14. **Class colours on dark.**
    - Dots and bars use the standard colours.
    - Player name text uses lightened variants for Death Knight, Demon Hunter, Evoker and Shaman; tokens exist for these.
15. **Egg Fails layout (user request, 2026-12-09).** The carrier uptime view is dropped, with its carry-window settings and maths. All / wave / collision are real tabs, one card each, with the "when it happens" card right beside the tab's card and showing that tab's numbers. "How fails are found" moves into a hover tooltip on a right-aligned info marker in the "Egg fails by player" header. Follow-up: the tab cards stay full width; "when it happens" is a full-width card on top whose rounds filter the wave and collision tabs (see screens 4.1). Wave Fails gets the same layout: full-width table under a round-filter card (screens 4.2).
16. **P1 soak group names (user request, 2026-12-09).** The two phase 1 soak groups are "First Soak" and "Second Soak" instead of being named after a tank. Group 1 is the group that takes the first soak of a pull (ulatek-p1.md 5.2).
17. **Assignments note (user request, 2026-12-10).** A P2 "Assignments" panel takes a pasted raid assignments note (for example a Viserio export for NSRT or MRT) and checks the P2 sides, the P2 egg carriers and the Anguished Cry kick order against the logs; its Shattering groups feed the Shattering soak check. Viserio does not publish its export, so the note is read without relying on one format (screens 5.6), each line's use is guessed and can be changed, and the reading is to be adjusted once a real export is pasted.
18. **Assignments note against a real NSRT export (user request, 2026-12-14).** The first real note showed: P1 soak lines ("Spread in Left Soak #2") were taken for P2 sides, so players landed on both sides; free-text headings ran on into the NSRT lines below; invite-list names missing from the log were read as label words; phase 1 times read as "P1 4:20" though NSRT counts them from the pull start. Fixed in screens 5.6: soak lines are not sides, a blank line ends a heading and NSRT lines take none, invite-list names count as raid members, phase 1 times show without a phase. "Tentacle(s)" no longer means the Shattering, since the note's tentacle soaks are in phase 1. NSRT phase N (N > 1) is read as the pull's Nth phase in order; no note with a later phase has been seen yet.
19. **Cooldown timings (user request, 2026-12-14).** The note's `spellid` lines are checked against new raid cooldown cast records (ulatek-rest 4.8): ±30 s to belong to the plan, ±5 s on time. Every cooldown the note names is checked, raid utility ones (Anti-Magic Zone, Darkness, Rallying Cry, Blessing of Freedom) too, not only healing ones. Logs analysed earlier need a new analysis, which downloads the casts.
20. **Hatched Vipers limit (user request, 2026-12-14).** A boss may declare its own scope limit next to Max deaths; Ula'tek's counts hatched Vipers, default 2. One Viper per egg fail Egg Fails counts (wave or collision, one per carrier); bumps hatch none (ulatek-p1 3.10). The other boss limits would share the default.

## compare.md

1. **Heart windows of a top player's kill in another log.** The engine half gets the hook, not the UI half. `BossModule.compareWindows` declares its event requests and a function that finds the windows in a fight's events. The server uses it for any log, so the UI-half `BossScreens.compareWindows` is dropped.
2. **Personal defensives.** The spell catalog marks personal defensives by spell id. Compare uses those ids, not names.
3. **Generator.** Drop the extra data for the defensive cross-check; it has no old counterpart.
4. **SimulationCraft source.** Pin it to a commit, recorded in `NOTICE.md` and in the generated files. For parity, run the old and new generators on the same downloaded folder.
5. **Paging.** Page raid deaths, player info and heart events (new).
6. **Abilities without a name in the log.** Fix: merge casts and damage by ability id.
7. **Ordinals.** Fix: 21st, 22nd and 23rd.
8. **Stats for a chosen top player.** Fix: a chosen top player outside the 15 suggestions gets a stats table too.
9. **Omnium Folio (user request, 2026-12-12).** The Talents tab shows the Omnium Folio runes of the selected pull, mine and the compared player's (moved from Casts & buffs the same day, at the user's request). Logs do not record the picks, so they are read from the runes' own damage, healing and buffs in the cast logs already loaded (no new requests); what cannot be seen that way (Overload vs Residual Energy, Empowerment, Self-Mending for non-healers, untriggered defensives) is said so rather than guessed.
