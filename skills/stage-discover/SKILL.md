---
name: stage-discover
description: Loupe stage 1 — Discover. Stage a run — take this run's instructions and any references the user attaches, load the brief, design system and standing decisions, map the repo, its house style and owners, reach the live app, and write scope.md, the exact screens and states Review will capture.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Discover

Contract: `<loupe-root>/docs/pipeline.md` §1. Inputs: `run.json` (mode, request — written by `loupe:look`), `.loupe/profile.json`, `.loupe/brief.json`, `.loupe/system.json`, `.loupe/references/*/ref.json`, `.loupe/decisions.json`. `cdp` = `node "<loupe-root>/scripts/cdp.mjs"`.

**Start.** Set `run.json` → `stage: "discover"`, this step `running`. Show the progress line (`Loupe · 1/5 Discover — staging the run`) and at most one tip. No brief yet → `loupe:stage-onboard` runs first in audit, polish and redesign; in the other modes write an inferred brief and ask nothing.

## Steps

1. **This run's words.** On top of the brief, write to `run.json`:
   - `instructions` — the user's words for this run, verbatim ("only the editors", "ignore the chat"). They override the brief.
   - `references` — each URL or image attached now, captured with **`loupe:ground-references`**, as `{ slug, path, for: [screen-ids], keep }`; ask once whether to keep it for future runs (`keep: true` also adds it to the brief).
   - In verify mode, `previous` — the newest earlier run with a `findings.json`.
   If the request is vague ("make it better"), ask one question offering the brief's screens, the feel, and "attach a reference".
2. **Yardsticks.** Read the profile, the brief (feel and references steer the critique; constraints are never proposed against) and `.loupe/decisions.json`. When a run's `run.json` has `finished`, read its `finished.md` too: what was turned down there, and why, isn't proposed again. Load `.loupe/system.json`; missing, or older than the token files and design doc → run **`loupe:ground-system`**. Load the references whose `for` matches the screens in scope.
3. **The repo, in three calls:**
   - `node "<loupe-root>/scripts/discover.mjs" . --json <run>/discover.json` — frameworks, scripts, routes, token sources, component folders, design docs, Storybook. Grep/Glob only for what it missed.
   - `node "<loupe-root>/scripts/patterns.mjs" conventions . --json <run>/conventions.json` — the house style Fix must follow.
   - `node "<loupe-root>/scripts/research.mjs" --detect-stack . --json <run>/stack.json` — the core UI libraries and their official documentation. Load their docs, not a generic substitute.
   - `node "<loupe-root>/scripts/owners.mjs" <the screens' source files> --repo . --json <run>/owners.json` — the prime developers, for Handoff.
   Identify the stack with `<loupe-root>/docs/frameworks.md` (dev server, routes, how a change lands, caveats such as shadow DOM, canvas, hydration).
4. **Reach the app.** `cdp pages`. Nothing answers → follow the profile's `start` rule: start it only when `allowed`, otherwise tell the user exactly how and stop. With a dev server running and no browser on the port, `cdp launch <url>`. 
5. **Which sizes.** The user decides what to optimise for, not Loupe. Take them from this run's words ("only mobile", "the 420px panel"), else the brief's `sizes`. Neither says → **ask before capturing**: "Which screen sizes should this work best at?" (multi-select: Phone 390 × 844 · Tablet 768 × 1024 · Laptop 1280 × 800 · Large desktop 1440 × 900, or their own), then save the answer to `brief.json` → `sizes` and the profile's `viewports` with the table in `loupe:stage-onboard` → *Sizes → the profile*, so it is asked once. Autonomous: use the defaults and name them in the staging plan. Write `url` and `viewports` to `run.json`: the profile's `desktop` and `mobile` capture sizes (default `1440x900` and `390x844`) and `sizes`, every size the fit sweep checks (default `390x844 768x1024 1280x800 1280x640 1440x900`).
6. **Prime the evidence chain.** For the domain named by the brief (settings, editor, dashboard, checkout, etc.), use `patterns examples "<domain>" .` and `patterns history "<domain>" . --json <run>/precedent-<slug>.json`. Keep the resulting files, commit ids and current component paths in the run; they are the historical evidence Critique and Fix use before proposing a new pattern.
7. **Write `scope.md`** — the only list Review works from, one line per screen-id (screen plus state).
   **When the project has `.loupe/app.json`, take the screens from it**, so none is missed: `node "<loupe-root>/scripts/app.mjs" scope <run>`. It writes a line per screen with its address and records the choice in `run.json` → `app`. More than 40 screens are reviewed by group: it prints the groups and stops. Pick those this run's words name with `--group "<name>"` (repeat it; `--screen <id>` for a single one), ask when they name none, and in an autonomous run take the groups the brief's `screens` and `tasks` point to. Say in the staging plan what was left out. Then check which lines are `primary`, and add by hand what has no address: menus, dialogs and tabs a click opens. No `.loupe/app.json` → write the lines yourself:
   ```
   # Scope — <run>
   - [ ] settings-safety · Settings › Safety · hash:/settings · cdp click "text=Safety" · primary
   - [ ] editor-create-empty · Editor › Create (empty) · hash:/agents · cdp click "text=New agent"
   ```
   Then the **tasks**, one to three: what people come here to get done, from the brief's `tasks` and `users`, this run's words, or — when neither says — from the main action of each primary screen (say in the staging plan that you inferred them):
   ```
   ## Tasks
   - task: invite · Invite a teammate · new admin · starts settings-members
   ```
   Every screen a task passes through is in the list above, or the walk can't be done.
   Write hash routes as `hash:/route` (what `cdp nav` takes; a bare `#/route` on the command line is rewritten by Git Bash), paths as `/path`. Include the states worth seeing: empty / filled / error / loading, create vs edit dialogs, tabs, long content — and **each interactive piece that opens** (menu, dialog, select, sheet, popover), as its own screen-id: closed components are never seen. On a phone include what only exists there (the menu drawer). `primary` marks the screens that get `cdp a11y` in an audit (every screen in a11y mode).

## Done

The app answers; every scope line has a route and a way to reach it; there is at least one task (not in fix mode); `run.json` has `instructions` (or null), `references`, `url`, `viewports`. Set this step `done` (note: `4 screens, 9 states`) and show the staging plan (`summary-format.md` §1). In **discover** mode, go straight to Summary with the screen map (§8).
