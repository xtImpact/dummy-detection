# Screens

What every screen of Dummy Detector shows and how each number on it is derived from the report. Source of truth for the behaviour: the old app at `D:\eggdashboard` commit `b9d6de8`, rearranged into the screens of `docs/architecture.md` sections 7 and 8. Where the new arrangement needs a rule the old app did not have, the rule is marked **New:**. Unsure points are marked **Open:**.

Record contents (what a survival record, an egg carrier record, a heart window … holds and how the engine finds it) are defined in `encounter.md`, `ulatek-p1.md` and `ulatek-rest.md`. This file only says how the screens filter, combine, sort and format them.

---

## 1. Conventions used by every panel

### 1.1 Scope

Every Overview and Mechanics panel works on the **records in scope**. A record is in scope when all of these hold:

| Filter | Rule | Default |
|---|---|---|
| Night | The record belongs to the open log, or to any stored log in "All raid nights". | – |
| Pull selection | No pull chosen = every pull. Otherwise the record's pull number is in the chosen set. In "All raid nights" there is no pull selection. | all pulls |
| Max deaths | The record's `deathsBefore` is **less than or equal to** the limit. "Any" = no limit. | 3 (old app: 4) |
| Boss limit | **New.** For a boss with its own limit (Ula'tek: **max hatched Vipers**, spec ulatek-p1.md 3.10), the record is left out when more of the pull's limit events than the limit lie **strictly before** its `t`. "Any" = no limit. Query `limit=<n>` or `limit=any`; absent = the default. A sidebar stepper under Max deaths, shown only for such a boss. Wherever a panel names the death limit (tile sub-lines, subtitles, empty states), it names this limit with it: "up to 3 deaths and 2 hatched Vipers", "no death limit, up to 2 hatched Vipers", "up to 3 deaths, any hatched Vipers". | 2 |
| Called wipe | **New.** When the switch is on and the pull has a called-wipe time, the record is left out if its `t` is **greater than** that time (a record exactly at the called-wipe time stays). Pulls without a called wipe are unaffected. | on |
| Phase (Overview only) | See each panel. | all phases |

`deathsBefore` is the number of player deaths in the pull strictly before the record's moment (engine rule). Some records use a different moment for this count; the panel sections say so (heart windows: window start; Warden and P3 summaries: start of that phase; uncollected eggs: 5 s before the round's first pickup, set by the engine). The filter never recomputes it: it compares the stored value.

Panels that aggregate derived objects (collision incidents, kick sides, group tables) filter the underlying records first and build the objects from what passed.

**Phase of a moment** (used by the phase filter and the Heart phase column): the phase whose start is the latest one at or before the moment, from the pull's phase list (P1 = WCL phase 1, P2 = 2, Intermission = 3, P3 = 4). A pull with no phase information is in P1.

### 1.2 Order of records across nights

Every table column that shows a value can be sorted by clicking its header (first click: largest first, but names A first and pull times, switch delays and gaps smallest first; a second click turns it round; empty values always last). The "Sort:" rules in this file give the order before any click. A "you / them" cell in Compare sorts by your value.

When records of several nights are listed together, the default order is: newest night first (by log start), then pull number ascending, then `t` ascending. This is the order of every drill-down list unless a section says otherwise. Comparing player names means alphabetical order using the browser's locale comparison. A sort rule listed as "A desc, then B, then name" ends with the stated last key; if the rule has no name key, remaining ties keep the order of first appearance in the default record order.

### 1.3 Number formats

| What | Format |
|---|---|
| Pull duration | `mm:ss`, whole seconds truncated, minutes zero-padded to two digits (73 min → `73:05`). |
| Moment inside a pull | `mm:ss.mmm` from `t` (negative shown as `00:00.000`), e.g. `03:12.450`. |
| Damage | ≥ 1,000,000: millions with two decimals and `M` (`1.23M`). ≥ 1,000: thousands rounded to a whole number and `k` (`369k`; 999,600 gives `1000k`). Below: the whole number. |
| Damage in the untanked-hit line of Tank Fails | millions with one decimal and `M`. |
| Integer percent | `round(part / whole × 100)`; 0 when the whole is 0 unless the section gives another value. |
| One-decimal percent | `round(part / whole × 1000) / 10`, always printed with one decimal; 0.0 when the whole is 0. |
| Average | arithmetic mean rounded to a whole number; "none" when there are no values. |
| Median | middle value of the sorted list; for an even count the rounded mean of the two middle values; "none" when empty. |
| Reaction or delay in seconds | ms / 1000 with two decimals and ` s`; none → a dash. |
| Short duration | below 60 s: seconds with one decimal and ` s`; otherwise whole minutes, `m`, and the remaining seconds rounded and zero-padded to two digits, `s` (`2m 05s`). |
| Time since the last pull | not finite or negative → dash; < 1 min → "just now"; < 60 min → rounded minutes ago; < 24 h → whole hours plus the rounded remaining minutes (minutes left out when 0); otherwise whole days ago, singular for 1. |
| Counts in tables | a count above 0 is shown with a times sign (`3×`) in the panel's colour for that column; 0 is shown dim, without the sign. |
| Boss % | one decimal and `%`. A kill shows `0.0%`. |

**Open:** `docs/ui.md` defines `formatDamage` with one decimal for thousands below 10k (`4.5k`), a billions unit and carry into the next unit (`999,700 → 1.00M`). The old app shows `5k`, `1000k` and has no billions. Screen goldens compare numbers, not strings, so either is acceptable; decide which one the panels use.

### 1.4 Tones

A value is shown in one of four states: **good**, **warning**, **bad**, or **neutral**; **info** marks neutral facts that deserve attention (phase-limited data, a group, an external). The thresholds are given per number. "Good when 0" means good at 0 and the stated other tone above 0.

### 1.5 Links to Warcraft Logs

All links are built in the UI from the log code, the pull's fight id, the pull start (log time) and the record's `t`. Base: `https://www.warcraftlogs.com/reports/<code>?fight=<fightId>` followed by `&name=value` parameters. `start` and `end` are **log times** in ms (pull start + `t`), clamped to the pull (`start ≥ pull start`, `end ≤ pull end`) unless a row says "not clamped". Replay `position` is ms since pull start, floored, never below 0.

Most records offer two links: **events** (a filtered event list) and **replay** (the replay a little before the moment).

| Link | Parameters |
|---|---|
| Pull | none (the fight only) |
| Player hits around a moment | `type=damage-taken`, `view=events`, `source=<player actor id>`, `start = moment − 3 s`, `end = moment + 3 s` |
| Replay before a moment | `view=replay`, `position = t − 3000` |
| Raid damage in a span | `type=damage-done`, `start`, `end` (floored) |
| One ability's hits | `type=damage-taken`, `view=events`, `ability=<id>`, moment ± 3 s |
| Soak aura | `type=auras`, `ability=<Soul Constrictor id>`, `view=events`, `start = moment − 2 s`, `end = moment + 4 s` |
| Add damage | `type=damage-done`, `target=<add actor id>`, `start = add's first hit`, `end = add's last hit + 1` (not clamped) |

Which link each record uses:

| Record | Events link | Replay |
|---|---|---|
| Survival (defensive) record | player hits, the player | moment − 3 s |
| Healer emergency | player hits, the victim | moment − 3 s |
| Tank-hit window (healers) | player hits around the window start, the tank | window start − 3 s |
| Egg fail (wave or collision) | player hits, the player | moment − 3 s |
| Collision incident | the links of its first record | same |
| Egg pickup | player hits, the carrier, window `pickup ± max(3 s, carry duration)` | pickup − 3 s |
| Uncollected egg | player hits, the player, window `round start ± 8 s` | round start − 11 s |
| Wave fail | player hits, the player | moment − 3 s |
| Stone Venom fail | player hits, the tank | moment − 3 s |
| Tentacle aggro fail | player hits, the killed player | moment − 3 s |
| Rattler Slam / Unchecked Rage | one ability's hits (the damage ability of that mechanic) | moment − 3 s |
| Soak (P1 and Shattering) | soak aura | moment − 3 s |
| Heart window | raid damage from window start to window end | window start − 3 s |
| Warden pull summary | raid damage from P2 start to pull end | P2 start − 3 s |
| P3 pull summary | raid damage from P3 start to pull end | P3 start − 3 s |
| Avoidable hit, Blight Vein overlap | player hits, the player | moment − 3 s |
| Interrupt (kick) | player hits, the kicker | moment − 3 s |
| Cast that went off | if the mechanic names a damage ability: `type=damage-taken`, `ability=<damage id>`; else `type=casts`, `hostility=1`. Window `moment − 2 s` to `moment + 5 s` | moment − 3 s |
| Add (egg) | add damage of that add | add's first hit − 3 s |

### 1.6 Common pieces

