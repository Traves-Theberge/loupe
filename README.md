<div align="center">

<p align="center">
  <img src="assets/banner.png" alt="Loupe. See every screen of your app. Mark it. Redraw it. Fix it." width="100%">
</p>

<p>
  <img src="https://img.shields.io/badge/version-0.24.0-111215?style=flat-square&labelColor=0a0b0d" alt="Version 0.24.0">
  <img src="https://img.shields.io/badge/node-22%2B-111215?style=flat-square&labelColor=0a0b0d" alt="Node 22+">
  <img src="https://img.shields.io/badge/dependencies-0-059669?style=flat-square&labelColor=0a0b0d" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Antigravity_%2B_Claude_Code-native-111215?style=flat-square&labelColor=0a0b0d" alt="Google Antigravity and Claude Code">
  <img src="https://img.shields.io/badge/license-MIT-111215?style=flat-square&labelColor=0a0b0d" alt="MIT License">
</p>

<p><strong>A visual design &amp; UI QA partner for Google Antigravity and Claude Code.</strong><br>
Captures live screenshots across every screen size through Chrome DevTools, grounds critiques in your design system and real references, marks every defect visually, and fixes only what you approve — in a screenshot-checked loop.</p>

<p>
  <a href="#quick-start">Quick Start</a> ·
  <a href="#the-5-step-workflow">5-Step Workflow</a> ·
  <a href="#what-it-produces">Examples</a> ·
  <a href="#tool-matrix">Tool Matrix</a> ·
  <a href="#safety">Safety</a> ·
  <a href="docs/pipeline.md">Pipeline Contract</a>
</p>

<sub>Works with any UI rendered in Chromium — React · Next · Remix · Angular · Vue · Nuxt · Svelte · Solid · Qwik · Astro · Lit · htmx · plain HTML · Electron · Tauri · Ionic · Flutter Web · Storybook</sub>

</div>

---

## Quick Start

**Requirements:** Node 22+ (zero npm dependencies), Chrome / Chromium / Edge, and your app running locally.

### Google Antigravity (Native Plugin + MCP App)

Link or clone into your Antigravity plugins directory:

```powershell
# Windows (PowerShell)
New-Item -ItemType Junction -Path "$env:USERPROFILE\.gemini\config\plugins\loupe" -Target (Get-Location)
```

```bash
# macOS / Linux
ln -s "$(pwd)" ~/.gemini/config/plugins/loupe
```

- **Left sidebar + auto-open side pane:** Ships a native MCP App (`loupe_open` via `mcp_config.json`) that adds **Loupe** to Antigravity's left sidebar and auto-opens side-by-side with chat.
- **Embedded chat reports:** Marked screenshots, reference captures, and before → after pairs render directly in chat wrapped in structured tables.
- **Direct bidirectional feedback:** Approve/deny findings, draw `U1`..`Un` annotation boxes (`A`), and click **Send feedback** — saves `feedback.json` and messages the active conversation directly.

### Claude Code

```text
/plugin marketplace add Traves-Theberge/loupe
/plugin install loupe@loupe
```

> **In Orca**, add the sidebar panel below. Elsewhere it uses the live local browser gallery (`http://127.0.0.1:4477/`) and self-contained `report.html` for visual review, annotations, and `feedback.json`.

### Orca Sidebar (with Claude Code)

```bash
orca plugin install Traves-Theberge/loupe    # to work on Loupe itself: orca plugin dev load . (restarts the panel on every file change, saved answers included)
```

Orca lists the access it asks for and prints the command that approves it. **Loupe** then sits in the right sidebar:

- **Follows your project:** switch workspace in Orca and it switches too, also to one with no review yet. The back arrow lists every run and project.
- **Follows your work:** shows the newest run and updates as Claude captures, critiques and fixes.
- **Answers the right session:** **Send feedback** goes to the Claude chat or idle terminal that ran Loupe, and asks when it can't tell which. It never types into a terminal that is busy or waiting on a question.
- **Quick to answer:** `J` / `K` move between findings, `Y` / `N` approve or deny, `A` draws a note on the screenshot, `C` compares with the fixed version. The back arrow opens past runs, projects and references.
- **Same panel as Antigravity:** one page (`assets/mcp-app.html`), same `feedback.json`.

