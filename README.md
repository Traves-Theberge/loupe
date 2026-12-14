<div align="center">

# 🔍 Loupe

### Look closely. Critique honestly. Fix what you agree on.

**Loupe is a design partner for Claude Code.** It opens your running app, takes real screenshots at desktop and phone sizes, marks every problem on them, tells you what it found — then asks what you want before it touches your UI.

<sub>Screens, forms, editors, settings pages, dashboards — any web UI: React · Vue · Svelte · plain HTML · Electron</sub>

</div>

<br>

<p align="center">
  <img src="assets/pipeline.svg" alt="Loupe's pipeline: your request is classified into a mode, then Discovery, Review, Critique, Summary and Elicit run, you decide what to fix, and Fix loops back to Review until the screens are clean" width="100%">
</p>

## Why

Code review can't see a UI. A component can pass every test and still have a button that does nothing, a field that's 4px off the grid, a label in shouting caps, and three lines of helper text saying the same thing twice. You find these by **looking** — so Loupe looks:

- 📸 **It works from the real thing.** Live screenshots through Chrome DevTools, at `1440 × 900` and `390 × 844`, every state and the full scroll.
- 🎯 **It shows, not tells.** Each finding is a numbered mark on the screenshot, with a severity and a fix you could ship today.
- 🧭 **You stay in charge.** It summarises, then asks — which findings, which direction — and remembers what you said no to.
- 🔁 **It checks its own work.** After fixing, it re-captures and re-critiques, and loops until the screen is clean.

<br>

<p align="center">
  <img src="assets/example.svg" alt="Example Loupe summary: a profile settings screen with four numbered marks, beside the four findings with severity and fixes" width="100%">
</p>

## How it works

Every request starts with **intent classification** — Loupe works out what you're actually asking for and runs only the stages that need to happen.

| Mode | When you say… | What runs |
| --- | --- | --- |
| 🗺️ **discover** | "what screens are there?", "set up loupe" | Discovery → Summary |
| 🔎 **audit** | "review the settings page", "what's wrong with this?" | Discovery → Review → Critique → Summary → Elicit |
| ✨ **polish** | "make it clean and polished" | … → Elicit → **Fix ⟲** |
| 🎨 **redesign** | "redesign the editor" | … → Elicit **directions** → **Fix ⟲** |
| 🔧 **fix** | "the save button overflows on mobile" | Review → Fix → Review → Summary |
| ✅ **verify** | "did my change break anything?" | Review → Critique (diff vs last run) → Summary |
| ♿ **a11y** | "check accessibility" | audit, with contrast, focus and semantics weighted first |

Say *"just do it"* and Loupe runs autonomously: no questions, every high and medium finding fixed within the cycle cap, a full report at the end.

### The stages

| | Stage | What happens |
| --- | --- | --- |
| **1** | **Discovery** | Reads your project profile and past decisions, your design system and tokens, your routes — and connects to the live app. |
| **2** | **Review** | Screenshots every screen in scope, in every meaningful state, desktop and mobile. Measures what looks off. Checks the console. |
| **3** | **Critique** | Judges each shot on seven axes and writes `findings.json` — severity, the element, and a concrete fix. |
| **4** | **Summary** | Draws numbered marks on the screenshots, builds `report.html`, and leads with what matters most. |
| **5** | **Elicit** | Asks you, with options tied to the marks: fix which findings? which direction? the judgement calls? |
| **6** | **Fix** | Applies what you approved, rebuilds, re-captures, re-critiques — and loops until clean. Then runs your typecheck, tests and build. |

### The seven axes

1. **Layout & alignment** — grids, edges, spacing rhythm, stray horizontal scroll, dead space
2. **Typography & hierarchy** — scale, casing, truncation; does the primary action win?
3. **Colour, contrast & polish** — WCAG AA, tokens, radii, shadows, one loud thing at a time
4. **Responsiveness & clipping** — what breaks at 390px
5. **Intent & completeness** — your request, your feedback, your standing decisions
6. **Over-complexity** — more controls, boxes, lines or helper text than the job needs
7. **Dead behaviour** — buttons that do nothing, links to nowhere, wrong counts, impossible states