- **KPI tile**: a label, one big value, one muted line under it, an icon, a tone. Panels have a row of up to four tiles.
- **Moment line** (each line of a drill-down): in "All raid nights" a tag with the night's date (`YYYY-MM-DD`; the Healers lists use the night's display name instead); the pull ("Pull 7", or a panel-specific label); the moment time; the panel's facts as small pills; on the right the events and replay links.
- **Deaths badge**: when the record's `deathsBefore` is above 0, a neutral pill meaning "after N death(s)" (singular for 1).
- **Player name**: a dot and the name in the class colour (section 9); white when the class is unknown.
- **Drill-down**: clicking a player row (or a window row) unfolds a box under it with that row's records as moment lines. Rows without records to show are not clickable. Which rows are open is forgotten when the panel is left.
- **Sub-filter segment**: a small segmented control; each option may carry a count. Unless a section says otherwise it filters only the drill-down lists, never the table rows.
- **Group tables**: a mechanic split by player groups shows one small table per group, titled with the group's name (when the name is a tank's name the tank part is in that tank's class colour), plus one table for players in no group when there are any. Without any groups, a single table for everyone.
- **Empty state**: a centred title and one line. Every panel has one; its meaning is given per panel. A panel-level empty state replaces the table; group tables show a short note instead ("nothing in this group", in good tone where nothing is a good thing).
- **Phase tag**: Defensives and Healers show an info pill naming the phase when the phase filter is not "all".
- Tiles and empty states that mention the death limit show the current limit ("up to N deaths"); with "any" they say there is no limit.

### 1.7 User settings

| Setting | Where | Range, step | Default | Kept |
|---|---|---|---|---|
| Pull selection | sidebar chips | set of pull numbers | none = all | URL `pulls` |
| Max deaths | sidebar stepper | 0–25 in steps of 1, plus "any" | 3 | URL `deaths` (absent = 3, `any`) |
| Stop at called wipe | sidebar switch | on/off | on | URL `wipe` (absent = on, `off`) |
| Overview phase | top bar row 3 | All, P1, P2, Intermission, P3 | All | URL `phase` |
| Follow latest pull | live strip | on/off | on when a live log opens | session |
| Healer instant-death limit | Healers, emergencies | 0–5 s, step 0.1 | 0.5 | panel (old: reset when the panel is left) |
| Healer cast limit | Healers, emergencies | 0.1–5 s, step 0.1 | 1.7 | same |
| Shattering groups note | Shattering Soaks | free text | empty | browser storage, survives reloads; empty text removes it |
| Sub-filters, view switches | per panel | – | per panel | panel only |

The two egg values are linked: raising min above max raises max to the same value; lowering max below min lowers min. Typed values are rounded to whole seconds and clamped. The two healer values are linked the same way (instant ≤ cast), rounded to tenths and clamped. Each pair shows a reset control only while it differs from its defaults.

**Open:** the old app forgot the egg and healer values when the panel was left (and the old max deaths was remembered per tab). Keeping them for the browser session would be friendlier; nothing in the architecture decides it.

The stepper for max deaths: plus and minus buttons, and the number can be typed. **Open:** how "any" is reached on the stepper (for example a step above 25, or a separate choice) is not decided by the architecture.

---

## 2. Shell

### 2.1 Home screen (`#/`)

- Title of the app and one primary button that opens the connect dialog.
- Any errors (last log that failed to open, archive list failure, archive action failure) as red boxes under the title.
- While the list loads: a short loading line. With no stored logs: an empty state meaning "no logs yet; connect a Warcraft Logs report with Mythic Ula'tek pulls".
- Otherwise a heading for raid nights and one card per stored log. Order: the followed live log first, then newest log start first.
- Each card: the night's date as weekday (short), day, month (short), year in British order (e.g. "Tue 8 Dec 2026"); a pulsing LIVE badge when it is the followed log and live; the display name (the log's label, else title, else code) in muted text; on the right the pull count ("1 pull" / "N pulls") and the best result; below, the archive line (2.6). Clicking the card opens the log.
- Best result: "Kill" when any pull is a kill; otherwise "best" and the **lowest** end-of-pull boss % of all pulls with one decimal; nothing when there are no pulls.
- With more than one stored log, a last card opens "All raid nights" and shows the sum of all pull counts.

### 2.2 Connect dialog

- Opens from the home screen and from the sidebar. Closes with its close button or Escape.
- One text field (focused, prefilled with the code of the log on screen, if any) accepting a full Warcraft Logs link or a bare code. Accepted: the part after `reports/` in a link, or the whole trimmed input, when it is 10–24 letters and digits. Otherwise an inline error meaning "enter a valid report link or code" and nothing is sent.
- A short explanation: all Mythic Ula'tek pulls are loaded; a log from today whose last pull ended at most 45 min ago is followed live with a check every 30 s and opens on the latest pull; stored logs are deleted 30 days after they were last opened unless pinned.
- Submitting shows a busy state on the button. If the log is already stored, it just opens. Otherwise it is downloaded and analysed; on success the dialog closes and the log opens on Overview / Pulls. On failure the error text appears in the dialog (a log with no Mythic pulls of the boss gives an error meaning "this report has no Mythic Ula'tek pulls yet").
- Closing the dialog while it is busy: the download goes on; when it finishes, the log joins the stored list but does not open.

### 2.3 Opening a log, checking for new pulls

- Opening a stored log shows the stored analysis at once and in the same moment asks the server for the log's live status. While that check runs the top bar shows a "checking for new pulls" pill.
- The stored copy is up to date when its pull count and the end time of its last pull both equal the status's. Then nothing is downloaded and the log's 30-day expiry restarts (the server marks it opened). If the stored analysis was made by an older engine, it is re-analysed from the stored answers in the background; the top bar shows an "updating analysis" pill until the new report replaces the old one; the old one stays on screen meanwhile.
- Otherwise the log is analysed again (new pulls are downloaded) and replaces the stored copy.
- Check failure with a stored copy: the stored copy stays on screen with a red line meaning "could not check for new pulls: <reason>". Failure without a stored copy (an unknown code typed into the address): back to home with the error shown there.
- A log deleted in this page session cannot be reopened by going back in the browser history; going there returns home with an error meaning "you deleted this log; connect it again".
- **Check for new pulls** button (top bar, row 1): shown for a single open log when no check is running, the log is not still loading, and it is not the live log on screen. It runs the same check again.
- While a log that is not stored yet is loading, the main area shows a "connecting to the report" message and the top bar shows "connecting" instead of the log name.

### 2.4 Live log

- A log is **live** when the status says so (rule in `wcl.md`: from today and the last pull ended at most 45 min ago). When a log is opened and its status is live, it becomes the **followed** log. Only one log is followed; following another replaces it.
- While the followed log is live, the app asks for its status every 30 s. Only one check runs at a time: a tick that finds a check still running is skipped. A tick whose answer has the same data version as the previous answer only updates the status (minutes since the last pull etc.). A different version with at least one pull triggers a new analysis, which replaces the report on screen. Failed ticks are silent (the next tick retries). Polling stops once a status says the log is no longer live.
- Live strip (under the top bar, shown while the followed log is on screen):
  - State: pulsing good badge meaning "live, synced every 30 s", or a warning badge meaning "log ended (more than 45 min ago), live updates off".
  - Last pull: its number, then "kill" or its boss % with one decimal (when known), then the time since the last pull (1.3).
  - **New: Follow latest pull** switch. On: the pull selection is only the newest pull and moves to each new pull as it arrives. Touching a pull chip turns it off. A live log opens with it on. When the log ends, the switch keeps its state (the view does not change under the user).
  - A refresh button: a forced check (bypassing caches) that waits for a running check to finish first; it shows a busy state and errors appear as the red line of 2.3.
- Sidebar: the followed log has its own entry above the others: live state with a pulsing dot (or ended, with a static amber dot), pull count, display name, and "last pull <time since>" or "ended (<time since>)". Clicking opens it; a close button stops following it (and goes home if it was on screen). The followed log stays followed when the user browses other logs.
- Deleting the followed log stops following it first.

### 2.5 Sidebar

From top to bottom:

1. Brand: app name and "<boss> Edition"; clicking goes home.
2. **Pulls** block (hidden on Compare). Folded: one line meaning "all N pulls" or "K of N pulls". Unfolded: one chip per pull number, all off by default; kill pulls and the best wipe are marked. Clicking toggles a chip; shift-click selects the run of chips from the last clicked chip to this one; a clear link turns all off. No chip on = all pulls. In "All raid nights" the block shows only a line meaning "all pulls of N nights", without chips. **New** (architecture 8.3).
   - Best wipe: the non-kill pull with the lowest end-of-pull boss %. **Open:** tie-break for equal boss % (suggest the earlier pull).