---

## The 5-Step Workflow

Loupe surfaces **5 numbered slash commands** in both Antigravity and Claude Code. The everyday path is **design, then build**: setup is once per project, research is for a redesign or a new app, and Loupe checks each page by itself when it is redrawn and again when it is built. All other 45 specialized, utility, pipeline, and maintainer skills are hidden from `/` (`user-invocable: false` + `disable-slash-command: true`) and invoked automatically from plain English.

| Step | Command | What it does | Edits code? |
| --- | --- | --- | --- |
| **1** | `/loupe:1-start` | Builds `.loupe/brief.json`, `.claude/loupe.json` and `.loupe/system.json` (tokens, components, docs), and copies the app into a booklet of pages. Once per project | No |
| **2** | `/loupe:2-research` | Detects your UI library (18 supported), pulls official docs, captures fresh award-winning references across all screen sizes (`390 · 768 · 1440` or `420` sidebar), writes borrow/avoid + plan. For a redesign or a new app | No |
| **3** | `/loupe:3-design` | You mark, edit and approve pages of the booklet; Loupe redraws them as you say, and checks by itself that nothing got worse | No |
| **4** | `/loupe:4-check` | A full review, when you want one. Captures live screenshots, scroll positions, every state of every control at desktop and mobile, health, WCAG 2.2 AA a11y, and per-size fit/control sweeps; what it finds (`F1`..`Fn`) shows on the pages | No |
| **5** | `/loupe:5-build` | Builds approved pages, findings and marks into your code in its own patterns, compares the app with each page until they match, checks it again, and reports what is fixed, open or newly broken | Approved only |

<p align="center">
  <img src="assets/pipeline.png" alt="Loupe 5-step dual-provider workflow: 1-start, 2-research, 3-design, 4-check, 5-build" width="100%">
</p>

**Natural-language utilities** (no slash command needed): ask to *"show me the whole app"* or *"where do I change this"* (`app`), *"check WCAG accessibility"* (`a11y`), *"fix this overflowing button"* (`fix`), *"explain F3 / this component"* (`explain`), *"open the Loupe gallery"* (`gallery`), *"add linear.app as a reference"* (`add-reference`), *"refresh our design system"* (`learn-system`), *"write a handoff note for the owners"* (`handoff`), or *"clean up Loupe"* (`clean`). Say **"just do it"** on any run to run autonomously within the cycle cap.

### The whole app on one board

`.loupe/app.json` lists every screen and state of your app. `gallery.mjs .loupe --app` opens them at `/app`:

- **Every screen in one searchable list**, one at a time or a whole group as a grid, at any of your sizes.
- **Live:** it reloads when a watched file changes and keeps its place. When the app isn't running it says how to start it.
- **Its playbook beside it:** the design system, journeys, documents, API operations, and checks as text to copy.
- **Findings where they belong:** each screen shows what is open on it and when it was last reviewed.
- **Nothing missed:** a review takes its screens from the same list, and isn't done while a chosen one wasn't captured.