## Install

```text
/plugin marketplace add Traves-Theberge/loupe
/plugin install loupe@loupe
```

> The repository is private — your GitHub credentials need read access.

**Needs:** Node 22+ (no npm dependencies) and a Chromium-based target with a DevTools port — your dev server plus Loupe's own `launch`, Electron started with `--remote-debugging-port=9222`, or a Chrome started the same way.

## Use

```text
/loupe:init                                   # write .claude/loupe.json for this project
/loupe:review audit the settings page
/loupe:review polish every editor dialog — clean and consistent
/loupe:review redesign the onboarding flow
/loupe:review did the last change break the dashboard on mobile?
```

Or just ask in conversation — *"have Loupe look at the checkout form"*. Every run lands in `.loupe/runs/<when>-<what>/`:

```
shots/          raw screenshots, desktop and mobile
marked/         the same, with numbered findings drawn on
findings.json   every finding: axis, severity, element, fix, status
decisions.json  what you approved, declined and chose
report.html     the whole run, browsable — open it in any browser
```

## Teach it your project — `.claude/loupe.json`

Optional, but it makes Loupe faster and safer. `/loupe:init` writes it for you; the full template is [`templates/loupe.json`](templates/loupe.json).

```jsonc
{
  "url": "http://localhost:5173",
  "cdp": { "port": 9222, "page": "My App" },
  "start": { "command": "npm run dev", "allowed": false },   // Loupe asks before starting anything
  "build": "npm run build",
  "verify": ["npx tsc --noEmit", "npm test", "npm run build"],
  "designDoc": "DESIGN.md",
  "components": "src/components/ui",
  "routes": [{ "name": "Settings", "path": "#/settings" }],
  "safety": { "never": ["Save", "Delete", "Send", "Pay"], "protectedPaths": [".env", "server/"] }
}
```

Standing preferences — *"never use red for off"*, *"keep the delete confirmation"* — are kept in `.loupe/decisions.json`, and Loupe won't propose them again.

## Safe on live apps

Loupe is built to run against real apps with real data:

- 🚫 never presses **Save / Submit / Delete / Send / Pay**, never toggles a real setting, never types into a live message box
- 🧪 fills forms only in **unsaved** create dialogs, then cancels
- 🔌 never starts or restarts your app unless the profile says it may
- 🔒 never commits, pushes or deploys; never edits protected paths
- 🙈 never copies on-screen data into code or reports; deletes screenshots that show secrets

## What's inside

```
.claude-plugin/       plugin + marketplace manifests
skills/loupe/         the front door: identity, intent classification, routing
skills/discovery/     1 · learn the project, reach the app
skills/review/        2 · capture protocol
skills/critique/      3 · the seven-axis rubric and findings.json
skills/summary/       4 · marks, report, the chat summary
skills/elicit/        5 · asking for direction
skills/fix/           6 · apply, re-capture, loop, verify
agents/loupe.md       the worker for heavy review / critique / fix runs
commands/             /loupe:review, /loupe:init
scripts/cdp.mjs       DevTools helper — launch, nav, shot, mark, eval, errors, overflow
scripts/report.mjs    findings.json → report.html
templates/loupe.json  project profile template
```

### The DevTools helper, on its own

```text
node scripts/cdp.mjs [--port 9222] [--page TEXT] <command>

  launch <url> [--headless]                    open a browser with DevTools on --port
  pages                                        list debuggable pages
  nav <url | #hash>   ·   reload   ·   wait "<js>" [ms]
  shot <file.png> [WxH] [--full]               screenshot at an emulated viewport
  mark <findings.json> <screen> <out.png> [WxH] draw numbered findings, then capture
  eval "<js>"                                  run JavaScript in the page
  errors [seconds] [--reload]                  console errors and exceptions
  overflow                                     elements past the viewport or clipped
```

`LOUPE_PORT`, `LOUPE_PAGE` and `LOUPE_BROWSER` set the defaults.

## License

MIT © Traves Theberge
