<div align="center">

# 🔍 Loupe

### Look closely. Critique honestly. Fix what you agree on.

**Loupe is a design partner for Claude Code.** It opens your running app, takes real screenshots at desktop and phone sizes, marks every problem on them, tells you what it found — then asks what you want before it touches your UI.

<sub>Screens, forms, editors, settings, dashboards — any interface that renders in Chromium:<br>Angular · React · Next · Remix · Vue · Nuxt · Svelte · SvelteKit · Solid · Qwik · Astro · Preact · Lit · Ember · htmx · plain HTML · Electron · Tauri · Ionic · Flutter web · Storybook</sub>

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
- 📐 **It's grounded, not opinionated.** Every finding cites your design system — tokens, components, written rules, checked against what the app actually renders — or a reference you chose, or a named craft rule.
- 🔁 **It checks its own work.** After fixing, it re-captures and re-critiques, and loops until the screen is clean.

<br>

<p align="center">
  <img src="assets/example.svg" alt="Example Loupe summary: a profile settings screen with four numbered marks, beside the four findings with severity and fixes" width="100%">
</p>

## First run: a two-minute brief

The first time you use Loupe in a project it doesn't start judging — it asks what it should be aiming at. After a quick look at your code and your main screen, one short round of questions:

1. **The task** — find what's wrong · make it clean and polished · rethink a screen · fix something specific · check accessibility
2. **Where** — the screens that matter, from your routes
3. **The feel** — calm & minimal · dense & powerful · friendly & warm · bold · native-app polish — and what bugs you today
4. **References** — products to learn from, with exemplars suggested for *your* kind of screen (settings → Linear, Vercel, GitHub; forms → Stripe Checkout, Notion; dashboards → Vercel, Stripe, Grafana…), or your own link or image

Each reference is captured and measured, and you confirm what to **borrow** and what to **avoid**. Loupe builds a model of your design system, then writes `.loupe/brief.json` — every later run starts from it. Say *"just do it"* and it infers the brief silently instead.

## Grounded in your design system and your references

| Yardstick | Where it comes from | How it's used |
| --- | --- | --- |
| **Design system** — `.loupe/system.json` | Your tokens (CSS variables, Tailwind theme, theme files), shared components and their variants, and the rules in your design docs — **reconciled with what the live app renders** (`cdp.mjs styles` samples every colour, size, radius and gap on screen) | Off-scale values become findings with counts and example elements: *"14px gap ×16 — your scale has 12 and 16"* |
| **References** — `.loupe/references/` | Pages or images you point at (`/loupe:reference <url\|image>`), captured at your viewports, measured, with **borrow / avoid** lists | Gaps against the *borrow* list become findings; redesign directions are anchored in them; the report shows them side by side |
| **Craft** | WCAG contrast, alignment, hierarchy, the eight axes | Everything else — always named |

A difference from a reference you didn't ask to borrow is never a finding.

## You see what Loupe sees

Claude Code is a terminal — it can't draw images, and the screenshots Loupe reads are visible to Loupe, not to you. So Loupe never says "see the screenshot above". It shows its work where images render:

- 🖥️ **A live gallery in your browser.** On the first run Loupe starts a tiny local server (`127.0.0.1:4477`, `.loupe/` only) and opens it. The tab **follows the run**: screenshots appear as they're captured, then the numbered marks, then the findings beside them. Leave it open; every later run shows up there.
- 📄 **`report.html`** in each run folder — the same page as a file, to keep or share.
- 🔗 **Clickable paths** in chat for every marked image, and findings referred to by number (F3) so chat and marks line up.
- ❓ **Questions that point at the picture.** Before asking anything, Loupe makes sure the gallery is open, and each question says where to look: *"In the Loupe tab (Settings · Safety), F1–F4 are spacing…"*.

On a remote or headless machine where no browser can open, Loupe says so and falls back to the report file and paths.

## Works with any framework

Loupe judges the rendered page, so the framework only changes how it starts the app, finds routes and tokens, and sees a change land. [`docs/frameworks.md`](docs/frameworks.md) covers Angular (Material themes), Solid / SolidStart, React / Next / Remix, Vue / Nuxt, Svelte / SvelteKit, Qwik, Astro, Preact, Lit and web components (shadow DOM), Ember, server-rendered apps with htmx (Rails, Django, Laravel, Phoenix), plain HTML, Electron, Tauri, Capacitor / Ionic, Flutter web (canvas rendering) and Storybook — the best way to review a design system one state at a time.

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
| ♿ **a11y** | "check accessibility" | audit with **measured** WCAG 2.2 AA checks on every screen: contrast, names, alt text, target size, keyboard focus order and visibility, structure |
| 📐 **ground** | "use our design system", "learn from Linear" | build the system model and/or add references |