`app.mjs init` starts the list from your routes; `app.mjs check` says what is wrong with it. The format is in [`docs/pipeline.md`](docs/pipeline.md#the-whole-app--loupeappjson).

---

## What It Produces

Every finding cites a numbered check from [`docs/rubric.md`](docs/rubric.md), your design system (`.loupe/system.json`), or a `borrow` trait from your references — never vague taste. It also says who it hurts, how sure Loupe is, and how to tell when it is fixed. Loupe walks your users' main tasks step by step and challenges its own findings before you see them ([`docs/expert.md`](docs/expert.md)).

<p align="center">
  <img src="assets/example.png" alt="Loupe inspection example: marked profile settings screenshot beside monochrome finding cards and feedback dock" width="100%">
</p>

<table>
<tr>
<td width="50%"><b>1. Marked live capture</b> — numbered defect boxes drawn directly on the live page<br><br><img src="assets/examples/2-marked-1440.png" alt="Marked settings page with numbered findings"></td>
<td width="50%"><b>2. Antigravity Inspector</b> — Architectural Monochrome side pane with <code>Fit/100%</code>, <code>Annotate (A)</code>, filter pills, <code>⌘K</code>, and sticky feedback dock<br><br><img src="assets/examples/6-sidecar-420.png" alt="Loupe Architectural Monochrome sidecar panel at 420x900" width="320"></td>
</tr>
</table>

### Nine-Axis Rubric ([`docs/rubric.md`](docs/rubric.md))

| Axis | Prefix | Examples |
| --- | --- | --- |
| **Layout** | `L` | Shared grid (`L1`), spacing rhythm (`L2`), responsive adaptation (`L9`–`L13`), what matters first (`L14`) |
| **Typography** | `T` | Visual hierarchy (`T1`), casing (`T5`), unrevealed truncation (`T7`), survives zoom (`T9`) |
| **Colour & Polish** | `C` | Semantic restraint (`C2`), single loud CTA (`C3`), interactive states (`C7`), proportion (`C8`), light and dark (`C9`) |
| **Responsiveness** | `R` | Overflow/clipping (`R6`), widened viewport (`R7`), dialogs (`R8`), tooltips (`R9`), covered bars (`R10`) |
| **Intent & Controls** | `I` | Menus open & fit (`I6`), keyboard nav (`I7`), safe controls work (`I8`), inputs (`I9`), icon tooltips (`I10`), component standards (`I11`), motion, forms and words (`I12`–`I14`), tasks, navigation, honesty, data and real content (`I15`–`I27`) |
| **Complexity** | `X` | Duplicate controls (`X1`), progressive disclosure (`X3`), needless words, decoration, badges and numbers (`X7`–`X12`) |
| **Dead & Health** | `D` | Dead controls (`D1`), broken links (`D2`), console errors (`D6`), unguarded destructive actions (`D7`), failed requests/sockets (`D8`) |
| **System & Refs** | `S` | Off-scale values (`S1`), shared components (`S2`), reference traits (`S4`), house pattern reuse (`S6`) |
| **Accessibility** | `A` | WCAG 2.2 AA: contrast (`A1`), names (`A3`), target size (`A5`), focus order & visibility (`A6`–`A7`), status messages (`A14`), keyboard traps, sign-in and surprises (`A16`–`A22`) |

---

## Tool Matrix

All 24 scripts under `scripts/` are standalone ESM Node 22+ tools with zero npm dependencies (`--help` prints usage). For full agent instructions and stage contracts, see [`AGENTS.md`](AGENTS.md), [`rules/AGENTS.md`](rules/AGENTS.md), [`CLAUDE.md`](CLAUDE.md), [`GEMINI.md`](GEMINI.md), and [`docs/pipeline.md`](docs/pipeline.md).

| Stage | Script | Purpose |
| --- | --- | --- |
| **Discover** | `app.mjs` · `book.mjs` · `screens.mjs` · `discover.mjs` · `patterns.mjs` · `owners.mjs` | Lists the whole app, takes a clean picture of every screen and what opens in it, and writes the review's scope from it, maps framework/routes/tokens/components, extracts house conventions, resolves `CODEOWNERS` + git owners |
| **Research** | `research.mjs` | `--detect-stack` (18 UI libraries + official docs); `--where` says where to look; `<urls>` studies each reference whole: sections, open menus, footer, controls, phone menu and subpages at every target size; `--check` refuses a half-done study |
| **Review** | `cdp.mjs` · `scroll.mjs` · `components.mjs` · `health.mjs` · `fit.mjs` · `controls.mjs` · `tells.mjs` · `stress.mjs` | Chrome DevTools driver, scroll captures, DOM→component mapping & state forcing, network/console health watch, per-size fit/tooltip/control sweeps, real-content stress (long text, 200% zoom) |
| **Critique** | `components.mjs standards` · `coverage.mjs` · `validate.mjs` · `cdp.mjs mark` | Published standard per control; fails while a size, state or mobile mark is missing; schema & rubric validation; draws numbered finding overlays + `.json` sidecars |
| **UI & Feedback** | `report.mjs` · `gallery.mjs` · `mcp-server.mjs` · `feedback.mjs` | Builds `report.html`, serves live gallery / Antigravity sidecar & MCP App (`ui://loupe/app.html`), reads/waits/acknowledges `feedback.json` |
| **Assets & Clean** | `render-assets.mjs` · `clean.mjs` · `finish.mjs` | Renders monochrome `@2x` PNGs from `assets/*.svg`; closes Loupe browsers & prunes old runs; finishes a project |

### When a project is finished

Say **"I'm done with this project, clean up Loupe"**. Loupe shows what stays and what goes, and asks first. Then every review becomes one small one: the final picture of each screen at each size, what is still open, what you turned down and why, and the files that changed. The brief, design system, references and decisions stay. Months later, ask for a change as usual, and **verify** compares with those pictures.

---

## Safety

Built to inspect real apps with real data:

- **Click guard:** Never clicks **Save / Submit / Delete / Send / Pay / Connect / Restart / Wake** (or your `safety.never` labels), never toggles real settings, and never types into live message boxes.
- **Form safety:** Only tests inputs inside unsaved create dialogs (then cancels); keyboard checks press `Tab` / `Escape` only.
- **Process isolation:** Never starts or restarts your app unless `start.allowed: true` in `.claude/loupe.json`; reference captures run in a separate headless browser on public pages only.
- **Repo hygiene:** Never commits, pushes, deploys, or edits `safety.protectedPaths`.

---

## Repository

```text
plugin.json               Antigravity native plugin manifest
mcp_config.json           Antigravity native MCP App server config (loupe_open)
orca-plugin.json          Orca sidebar plugin manifest (panel: assets/mcp-app.html)
orca/worker.mjs           Orca plugin worker: run data, feedback, messaging the Claude session
.claude-plugin/           Claude Code plugin + marketplace manifests
rules/AGENTS.md           Antigravity always-on runtime rules & tool matrix
AGENTS.md                 Universal agent guide (plus CLAUDE.md & GEMINI.md)
sidecars/gallery/         Antigravity fallback sidecar extension
skills/                   Public (5): 1-start · 2-research · 3-design · 4-check · 5-build
                          Hidden (45): look · app · book · audit · polish · redesign · research · setup · verify ·
                          fix · a11y · gallery · explain · add-reference · learn-system · handoff ·
                          clean · bench · improve · stage-* · ground-*
agents/worker.md          Autonomous worker prompt (Review, Critique, Fix)
scripts/                  24 zero-dependency Node 22+ ESM tools + lib/ (cdp-connect · app-data · orca · app-*: the board)
docs/                     expert.md · pipeline.md · rubric.md · references.md · frameworks.md · summary-format.md
bench/                    Fixtures, tools.mjs, feedback.mjs (21 checks), coverage.mjs (nothing skipped), panel.mjs (Orca + MCP panel), panel-host.mjs (the panel in a browser), adherence.mjs
templates/loupe.json      Project profile template
assets/                   logo.{svg,png} · banner.png · social.jpg (GitHub's link preview) · mcp-app.html · pipeline.{svg,png} · example.{svg,png} · examples/
```

### Verification & Asset Maintenance

```bash
node --check scripts/*.mjs            # verify all CLI scripts
node bench/coverage.mjs                # a run that skipped a size, component, standard or phone mark fails
node bench/feedback.mjs               # 21/21 end-to-end Chromium feedback checks
node bench/own-ui.mjs                 # Loupe's own screens, every state at an address (.loupe/app.json)
node bench/finish.mjs                 # finishing a project: what is kept, removed and refused
node bench/screens.mjs                # clean pictures of every screen, on a small made-up app
node bench/book.mjs                   # the booklet: copy, mark, send, answer, edit, undo
node bench/path.mjs                   # one page from finding to built
node bench/check.mjs                  # the check that runs by itself, after redrawing and after building
node bench/look.mjs                   # Loupe's own colours: the same everywhere, and readable
node bench/app.mjs                    # the app board end to end, on a made-up app with 300 screens
node bench/panel.mjs                  # the side panel end to end, as Orca and as an MCP App host
orca plugin test .                    # the Orca worker against Orca's stand-in host
node scripts/render-assets.mjs        # regenerate @2x monochrome PNGs from assets/*.svg
```

---

## License

MIT © Traves Theberge
