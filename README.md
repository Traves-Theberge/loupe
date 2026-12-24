<div align="center">

<p align="center">
  <img src="assets/banner.png" alt="Loupe — Look closely. Critique honestly. Fix what you agree on." width="100%">
</p>

**Loupe is a design partner for Claude Code and Google Antigravity.** It opens your running app, takes real screenshots at desktop and phone sizes, marks every problem on them, shows you the result in Antigravity's side pane or your browser — and lets you approve, deny, and annotate screenshots before it touches your UI.

<sub>Any interface that renders in Chromium — Angular · React · Next · Remix · Vue · Nuxt · Svelte · SvelteKit · Solid · Qwik · Astro · Preact · Lit · Ember · htmx · plain HTML · Electron · Tauri · Ionic · Flutter web · Storybook</sub>

</div>

<br>

<p align="center">
  <img src="assets/pipeline.png" alt="Loupe's pipeline: your request is classified into a mode; grounded in your design system and references, it runs Discovery, Review, Critique, Summary and Elicit; you decide what to fix; Fix loops back to Review until the screens are clean" width="100%">
</p>

## Contents

[Why](#why) · [What it produces](#what-it-actually-produces) · [Quick start](#quick-start) · [The pipeline](#the-pipeline) · [Modes](#modes--intent-routing) · [Grounding](#grounding--design-system-and-references) · [Keeps your codebase's patterns](#keeps-your-codebases-patterns) · [Seeing the work](#seeing-the-work) · [The rubric](#the-rubric) · [Tools](#tools) · [Benchmark and self-improvement](#benchmark-and-self-improvement) · [Stage contract](#the-stage-contract) · [Reference documentation](#reference-documentation) · [Files](#files-loupe-writes) · [Project profile](#project-profile--claudeloupejson) · [Frameworks](#frameworks) · [Safety](#safety) · [Repository](#repository) · [License](#license)

## Why

Code review can't see a UI. A component can pass every test and still have a button that does nothing, a field 4px off the grid, a label in shouting caps, three lines of helper text saying the same thing twice, and grey-on-grey text nobody can read. You find these by **looking** — so Loupe looks.

- 📸 **Real screenshots** of the running app through Chrome DevTools — every screen in scope, every meaningful state, desktop and mobile.
- 🎯 **Shows, not tells** — every finding is a numbered mark on the screenshot, with a severity, the evidence and a fix you could ship today.
- 📐 **Grounded** — each finding cites your design system, a reference you chose, or a numbered rubric check. Not taste.
- ♿ **Measured accessibility** — contrast, names, focus order and target sizes computed on the live page, mapped to WCAG 2.2 AA.
- 📏 **Every size, every control** — at five sizes by default (390, 768, 1280, a short 1280 × 640, 1440) it checks that each screen fits, that its tooltips and dialogs fit, and that every control works and shows its states — then judges how well the layout uses each size.
- 🧭 **You decide** — it summarises in your browser, asks which findings and which direction, and remembers what you said no to.
- 🔁 **It checks its own work** — after fixing it re-captures and re-critiques, looping until clean.

<p align="center">
  <img src="assets/example.png" alt="Example Loupe summary: a profile settings screen with four numbered marks, beside the four findings with severity and fixes" width="100%">
</p>

## What it actually produces

Real output — Loupe's own tools run against a synthetic settings page with planted defects ([`assets/examples/`](assets/examples/), regenerable).

<table>
<tr>
<td width="50%"><b>Review</b> — the live page, captured through DevTools at 1440 × 900 (and 390 × 844)<br><br><img src="assets/examples/1-review-1440.png" alt="The synthetic workspace settings page as captured in Review"></td>
<td width="50%"><b>Critique → marked</b> — each finding drawn on the live page, numbered and coloured by severity<br><br><img src="assets/examples/2-marked-1440.png" alt="The same page with seven numbered findings outlined: a loud unguarded reset button, a dead link, an unnamed tiny icon button, a placeholder-only field, a duplicated setting, an all-caps label and off-scale row spacing"></td>
</tr>
<tr>
<td width="50%"><b>Antigravity Sidecar — Architectural Monochrome</b> — live side pane with <code>⌘K</code>, theme switcher, <code>Fit/100%</code>, <code>Pin</code>, filter pills, and sticky feedback dock<br><br><img src="assets/examples/6-sidecar-420.png" alt="Loupe Architectural Monochrome sidecar panel in Antigravity at 420x900" width="320"></td>
<td width="50%"><b>Elicit, in place</b> — approve or deny each finding, or draw your own mark (U1) on the screenshot<br><br><img src="assets/examples/5-gallery-findings-1440.png" alt="The gallery's screen view: the marked screenshot with a user's dashed U1 mark beside findings with Approve and Deny controls and bulk actions"></td>
</tr>
</table>

```
**Loupe · audit · Workspace › Settings** — 3 high · 3 medium · 1 low

**Fix first**
F1 · high · D7 · Workspace › Settings — Reset everything clears the form in one click, as loud as Save
F2 · high · D2 · Workspace › Settings — Learn more links to #
F3 · high · A3 · Workspace › Settings — The ✕ button has no accessible name and is 16×16px
F5 · medium · X1 · Workspace › Settings — Weekly digest is offered twice
F7 · medium · S1 · Workspace › Settings — Rows use 14px gaps, off the 4/8/12/16/24 scale
```

## Quick start

### Claude Code

```text
/plugin marketplace add Traves-Theberge/loupe
/plugin install loupe@loupe
```

> The repository is private — your GitHub credentials need read access.

### Google Antigravity (native plugin + sidecar UI extension)

Clone or link this repository into your Antigravity plugins directory (`~/.gemini/config/plugins/loupe` on macOS/Linux, `%USERPROFILE%\.gemini\config\plugins\loupe` on Windows, or `.agents/plugins/loupe` inside a workspace), then enable **Loupe** in Antigravity's **Plugins** settings.

Loupe ships a native Antigravity sidecar extension (`sidecars/gallery/`):
- **Live side pane:** `scripts/gallery.mjs` automatically connects the running sidecar to your active workspace's `.loupe/` directory and opens in Antigravity's side pane (`[Loupe](sidecar://loupe/gallery/)`).
- **Bidirectional feedback:** Approve/deny findings, draw `U1`..`Un` annotation boxes on screenshots, add a general note, and click **Send feedback to Loupe** — Antigravity receives your feedback via `scripts/feedback.mjs` and acknowledges it live (**applied by Loupe**) as it starts fixing.

### Usage

Then, in any project with a running app:

```text
/loupe:setup                                              # the first-run brief (or just start — Loupe runs it for you)
/loupe:look at the settings page — something feels off   # Loupe works out what you want
/loupe:audit settings and the editors                     # what's wrong — changes nothing
/loupe:polish the editors, like https://linear.app/settings — ignore the chat
/loupe:a11y checkout and sign-up
```

Every run can carry its own **instructions** and **attached references** (links or images) on top of the brief — Discovery stages them before anything is captured.

**Needs:** Node 22+ (no npm dependencies), Chrome / Chromium / Edge, and your app running.

## The pipeline

A request goes to the **front door** (`/loupe:look`, or a mode call like `/loupe:polish` that skips the guessing), which picks a mode and runs only the stages that mode needs. Stages that talk to you run in your conversation; heavy stages (many screenshots, many edits) are handed to the **`loupe:worker` agent**.

| # | Step | What happens | Runs in | Tools | Reads | Writes |
| --- | --- | --- | --- | --- | --- | --- |
| **0** | **Onboard** — first run only | Looks at your code and main screen, then one round of questions: task, screens, feel, references (exemplars suggested for your kind of screen), constraints | conversation | Read, Grep, AskUserQuestion · `cdp launch` `shot` `styles` · gallery | `package.json`, design doc, routes | `.loupe/brief.json`, `.claude/loupe.json`, `.loupe/references/` |
| **1** | **Discovery** — staging the run | Takes **this run's instructions and any references you attach** (captured and measured; kept for this run or added to the brief), loads the brief, design-system model and standing decisions, identifies the framework and routes, connects to the live app, and confirms the scope with a one-line plan | conversation | Read, Glob, Grep, AskUserQuestion · `discover.mjs` `patterns.mjs` `owners.mjs` · `cdp pages` `launch` · `docs/frameworks.md` | your request, profile, brief, system, references, decisions | `<run>/run.json`, `scope.md`, `discover.json`, `conventions.json` |
| ↳ | *System* (as needed) | Builds the design-system model from tokens, components and docs, reconciled with what the app renders | conversation or agent | Read, Grep · `cdp styles` | tokens, theme, components, design docs | `.loupe/system.json`, `system.md` |
| **2** | **Review** | Captures every screen in scope, in every meaningful state, at 1440 × 900 and 390 × 844, with the scroll covered; at **every profile size** checks that it fits, that its tooltips fit and that every control works (the fit sweep); measures what looks off; checks the console and accessibility | agent | Read (each PNG) · `cdp nav` `wait` `viewport` `inventory` `click` `measure` `eval` `shot` `styles` `a11y` · `scroll list` `capture` · `components map` `states` · `health` · `fit sweep` (`fit`, `fit --tooltips`, `controls`) | `scope.md`, `run.json` → `viewports.sizes` | `<run>/shots/`, `scroll-*.json`, `states/`, `components-*.json`, `health-*.json`, `inventory-*.json`, `styles-*.json`, `a11y-*.json`, `fit-*`, `tooltips-*`, `controls-*-<w>.json` |
| **3** | **Critique** | Walks the rubric for every screen across nine axes (the ninth is accessibility), against this run's instructions and references, **size by size** — what doesn't fit or doesn't work at each size, and how the layout should be optimised for it; rates each finding; ties it to an element, a size and a fix; cites the rule, reference or rubric id | agent | Read · `docs/rubric.md` | shots, `run.json`, system, references, a11y results, the per-size `fit` / `tooltips` / `controls` files | `<run>/findings.json` |
| ↳ | *Mark* | Draws numbered marks on the critiqued screens while they're still in state (`loupe:stage-critique` → *Mark*) | agent | `cdp mark` · `validate.mjs` | `findings.json` | `<run>/marked/` |
| **4** | **Summary** | Shows and reports: builds the report (with a *Fits* grid of screens by sizes), opens the live gallery, and leads the chat with what matters most and one line per size | conversation | Bash · `report.mjs` · `gallery.mjs` | `findings.json`, `marked/` | `report.html` |
| **5** | **Elicit** | Asks you — pointing at the marks in the gallery — which findings to fix, which direction to take, and the judgement calls; offers to remember rules | conversation | AskUserQuestion | `findings.json` | `<run>/decisions.json`, `.loupe/decisions.json` |
| **6** | **Fix** ⟲ | Applies what you approved, rebuilds, re-captures, re-critiques; loops until clean (1–5 cycles); marks findings fixed only once seen on a screenshot; runs your typecheck, tests and build | agent | Edit, Write, Bash · `cdp reload` `wait` `shot` · `health` · `patterns.mjs examples` | approved findings, chosen direction | your source, `shots/<screen-id>-c<N>-<width>.png`, `findings.json` statuses |

Then **Summary** runs again with before → after; **Handoff** (`loupe:stage-handoff`) writes `<run>/handoff.md` for the code's owners when code changed or decisions were left for them.

## Modes — intent routing

| Mode | When you say… | Steps |
| --- | --- | --- |
| 🗺️ **discover** | "what screens are there?", "map the UI" | 1 → 4 |
| 🔎 **audit** | "review the settings page", "what's wrong with this?" | 1 → 2 → 3 → 4 → 5 |
| ✨ **polish** | "make it clean and polished" | 1 → 5, then 6 ⟲ |
| 🎨 **redesign** | "redesign the editor" | 1 → 5 with **directions**, then 6 ⟲ |
| 🔧 **fix** | "the save button overflows on mobile" | 1 → 2 → 6 ⟲ → 7 |
| ✅ **verify** | "did my change break anything?" | 1 → 2 → 3 (diffed against the last run) → 4 |
| ♿ **a11y** | "check accessibility" | as audit, with `cdp a11y` on every screen and the A-checks first |
| 📐 **ground** | "use our design system", "learn from Linear" | System and/or References → 4 |
| ✉️ **handoff** | "tell the team", "write it up for the owners" | Handoff on the last run |

Most modes have their own call (`/loupe:audit`, `/loupe:polish`, `/loupe:fix`, `/loupe:verify`, `/loupe:a11y`, `/loupe:handoff`; ground is `/loupe:learn-system` or `/loupe:add-reference`; discover goes through `/loupe:look`); `/loupe:look` picks the mode for you. Step 0 runs first whenever there's no brief yet. Say **"just do it"** and Loupe runs autonomously: the brief is inferred, Elicit is skipped, every high and medium finding is fixed within the cycle cap, and you get a full report at the end.

## Keeps your codebase's patterns

Loupe adapts to the repo, not the other way round. Discovery learns the house style (`patterns.mjs conventions`) and who owns the code (`owners.mjs`); before every fix it finds the existing files to copy (`patterns.mjs examples`) and reuses their components, imports, naming and voice — a second way of doing something the repo already does once is treated as a regression (rubric S6). Anything it can't settle from the code goes to the **prime developers** in a handoff note with pointed, multiple-choice questions (`/loupe:handoff`), which Loupe never sends on its own.

## Grounding — design system and references

Loupe never judges by taste alone. Its yardsticks, in order:

| Yardstick | Built from | Used as |
| --- | --- | --- |
| **This run's instructions** · `run.json` | What you asked for this time, and references you attached to it | Overrides the brief for this run |
| **Your design system** · `.loupe/system.json` | Tokens (CSS variables, Tailwind theme, theme files), shared components and variants, rules in your design docs — **reconciled with what the live app renders** (`cdp styles` samples every colour, size, radius and gap on screen) | Off-scale values become findings with counts and example elements: *"14px gap ×16 — your scale has 12 and 16"* |
| **Your references** · `.loupe/references/` | Pages or images you point at (`/loupe:add-reference <url\|image>`, onboarding, or attached to a run), captured at your viewports in a separate browser, measured, with **borrow** and **avoid** lists | Gaps against *borrow* become findings; redesign directions are anchored in them; shown beside the screen they're for in the report (when listed in `run.json`) and all together in the gallery's `/refs` |
| **The rubric** · `docs/rubric.md` | Numbered checks with thresholds | Everything else — always cited |

A difference from a reference you didn't ask to borrow is never a finding.

## Seeing the work

Claude Code is a terminal — it can't draw images, and the screenshots Loupe reads are visible to Loupe, not to you. So Loupe shows its work where images render:

- 🖥️ **A live gallery** (`127.0.0.1:4477`, `.loupe/` only) opens in your browser and **follows the run** — screenshots as they're captured, then the numbered marks, then the findings beside them; references during onboarding; every past run.
- 📄 **`report.html`** in each run folder — the same page as a file.
- 🔗 **Clickable paths** in chat for every marked image, with findings referred to by number (F3).
- ❓ **Questions that point at the picture** — *"In the Loupe tab (Settings › Safety), F1–F4 are spacing…"*.

Where no browser can open (remote, CI), Loupe says so and falls back to the report and paths.

### One format, every time

Every message Loupe sends you follows [`docs/summary-format.md`](docs/summary-format.md) — the staging plan, the findings summary, the after-fix result, a verify result, the onboarding recap, and its questions. Same headings, same order, the same finding line:

```
**Loupe · audit · Settings** — 2 high · 5 medium · 3 low

Open: http://127.0.0.1:4477/  (live)
Report: file:///…/.loupe/runs/20261214-0130-settings/report.html

**Works**
- Clear section rail; rows read in one line

**Fix first**
F3 · high · D7 · Settings › Keys — Clear deletes the key in one click with no confirm
F1 · high · A3 · Settings › Safety — the rule input has no accessible name
F4 · medium · L2 · Settings › Safety — 28px above Network, 16px above Shell
…

**Screens**
Settings › Safety (1440) — `…/marked/settings-safety-1440.png`

Next: which of these should I fix?
```

## The rubric

Every finding cites a numbered check from [`docs/rubric.md`](docs/rubric.md), so two runs judge the same way. Your design system outranks the rubric where they disagree. Findings from a per-size check carry their size (`viewport: "390x844"`), and the summary says it: `F5 · high · R7 · Settings › Keys at 390x844 — the tabs widen the page to 855px`.

| Prefix | Axis | Examples |
| --- | --- | --- |
| **L** | Layout & alignment | L1 shared grid · L2 spacing rhythm · L4 no horizontal scroll · L8 concentric radii · **uses the size well:** L9 tablet adapts · L10 tables become cards on phones · L11 toolbars collapse · L12 one-column mobile forms with reachable actions · L13 line length and space at 1440+ |
| **T** | Typography & hierarchy | T1 visible hierarchy · T3 the primary action wins · T5 consistent casing |
| **C** | Colour, contrast & polish | C2 colour means one thing · C3 one loud thing · C6 borders earn their place |
| **R** | Responsiveness | R1 works at 390px · R3 tabs don't clip · R5 touch-friendly targets · **at every size:** R6 nothing past an edge or clipped · R7 page never wider than the window · R8 dialogs fit, footer reachable · R9 tooltips fit · R10 fixed bars cover nothing |
| **I** | Intent, completeness & interaction | I1 does what was asked · I2 honours decisions · I3 every state designed · **controls:** I6 menus open and fit · I7 keyboard in menus · I8 safe controls work · I9 inputs fit · I10 icon-only controls explain themselves |
| **X** | Over-complexity | X1 no duplicated control · X3 progressive disclosure · X6 one way to do a thing |
| **D** | Dead behaviour | D1 controls do something · D2 links go somewhere · D7 destructive actions guarded · D8 what's behind the UI is broken |
| **S** | System & reference fit | S1 values on scale · S2 shared components used · S4 reference traits present |
| **A** | Accessibility — WCAG 2.2 AA | A1 contrast · A3 names · A5 target size · A6 focus order · A7 visible focus |

## Tools

### Slash commands (5 numbered workflow steps)

Loupe keeps your `/` menu calm and self-explanatory — five numbered steps sorted in exact workflow order in both Claude Code and Antigravity:

| Call | Step | Changes code? |
| --- | --- | --- |
| `/loupe:1-setup` | Set up Loupe for this project — brief, target screens, design system, profile | no |
| `/loupe:2-research [topic \| urls]` | Search award-winning UI references online, capture at your exact target screen size, measure tokens, write borrow/avoid + plan | no |
| `/loupe:3-inspect [screens]` | Inspect your live UI — screenshots, 9-axis critique, WCAG 2.2 AA accessibility, numbered marks | no |
| `/loupe:4-improve [screens and goal]` | Polish, fix, or redesign approved findings in a screenshot-checked loop until clean | yes, approved |
| `/loupe:5-verify [screens]` | Re-capture after changes and diff against the last run (fixed, open, regressions) | no |

### Natural-language utilities & internal skills

Hidden from your `/` menu (`user-invocable: false` + `disable-slash-command: true`) so they don't clutter it — Loupe routes to them automatically when you ask in plain English:

| Skill | Triggered by saying… |
| --- | --- |
| `loupe:look` · `audit` · `polish` · `redesign` · `research` · `setup` · `verify` · `fix` · `a11y` | Any plain-English UI request ("audit settings", "check WCAG contrast", "fix the overflowing button") |
| `loupe:gallery` · `loupe:explain` | "open the Loupe gallery", "explain F3 / what component is this?" |
| `loupe:add-reference` · `loupe:learn-system` | "use linear.app as a reference", "learn our design system tokens" |
| `loupe:handoff` · `loupe:clean` | "write a handoff note for the owners", "clean up Loupe" |
| `loupe:stage-onboard` · `stage-discover` · `stage-review` · `stage-critique` · `stage-summary` · `stage-elicit` · `stage-fix` · `stage-handoff` · `ground-system` · `ground-references` | Internal pipeline stages and grounding protocols |
| `loupe:bench` · `loupe:improve` | Maintainer-only benchmark & self-improvement tools |
| `loupe:worker` agent | Runs Review, Critique (marking each screen in state), and Fix on many screens |

### Claude Code tools it uses

| Tool | For |
| --- | --- |
| **Read** | Looking at every screenshot; reading code, tokens and design docs |
| **Bash** | Running the scripts below, your build, and your checks |
| **Edit / Write** | Fixing code (Fix only, approved findings only); writing `.loupe/` files |
| **Glob / Grep** | Finding routes, tokens, components, design docs |
| **Skill** | Loading each step's protocol |
| **Agent** | Handing heavy steps to the `loupe:worker` agent |
| **AskUserQuestion** | Onboarding, staging a vague run, and Elicit |

### `scripts/cdp.mjs` — the DevTools helper

`node scripts/cdp.mjs [--port 9222] [--page TEXT] [--viewport WxH] <command>` — no dependencies, Node 22+. `--viewport` runs any command at an emulated size. Defaults come from flags, then env vars, then the project profile (`.claude/loupe.json` in the working folder: `cdp.port`, `cdp.page`; its `safety.never` labels are added to the click guard). Env vars: `LOUPE_PORT`, `LOUPE_PAGE`, `LOUPE_VIEWPORT`, `LOUPE_BROWSER` (browser executable), `LOUPE_NEVER` (replaces the default never-click list), and `LOUPE_GALLERY_PORT` for the gallery. Commands that print JSON also write it with `--json <file>` (or a positional `.json`). `--help` prints usage; usage errors exit 2. When the page's window is hidden or minimised, every command prints one line saying so — captures may then be blank or stale; bring the window on screen. On Git Bash, pass hash routes as `nav "hash:/settings"` or `nav --hash settings` — a bare `"#/settings"` is rewritten into a Windows path (`cdp` repairs it and says so; `MSYS_NO_PATHCONV=1` also avoids it).

| Command | Does | Used in |
| --- | --- | --- |
| `launch <url> [--headless] [--width W --height H] [--scale DPR]` | Opens Chrome / Edge with a temporary profile and DevTools on `--port` (`--scale` sets the device pixel ratio, e.g. 1.25 for an app zoomed to 125%); refuses if the port already has a browser | Discovery, References |
| `close` | Closes the browser on `--port` — only one Loupe launched — and releases any held viewport | Clean |
| `pages` | Lists debuggable pages | Discovery |
| `nav <url \| /path \| hash:route> [--hash route]` | Navigates; a hash route only changes the hash, `/path` resolves against the page's origin; waits for the page to settle | Review |
| `reload` | Reloads and waits for the load | Fix |
| `wait "<js>" [ms]` | Waits until a condition is true | Review |
| `viewport [WxH \| off] [--for <minutes>]` | Holds the page at one size for every following command (30 min by default) until `viewport off` (which reports the size the page returns to, and says when the window is hidden) — for a sequence of scroll, click and shot at one size; a command at another size is refused while held | Review |
| `shot <file> [WxH] [--full] [--clip <sel>] [--scroll top\|bottom\|<px>\|<sel>]` | Screenshot at an emulated viewport — the whole document, or cropped to one element (in document pixels, so the crop holds the element after any scroll and at any device pixel ratio); scrolls first with `--scroll`; waits for fonts and lets transitions settle. Scroll positions carry over only to the next command at the same size; another size starts at the top | Review, Fix |
| `eval "<js>" [--out <file>] [--max N]` | Runs JavaScript in the page — for what no command covers. stdout is cut at `--max` characters (default 12000) with a note on stderr; `--out` writes the whole result to a file (a string as-is, anything else as JSON) | Review |
| `inventory [--json out]` | Map of the page: headings, landmarks, every control (role, name, size, state), forms, dialogs, tabs — flags dead links, unnamed and duplicated controls | Review, Critique (D, X) |
| `measure <sel> [<sel> …] [--json out]` | Box, padding, margin, gap, type, colours, radius per element, and gaps / edge deltas between them | Review, Critique (L) |
| `click <sel \| text=…> [--allow "<reason>"]` | Guarded click with real mouse input — when the mouse can't reach the element (covered, a tiny or hidden window), input isn't answered, or the press changed nothing at all (no DOM change, focus move or change in the target's `aria-selected` / `aria-expanded` / `data-state`… — real input a hidden window never received) the full pointer / mouse sequence and focus are dispatched on it, so Radix-style widgets that act on pointerdown or focus still respond; `via`, `tried` and `worked` say which path did it. Refuses save / delete / send / reset… (plus the profile's `safety.never`) and submit buttons, exit 3 — except two phrasings that are safe and pass with an `exempt` reason: *Send … to chat / composer / prompt / clipboard* (attaches to a draft, sends nothing) and *Remove &lt;file&gt;* / *Remove attachment* on a chip beside a draft (a textarea, contenteditable or file input within four levels). `--allow "<reason>"` presses a refused element anyway — never one in the profile's `safety.never` — and is logged: a line on stderr, `allowed` in the output and `$TMP/loupe/allowed.jsonl`. Waits for the page to settle and reports the URL, dialogs, selected tabs and whether the URL changed | Review, Critique (D) |
| `drag <from> <to>` · `draw "<x,y> <x,y> …"` `[--touch] [--steps N] [--within <sel>] [--allow "<reason>"]` | Raw pointer input for canvases, drawing surfaces, sliders and drag-and-drop: `Input.dispatchMouseEvent` (press, moves with the left button held, release) or, with `--touch`, `Input.dispatchTouchEvent`. A point is `x,y` in viewport pixels, a selector (its centre), or with `--within <sel>` `x,y` from that element's top-left or `50%,50%` of its box. Moves every ~10px (`--steps` per segment). Refuses a press that lands on a control the click guard refuses. When the page received none of the input (a hidden window), the same pointer and mouse / touch events are dispatched in the page (`via: "dom-events"`); reports the points and what the page received | Review (states), Fix |
| `errors [s] [--reload]` | Console errors, warnings, exceptions; exit 1 on errors | ad hoc — Review and Fix use `health.mjs` |
| `overflow [--json out]` | Elements past the viewport or clipped sideways — the quick look; `fit.mjs` is the full check | ad hoc |
| `styles [--json out] [--tokens system.json]` | Every colour (as hex), size, weight, radius, gap and shadow in view, counted; off-scale values flagged | System, Review |
| `a11y [--json out] [tabs]` | Contrast against the real background (text on gradients, images or glass measured from the rendered pixels), accessible names, alt text, target sizes, structure, and a Tab-only keyboard pass for focus order and visibility. `contrast` lists failures, `contrastFromPixels` pixel-measured passes, `summary.contrastUnmeasured` what couldn't be measured (a blank or stale capture, or text whose pixels don't change when hidden, is unmeasured — never a 1:1). Under 200 CSS px either side it warns and skips target sizes (`targetsSkipped`) — hold a real viewport first | Review (a11y) |
| `mark <findings.json> <screen-id> <out.png> [WxH] [--scroll …]` | Draws numbered, severity-coloured outlines on the live page and captures; findings off screen are scrolled into view and drawn on `<out>-s<n>.png`; writes a sidecar `<image>.json` (`[{id,x,y,w,h,badge,cut?,ambiguous?}]`) beside each image. Scope selectors to the screen: one that matches several elements marks the one on screen and says how many matched (`ambiguous: n`) | Critique |

