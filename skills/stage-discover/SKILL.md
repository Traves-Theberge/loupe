---
name: stage-discover
description: Loupe stage 1 — staging a run. Take this run's instructions and any references the user attaches, load the brief, design system and standing decisions, identify the framework and routes, reach the live app, and confirm the screens and states in scope before anything is captured.
user-invocable: false
---

# Discovery

Goal: know what "good" means *in this project* and be able to put any in-scope screen on screen.

## Steps

0. **Stage this run.** Every run starts from what the user gives *now*, on top of the brief:
   - **Instructions** — their words for this run ("only the editors", "focus on density", "ignore the chat"), written verbatim to `<run>/run.json` as `instructions`. They override the brief for this run.
   - **Attached references** — any URL or image they paste or name ("like this: …", a screenshot, a Figma export). Capture each with **`loupe:ground-references`** and list it in `run.json` → `references`; ask whether it should also be kept for future runs (added to the brief) or used for this run only.
   - **Scope** — the screens and states, from their words or the brief.
   If the request is vague ("make it better"), ask one question that offers the brief's screens, the feel, and "attach a reference". Then show the **staging plan** (`docs/summary-format.md` §1 — five lines) and start.
1. **Profile and brief.** Read `.claude/loupe.json` and `.loupe/brief.json` (task, screens, feel, references, constraints — from onboarding). No brief → run `loupe:stage-onboard` first. Read `.loupe/decisions.json` (standing preferences) if present. The brief's *feel* and *references* steer the critique; its *constraints* are never proposed against.
2. **Ground it.**
   - *Design system* — load `.loupe/system.json` / `system.md`. Missing, or older than the token files and design doc → run the **`loupe:ground-system`** skill first. This is the yardstick: scales, colour roles, components, rules with sources.
   - *References* — load the references (profile `references`, `.loupe/references/*/ref.json`) whose `for` matches the screens in scope: their images and their *borrow* / *avoid* lists. If the user names a product or shares an image now, add it with **`loupe:ground-references`**.
   - *Live drift* — `cdp.mjs styles --tokens .loupe/system.json` on each screen in scope during Review; off-scale values become evidence for the critique.
3. **Map the repo in one call** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/discover.mjs" . --json <run>/discover.json`: frameworks, scripts, routes (file, declared, hash), token sources, component folders, design docs, Loupe files. Start from its output; use Grep/Glob only for what it couldn't find.
   **Learn the house style** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/patterns.mjs" conventions . --json <run>/conventions.json` → styling approach, class helper, variant library, file naming, export style, tests, primitives, icons; Fix must follow it. **Know who owns it** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/owners.mjs" <screens' source files> --json <run>/owners.json` → the prime developers (for Handoff, and whose conventions win when they conflict).
   **Stack.** Identify the framework with `${CLAUDE_PLUGIN_ROOT}/docs/frameworks.md` (Angular, Solid, React/Next/Remix, Vue/Nuxt, Svelte/SvelteKit, Qwik, Astro, Lit, Ember, htmx/server-rendered, plain HTML, Electron, Tauri, Capacitor, Flutter web, Storybook…): its dev server and default URL, where routes and the design system live, how a change reaches the screen, and its caveats (shadow DOM, canvas rendering, hydration). Note test/typecheck/build commands from `package.json` or the project's own tooling.
4. **Routes.** From the profile, or the router (React Router, Next `app/`/`pages/`, Vue Router, hash routes). For each screen in scope note how to reach it and its states worth seeing: empty / filled / error / loading; create vs edit dialogs; tabs; long content.
5. **Reach it.** `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" pages`. Pick the page (`--page`). If nothing answers, follow the profile's `start` rule — start it only when `allowed`, otherwise tell the user exactly how and stop. For a web app with a running dev server, `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" launch <url>` opens a browser (it refuses if the port already has one — use that one).
6. **Scope list.** Write the screens and states you will capture into the run folder as `scope.md` — it is the checklist Review works from.

## Output

The run folder created with `run.json` (mode, request, instructions, references for this run) and `scope.md`, and a short note of the rules you extracted (they go into the critique). In **discover** mode, go straight to Summary with the screen map.