Say *"just do it"* and Loupe runs autonomously: no questions, every high and medium finding fixed within the cycle cap, a full report at the end.

### The stages

| | Stage | What happens |
| --- | --- | --- |
| **0** | **Onboard** | First run only: the brief — task, screens, feel, references, constraints. |
| **1** | **Discovery** | Loads the brief, the design-system model and the matching references, your routes — and connects to the live app. |
| **2** | **Review** | Screenshots every screen in scope, in every meaningful state, desktop and mobile. Measures what looks off. Checks the console. |
| **3** | **Critique** | Judges each shot on eight axes, cites the rule or reference behind each finding, and writes `findings.json` — severity, the element, the evidence, and a concrete fix. |
| **4** | **Summary** | Draws numbered marks on the screenshots, builds `report.html`, and leads with what matters most. |
| **5** | **Elicit** | Asks you, with options tied to the marks: fix which findings? which direction? the judgement calls? |
| **6** | **Fix** | Applies what you approved, rebuilds, re-captures, re-critiques — and loops until clean. Then runs your typecheck, tests and build. |

### The eight axes — and the rubric behind them

Each axis is backed by numbered checks in [`docs/rubric.md`](docs/rubric.md) — thresholds, how to measure, default severity — and every finding cites one (`L2`, `A3`…), so two runs judge the same way.

1. **Layout & alignment** — grids, edges, spacing rhythm, stray horizontal scroll, dead space
2. **Typography & hierarchy** — scale, casing, truncation; does the primary action win?
3. **Colour, contrast & polish** — WCAG AA, tokens, radii, shadows, one loud thing at a time
4. **Responsiveness & clipping** — what breaks at 390px
5. **Intent & completeness** — your request, your feedback, your standing decisions
6. **Over-complexity** — more controls, boxes, lines or helper text than the job needs
7. **Dead behaviour** — buttons that do nothing, links to nowhere, wrong counts, impossible states
8. **System & reference fit** — off-scale values, one-off components, broken rules, missing *borrow* traits

## Install

```text
/plugin marketplace add Traves-Theberge/loupe
/plugin install loupe@loupe
```

> The repository is private — your GitHub credentials need read access.

**Needs:** Node 22+ (no npm dependencies), Chrome / Chromium / Edge, and your app running — any dev server (Loupe opens a browser on it with `launch`), Electron started with `--remote-debugging-port=9222`, or a Chrome started the same way.

## Use

```text
/loupe:init                                   # the first-run brief: task, screens, feel, references
/loupe:system                                 # build / refresh the design-system model
/loupe:reference https://linear.app/settings  "the calm rows and quiet section titles"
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

Alongside it, Loupe keeps `.loupe/brief.json` (your task, feel, references and constraints), `.loupe/system.json` + `system.md` (the design-system model) and `.loupe/references/` — commit them so your team shares one yardstick. Standing preferences — *"never use red for off"*, *"keep the delete confirmation"* — are kept in `.loupe/decisions.json`, and Loupe won't propose them again.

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
skills/onboard/       0 · the first-run brief
skills/system/        the design-system model (code + docs + live values)
skills/references/    capture, measure and use references
skills/discovery/     1 · learn the project, reach the app
skills/review/        2 · capture protocol
skills/critique/      3 · the seven-axis rubric and findings.json
skills/summary/       4 · marks, report, the chat summary
skills/elicit/        5 · asking for direction
skills/fix/           6 · apply, re-capture, loop, verify
agents/loupe.md       the worker for heavy review / critique / fix runs
commands/             /loupe:review, /loupe:init, /loupe:system, /loupe:reference
scripts/cdp.mjs       DevTools helper — launch, nav, shot, mark, eval, errors, overflow
scripts/report.mjs    findings.json → report.html (--open shows it)
scripts/gallery.mjs   the live gallery: a local page that follows the run
docs/frameworks.md    how to find, reach and reload each framework
docs/rubric.md        the numbered checks behind every finding (incl. WCAG 2.2 AA)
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
  styles [out.json] [--tokens system.json]     design values in use; off-scale ones flagged
  a11y [out.json] [tabs]                       WCAG checks: contrast, names, alt, targets, focus order
```

`LOUPE_PORT`, `LOUPE_PAGE` and `LOUPE_BROWSER` set the defaults.

```text
node scripts/gallery.mjs [.loupe] [--port 4477] [--no-open]   live gallery of runs and references
node scripts/report.mjs <run>/findings.json [--open]          one run as a self-contained page
```

## License

MIT © Traves Theberge