### The other scripts

| Script | Does |
| --- | --- |
| `node scripts/components.mjs map [out.json] [--repo <dir>]` | Every component instance on screen through the framework's dev hooks (React, Vue, Svelte, Angular, custom elements) — name, props, source file |
| `node scripts/components.mjs states "<sel>" <out-prefix>` | Forces default, hover, focus, focus-visible and active without clicking; writes `<out-prefix>-<state>.png` (cropped to the element) and `<out-prefix>.json` (style changes, `noVisibleChange`); puts back every scroll position it changed |
| `node scripts/components.mjs usage <Name> [repo]` | A component's props, variants, file and real call sites — read-only, no browser |
| `node scripts/fit.mjs [--viewport WxH] [--json out.json]` | What doesn't fit at this size: elements past an edge (outermost, with the cause — an `auto` grid track, a row that won't wrap, a table, nowrap text, a fixed width), the page widened past the window (`innerWidth` over the emulated width), content clipped sideways, dialogs and sheets too big or with a footer button out of reach, truncated text and whether the rest can be read (a title, tooltip or aria-label, a control it sits in that opens — `aria-expanded` / `aria-haspopup` — or a link, or an About / details / eye / expand control in its own row: all `info`; nothing: `medium`; every truncation counted in `truncated.total`, nested ones once, up to 30 listed unrevealed first), content under fixed or sticky bars. Skips `aria-hidden`, decorative and sr-only content, and tooltips (`role=tooltip`, `[data-slot*=tooltip]`, their popper wrappers) — a tooltip is never a bar. Each finding: `{ kind, severity, rubric, selector, name, detail, measured }` — the selector resolves with `cdp mark` |
| `node scripts/fit.mjs --tooltips [--max 24] [--viewport WxH] [--json out.json]` | Hovers every tooltip trigger (Radix `[data-slot=tooltip-trigger]` / popper wrapper, `role=tooltip`, `aria-describedby`, `[data-tooltip]`), nearest the edges first, with the real mouse and then a pointermove of `pointerType: mouse`; reports tooltips off screen, clipped inside their own box, or over 300 characters, and native `title`s as info. Closes each after its probe — the mouse leaves, pointerleave and blur on the trigger, then Escape only while a tooltip it opened is still up — and one still mounted for an exit animation a hidden window never plays gets the `animationend` it waits for (`closed: { clean, stuck }`) |
| `node scripts/fit.mjs sweep <run> <screen-id> [--sizes …] [--skip tooltips,controls] [--reload \| --no-reload]` | Review's default step: fit, tooltips and controls at every size in `viewports.sizes`, writing `fit-`, `tooltips-` and `controls-<screen-id>-<w>.json`; one line per size. Releases a held `cdp viewport` for the sweep and holds it again after. On a hidden window (no matchMedia change events, no frames) it reloads the page at each size before measuring, so width-dependent JavaScript lays out for that size, then reloads once more at the window's own size and puts the URL and scroll back; not when a dialog is open (a reload would close it). `--reload` forces it, `--no-reload` turns it off; the summary's `reload` says which and why |
| `node scripts/controls.mjs [--viewport WxH] [--scope <sel>] [--max 150] [--no-exercise] [--json out.json]` | Every control in scope: name, hover / active / focus-visible (forced, the ring may be on a wrapper; a selected or checked option with no hover change is info, and a switch's hover counts on its thumb or its label or row), disabled looks disabled, target size (WCAG 2.5.8), icon-only name and tooltip; inputs' label, placeholder fit, width, 16px on phones (info); menus, selects, comboboxes and popovers opened through the guarded path (real pointer, then the pointerdown sequence) and checked for fit, `overflow: hidden` clipping, readable options, ArrowDown, Escape and focus return, then closed — no option is ever picked; tabs switched and switched back, disclosures opened and closed, filter inputs typed into and cleared (every list in the closest main or section counted before and after — a list that lost items or a "no results" message passes, nothing changing is `unknown`). Guarded like `cdp click` — Save, Submit, Delete, Send, Pay, Connect, Restart, Wake, `safety.never`, submit buttons — and real switches are never pressed (`notExercised: "guarded — …"`). Output per control: `{ selector, kind, name, checks: { <check>: { pass } }, notExercised? }` plus `failures` with severity (`unknown` when a check couldn't be decided) and rubric id |
| `node scripts/scroll.mjs [--viewport WxH] list [--json out.json]` | Every scrollable area — the document and inner panels — with how much each hides |
| `node scripts/scroll.mjs [--viewport WxH] capture <out-prefix> [--max 12] [--json out.json]` | Scrolls each area top to bottom and writes `<out-prefix>-<area>-NN.png` (area `page` = the document), then restores positions |
| `node scripts/health.mjs [--json out.json] [--seconds 8] [--reload] [--click <sel\|text=…>]…` | Failed and blocked requests, slow requests, dropped sockets, console errors and uncaught exceptions while watching — from a reload, or around guarded clicks (`--click` repeatable); exit 1 on failures, 3 when a click is refused |
| `node scripts/report.mjs <findings.json> [out.html] [--open]` | One run as a self-contained `report.html` — summary, a *Fits* grid of screens by sizes with issue counts, marked shots, findings with evidence, size and fixes |
| `node scripts/gallery.mjs [.loupe] [--port 4477] [--no-open]` | The live gallery — newest run (with the *Fits* grid), all runs (each with its per-size line), references; reloads as files change; local only |
| `node scripts/clean.mjs [.loupe] [--keep 5] [--all] [--keep-gallery] [--dry-run]` | Closes launched browsers and viewport holders, stops the gallery (unless `--keep-gallery`, used at the end of a flow), removes temp folders, old runs and old bench results |
| `node scripts/discover.mjs [repo] [--json out.json]` | Maps a repository's UI in one call — frameworks, scripts, routes, token sources, components, design docs |
| `node scripts/patterns.mjs conventions [repo] [--json out.json]` | How this repo writes UI — styling, class helper, variants, naming, exports, tests, primitives, icons — with counts |
| `node scripts/patterns.mjs examples "<query>" [repo] [--n 5]` | The existing files most like what's being built, ranked by match and reuse — the pattern to copy |
| `node scripts/owners.mjs <paths> [--since …] [--repo .] [--json out.json]` | The prime developers for those paths — CODEOWNERS, then git history; names and handles, never emails |
| `node scripts/validate.mjs <findings.json>` | Checks findings against the schema — fields, ids, severities, the nine axis values, rubric ids that exist in `docs/rubric.md`, `viewport` as a width or `WxH` (warned when it isn't one of the run's sizes, or missing on a per-size check), boolean `needsDecision` / `regression`, no `:contains` selectors; warns about a `run.json` beside it whose `steps` use `id` instead of `name`, or name no stage |

## Benchmark and self-improvement

Loupe is measured, not just written. `bench/` holds synthetic pages with **planted defects** and answer keys — a settings page (contrast, unnamed and tiny controls, removed focus, off-scale spacing, a dead link, a duplicated toggle, an unguarded reset…), a dashboard (horizontal overflow, clipped tabs, a wrong count, nested boxes, missing alt…), a scroll panel, a states page, a broken fetch, a **sizes** page that never breaks but uses 390, 768 and 1440 badly (a table that should be cards, a squashed two-column layout, over-long lines), and a deliberately **clean form** that must come back empty. Tool-only fixtures: `hidden` (what a hidden Electron window does to a review: header state decided once from matchMedia, a tooltip that waits for an animationend to unmount, truncated names an About button or disclosure reveals, a canvas and slider for `drag` / `draw`, attach-only "Send to chat" and attachment-chip "Remove" beside a real Send, Radix-style tabs, and `?lost`, which swallows trusted input), `fit` (an `auto` grid track off a 390 screen, a table off its card, a tab strip that widens the page, a dialog whose Save is out of reach, tooltips off the top edge and one of 2,000 characters, a bar over the last row) and `controls` (a menu clipped by its panel, an Escape that drops focus, an input with no ring, an unnamed icon button, a disabled twin, crowded targets — and Delete, Save, Restart and a switch whose presses are recorded and must stay at zero). Fixtures: `settings`, `dashboard`, `clean-form`, `scroll-panel`, `states`, `broken-fetch`, `sizes`; tool-only `tooling`, `fit`, `controls`, `hidden`.

| Level | Command | Measures | Cost |
| --- | --- | --- | --- |
| **Tools** | `node bench/tools.mjs [--port 9444] [--serve 4590]` | every helper command catches what it must, and nothing on the clean page — including `fit`, `fit --tooltips` and `controls` at several sizes, and that nothing guarded was ever pressed | free, about three minutes |
| **Feedback** | `node bench/feedback.mjs [--keep]` | the gallery's feedback loop with real DevTools input: drag a mark, type a note, approve / deny / bulk, `feedback.json` against the contract, re-render after reload, and the endpoint's 403 / 404 / 413 guards. `--agent` adds a real `claude -p` session that continues the run from Elicit and must act on that feedback | free, seconds (`--agent`: model tokens) |
| **Agent** | `node bench/run.mjs [--fixtures …] [--out <dir outside the plugin>]` — results in `<temp>/loupe-bench/<stamp>/` by default; re-score with `node bench/score.mjs <that dir>` | real `claude -p` audits scored by `bench/score.mjs`: recall, precision, F1, severity agreement, size agreement (a per-size finding names the defect's size), rubric citations, format, false positives on the clean page | model tokens |
| **Adherence** | `node bench/adherence.mjs <that dir>` (run.mjs calls it) | did the run follow its instructions, the pipeline's steps and its sources — shots at both widths, a11y / styles / inventory saved, the fit sweep's `fit-` and `controls-` files, findings valid, rubric ids real and on the right axis, sources from `docs/references.md` | free |

Scores accumulate in `bench/history.jsonl` (`score.mjs --no-history` re-scores without adding a line). `/loupe:improve` closes the loop: baseline → find the weakest area (missed defects, false positives, format slips, cost, tool friction) → change one skill, rubric line or tool → re-benchmark → keep it only if the score rises with no regression → log it in `bench/IMPROVEMENTS.md`. It never weakens a safety rule, never special-cases a fixture, and never edits an answer key.

## The stage contract

[`docs/pipeline.md`](docs/pipeline.md) is the contract that keeps the pipeline contiguous: for every stage, its purpose, the exact files and fields it reads and writes, the commands it runs, when it's done, and what you see. Each stage's outputs are the next stage's inputs — `run.json` (with the live `stage` and `steps` the gallery's stepper shows), `scope.md`, per-screen `components`, `states/`, `scroll`, `health`, `a11y`, `styles` and `inventory` evidence, `findings.json`, `marked/`, `decisions.json`, `changes.json`, `handoff.md`. Skills, tools and the benchmark's adherence checks are all held to it.

## Reference documentation

[`docs/references.md`](docs/references.md) maps every check and step to its authoritative source — WCAG 2.2 and its Understanding pages, the ARIA Authoring Practices, accessible-name computation, axe rule docs, Nielsen's heuristics, Laws of UX, GOV.UK form patterns, Material / Apple / Fluent guidance, typography and layout references, framework accessibility guides and the DevTools Protocol. Stages read the source when a threshold or behaviour is in doubt and cite it in `evidence.source`; nothing normative is quoted from memory.

## Files Loupe writes

```
.claude/loupe.json            project profile (you can commit it)
.loupe/brief.json             task, screens, feel, references, constraints — from onboarding
.loupe/system.json · .md      the design-system model
.loupe/references/<slug>/     reference images, measurements, borrow / avoid
.loupe/decisions.json         standing preferences ("never red for off")
.loupe/runs/<when>-<what>/    one run:
    run.json                    mode, request, this run's instructions and references
    scope.md                    screens and states in scope
    discover.json               the repo map (frameworks, routes, tokens, components)
    conventions.json            how this repo writes UI
    shots/                      <screen-id>-<width>.png; scroll sets <screen-id>-scroll-<width>-<area>-NN.png; Fix cycles add -c<N>
    marked/                     <screen-id>-<width>[-s<n>].png with numbered findings drawn on, each with a .json sidecar
    states/                     <screen-id>-<component>-<state>.png and <screen-id>-<component>.json
    scroll-<screen>-<width>.json  scrollable areas and what they hide
    components-<screen>.json    every component instance on screen
    health-<screen>.json        failed requests, sockets, console errors, exceptions
    inventory-<screen>.json     every control, form, dialog and tab on screen
    styles-<screen>.json        values in use, and those off the system's scales
    a11y-<screen>.json          measured accessibility results
    fit-<screen>-<w>.json       what doesn't fit at each size (w = 390, 768, 1280, 1280x640, 1440)
    tooltips-<screen>-<w>.json  tooltips off screen, clipped or too long, at each size
    controls-<screen>-<w>.json  every control's states, menus, keyboard and safe exercises, at each size
    findings.json               every finding: axis, severity, element, evidence, fix, status
    decisions.json              what you approved, declined and chose
    report.html                 the run, browsable
    handoff.md                  the note to the code's owners
```

Commit `.claude/loupe.json`, `brief.json`, `system.*`, `references/` and `decisions.json` so your team shares one yardstick; `/loupe:setup` adds `.loupe/runs/` to `.gitignore`.

## Project profile — `.claude/loupe.json`

Optional — onboarding writes it. Full template: [`templates/loupe.json`](templates/loupe.json).

```jsonc
{
  "url": "http://localhost:5173",
  "cdp": { "port": 9222, "page": "My App" },
  "start": { "command": "npm run dev", "allowed": false },   // Loupe asks before starting anything
  "build": "npm run build",
  "verify": ["npx tsc --noEmit", "npm test", "npm run build"],
  "designDoc": "DESIGN.md",
  "components": "src/components/ui",
  "system": ".loupe/system.json",
  "references": [{ "name": "Linear — settings", "path": ".loupe/references/linear-settings", "for": ["settings"] }],
  "routes": [{ "name": "Settings", "path": "#/settings" }],   // on the command line: cdp nav "hash:/settings"
  "viewports": {                                            // desktop + mobile are captured; every size gets the fit sweep
    "desktop": "1440x900", "mobile": "390x844",
    "sizes": ["390x844", "768x1024", "1280x800", "1280x640", "1440x900"]
  },
  "safety": { "never": ["Save", "Delete", "Send", "Pay", "Restart"], "protectedPaths": [".env", "server/"] },
  "cycles": { "min": 1, "max": 5 }
}
```

## Frameworks

Loupe judges the rendered page, so the framework only changes how it starts the app, finds routes and tokens, and sees a change land. [`docs/frameworks.md`](docs/frameworks.md) covers Angular (Material themes), Solid / SolidStart, React / Next / Remix, Vue / Nuxt, Svelte / SvelteKit, Qwik, Astro, Preact, Lit and web components, Ember, htmx and server-rendered apps (Rails, Django, Laravel, Phoenix), plain HTML, Electron, Tauri, Capacitor / Ionic, Flutter web and Storybook — with the caveats for shadow DOM, canvas rendering and hydration.

## Safety

Built to run against real apps with real data:

- 🚫 never presses **Save / Submit / Delete / Send / Pay / Connect / Restart / Wake** (or your `safety.never`), never toggles a real setting, never picks a dropdown option, never types into a live message box — `controls` opens menus, switches tabs and types into filter boxes only, and puts each back
- 🧪 fills forms only in **unsaved** create dialogs, then cancels; the a11y keyboard pass presses Tab only
- 🔌 never starts or restarts your app unless the profile says it may
- 🌐 references open in a **separate** headless browser — public pages only, no sign-ins, no forms
- 🔒 never commits, pushes or deploys; never edits protected paths
- 🙈 never copies on-screen data into code or reports; deletes screenshots that show secrets

## Repository

```
plugin.json           Antigravity native plugin manifest
.claude-plugin/       Claude Code plugin + marketplace manifests
rules/AGENTS.md       Antigravity always-on runtime rules & 15-script tool matrix
AGENTS.md             Universal agent guide & tool matrix (plus CLAUDE.md & GEMINI.md)
sidecars/gallery/     Antigravity native side-pane extension (sidecar.json + server.mjs)
skills/               public (5): 1-setup · 2-research · 3-inspect · 4-improve · 5-verify
                      natural-language & internal (22): look · audit · polish · redesign · research · setup · verify · fix · a11y · gallery · explain · add-reference · learn-system · handoff · clean · bench · improve · stage-* · ground-*
agents/worker.md      loupe:worker
scripts/              cdp.mjs · components.mjs · scroll.mjs · health.mjs · fit.mjs · controls.mjs · report.mjs · gallery.mjs · feedback.mjs · research.mjs · render-assets.mjs · discover.mjs · patterns.mjs · owners.mjs · validate.mjs · clean.mjs · lib/cdp-connect.mjs
docs/                 pipeline.md · rubric.md · references.md · frameworks.md · summary-format.md
bench/                fixtures/ · tools.mjs · feedback.mjs · run.mjs · serve.mjs · score.mjs · adherence.mjs · history.jsonl
templates/loupe.json  project profile template
assets/               logo.png · banner.png · pipeline.svg · pipeline.png · example.svg · example.png · examples/
```

## License

MIT © Traves Theberge