3. **Max deaths** stepper (hidden on Compare).
4. **Stop at called wipe** switch (hidden on Compare).
5. **Logs**: the connect button; the followed live log (2.4); an entry for "All raid nights" with the total pull count of all stored logs; one row per stored log, newest log start first. A row shows the date as `YYYY-MM-DD`, the pull count, the display name, and the archive line. The row of the log on screen is highlighted.
6. Footer: whether live sync is on, and the date (`YYYY-MM-DD`) of the newest analysis among the stored logs (the open live log's analysis time when it is on screen).

Below 1100 px wide the sidebar collapses to icons (architecture 7).

### 2.6 Archive line (home card and sidebar row)

- Left: the expiry text. Pinned (or no expiry date): "kept". Otherwise `days = ceil((expiry − now) / 24 h)`; `days ≤ 1` → "deleted within a day", else "deleted in <days> days". Pinned text is in the accent colour, others dim.
- Right: a pin toggle (filled when pinned; its tooltip says pinning keeps the log past 30 days and unpinning makes it expire 30 days after last opening) and a delete button.
- Delete asks inline: the line turns into a question with a delete and a cancel button. Confirming deletes the log's report and stored answers; if it was on screen, the app goes home (replacing the history entry).
- Without the local server's archive data (no entry for a log) the line is absent.

### 2.7 Top bar

- Row 1: "<boss> Mythic", a slash, the display name of the open log (or "All raid nights (N)" with N stored nights); a pill with the pull count (sum over the shown nights); the checking / updating pills; the check-again button; **New:** a pill meaning "K of N pulls" while a pull selection is active (not on Compare).
- Row 2: category switch Overview · Mechanics · Compare.
- Row 3: panels of the category (architecture 8.2). Overview shows the phase filter after the panel names for every panel except Pulls. Mechanics shows the phase switch first; phases that no shown pull reached are dimmed but clickable. Each category remembers its last panel for the session; a log opens on Overview / Pulls.
- The browser tab title: "Dummy Detector – Ula'tek Edition" while a log is open, "Dummy Detector" on home.

### 2.8 All raid nights

- Shows every stored log together. Records of all nights are pooled; lists use the order of 1.2 and moment lines carry the night tag.
- No pull chips (2.5). Max deaths, called wipe and the phase filter apply.
- The pull table gets a Night column (3.1). A link from it into a Mechanics panel switches to that log with that pull selected.
- Group-based panels (soaks, P2 groups) take their groups from the **newest** night that has them (details per panel).

### 2.9 Loading and failure inside a log

- Before the stored list has loaded: a loading message in the main area.
- The stored list failed and there is nothing to show: the error in a red box.
- An archive action failed (pin, delete, background re-analysis): a red box at the top of the main area (and on home).

---

## 3. Overview

### 3.1 Pulls

One table, one row per pull in scope of the pull selection (all pulls of the shown nights when nothing is selected). A pill in the header counts the rows. Order: night newest first, then pull number ascending.

Columns (architecture 8.4):

| # | Column | Value |
|---|---|---|
| 0 | Night (All raid nights only) | the night's date `YYYY-MM-DD` |
| 1 | Pull | the pull number; a kill marker on kills; a small marker on pulls with a called wipe (**New**); a link icon to the pull on Warcraft Logs (link "Pull" of 1.5) |
| 2 | Boss % | at the end of the pull, one decimal; kills `0.0%` |
| 3 | Duration | `mm:ss` of pull end − pull start |
| 4 | Egg fails | count of egg-fail records **of the wave kind** of that pull in scope (max deaths, called wipe). Collisions and single splash bumps do not count. Above 0: warning tone and a link to `mechanics/p1/egg-fails?pulls=<n>` (in All raid nights also switching to that log). 0: dim |
| 5 | Tank fails | count of tank-fail records of that pull in scope in the **general set**: every kind except Unchecked Rage, and Stone Venom only when lethal. Above 0: bad tone and a link to `mechanics/p1/tank-fails?pulls=<n>` |
| 6 | Heart dmg | sum of the heart damage (as logged, i.e. including the 2× amplification) of the pull's heart windows in scope (moment = window start); a dash when no window of the pull is in scope |
| 7+ | → P2, → Intermission, → P3 | one column per phase after the first that any shown row reached: the boss health when that phase began (`PullSummary.phases[].bossPct`), one decimal with `%`; a dash when the pull did not reach the phase or the value is unknown |

- Rows are not filtered by max deaths; only the counts in the boss columns are.
- **Parity note:** the old overview counted tank fails **without** dropping records whose responsible tank was already dead, while the Tank Fails panel drops them (4.3). The old egg-fail column also counted only the wave kind.
- **Open:** keep that difference, or drop records with a dead tank in the pull table too? The new link from the count into Tank Fails suggests the two numbers should match.
- **Open:** the old table also had a column counting deaths (survival records of the death kind, in scope) of players who used neither a healing potion nor a Healthstone anywhere in that pull; bad tone above 0. It is not in the architecture's column list. Dropped unless the user wants it back. The old Wave Fails column is dropped by decision.
- Empty state: no pulls (meaning: nothing stored for this filter; connect another report).
- Subtitle meaning: every pull with boss %, duration and fails counted up to the death limit.

### 3.2 Egg Damage

Combines the old three egg-damage tabs. Data: the add-damage records of the egg mechanic (`eggDamage`), one record per egg: its phase group (P1 eggs = Blightscale Spawn, P2 eggs = Blightscale Spawn and Blightscale Clutch, P3 eggs = Slithering Clutch), name, wave number, a "among the last of its wave to die" flag, alive time (first hit to last hit), and damage per player. The moment is the egg's first hit.

**Phase filter mapping (New):** All = every egg; P1, P2, P3 = the eggs of that phase group (the group, not the phase at the moment). Intermission = no eggs (empty state). **Open:** whether Intermission should hide the panel's phase option instead.

#### KPI tiles (old P1 tab; apply to the eggs in scope of the chosen phase)

| Tile | Value |
|---|---|
| Eggs | number of eggs; muted line: in how many pulls (distinct night + pull) |
| Average time alive | sum of alive times / number of eggs, in seconds with one decimal; a dash when none |
| Last 3 per wave | the same over eggs flagged as among the last of their wave; a dash when none |
| Damage to eggs | sum of every player's damage over the eggs, damage format |

**Open:** the old P2 and P3 egg tabs had no egg tiles (they showed their phase's summary strip, 5.1 and 7.1). Showing the tiles above for every choice is the suggestion; the "last 3" tile is meaningful only for P1 and could be hidden for P2/P3.

#### Views (sub-filter; changes the table, unlike the drill-down-only rule of 1.6)

| Phase | Views (first is the default) | Count on each option |
|---|---|---|
| P1 | All eggs · Last 3 per wave (eggs with the "last" flag) | eggs in that view |
| P2 | All eggs · Blightscale Spawn only · Blightscale Clutch only (by egg name) | same |
| P3 | none | – |
| All | **New:** a per-phase summary (one line per phase group: eggs, pulls, average time alive, damage) above the player table over all eggs | – |

#### Player table

One table titled with the view's name; pills: number of eggs in the view, number of pulls ("1 pull" / "N pulls").

Rows are built per pull (night + pull): for each pull that has eggs in the view, the players **present in that pull** (pull roster; if the pull has no roster, everyone who hit one of its eggs) each get an entry: eggs in that pull, eggs the player hit (damage > 0 on it), the player's damage on them. Per player, over their entries:

| Column | Value |
|---|---|
| Player | name |
| Eggs hit | sum of eggs hit; dim at 0 |
| Of eggs | `round(eggs hit / eggs in the pulls the player was in × 100)` %, 0 when none |
| Damage | sum, damage format |
| Average per pull | damage / number of entries (pulls the player was in that had eggs), damage format |

Sort: damage desc, then eggs hit desc, then name. Players present but hitting nothing are listed with 0.

Drill-down: one line per entry, newest night first then pull ascending, labelled with the pull only (no time); a pill "hit X of Y eggs" in good tone when all, warning when some, bad when none; the damage. Links: those of the pull's first egg in the view (add damage of that egg; replay first hit − 3 s).

Under the table a note meaning: damage includes what shields absorbed and what pets did; the percentage counts the eggs of the pulls each player was in; then the total damage of all eggs in the view.

Empty state (no eggs at all for the chosen phase in scope): no egg took damage in the pulls and deaths of the filter.

### 3.3 Heart

The old Heart phase tab, extended to every phase. Data: heart windows (`heart`), one per Venomous Heart window: pull, window number in the pull, start `t`, duration, `deathsBefore` at the window start, the first player to switch and their spell and time, totals (heart damage, boss damage, effective = heart + boss, other targets, Falling Debris hits) and per-player rows (heart damage, boss damage, effective total, other damage, heart share %, debris hits, switch delay, first spell and whether it was a direct or an area cast, dead at window start, time from window start to death). Engine meanings are in `ulatek-rest.md`.

Scope: a window is in scope by its own `deathsBefore` and its start `t` (max deaths "at heart start"). **New:** the window's phase is the phase of its start moment; the phase filter keeps windows of that phase. The kill log has windows in P2.

Order of windows: newest night first, pull ascending, window number ascending.

Per player-window entry, two derived flags:
- **died before doing anything**: the player has a death time in the window, and effective + other damage + debris hits are all 0, and there is no switch delay. Such a player is listed with the death but treated as absent (below).
- **no direct cast**: the window has a first switcher, the player is not "died before doing anything", has no switch delay and was not dead at the window start. (For a "died before doing anything" player the window's first switcher is treated as none, so the flag is false.)

#### KPI tiles

| Tile | Value | Tone |
|---|---|---|
| Heart windows | number of windows in scope; muted: total Falling Debris hits | good when > 0, else neutral |
| Average effective damage per window | `round(total effective / windows)`, damage format; muted: total effective, noting heart counts double | good |
| Heart share | one-decimal percent of total heart damage over total effective; muted: heart total and other-target total | good ≥ 75, else warning |
| Average switch delay | average of all non-empty switch delays over all entries (rounded ms), delay format (0 → `0.0 s`, else `+X.XX s`); muted: the number of "no direct cast" entries, or that there is no cast data | none → neutral; ≤ 1200 ms good; ≤ 2500 warning; else bad |

An info note explains (meaning only): Warcraft Logs already includes the +100 % taken on the heart in its numbers, so totals are heart (2×) plus boss (1×); the switch delay is the time from the first raid member's cast on the heart (begin-cast time for cast-time spells) to the player's first direct or targeted area/cone cast that hit the heart; passive trinkets and procs do not count.

#### Views (sub-filter changes the content; counts on the options)

**Player ranking** (default; count = player rows). One row per player over all their entries:

| Column | Value | Tone |
|---|---|---|
| Player | name | |
| Windows | entries that are not "died before doing anything" (`N×`) | |
| Average switch delay | average of the player's non-empty delays; second line: "N× first" when any delay is exactly 0, the maximum delay, and the "no direct cast" count when > 0. Without any delay: a bad pill with the no-cast count if > 0, else a dash | delay tones of the tile but ≤ 1000 good, ≤ 2500 warning, else bad |
| Heart (2×) | sum of heart damage | |
| Raw heart | heart sum / 2 | |
| Boss (1×) | sum of boss damage | |
| Total | sum of effective damage (bold) | |
| Average per window | `round(total / windows)`, 0 when windows is 0 | info colour |
| Heart share | one-decimal percent heart / total | good ≥ 75, warning ≥ 55, else bad |
| Debris / adds | a warning pill with debris hits when > 0, then other-target damage (dash when 0; warning colour above 1,000,000) | |

Sort: total desc, then name.

Drill-down (player): one line per entry in window order, labelled "pull N · heart #W" and the window start time; a pill with the switch delay (good ≤ 1000, warning ≤ 2500, else bad), "first" when 0, the first spell and an area/cone mark; or "dead" when dead at start; or a bad pill "no direct cast on the heart" when the flag is set; a death pill when the player died in the window: seconds after start with one decimal and the share of the window as `round(died after / max(duration, 20 000) × 100)` %; a pill with the effective total; heart damage with its share and boss damage; other-target damage when > 0; debris hits when > 0; deaths badge. Links of the window.

**By pull / window** (count = windows). One row per window: "pull N · heart #W", start time and duration in seconds (one decimal), effective total pill, heart share pill (`heart / effective × 100` with one decimal, `0.0` when effective is 0), first-switch pill (player and spell) when known, debris pill when > 0, deaths badge, links. **New:** a phase tag on each row (the window's phase). Unfolds into a table of the window's player rows in stored order:

| Column | Value |
|---|---|
| Player | name, plus the death pill as above |
| Switch delay and first spell | delay (tones as above), "first" mark when 0, the first spell with an area/cone mark; else "dead" when dead at start; else "no direct cast" (bad) when the window has a first switcher; else a dash |
| Heart (2×), Boss (1×), Total | damage format |
| Heart share | the stored per-player share, one decimal |
| Other targets | damage format, dash when 0 |

Empty state: no heart window in scope (meaning: within the pulls and the death limit counted at heart start, no window was reached; raise the limit or widen the selection).

**Open:** the engine also stores every Falling Debris hit as an avoidable-hit record; the old screen only showed the per-window counts. Listing the individual hits (who, when) here is possible but not decided.

### 3.4 Defensives

Old "Def CD / Pot / HS" tab. Data: survival records (`encounter.md`): one per unavoidable drop below 35 % HP or per death, with: kind (drop or death), the triggering ability, HP %, whether a defensive was active, which ones, whether a healing potion or Healthstone was used at the drop, whether **any** of these was used ("used something"), which defensives were ready, whether a potion and a Healthstone were ready, whether **anything** was ready.

**Missed while ready** = nothing used **and** something was ready.

**Phase filter:** a record is kept when the phase of its moment equals the chosen phase (1.1). This is exactly how the old per-phase copies worked. All = no phase filter.

#### Tallies (computed for all records in scope, and per player)

| Tally | Rule |
|---|---|
| events | records |
| drops / deaths | records of each kind |
| used | records with "used something" |
| used % | integer percent used / events |
| defensive used | records with a defensive active |
| potion used, Healthstone used | records with each used at the drop |
| missed | records "missed while ready" |
| missed on drops / on deaths | missed records of each kind |
| potion ready unused / Healthstone ready unused | missed records where each was ready |

#### KPI tiles

| Tile | Value | Tone |
|---|---|---|
| Drops and deaths | events; muted: drops, deaths, death limit | warning > 0, else good |
| Used something | used % with `%`; muted: used / events and the split defensive · potion · Healthstone | good ≥ 60, else warning |
| Unused while ready | missed; muted: split drops / deaths | bad > 0, else good |
| Potion and Healthstone at drops | "potion used / Healthstone used"; muted: potion ready unused, Healthstone ready unused | good when potion + Healthstone > 0, else warning |

Header: title and subtitle meaning that only unavoidable drops below 35 % (listing the boss's raid-damage abilities from `BossScreens.survival.raidDamageLabel`) and deaths count, and that pulls without such a drop do not appear; the phase tag.

Sub-filter (drill-down only; counts): unused while ready (default) · used something · all.

#### Player table

One row per player with at least one record in scope.

| Column | Value | Tone |
|---|---|---|
| Player | name | |
| Drops and deaths | events `N×`; second line drops · deaths | |
| Used | "used× (used %)"; second line defensive · potion · Healthstone | good ≥ 65 %, warning ≥ 35 %, else bad |
| Unused while ready | missed `N×` with second line drops · deaths (bad); 0 in good tone | |
| Healing potion | potion used `N×`; second line "N× unused while ready" in warning when > 0 | good when used > 0 |
| Healthstone | same for Healthstone | same |

Sort: missed desc, then missed on deaths desc, then events desc, then name.

Drill-down: the player's records of the chosen sub-filter in default order, scrolling after about ten lines. Each: pull, time; a bad pill "death · ability" or a warning pill "ability · HP % (one decimal)"; then if something was used: good pills for the active defensives (names), potion used, Healthstone used; else if anything was ready: a bad pill meaning "used nothing" with the ready list (defensives, then healing potion, then Healthstone); else a neutral pill meaning "everything on cooldown"; deaths badge; links. No lines: a note meaning nothing matches the sub-filter.

Empty state: no drop or death in scope.

### 3.5 Healers

Old Healers tab. Two sub-views switched at the top, each with its count: **emergencies** (count = emergencies after the instant-death filter) and **tank hits** (count = tank-hit windows; the option exists only when the boss defines a tank-hit mechanic, `BossScreens.survival.tankHitLabel`; for Ula'tek Mother's Wrath / Stone Venom). The phase tag shows when a phase is chosen.

**Phase filter:** as Defensives, by the phase of the record's moment (emergency moment; tank-hit window start).

#### Emergencies

Data: healer emergency records (`encounter.md`): a victim, trigger ability, HP %, whether the victim died and after how long, the fastest reaction and its healer, and one reaction per healer (status: instant heal, cast heal, no heal; reaction ms; spell; whether an instant was ready and which; whether another healer covered it fast).

Settings: instant-death limit *I* (default 0.5 s) and cast limit *C* (default 1.7 s); ranges in 1.7.

Rules:
1. Records in scope whose time to death is **below** `round(I × 1000)` ms are hidden ("instant deaths"). A record without a time to death is never hidden.
2. For each reaction of a shown record: **excused** = covered fast by another healer, **or** (no instant was ready **and** time to death below `round(max(I, C) × 1000)` ms). **missed** = status "no heal" and not excused. **too short for a cast** = "no heal", excused, and not covered fast. **missed while ready** = missed and an instant was ready.

Per healer (rows are healers who have at least one reaction):

| Value | Rule |
|---|---|
| chances | reactions |
| instant used | status instant |
| cast used | status cast; and of these, how many had an instant ready |
| covered fast | "no heal" and covered fast |
| too short | flag above |
| missed while ready | flag above |
| missed and target died | missed and the victim died |
| average / median reaction | over reactions with status other than "no heal" and a reaction time |

Totals: shown records; hidden instant deaths (records in scope − shown); records where the victim died; average and median of the records' fastest reaction (when known); reactions with an instant ready, how many of those used an instant, and its integer percent; sum of missed-while-ready over healers.

KPI tiles:

| Tile | Value | Tone |
|---|---|---|
| Single-target drops | shown records; muted: victims died, hidden instant deaths with *I* (one decimal) | bad when any died, else neutral |
| Time to first heal | average fastest, seconds format; muted: median | good ≤ 1200 ms, else warning |
| Instant used when ready | integer percent; muted: used / chances with an instant ready | good ≥ 35, else warning |
| No heal although an instant was ready | total missed while ready; muted: fast saves by another healer (within 1.2 s, engine rule) are not counted | bad > 0, else good |

Header: meaning: isolated drops below 35 % of non-tanks (up to 3 players within ±2 s, avoidable hits included); for each living healer the reaction time to cast start, whether an instant heal of their spec was ready and whether they started a heal at all. Tolerance controls (1.7) sit next to the sub-view switch.

Sub-filter (drill-down only): missed while ready (default; count = total missed while ready) · victim died (count) · all (count).

Table:

| Column | Value | Tone |
|---|---|---|
| Healer | name in class colour, spec tag | |
| Drops | chances | |
| Average reaction | seconds format, median in brackets | ≤ 1000 ms good, ≤ 1800 warning, else bad; none dim |
| Instant used | `N×` | good > 0 |
| Cast started | `N×`; second line "including N× with an instant ready" (warning) when > 0 | info > 0 |
| No heal | when missed while ready > 0: count with a note that an instant was ready (bad); else "0×" meaning none unused while ready; second line: covered fast count, and missed-and-died count (bad) | |

Sort: average reaction ascending (none counts as 1,000,000,000 ms); equal → reactions (instant + cast) desc; then first appearance. Two healers both without an average are ordered by name.

Drill-down: the healer's reactions of the chosen sub-filter in default record order, at most 60, then a line meaning "and N more; narrow the pulls". Each: night name tag (All raid nights), pull, time, victim name, warning pill HP % (one decimal) · trigger, bad pill "victim died" with the time to death when known; then by status: instant → good pill with reaction and spell; cast → info pill with reaction and spell, plus a warning pill listing the ready instants when one was ready; no heal → covered fast: neutral pill naming the fastest healer and their time; too short: neutral pill meaning "too short for a cast, instants on cooldown"; instant ready: bad pill meaning "no heal" with the ready instants; else neutral "no heal, instants on cooldown". Links of the record.

Empty state: no isolated drop in scope.

#### Tank hits

Data: tank-hit windows (`encounter.md`): the tank, stacks, lowest HP %, tank died, any healer healed, fastest reaction, and per healer: healed, reaction ms, heal count, external used, spells.

Per healer: chances = windows; healed; not healed = chances − healed; healed % (integer); average heals per healed window = `round(sum heal counts / healed × 10) / 10` (0 when none), one decimal; externals = healed windows with an external; average and median reaction over healed windows with a reaction time.

Totals and KPI tiles:

| Tile | Value | Tone |
|---|---|---|
| Tank-hit windows | count; muted: the mechanic name and the death limit | neutral |
| Actively healed | integer percent of windows where any healer healed; muted: healed / total | good ≥ 80, else warning |
| Time to first tank heal | average of the windows' fastest reaction | good ≤ 1200 ms, else warning |
| Tank low / tank died | "windows with lowest HP below 30 % / windows where the tank died" | bad when any tank died, else warning |

Header meaning: for each window (1 s before the first stack to 5 s after the last, engine rule), which living healers healed the boss tank or gave an external. A note meaning: pure reaction time to cast start, not a healing-done ranking.

Sub-filter (drill-down only): not healed (default) · healed · all (count = windows).

Table: healer (name, spec tag); windows; healed "N× (%)" (good ≥ 65, warning ≥ 35, else bad); average reaction (median) with reaction tones; average heals per window (one decimal); externals `N×` (info > 0); not healed `N×` (warning > 0, else good).

Sort: healed % desc, then average reaction ascending (none = 99,999 ms), then first appearance.

Drill-down (at most 60, as above): night name tag, pull, time, tank name, stacks, lowest HP pill (bad below 30 %, else warning), "tank died" (bad), then healed: pill with reaction, heal count and spells (info when an external was used, else good); not healed: pill meaning "boss tank not healed" (bad when the tank died or went below 30 %, else warning). Links of the window.

Empty state: no tank-hit window in scope.

---

## 4. Mechanics — P1

### 4.1 Egg Fails

Accepts a pull from the pull table (`?pulls=<n>`). Data: egg-fail records (`eggCarriers` mechanic; kinds: wave hit on a carrier, collision of two carriers, single splash bump) and egg-carrier records (one per pickup, plus one per present player who picked up no egg in a round). Definitions in `ulatek-p1.md`.

**Regular carriers bar** (top, shown when any shown night has regular carriers): the union of the regular carriers of all shown nights, in order of first appearance, as name chips; a note meaning that other carriers are flagged when every regular carrier was still alive.

Regular rules: with no regular carriers known at all, everyone counts as regular. A fail record counts as by a regular when its own stored "carrier was regular" flag says so; if the record has no flag, by name in the list.

One view: the fails. (The carrier uptime view was dropped; see rulings screens 15.)

#### Fails view

From the egg-fail records in scope: **wave** records, **collision** records (one per player), **splash** records (valid plays). **Fails** = wave + collision records.

**Collision incidents:** per night and pull, sort collision records by `t` then name; walk them and start a new incident unless the record is within **300 ms** of the previous record of the current incident (chain rule). An incident has: the first record's moment and links; `deathsBefore` = the smallest of its records; gap = the larger of the first record's stored collision gap (0 when none) and (last `t` − first `t`); lethal when any record is lethal; participants = each record's player (regular status; for non-regulars the "all regulars alive at pickup" flag and the dead regulars), lethal when any of that player's records is lethal; plus every stored collision partner who is not yet a participant (because the death limit filtered their record): class from the roster, regular by name, not lethal, no backup flags. Participants sorted by name. Incidents are listed in default order.

Tabs below the KPI tiles (change the tab card, the side card and the lethal tile): all (count = fails) · wave (count = wave records) · collision (count = incidents). Items: all = fails; wave = wave records; collision = collision records. Under the tabs, on every tab, a full-width "when it happens" card (below); under it one full-width card: all and wave show the player table, collision shows the collision list.

KPI tiles:

| Tile | Value | Tone |
|---|---|---|
| Egg fails | fails (wave records + collision records); muted: wave records + incidents and the death limit | warning > 0, else good |
| Wave hits with an egg | wave records; muted meaning: the shell was popped by a wave | warning > 0, else good |
| Collisions | incidents; muted: collision records (players involved) and the 250 ms rule | bad > 0, else good |
| Lethal | lethal items under the sub-filter; muted meaning: died as the egg broke | bad > 0, else good |

(The fails tile adds player records, so 10 incidents of 2 players count 20; its muted line names incidents. This is the old behaviour.)

**Player table** (items of the tab). A right-aligned info marker in its header shows, on hover or focus, how fails are found (the detection rules below; the wave rule only on the wave tab). The wave tab leaves out the Wave and Collision columns.

| Column | Value | Tone |
|---|---|---|
| Player | name; for non-regulars a badge: "not a regular, N× while all regulars alive" (bad) when any of their items has that flag, else "backup, a regular was dead" (info) when any item has the flag false, else "not a regular" (neutral). The regular status is that of the player's first item | |
| Total | items `N×` | |
| Wave | wave items | warning > 0 |
| Collision | collision items | bad > 0 |
| Average damage | `round(sum damage / items)` | |
| Lethal | lethal items | bad > 0 |

Sort: items desc, then name.

Drill-down (default order): pull, time; a collision pill naming the partners (each in their class colour) and the stored gap in ms when known, or a warning pill "Caustic Waves"; damage; deaths badge; for non-regulars: bad pill "all regulars were alive" or info pill "backup" naming the dead regulars (or "a regular" when none named); lethal pill. Links of the record.

**Collision list** (the collision tab). Pill with the incident count (bad > 0, else good) and an info marker with the collision rule.

| Column | Value |
|---|---|
| Pull and time | night tag, pull, time; deaths line under it when > 0 |
| Players | participant chips joined by a "collided with" arrow; skull on lethal participants; for non-regulars the "all regulars alive" (bad) or "backup, <dead regulars> dead" (info) tag |
| Gap | gap in ms |
| Status | lethal (bad) or survived (warning) |
| Links | of the incident |

**"When it happens" card** (full width, the same on every tab; wave hits and collisions side by side). Each round is a filter: on the all tab, picking a wave round opens the wave tab and picking a collision round opens the collision tab, each filtered to that round; on the wave or collision tab, picking a round of that tab filters it, picking it again (or the "Round N only" button in the header) clears it, and picking a round of the other kind switches tabs the same way. The other kind's bars are dimmed. Choosing a tab by hand clears the round. A round filter narrows the player table, the collision list and the lethal tile; the bars always count everything. Bars:
- Wave hits by round: three bars over wave records by `t`: round 1 `[0, 75 000)`, round 2 `[75 000, 140 000)`, round 3 and later `≥ 140 000` ms. Each shows "count× (integer percent of all wave records)" and a bar of that width. Header with the total.
- Collisions by round: the same over incidents (by the incident's `t`).
- Single bumps: count of splash records in scope, with a note meaning one carrier bumping alone is a correct play, two within 250 ms is a collision.

Detection rules (in the player table's info marker): a wave fail is Noxious Shell removed 0–50 ms before a Caustic Waves hit; a collision is two or more players losing the shell within 250 ms with Noxious Splash, Spectral Coils excluded.

Empty states: player table — no egg fails in scope; collision list — no collisions in scope.

### 4.2 Wave Fails

Data: wave-fail records (`waves`): direct Caustic Waves (1292403) hits without the 1 s ticks; damage, lethal, whether the player carried an egg (Noxious Shell).

KPI tiles: hits (warning > 0, else good; muted: death limit) · with an egg (bad > 0, else good) · lethal (bad > 0, else good; muted: number of players hit) · worst round: the round with the most hits (ties → the earlier round), value its integer percent, muted its label and count; a dash and "no hits" when there are none (neutral).

Player table (pill: row count): player (name with the class as text), hits `N×`, with an egg (warning > 0), average damage `round(sum / hits)`, lethal (bad > 0). Sort: hits desc, then name. Drill-down (default order, scrolling): pull, time, damage, warning pill "with Noxious Shell" when carried, deaths badge, lethal pill, links.

Above the player table, a full-width "when it happens" card (as in 4.1): hits by round, the three rounds of 4.1 with count, integer percent and bar. Each round is a filter for the player table: pick it to show only that round's hits, pick it again (or the "Round N only" button in the header) to clear it. The tiles and the bars always count every hit.

Empty state: no player was hit directly by Caustic Waves within the death limit.

### 4.3 Tank Fails

Data: tank-fail records (`tankDuty`): kinds Rattler Slam (Gore Rattle untanked), Unchecked Rage (Ula'tek untanked), tentacle aggro (a non-tank killed by Gore Rattle melee), Stone Venom without a defensive. Fields: responsible tank, the other tank, whether the responsible tank was dead, victim, players hit, total damage, killed players, how far (s) the nearest sign of the tank assignment was, lowest HP, stacks, lethal, death time and ability, ready defensives (and potion, Healthstone).

**Records whose responsible tank was already dead are dropped** before anything else (see the parity note in 3.1).

**General set** = every kind except Unchecked Rage; Stone Venom only when lethal.

Sub-filter (changes the table; counts always over all kept records, whatever the filter): general (count = general set) · Rattler Slam · tentacle · Stone Venom (all, lethal or not) · Unchecked Rage.

KPI tiles: total under the sub-filter (bad > 0, else good; muted: the scope) · Rattler Slam count · tentacle kills count · Stone Venom deaths count (lethal Stone Venom) — the last three always over all kept records; each bad > 0, else good.

Table: one row per responsible tank with items under the sub-filter. Tank (name with class as text), total `N×`, then:
- general: Rattler Slam, tentacle, Stone Venom deaths (each `N×` bad, or dim 0);
- Stone Venom: died (lethal count), lowest HP (minimum of the items' lowest HP, one decimal %, dash when none);
- other filters: no extra columns.

Sort: total desc, then name.

Drill-down (default order): pull, time, then by kind:
- Rattler Slam / Unchecked Rage: bad pill naming the untanked enemy; players hit · total damage (millions, one decimal); bad pill with the killed players when any; the other tank (and "dead" when they were) — for Unchecked Rage named as the Gore Rattle tank, for Rattler Slam as the boss tank; a warning pill meaning "assignment unclear" with the rounded gap when the responsible tank is known and the gap exceeds **20 s**.
- tentacle: bad pill naming the killed player; the boss tank.
- Stone Venom: warning pill with the lowest HP (one decimal); lethal → bad pill "died" with death time and ability when known; else good "survived"; stacks with a note meaning no defensive or external; ready defensives (bad pill listing them) or, when the list exists but is empty, an info pill meaning "own cooldowns on cooldown, an external was needed".
- deaths badge; links.

Side card (meaning): which tank defensives (Brewmaster, Blood) and raid externals count, that physical-only and magic-only cooldowns count only against that damage type, and which buttons are excluded. The list itself comes from the defensive catalog (`encounter.md`); the card shows it, it does not define it.

Empty state: nothing in scope for this filter.

### 4.4 Soaks (P1)

Data: soak records of phase P1 (`soaks`): soak number, expected group (label), soakers who were right, missed (alive, expected and not soaking), wrong (soaked though not expected; double soak flag), dead expected players, the boss tank exempted from this soak, counts; and the P1 groups of the night (two groups with players, labelled "First Soak" and "Second Soak": group 1 takes the first soak of a pull, rulings 16).

Groups shown: from the newest shown night (by log start) whose P1 groups have any player; if none, from the newest night's (possibly empty) groups.

The panel body is shared with Shattering Soaks (6).

**Per player** (from every soak in scope, each player listed in each list counts once per soak): correct, missed alive, wrong, double soaks (wrong with the double flag), dead (not a fail), boss-tank exemptions. Soak rate = integer percent correct / (correct + missed), **100 when both are 0**. Incidents = the missed, wrong and dead entries.

Player sort: (missed + wrong) desc, then double desc, then missed desc, then name.

Totals: soaks; clean soaks (no missed and no wrong); clean rate = integer percent, **100 when there are no soaks**; missed alive; wrong; double; boss-tank exemptions.

KPI tiles:

| Tile | Value | Tone |
|---|---|---|
| Soaks | count; muted: "every rotation clean" or the number of errors (missed + wrong) | neutral |
| Clean | clean rate %; muted: clean / total | good at 100, warning ≥ 80, else bad |
| Missed while alive | total; muted: dead players never count, and the boss-tank exemptions when > 0 | bad > 0, else good |
| Wrong soak | total; muted: of which double soaks | warning > 0, else good |

Card header: title meaning "P1 alternating group soaks"; subtitle meaning Soul Constrictor / Spectral Coils alternates between two groups and the active boss tank is left out; a toggle "only soaks with errors (N)", N = soaks − clean (shown when there are soaks).

**Group tables** (one per group, then "other players" for rows not in any group; a single "all players" table when there are no groups). Title: the group name and the row count. Pills: group's missed total (bad > 0, else good), wrong total (warning > 0, else neutral). Columns: player (badge "N× boss tank" in info when exempted), correct (good), missed `N×` (bad), wrong `N×` (warning) with "(N× double)" in bad, dead `N×` (neutral; header tooltip: already dead when their group was up, not a fail, left out of the rate), rate (good at 100, warning ≥ 80, else bad). Rows unfold only when the player has incidents: each a moment line labelled "pull N · soak #S": missed → bad pill naming the assigned group; wrong → pill naming the assigned group, bad and marked double when double, else warning; dead → neutral pill meaning "already dead, not a fail". Links of the soak.

**Timeline**: every soak in scope in default order (minus clean ones when the error toggle is on), with a header "N of total". Each soak card (red edge when not clean): moment line, round pill (Shattering), soak number pill, phase pill, assigned group, "(soaked · correct)" counts, clean (good) or error (bad), deaths badge, links; then lines for missed (bad chips), wrong (warning chips, bad with a "double" mark for double soaks), boss tank exempted (info), already dead. No soaks after the toggle: a good note meaning no soaks with errors.

Empty (no soaks in scope): the groups as preview cards (when any group has players), then a note meaning no P1 group soak in scope; raise the death limit or widen the selection.

**Open:** the architecture lists a "group override" for P1 soaks; the old app had an override only for the Shattering (6). Nothing else to specify unless the user wants a P1 override.

---

## 5. Mechanics — P2

### 5.1 Phase summary strip (on every P2 panel)

The old P2 tabs all start with the same four tiles, over records in scope:

| Tile | Value | Tone |
|---|---|---|
| Blight Vein overlaps | overlap records; muted meaning: Grasping Fangs broken within 2.5 s of each other | bad > 0, else good |
| Malice | "kicks / casts that went off" | bad when any went off, else good |
| P2 avoidable hits | avoidable-hit records of P2; muted: the abilities (Acidic Burst / Expulsion, Petrifying Sting, Virulent Spit) | warning > 0, else good |
| Warden pulls | Warden pull summaries in scope (by `deathsBefore` at P2 start); muted: the scope | neutral |

**Open:** keep the strip on each P2 panel (as before) or show it once above the panel row. Suggest keeping it.

**P2 groups** (used by Blight Vein, Wardens, Avoidables): the two Warden sides of the newest shown night whose P2 groups have any player; none → no groups (single table).

### 5.2 Blight Vein

Data: overlap records (`blightVein`): a player who broke a Grasping Fangs within 2.5 s of another; gap ms; detail = what it overlapped with.

Rows: per player: count, damage sum, lethal count, records (stored order). Sort: count desc, then damage desc, then name. Split into P2 group tables; each title pill "N× overlaps" (bad > 0, else good). Columns: player (the one who broke too early), overlaps `N×` (bad), shortest gap = the smallest gap of the player's records in seconds with two decimals and `s` (a record without a gap counts as 9.999 s). Drill-down: moment lines with a bad pill "+gap s after <detail>", deaths badge.

Empty state: no overlap in scope (meaning: every fang broken more than 2.5 s apart, or no pull reached P2). Empty group: good note.

### 5.3 Malice Kicks

The kick panel (8.1) for Malice, kicked records and went-off records of `maliceInterrupts`, with the note meaning: sides are assigned per pull from damage to each Doomscale Warden and named after that side's tank; only kicks used, and kicks that were ready when a cast went off, are listed.

### 5.4 Wardens

Data: Warden pull summaries (`wardens`): pull, P2 start time, `deathsBefore` at P2 start, Warden kills, time between the two kills (when both died), total Warden damage, P2 duration, damage and time alive per player.

Scope: by the summary's `deathsBefore` (at P2 start) and its P2 start `t`. Order: default.

Content:
- One card per pull: "pull N · P2 from <time>"; sync pill with the kill gap in seconds (one decimal; good ≤ 5000 ms, else warning) when both died, else neutral "N/2 Wardens dead"; Warden damage total; links (P2 start to pull end).
- Damage ranking (8.3) over the pulls' player damage, split into P2 group tables; title pill with the group's total damage. With the time alive columns.

Empty state: no pull in scope reached P2 (death limit counted at P2 start).

### 5.5 Avoidables (P2)

The avoidable-hit panel (8.2) for `p2Avoidable` (Acidic Burst, Acidic Expulsion, Petrifying Sting, Virulent Spit), split by P2 groups. Empty state: no such hit in scope.

### 5.6 Assignments (rulings 17)

One assignments note for the raid, pasted once (stored in the browser with the use chosen per line). Data: `wardens` pulls with their sides, `p2EggCarries`, `anguishedCryInterrupts`, `raidCooldowns`.

**Reading the note** (any format; Viserio's exact export is not known yet). Colour codes are removed; raid markers (`{star}`, `{rt1}`, …) become their names. Names are matched as in 6.1 (spellings), against the players of the shown nights.
1. `intstart` … `intend`: every non-empty line between them is one kick line ("Kick N" plus its markers); words that are not players are listed as unknown names (role words such as healer, melee or group2 are not).
2. An NSRT line (it has a `tag:`, `text:`, `time:`, `ph:`, `spellid:`, `assign:`, `EncounterID:` or `invitelist:` field, fields separated by `;`): `EncounterID` and `invitelist` lines are skipped; the players are those in `tag:` (other words unknown) and in `assign:`; the label is `text:` (else the rest of `assign:`, else "Spell N"); with a `time:` the line shows "P<ph> m:ss" (phase 1 when missing).
3. Any other line: the players named on it; the other words are its label. A line without players is the heading of the lines below it (until the next heading, a blank line or a kick block). NSRT lines never take a heading. Names in the note's `invitelist` (realm dropped) count as raid members on any line even when the logs do not have them; they are listed as not in the logs. NSRT times: `ph:1` counts from the pull start and is shown as "3:34", a later phase as "P2 0:30"; a line with `spellid` and no `text` is a cooldown line, labelled with the spell's name.

Each line has a key (heading, label, repeat number) and a guessed use, the first that fits the heading and label: kick lines → kick; cooldown lines → cooldown timing; "intermission" or "shattering" → Shattering group 1, 2, 3 in order, then not checked; "egg(s)" with "big" or "doomscale" → Doomscale egg, with "small" → small eggs, else not checked; "soak(s)" → not checked (P1 soaks belong to the soaks note); "left" → side A; "right" → side B; "side(s)" → side A, then side B, then not checked; else not checked. The user can change any line's use. Players of lines with the same use are merged; kick lines stay one per line, in note order; a side is labelled by its first line.

**Cooldown timings** (shown when the plan has cooldowns): one row per player and cooldown line, in note order. Per pull of a night where the player is present and the planned time is reached (phase 1: seconds from the pull start; phase N: from the start of the pull's Nth phase; the time ≤ the pull's length): the player's casts of that spell from `raidCooldowns`; plans of one pull are handled in planned-time order and each takes the nearest cast not taken yet within ±30 s. Status: within ±5 s on time, else early or late (signed seconds); no cast: dead by then (a death of the player before the planned time) or not cast. Each such pull is a record with moment = the planned time and `deathsBefore` = the pull's player deaths before it, filtered by the scope. Columns: planned time, player, cooldown, pulls, on time, early, late, not cast, dead; a row expands to one line per pull. Title pills: on time, early or late, not cast (bad > 0).

**Sides** (shown when a side has players): per `wardens` pull in scope with sides, the note's side A is matched to whichever of the pull's sides gives more players on their assigned side (ties: the first side formed). Per player: pulls on the assigned side, pulls on the other side (incidents), P2 pulls with a side; players fighting but not in the note are listed after the assigned ones. Title pills: pulls, players on the other side (bad > 0).

**Doomscale eggs / Small eggs in P2**: per pull in scope where that egg was carried: each carrier counts once per pull; an assigned player who did not carry it in such a pull gets "left to others" (incident at the pull's first carry); carriers not in the note are flagged. Assigned players come first.

**Anguished Cry kick order** (shown when the note has kick lines): the casts in scope, numbered per pull in time order across all Doomscales; cast N is compared with kick line N: kicked by a player of that line (good), kicked by someone else (warning), went off (bad), or past the end of the order. Empty: no Anguished Cry in scope yet.

Empty panel (nothing assigned): a note meaning paste the raid's assignments, for example the Viserio export for NSRT or MRT.

---

## 6. Mechanics — Intermission: Shattering Soaks

Data: soak records of the Shattering (`soaks`): as P1 plus a round number, the groups' confidence, and the lists of present players who did not soak, alive and dead. Night groups: three groups with players, a confidence (none, provisional, high) and rounds observed.

Groups and confidence without a note: from the newest shown night whose Shattering groups have observed rounds > 0 or any player; if none, the newest night's. Confidence then comes from those groups (none when there are none and no soaks; high when there are no groups but there are soaks).

Header pill by confidence: note active, three fixed groups (good) · auto-detected, high, with the rounds (good) · provisional, one round, certain fails only (warning) · ready to detect three groups (info). With provisional a warning banner explains: until two full rounds are seen only certain fails count (double soaks less than 3 soaks apart, living players with no soak in the round); the full check starts after two rounds or at once with a note.

Subtitle meaning: three rotating groups (round 1 = soaks 1–3, round 2 = 4–6); certain fails from the first pull; full detection after two rounds or with a pasted note.

KPIs, group tables (rest table named "unassigned"), timeline and the error toggle: as 4.4. Empty (no Shattering soak in scope): group preview, then a note meaning no pull reached the Shattering; double soaks and zero soaks are flagged from the first pull, full groups after two rounds, and a note can be pasted now.

### 6.1 Groups note

Without a groups note of its own, the Shattering groups of the assignments note (5.6) are used, with an info pill saying so; a note pasted here wins.


A button toggles a drawer (highlighted while open or while a note is active). The drawer: an explanation that three groups can be pasted (e.g. from an MRT note; colour codes, raid-icon tags and accented letters are handled), an empty note means auto-detection; a button that fills the editor with the detected groups as three lines "Group N: name name …" (shown only when rounds observed > 0); a text area; a live preview of the parse: per group "Group N: K players" (info when K > 0), and a warning pill listing names not in the roster; or a dim line meaning no names recognised; a reset button (shown when a note is saved) that clears it; an apply button (disabled when no name was recognised) that saves the text.

**Roster for the note:** every player of the shown nights, one per name (first seen wins).

**Name spellings:** trim, lowercase, replace ø→o, æ→ae, œ→oe, ł→l, decompose accents and drop the combining marks. If the result contains ß, it has three spellings: as is, with ß→b, with ß→ss. Every spelling of every roster name maps to that player (first mapping wins).

**Parsing, line by line:**
1. Remove WoW colour codes (`|c` followed by 8 hex digits, and `|r`), replace every `{…}` tag with a space, trim. Skip empty lines.
2. A line is **numbered** when, ignoring case, it is: an optional prefix (optionally "soak" followed by dashes/spaces, then one of "gruppe", "grp", "group", "g", "soak", then optional spaces), a digit 1, 2 or 3, optional spaces, one of `:` `)` `-` `.`, then the rest. Its group is the digit.
3. Other lines are unnumbered: the first goes to group 1, the second to group 2, every further one to group 3. A numbered line does not advance this counter.
4. Names: the rest of a numbered line (or the whole unnumbered line) split at runs of spaces and `, ; : / | - – — •`; strip leading and trailing characters that are not letters or digits; drop pieces shorter than 2 characters.
5. Each name is looked up by its spellings (first spelling that matches). Found: added to the line's group unless already in **that** group (a player may end up in several groups). Not found: collected as unknown, once per lowercase form, keeping the first spelling seen.
6. Recognised count = players over all groups.

The note is active when any group has a player. Then the soaks are **judged again**:

1. Each player's note group: when a player appears in several groups, the **last** of them in the order G1, G2, G3 wins (old behaviour). **Open:** confirm this is intended, or warn about such names in the preview.
2. Per night and pull: order the soaks by soak number, then `t`. Fit of a group order = over the first three soaks, the number of soakers (correct + wrong lists of the analysis) whose note group equals the order's group at that position. Pick the order with the highest fit among, in this sequence: G1-G2-G3, G1-G3-G2, G2-G1-G3, G2-G3-G1, G3-G1-G2, G3-G2-G1; a later order replaces only with a strictly higher fit.
3. Soak *i* (0-based) expects group `order[i mod 3]`. Its soakers (correct + wrong of the analysis) sorted by name; a soaker is a **double soak** when they also soaked one of the previous two soaks of that pull (index difference below 3). A soaker is **wrong** when double, or when they have a note group other than the expected one. Soakers without a note group who are not double count as correct.
4. Missed = the soak's present-alive non-soakers whose note group is the expected one, sorted by name. Dead = the present-dead non-soakers of the expected group, sorted by name. The boss-tank exemption stays as analysed.
5. The expected group's label becomes the note group's label ("Group N"); counts and clean flag are recomputed (clean = no wrong and no missed). The re-judged soaks are listed in default order.

The confidence becomes "note active".

---

## 7. Mechanics — P3

### 7.1 Phase summary strip (on every P3 panel)

| Tile | Value | Tone |
|---|---|---|
| P3 pulls | P3 pull summaries in scope (by `deathsBefore` at P3 start); muted: the scope | neutral |
| Vicious Echoes | "kicks / casts that went off" (raid stuns) | bad when any went off, else good |
| P3 avoidable hits | `p3Avoidable` records; muted: Serpent's Bite and Volatile Purge | warning > 0, else good |
| P3 boss damage | sum of the summaries' total boss damage; muted: the phase name (Stage Three: Ula'tek's Ascension) | neutral |

### 7.2 Burn

Data: P3 pull summaries (`p3Burn`): pull, P3 start, `deathsBefore` at P3 start, total damage to Ula'tek in P3, damage per player. Content: one table titled "P3 boss damage" with a pill counting the pulls, the damage ranking (8.3) with the pulls column meaning "P3 pulls". Empty state: no pull in scope reached P3 (meaning: once one does, P3 damage, kicks and avoidable hits appear here).

### 7.3 Echo Kicks

The kick panel (8.1) for Vicious Echoes (`echoInterrupts`), without a closing note; went-off casts are raid stuns.

### 7.4 Avoidables (P3)

The avoidable-hit panel (8.2) for `p3Avoidable`, no groups; the single table is named for the whole raid in P3. Empty state: no Serpent's Bite or Volatile Purge hit in scope, or no pull reached P3.

---

## 8. Generic panels

### 8.1 Kick panel

Input: kick records (a player interrupted the cast; side label and side tank class; the interrupt spell as detail) and went-off records (a cast nobody kicked; side; raid damage of it; ready kickers on that side with their spell; kickers on cooldown).

- Header line: "<ability> (N kicks · M went off)".
- **Sides**: group all kick and went-off records by side label (missing → "unknown"); sides sorted alphabetically by label. Per side: kicks, went off, and players. Player chances: each kick record gives its kicker one "kicked" chance; each went-off record gives every ready kicker one "ready, not kicked" chance. Per player: kicked count, ready-not-kicked count, the distinct pull numbers of their chances sorted ascending. Player sort: ready-not-kicked desc, then kicked desc, then name.
- One table per side (two columns of tables when there are two or more sides): title the side name, pills "N× kicked" (good) and "N× went off" (bad > 0, else neutral). Columns: player, kicked `N×` (good), "ready while it went off" `N×` (bad) — this column only when the side has went-off casts —, pulls ("Pull 3, Pull 7"). No rows: a note.
- No records at all: a line meaning no <ability> in scope.
- **Went-off list** (header with its count): one box per went-off record in default order: moment line, side pill, bad pill "<ability> not kicked", raid damage when > 0, deaths badge, links; a line "kick ready, unused" with bad chips (player and spell) or the text meaning no living player of this side had a kick ready; a line "on cooldown on this side" with neutral chips when any. None: a good note meaning no cast went off within the death limit, plus, when casts in the same pull selection exist beyond the death limit (count without the death limit − count with it), a note with that number suggesting to raise max deaths. **New:** the called-wipe switch applies to both counts.
- **Individual kicks** (when any; header with count): moment lines with the side pill and a good pill "<player> kicked (<spell>)".
- Optional closing note.

### 8.2 Avoidable-hit panel

Input: avoidable-hit records (player, ability, damage, lethal). Rows per player: hits, damage sum, lethal, records in stored order. Sort: hits desc, then damage desc, then name. Split into group tables (P2 groups or none). Title pills: "N× hits" (warning when the table has rows, else good) and "N× lethal" (bad, when > 0). Columns: player, hits `N×` (warning), lethal `N×` (bad), damage. Drill-down: moment lines with a pill "<ability> · damage" (bad when lethal, else warning), deaths badge. No rows at all → the panel's empty state; empty group → good note.

### 8.3 Damage ranking

Input: per-pull summaries with damage per player. Per player: pulls present (summaries listing the player), total damage, average = `round(total / pulls present)`. Sort: total desc, then name. Columns: player, pulls `N×`, total (bold), average per pull.

When the summaries carry time alive (Wardens): per player also alive ms and window ms summed over their pulls, and two more columns: **DPS alive** = `round(total / alive seconds)` (0 when never alive), **Alive** = alive / window as a whole percent, warning colour under 90 %, tooltip "alive m:ss of m:ss". A player with any summary lacking it shows "—" in both.

---

## 9. Look

- **Feel:** a dark, calm analysis tool for one person at a desk: deep blue-violet night background, slightly lighter cards, thin low-contrast borders, one cool accent for selection and primary actions. Close to the old app in feel and density, built from the new tokens of `docs/ui.md`; nothing glows except live indicators.
- **Density:** compact. Tables are the main element; rows are short, numbers right-aligned in tabular figures, first column the player. KPI tiles in a row of four above each panel; secondary facts in a smaller muted second line inside a cell rather than in extra columns. Drill-downs are lists of small one-line event boxes with pills, scrolling inside the box when long.
- **Typography roles:** one sans family (Inter, falling back to the system UI font). Big bold numbers in tiles; semibold card titles; regular body text; muted subtitles and second lines; small uppercase spaced labels for column headers and section captions; numbers always tabular.
- **Status:** good (green-teal), warning (amber), bad (red), info (sky), neutral (grey) — as text colour of a value, as a pill (tinted background and border in the same hue), or as a coloured edge on a card or box (error soak cards, collision rows). Zero counts are dim rather than green unless "zero" is the success the panel is about. Bars (rounds) are thin rounded tracks with a filled part in the panel's hue.
- **Class colours** (WoW standard), used for player names, a small dot before each name, and tank names inside group titles:

| Class | Hex |
|---|---|
| Death Knight | `#C41E3A` |
| Demon Hunter | `#A330C9` |
| Druid | `#FF7C0A` |
| Evoker | `#33937F` |
| Hunter | `#AAD372` |
| Mage | `#3FC7EB` |
| Monk | `#00FF98` |
| Paladin | `#F48CBA` |
| Priest | `#FFFFFF` |
| Rogue | `#FFF468` |
| Shaman | `#0070DD` |
| Warlock | `#8788EE` |
| Warrior | `#C69B6D` |

The darker official values of Death Knight, Demon Hunter, Evoker and Shaman are hard to read on a dark background; the old app used lighter variants for those four. **Open:** use the official values above or lighter readable variants (to be chosen fresh, not copied).

---

## 10. Open items (summary)

1. Damage string format: old (`5k`, `1000k`, no billions) vs `docs/ui.md` (`4.5k`, carry, `B`). (1.3)
2. Keep egg-window and healer-limit settings for the session or reset on leaving the panel. (1.7)
3. How the max-deaths stepper reaches "any". (1.7)
4. Best-wipe chip tie-break. (2.5)
5. Pull table: drop tank-fail records whose tank was dead (as Tank Fails does) or keep the old count. (3.1)
6. Pull table: the old "deaths without potion or Healthstone" column — dropped unless wanted. (3.1)
7. Heart dmg column: dash vs 0 when the pull had windows but none is in scope (spec says dash). (3.1)
8. Egg Damage with the Intermission phase chosen; egg tiles for P2/P3 and the "last 3" tile outside P1. (3.2)
9. Listing individual Falling Debris hits on Heart. (3.3)
10. Egg uptime combat time: cut at the called wipe or not. (4.1)
11. P1 soak "group override" named in the architecture has no old counterpart. (4.4)
12. P2/P3 summary strip: on each panel or once per phase. (5.1)
13. Shattering note: a player listed in several groups — last group wins in the old code. (6.1)
14. Class colours for the four dark classes. (9)
