# The Loupe pipeline — stage contract

Every stage reads exactly what the stage before it wrote, and writes exactly what the stage after it reads. This page is the contract; the stage skills, `docs/summary-format.md`, `docs/rubric.md`, `agents/worker.md` and the scripts follow it. Where a skill and this page disagree, this page wins and the skill is the bug.

## Conventions

**Command aliases** — run from the project root (the profile `.claude/loupe.json` supplies `cdp.port` and `cdp.page`; pass `--port` / `--page` only to override):

| Alias | Command |
| --- | --- |
| `cdp` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs"` |
| `components` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/components.mjs"` |
| `health` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/health.mjs"` |
| `scroll` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/scroll.mjs"` |
| `fit` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/fit.mjs"` |
| `controls` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/controls.mjs"` |
| `tells` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/tells.mjs"` |
| `stress` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/stress.mjs"` |
| `checkers` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/checkers.mjs"` |
| `coverage` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/coverage.mjs"` |
| `validate` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/validate.mjs"` |
| `report` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/report.mjs"` |
| `app` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/app.mjs"` |
| `gallery` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/gallery.mjs"` |
| `feedback` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/feedback.mjs"` |
| `research` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/research.mjs"` |
| `clean` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/clean.mjs"` |
| `finish` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs"` |

*(In Antigravity, `${CLAUDE_PLUGIN_ROOT}` is Loupe's plugin root directory; see `rules/AGENTS.md` for tool and sidecar mappings.)*

**Exercising controls.** `controls` (and so the sweep) opens dropdowns, switches tabs, opens disclosures and types into filter inputs — only in the states `scope.md` lists, and it puts each back. It never picks an option, never saves, and never presses anything the click guard refuses (Save, Submit, Delete, Send, Pay, Connect, Restart, Wake…, the profile's `safety.never`, submit buttons) or a real switch.

**Shell.** Hash routes go to `cdp nav` as `"hash:/settings"` or `--hash settings` — never a bare `"#/settings"`, which Git Bash rewrites into a Windows path (`cdp` repairs and notes it; `MSYS_NO_PATHCONV=1` also avoids it). While `cdp viewport <WxH>` holds a size, a command at another size is refused — run `cdp viewport off` (or `cdp viewport <other>`) first. Every tool that writes a file writes it itself (`--json <file>`, or the out path it takes) — no `> file` redirects.

**Names.**

- `<run>` — `.loupe/runs/<YYYYMMDD-HHMM>-<slug>/`. The run id is the folder name.
- `<screen-id>` — kebab-case, screen plus state: `settings-safety`, `editor-create-empty`. Every per-screen file uses it — never a bare screen name.
- `<width>` — the viewport width of a capture: `1440` (desktop) and `390` (mobile) unless the profile's `viewports.desktop` / `viewports.mobile` say otherwise.
- `<w>` — a checked size in a per-size file name: its width, or `WxH` when an earlier size in `viewports.sizes` already has that width. The default sizes `390x844 · 768x1024 · 1280x800 · 1280x640 · 1440x900` are named `390 · 768 · 1280 · 1280x640 · 1440`.
- `<component>` — the component's name in kebab-case (`Button` → `button`, `FormSection` → `form-section`).
- `<state>` — `default`, `hover`, `focus`, `focus-visible`, `active` (forced by `components states`), or a prop-driven state: `disabled`, `loading`, `error`, `empty`, `selected`, `long`.

**The axis list.** A finding's `axis` is exactly one of these nine strings, the one its rubric id's prefix belongs to — nothing else (not `accessibility`, not `color`, not `type`):

| Prefix | `axis` |
| --- | --- |
| L | `layout` |
| T | `typography` |
| C | `colour` |
| R | `responsive` |
| I | `intent` |
| X | `complexity` |
| D | `dead` |
| S | `system` |
| A | `a11y` |

## Finish — also `loupe:clean`

- **Purpose.** The project is done: keep what the next change needs, in one small run, and remove the rest.
- **Inputs.** Every run in `.loupe/runs/`.
- **Outputs.** `.loupe/runs/<stamp>-finished/`, a run every tool reads as usual: `run.json` (`finished`: `at`, `commit`, `from`, `old` pictures), `findings.json` (`was` = the run and id it had; `declinedWhy`), `decisions.json`, `feedback.json` (what is settled counts as answered), `changes.json`, `scope.md` (how to reach each screen), `shots/` (the newest per screen and size), `marked/` (what is open), `states/*-sheet-*`, `evidence/`, `finished.md`, `report.html`. Tokens and passwords in addresses are taken out. The other runs are removed after that copy is checked.
- **Which finding counts.** The newest full review of a screen says what is open on it; what it replaced is named as `drop`. Fixed and declined ones stay from every run.
- **Tools.** `finish .loupe` shows the plan; `finish .loupe --yes` does it. It stops for a run being worked on, answers not applied, or findings it can't read.
- **Done when.** The user agreed to the plan, the script exits 0, and they know where the kept run is.

## The run folder

```
.loupe/runs/<run>/
  run.json                                  the plan and progress (below)                — look, every stage
  scope.md                                  the screens and states to capture (checklist) — discover → review
  discover.json · conventions.json · owners.json   repo map, house style, prime developers — discover
  shots/<screen-id>-<width>.png             first view at each width                     — review
  shots/<screen-id>-scroll-<width>-<area>-<NN>.png every scroll position of every area (NN = 01, 02 …; area `page` = the document) — review
  shots/<screen-id>-c<N>-<width>.png        re-capture after fix cycle N                 — fix
  health-<screen-id>-c<N>.json              health after fix cycle N                     — fix
  scroll-<screen-id>-<width>.json           scrollable areas and what they hide          — review
  inventory-<screen-id>.json                controls, forms, dialogs, tabs, suspicious   — review
  components-<screen-id>.json               every component instance on screen           — review
  states/<screen-id>-<component>-<state>.png  each state of each interactive component  — review
  states/<screen-id>-<component>.json       style changes per forced state               — review
  states/<screen-id>-<kind>[-<w>].*         the same, from `components sweep` (`<w>` for sizes other than desktop) — review
  states/<screen-id>-sheet-<w>.png          every component (rows) in every state (columns) — review
  sweep-<screen-id>-<w>.json                what the sweep found at each capture size    — review
  tells-<screen-id>.json                    clutter and decoration, measured             — review
  stress-<screen-id>.json · stress/<screen-id>-<case>-<w>.png  what real content breaks (primary screens) — review
  checkers-<screen-id>.json                 Lighthouse and IBM Equal Access, where installed (primary screens) — review
  walkthrough.json                          the user's tasks, step by step              — critique
  standards.json                            the published standard per kind of component, what was read, the verdict — critique
  skips.json                                what couldn't be checked, and why            — review, critique
  components.json                           run-level component index, states seen       — review
  styles-<screen-id>.json                   values in use, off-scale values              — review
  a11y-<screen-id>.json                     measured accessibility                       — review
  fit-<screen-id>-<w>.json                  what doesn't fit at each size (fit sweep)    — review
  tooltips-<screen-id>-<w>.json             tooltips off screen, clipped, too long       — review
  controls-<screen-id>-<w>.json             every control: states, menus, keyboard, works — review
  health-<screen-id>.json                   failed requests, sockets, exceptions         — review
  notes.md                                  first impressions and measurements per screen — review
  findings.json                             the findings (validated)                     — critique, elicit, fix
  tmp/                                      scratch files of this run's worker; nothing reads them — any stage
  marked/<screen-id>-<width>[-s<n>].png     findings drawn on the screen                 — critique (mark)
  marked/clean/<screen-id>-<width>[-s<n>].png the same view without the marks (the side panel draws its own) — critique (mark)
  marked/<screen-id>-<width>[-s<n>].json    sidecar: [{ id, x, y, w, h, badge, cut?, ambiguous? }] in image pixels — critique (mark)
  report.html                               the run, browsable                           — summary, fix
  feedback.json                             the user's own marks (U1…) and verdicts, from the gallery — user → elicit, fix
  decisions.json                            what the user approved, declined, chose      — elicit
  changes.json                              files changed, cycles, checks                — fix
  handoff.md                                the note to the code's owners                — handoff
```

## `run.json`

Created by the front door (`loupe:look`, or a mode call through it) the moment the mode is known — before onboarding — so the gallery can show the plan from the first second. Every stage updates `stage` and its own `steps` entry; nothing else rewrites another stage's fields.

```json
{
  "run": "20261214-0130-settings",
  "created": "2026-12-14T01:30:00",
  "mode": "audit",
  "request": "the user's words, verbatim",
  "autonomous": false,
  "instructions": "only the editors; ignore the chat",
  "references": [{ "slug": "linear-settings", "path": ".loupe/references/linear-settings", "for": ["settings-safety"], "keep": true }],
  "url": "http://localhost:5173",
  "viewports": { "desktop": "1440x900", "mobile": "390x844", "sizes": ["390x844", "768x1024", "1280x800", "1280x640", "1440x900"] },
  "previous": "20261213-2210-settings",
  "stage": "review",
  "steps": [
    { "name": "discover", "status": "done", "note": "4 screens · 9 states" },
    { "name": "review", "status": "running", "note": "2 of 4 screens" },
    { "name": "critique", "status": "pending", "note": "" },
    { "name": "summary", "status": "pending", "note": "" },
    { "name": "elicit", "status": "pending", "note": "you choose what to fix" }
  ],
  "tips": ["review.watch"],
  "updated": "2026-12-14T01:34:12"
}
```

| Field | Written by | Meaning |
| --- | --- | --- |
| `run`, `created`, `mode`, `request`, `autonomous` | look | identity of the run; `autonomous` true for "just do it" or non-interactive runs |
| `stage` | each stage, on entry | the step `name` now running; `"done"` when the flow ends |
| `steps` | look (the plan); each stage (its own entry) | ordered list of `{ name, status, note }`; `status` is `pending` · `running` · `done` · `skipped`; `note` is one short phrase (counts, cycle, why skipped) |
| `instructions`, `references`, `url`, `viewports`, `previous` | discover | this run's own words (override the brief), references for this run (`keep`: also saved to the brief), where the app is, the sizes (`desktop` and `mobile` are captured; every size in `sizes` gets the fit sweep — from the profile, default the five above), the run verify compares with (verify only, else omitted) |
| `app` | discover (`app scope`) | the choice from the app's own list: `listed`, `chosen`, `groups`, `left` (groups left out), `asked`; absent when the project has no `.loupe/app.json` |
| `tips` | any stage that shows a tip | ids of tips already shown (see `summary-format.md` §0) |
| `updated` | every write | ISO time of the last write |

Step names are exactly the stage names: `onboard`, `discover`, `review`, `critique`, `summary`, `elicit`, `fix`, `handoff`. The field is `name` (the gallery also reads `id`, and `validate.mjs` warns about it). When several workers run in parallel, only the main session writes `run.json`.

## Modes and their steps

The front door writes this list as `steps`, all `pending`. `onboard` is prepended when `.loupe/brief.json` doesn't exist and the mode is audit, polish or redesign: it happens once per project. The other modes write an inferred brief and ask nothing. References are researched for a redesign or a new app only, unless the user asks. The progress line's `n/m` is the step's position in this list.

| Mode | `steps` |
| --- | --- |
| discover | discover · summary |
| audit · a11y | discover · review · critique · summary · elicit |
| polish · redesign | discover · review · critique · summary · elicit · fix · handoff |
| fix | discover · review · fix · handoff |
| verify | discover · review · critique · summary |
| handoff | handoff — appended to the newest run's `steps` (or the named run's) |
| ground | no run folder — `ground-system` and/or `ground-references`, then a digest |

`handoff` is set `skipped` (note: "no code changed") when Fix changed no files and no finding is `needsDecision`. `elicit` is set `skipped` (note: "autonomous") in autonomous runs.

## Hand-offs at a glance

| From | Writes | Read by |
| --- | --- | --- |
| look | `run.json` (identity, plan) | every stage |
| onboard | `.loupe/brief.json`, `.claude/loupe.json`, `.loupe/system.*`, `.loupe/references/`, `.loupe/decisions.json` | discover |
| discover | `run.json` (+ instructions, references, url, viewports, previous), `scope.md`, `discover.json`, `conventions.json`, `owners.json` | review, fix, handoff |
| review | `shots/`, `scroll-*`, `inventory-*`, `components-*`, `states/`, `components.json`, `styles-*`, `a11y-*`, `health-*`, `fit-*`, `tooltips-*`, `controls-*`, `notes.md` | critique, explain, summary |
| critique | `findings.json` (status `open`), `marked/` | summary, explain |
| summary | `report.html`, the gallery, the chat summary | elicit |
| elicit | `findings.json` (status `approved` / `declined`), `decisions.json`, `.loupe/decisions.json` | fix |
| fix | source edits, `shots/*-c<N>-*`, `findings.json` (status `fixed` / `wontfix`), `changes.json`, `report.html` | handoff |
| handoff | `handoff.md` | the user |

---

## 0 · Onboard — `loupe:stage-onboard`

- **Purpose.** First run in a project: learn the task, screens, feel, references and constraints once, so every later run starts informed.
- **Inputs.** `package.json`; the design doc and tokens (via `discover.mjs`); the router; one desktop shot of the main screen if reachable; the user's answers. Existing `.claude/loupe.json` if any.
- **Outputs.**
  - `.loupe/brief.json` — `created`, `task[]` (modes), `screens[]`, `users[]`, `tasks[]` (who uses it, for what), `feel[]`, `sizes[]` (what the user wants it to work best at), `bugs`, `references[]` (slugs), `constraints[]`, `inferred` (true when nothing was asked).
  - `.loupe/app.json` — every screen and state of the app (*The whole app*, below), when there is time for it.
  - `.claude/loupe.json` — from `templates/loupe.json`: `app`, `url`, `cdp`, `start`, `build`, `verify`, `designDoc`, `components`, `system`, `references`, `routes`, `viewports`, `safety`, `cycles`.
  - `.loupe/system.json` and `system.md` (via ground-system), `.loupe/references/<slug>/` (via ground-references), `.loupe/decisions.json` (constraints as rules).
  - `run.json` → `onboard` step `done` (only inside a run).
- **Tools.** Read, Glob, Grep, AskUserQuestion; `node "${CLAUDE_PLUGIN_ROOT}/scripts/discover.mjs" .`; `cdp launch <url>`; `cdp shot <file> 1440x900`; `gallery .loupe` (references at `/refs`).
- **Done when.** `brief.json` exists and parses; the profile has `url` and `cdp`; the system model exists; each chosen reference has a `ref.json` with `borrow` and `avoid`.
- **Shown to the user.** The progress line; one round of at most four questions (task, screens, feel, **sizes**), a short second one for references (a redesign or a new app only); the onboarding recap (`summary-format.md` §5).


## The booklet

`.loupe/book/`, written by `book.mjs` and the gallery's `/book`. Git-ignored: it holds copies of the app's screens.

| File | What it holds |
| --- | --- |
| `book.json` | the pages in order: `id`, `screen` (its id in `app.json`), `group`, `title`, `state`, `theme`, `of` and `path` for what opens inside one, `files` |
| `pages/<id>.html` | the page as designed now. Agents edit it; `data-lp` numbers stay. No scripts |
| `theme.css` | loaded last on every page |
| `known/<id>.json` | component and file for each `data-lp`, when the framework tells |
| `fresh/<id>.html` | the app as it is now, for a page redrawn before the app changed; gone once taken |
| `versions/<id>/` | every state it has had; the first is the copy of the app |
| `plan.json` | per page: when it was `approved` and as what (hashes), `asked`, `read`, how near the app is (`match`), when it was `built`; `check` when a review was asked for |
| `approved/<id>.html` | the page as approved, theme written in: what the code has to look like. Gone once built |
| `marks.json` | the user's marks, `saved` → `sent` → `read` → `done`, each with its `answer`; `from` names the finding it was made of; `built` once in the app. Changed only through `book.mjs` and `/book` |
| `checks.json` | per page: what was checked (`page`, a hash; `built`, which build), `found`, or why it `failed`, and what the user `left` as it is |
| `before/<id>.html` | what a built page was in the app before, until the build is checked |
| `edits.json` | what the user changed or added by hand, for whoever builds it; `book.mjs edits` leaves out what was undone |
| `assets/mine-*` | the user's own pictures: copy them to the app's pictures when building, with alternative text |
| `thumbs/` | a small picture of each page for the list, taken again when it changes |

Copying again leaves a page alone once it was redrawn (`--again` replaces it; undo brings the drawing back). While `/book` is open the gallery watches `app.json`'s `watch` folders (else the usual ones) and copies again what a saved file concerns: the screens that name it in `files`, else all. Open marks find their element again. A minute after the page closes it stops, with its browser. Pages are served sandboxed, without scripts, and can't read the gallery.

**The way of a page:** marked → redrawn → approved → asked → building → built. The state is worked out from the files, so a page changed after approval is only redrawn again. Open findings of the runs show on the page whose `screen` they name. Taken, one becomes a mark and is approved in that run's `feedback.json`; left, it is denied there; built, its `status` is `fixed`.

**Compare:** a fresh copy of the app against `approved/<id>.html`, both opened without scripts at 1440x900 and 390x844. A pixel differs when nothing within a pixel of it is like it. The same = at most 2% of what had to change, never more than 400 pixels. `book.mjs compare` does it on request; the gallery does it after each save while `/book` is open, and waits up to 10 seconds for a development server that restarts.

**Check:** nobody asks for it. A page is measured beside what it was, without scripts, at 1440x900 and 390x844: when it was redrawn and has no open mark, and once more when it is built. What doesn't fit, contrast of text and field edges, names, alternative texts, target sizes and rival main buttons count, and only what is new or clearly worse. It shows on the page as findings of run `check`. `book.mjs done` and `compare` do it, and the gallery does while `/book` is open; `book.mjs check` does it again after a fix. Text on pictures and gradients, and how things behave, it can't judge.

## 1 · Discover — `loupe:stage-discover`

- **Purpose.** Stage the run: this run's instructions and references, the yardsticks, the repo, the live app, and the exact list of screens and states to capture.
- **Inputs.** `run.json` (mode, request); `.claude/loupe.json`; `.loupe/brief.json`; `.loupe/system.json`; `.loupe/references/*/ref.json`; `.loupe/decisions.json`; the previous run's `findings.json` (verify).
- **Outputs.**
  - `run.json` → `instructions`, `references`, `url`, `viewports`, `previous` (verify).
  - `scope.md` — one checklist line per screen-id, the only list Review works from:
    `- [ ] <screen-id> · <Screen › part> · <route: /path or hash:/route> · <how to reach: cdp click "text=…"> · primary` (`primary` marks screens that get `a11y` in an audit).
    When the project has `.loupe/app.json`, `app scope <run>` writes these lines from it (below, *The whole app*); lines for what only a click opens are added by hand.
    Then `## Tasks`, one to three lines: `- task: <task-id> · <what they want done> · <who> · starts <screen-id>`.
  - `discover.json`, `conventions.json`, `owners.json`.
- **Tools.**
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/discover.mjs" . --json <run>/discover.json` ·
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/patterns.mjs" conventions . --json <run>/conventions.json` ·
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/owners.mjs" <source files> --repo . --json <run>/owners.json` ·
  `cdp pages` · `cdp launch <url>` · `loupe:ground-system` (missing or stale model) · `loupe:ground-references` (attached references) · `docs/frameworks.md`.
- **Done when.** The app answers on the DevTools port; every scope line has a route and a way to reach it; `run.json` has `url` and `viewports`, and the sizes came from the user (this run's words, the brief, or asked now) unless the run is autonomous.
- **Shown to the user.** The progress line, then the staging plan (`summary-format.md` §1). If the app isn't running or scope is unclear, the one thing needed instead.

## 2 · Review — `loupe:stage-review`

- **Purpose.** Gather every piece of evidence the critique will judge: every screen and state, every scroll position, every component state, and whether what's behind the UI works.
- **Inputs.** `scope.md`; `run.json` → `viewports`; `.loupe/system.json`; the profile's `safety`.
- **Outputs (per screen-id in scope).**
  - `shots/<screen-id>-<width>.png` at every size in `viewports.sizes` (the fit sweep takes any that are missing).
  - `scroll-<screen-id>-<width>.json` and, when any area hides content, `shots/<screen-id>-scroll-<width>-<area>-<NN>.png`.
  - `inventory-<screen-id>.json`, `styles-<screen-id>.json`, `components-<screen-id>.json`.
  - `states/<screen-id>-<component>-<state>.png` and `states/<screen-id>-<component>.json` (both written by `components states`) — written for every interactive component by one `components sweep`, at desktop and mobile, with `sweep-<screen-id>-<w>.json` and a contact sheet per size.
  - `health-<screen-id>.json`.
  - `a11y-<screen-id>.json` — `primary` screens in audit; every screen in a11y mode.
  - `fit-<screen-id>-<w>.json`, `tooltips-<screen-id>-<w>.json` and `controls-<screen-id>-<w>.json` at **every** size in `run.json` → `viewports.sizes`, for every screen-id — one `fit sweep` call writes all of them. `fit`: things past an edge (with the cause), the page widened past the window, content clipped sideways, dialogs and sheets that don't fit or whose footer can't be reached, truncated text and whether the rest can be read, content under fixed or sticky bars. `tooltips`: each trigger hovered, tooltips off screen, clipped or too long, native `title`s. `controls`: every control's name, hover / active / focus-visible, disabled look, target size; inputs' label, placeholder and width; menus and selects opened through the guarded path, fit, unclipped, readable, ArrowDown and Escape with focus returned, closed again; tabs, disclosures and filters exercised and put back; guarded controls never pressed (`notExercised`). Every finding has `{ kind or check, severity, rubric, selector }`.
  - `tells-<screen-id>.json` — `findings[]` of `{ kind, severity, rubric, selector, name, detail, count }`: candidates for X5, X7, X8, X12, T3, T5, T12.
  - `stress-<screen-id>.json` — `primary` screens: `cases[]` of `{ case, size, rubric, shot, findings[] }`, only what the case broke; a shot in `stress/` for each case that broke something.
  - `checkers-<screen-id>.json` — `primary` screens, where the tools are installed: `found[]` of `{ tools, title, sc, standard, rubric, severity, selector, sizes }`; `look[]`, what a tool asks a person to look at; `lighthouse.mobile` and `.desktop` with scores, metrics and `improve[]`.
  - `notes.md` — `## <screen-id>`: the charter, first impression, what was measured (`cdp measure` / `cdp overflow` output in one line each), states that could not be reached and why.
  - `components.json` — the run's component index:
    ```json
    { "Button": { "file": "src/components/ui/button.tsx", "screens": ["settings-keys"], "selector": "[data-slot=button]",
        "states": { "hover": { "shot": "states/settings-keys-button-hover.png", "changes": true },
                    "focus-visible": { "shot": "states/settings-keys-button-focus-visible.png", "changes": false },
                    "disabled": { "shot": "states/settings-keys-button-disabled.png", "source": "storybook" } },
        "notSeen": ["loading"] } }
    ```
  - `scope.md` lines ticked `- [x]`.
- **Tools.**
  `cdp nav <url>` · `cdp nav /path` · `cdp nav "hash:/settings"` (or `cdp nav --hash settings`) · `cdp wait "<js>"` · `cdp click "text=<label>"` (real mouse input, falling back to dispatched pointer events and focus when the press changed nothing — `via` / `worked` say which; reports the URL, dialogs, selected tabs and whether the URL changed; refuses consequential labels and submit buttons, exit 3 — "Send … to chat" and an unsaved attachment chip's "Remove <file>" pass as `exempt`; `--allow "<reason>"` overrides, never the profile's `safety.never`, and is logged — use it only when the user said the control is safe) · `cdp drag <from> <to>` / `cdp draw "<x,y> …" [--within <sel>] [--touch]` (raw mouse or touch input for canvases, sliders, drag-and-drop) · `cdp eval "<js>" --out <file>` (the whole result; stdout is cut at `--max`, default 12000) ·
  `cdp shot <run>/shots/<screen-id>-1440.png 1440x900` · `cdp shot <run>/shots/<screen-id>-390.png 390x844` (add `--scroll top|bottom|<px>|<sel>` to scroll first) ·
  one size for a whole sequence: `cdp viewport 390x844` … `cdp viewport off` ·
  `scroll --viewport 1440x900 list --json <run>/scroll-<screen-id>-1440.json` (and `390x844`) ·
  `scroll --viewport <WxH> capture <run>/shots/<screen-id>-scroll-<width>` (writes `…-scroll-<width>-<area>-NN.png`) ·
  `cdp inventory <run>/inventory-<screen-id>.json` ·
  `components map <run>/components-<screen-id>.json --repo .` ·
  `components states "<selector>" <run>/states/<screen-id>-<component>` (writes `<…-component>.json` and the `-<state>.png` shots itself) ·
  `components sweep <run> <screen-id>` (every kind of control on the screen, every state, both capture sizes, one contact sheet each; merges `components.json`; presses nothing) · `coverage <run> --stage review` ·
  `health <run>/health-<screen-id>.json --reload --seconds 6` (a screen reached by navigation) — or, for a state reached by a click, `health <run>/health-<screen-id>.json --seconds 6 --click "text=<label>"` (`--click` repeatable, same guard as `cdp click`) ·
  `cdp styles <run>/styles-<screen-id>.json --tokens .loupe/system.json` ·
  `cdp a11y <run>/a11y-<screen-id>.json` (`contrast` = failures, `contrastFromPixels` = passes measured from pixels, `summary.contrastUnmeasured` = not measurable) ·
  `fit sweep <run> <screen-id>` (fit, tooltips and controls at every size in `viewports.sizes`; writes the three files per size and prints one line per size; a held `cdp viewport` is released for it and held again after; on a hidden window it reloads at each size so width-dependent JavaScript is current — not with a dialog open — and puts the URL and scroll back after, `--reload` / `--no-reload` to force either way; `--skip tooltips,controls` only when the user asked for a quick look) — one size at a time instead: `cdp viewport <WxH>`, then `fit --json <run>/fit-<screen-id>-<w>.json`, `fit --tooltips --json <run>/tooltips-<screen-id>-<w>.json`, `controls --json <run>/controls-<screen-id>-<w>.json` ·
  `tells <run> <screen-id> --viewport 1440x900` ·
  `stress <run> <screen-id>` (longer text, one long word, the reader's spacing, 200% zoom; `--rtl`; changes only text and styles, and puts them back) ·
  `checkers <run> <screen-id>` (Lighthouse and IBM Equal Access, where installed) ·
  `cdp measure <sel> …` · `cdp shot <file> --clip <sel>`.
- **Done when.** `coverage <run> --stage review` exits 0 (missing items are listed with their command; `coverage skip <run> <item> "<reason>"` records what can't be done). Every scope line is ticked or has a reason in `notes.md`; every screen-id has both widths, a `scroll-*` file per width (and scroll shots wherever anything was hidden), `inventory`, `components`, `styles` and `health` files, and `fit-`, `tooltips-` and `controls-` files at every size in `viewports.sizes`; every interactive component type on screen has a `states/*.json`; every PNG has been read.
- **Shown to the user.** The progress line (`Loupe · 2/5 Review — capturing 4 screens`) and, the first time, where to watch. Nothing else until Summary.

## 3 · Critique — `loupe:stage-critique`

- **Purpose.** Judge every capture against this run's instructions, the design system, the references and the rubric; write findings that point at an element and can be fixed today; mark them on the screen.
- **Inputs.** `run.json` (instructions, references, `viewports.sizes`); `.loupe/brief.json`; `.loupe/system.json`; `.loupe/decisions.json`; `scope.md`; `notes.md`; every `shots/` file including the scroll sets; `inventory-*`, `styles-*`, `a11y-*`, `health-*`, `components-*`, `states/*.json`, `components.json`; **`fit-*`, `tooltips-*` and `controls-*` at every size** (R6–R10, I6–I10, A3, A5, A7, C4, C7, T7); `tells-*`; `stress-*`; `docs/expert.md`; `docs/rubric.md`; `docs/references.md`; the `craft-*` skills; the previous run's `findings.json` (verify).
- **Outputs.**
  - `findings.json` — schema in `loupe:stage-critique`: `run`, `mode`, `request`, `screens[]` (`id`, `name`, `route`, `state`, `shots` `{ "<width>": path }`, `scroll[]`, `works[]`, `judged` `{ "<WxH>": sentence }` for every size), `findings[]` (`id` F1…, `screen`, `viewport` — the size it was seen at, `"390x844"` (a bare width `"390"` is accepted), required on every per-size check, `alsoAt` — the other sizes it shows at, so it is marked there too, `axis` — one of the nine, `severity` high · medium · low, `title`, `detail`, `impact` (who it hurts, doing what), `accept` (how to tell it is fixed), `confidence` measured · observed · judgement, `selector`, `component` `{ name, file }`, `shot`, `fix`, `evidence` `{ rubric, source, rule, reference, measured }`, `status` `open`, optional `needsDecision`, `regression`).
  - `walkthrough.json` — `tasks[]`: `id` (from `scope.md`), `task`, `who`, `size`, `steps[]` of `{ screen, action, tries, notices, connects, progress, why, finding }` (the four questions, true or false; a false one names its finding), `verdict`. Shown in the report as *Tasks, step by step*.
  - `notes.md` → `## Dropped`: findings the challenge pass removed, and why.
  - `standards.json` — from `components standards <run>`: per kind of component its sources, keys, states and rules; Critique fills in `read` (`{ url, learned }`), `verdict` and `findings`.
  - `marked/<screen-id>-<width>.png` for every screen-width with findings, mobile as well as desktop; `marked/<screen-id>-<width>-s<n>.png` when findings were off screen or scrolled out of their panel (`mark` scrolls them into view, pass `n`); a sidecar `.json` beside each image. All written by one `cdp mark` call.
- **Tools.** Read; `docs/rubric.md`; `docs/references.md`; `cdp click` (to confirm D-findings); `validate <run>/findings.json`; `cdp mark <run>/findings.json <screen-id> <run>/marked/<screen-id>-<width>.png <W>x<H> [--scroll top|bottom|<px>|<sel>]`.
- **Done when.** `coverage <run> --stage critique` exits 0 (tasks walked, findings argued, standards read and judged, a verdict per size, marks at desktop and mobile); `validate` prints `valid`; every screen-id in scope appears in `screens`; every scroll shot was read; every `noVisibleChange` in a `states/*.json`, every failure in a `health-*.json` and every high or medium entry in a `fit-*`, `tooltips-*` or `controls-*` file has been judged (a finding, or a reason in `notes.md`); every size has been judged for *layout optimised for this size* (L9–L13); every screen with findings has a marked image whose marks were checked by reading it.
- **Shown to the user.** The progress line only (Critique usually runs inside the worker; the gallery shows marks as they land).

## 4 · Summary — `loupe:stage-summary`

- **Purpose.** Put the result where the user can see it and lead with what matters.
- **Inputs.** `findings.json` (valid); `marked/`; `run.json`; `components.json`; `health-*.json` (counts for *Broken underneath*); `fit-*`, `tooltips-*`, `controls-*` (the per-size line and the report's Fits grid).
- **Outputs.** `report.html`; the gallery running; the chat summary.
- **Tools.** `validate <run>/findings.json` · `report <run>/findings.json [--open]` · `gallery .loupe` (background, once per session).
- **Done when.** `report.html` exists; the gallery is up (or its absence stated); the chat message follows `summary-format.md` §2 (§4 in verify, §8 in discover).
- **Shown to the user.** The progress line; the summary; at most one tip.

## User feedback — `feedback.json` (written by the gallery or Antigravity sidecar, any time after Summary)

The user can mark up screenshots and answer findings directly in the live gallery (browser, Antigravity's `[Loupe](sidecar://loupe/gallery/)` side pane, or the Loupe panel in Orca's sidebar): drag a box on an image and write a note (kind `issue` / `idea` / `keep`), **approve** / **deny** findings (with optional notes, individually or in bulk), add an optional general note, and click **Send feedback to Loupe**. The gallery's local server saves it:

```json
{
  "updated": "2026-12-14T09:10:00Z",
  "submittedAt": "2026-12-14T09:11:00Z",
  "appliedAt": "2026-12-14T09:11:05Z",
  "note": "Fix spacing first; keep the header colour",
  "marks": [{ "id": "U1", "screen": "settings", "viewport": "1440", "image": "marked/settings-1440.png",
              "box": { "x": 380, "y": 186, "w": 680, "h": 52 }, "kind": "issue", "note": "Too much space here", "at": "…" }],
  "verdicts": { "F3": { "decision": "approve", "note": "", "at": "…" }, "F7": { "decision": "deny", "note": "intentional", "at": "…" } }
}
```

Box coordinates are image pixels of `image`. A verdict or mark is the user's own decision: it outranks Loupe's recommendation and is never re-asked. Use `feedback read <run>` to inspect it, `feedback wait <run>` to wake automatically when the user clicks **Send feedback to Loupe**, and `feedback ack <run>` to record `appliedAt` so the UI shows **"applied by Loupe"**. While `feedback wait` runs it keeps `<run>/feedback.waiting` fresh; Orca's panel then leaves waking the agent to it, and otherwise messages the session that last ran `gallery` or `feedback wait` on this `.loupe`.

## 5 · Elicit — `loupe:stage-elicit`

- **Purpose.** The user decides what changes; Loupe makes deciding easy.
- **Inputs.** `findings.json`; **`feedback.json` if present** (verdicts and the user's own marks); the gallery open on the marked images; `run.json` (mode — directions in redesign).
- **Outputs.**
  - `findings.json` → each finding `approved` or `declined` (unanswered stay `open`).
  - `decisions.json` — `{ "approved": ["F1"], "declined": ["F7"], "direction": { "id": "A", "summary": "…" } | null, "answers": [{ "question": "…", "answer": "…" }] }`.
  - `.loupe/decisions.json` — appended `{ "rule", "why", "date" }` for rules the user wants kept.
- **Feedback first.** Apply `feedback.json` before asking: each verdict sets that finding `approved` (approve) or `declined` (deny), with the note kept in `decisions.json` → `answers`. Each user mark becomes a finding — next free `F` id, `source: "user"`, `userMark: "U1"`, the user's note as the title, axis and rubric id chosen from the note and the marked area (`intent`/`I1` if unclear), severity `medium` for `issue`, `low` for `idea`; `keep` marks become standing rules in `.loupe/decisions.json` ("don't change <area>") instead of findings — and `approved` straight away. Only ask about what the user hasn't already answered.
- **Tools.** AskUserQuestion (Claude Code) / `ask_question` (Antigravity) (max 4 questions, 2–4 options, recommended first); `feedback read|wait|ack <run>`; `validate <run>/findings.json`.
- **Done when.** Every finding the user was asked about has a status; `decisions.json` written; `validate` passes.
- **Shown to the user.** The progress line, then the questions (`summary-format.md` → Questions).

## 6 · Fix — `loupe:stage-fix`

- **Purpose.** Apply what was approved, prove it on a screenshot, loop until clean.
- **Inputs.** `findings.json` (status `approved` — including findings created from the user's own marks, `source: "user"`; in fix mode, F1 written from the user's defect); `feedback.json` (re-read at the start of each cycle — the user may add marks between cycles); `decisions.json` (direction); `conventions.json`; `scope.md` (how to reach each screen); the profile's `build`, `verify`, `cycles`, `safety.protectedPaths`.
- **Outputs.**
  - Source edits.
  - `shots/<screen-id>-c<N>-<width>.png` and `health-<screen-id>-c<N>.json` for every touched screen, each cycle.
  - `findings.json` → `fixed` (seen fixed on a screenshot) or `wontfix` (with the reason in `fix`); new findings from re-critique added as `open`.
  - `changes.json` — `{ "files": [{ "path", "why", "findings": ["F1"] }], "cycles": [{ "n": 1, "fixed": ["F1"], "new": [] }], "checks": { "typecheck": "pass", "tests": "12 passed", "build": "pass", "console": "clean", "health": "clean" } }`.
  - `report.html` rebuilt.
- **Tools.** Edit, Write; `node "${CLAUDE_PLUGIN_ROOT}/scripts/patterns.mjs" examples "<what>" .`; `cdp reload`; `cdp wait "document.readyState==='complete'"`; `cdp shot <run>/shots/<screen-id>-c<N>-<width>.png <W>x<H> [--scroll …]`; `health <run>/health-<screen-id>-c<N>.json --reload --seconds 6` (or `--seconds 6 --click "text=<label>"` for a state a click opens); `validate <run>/findings.json`; `report <run>/findings.json`; the profile's `verify` commands.
- **Cycles.** At least `cycles.min` (default 1), at most `cycles.max` (default 5). One clean cycle is enough: Fix stops as soon as a fresh capture shows no medium or high finding, and loops again only while some remain, up to the max.
- **Done when.** Each fixed finding's `accept` was checked and holds; a fresh capture shows no approved finding still `open` and no new high or medium, and health shows no new failures — or `cycles.max` is reached; the verify commands ran (a red check is reported as red).
- **Shown to the user.** The progress line per cycle (`Loupe · 6/7 Fix — cycle 2 of 5`), then the after-fix summary (`summary-format.md` §3).

## 7 · Handoff — `loupe:stage-handoff`

- **Purpose.** Tell the code's owners what changed and ask what only they can decide.
- **Inputs.** `changes.json`; `findings.json` (`needsDecision`, what was left); `decisions.json`; `owners.json` (or a fresh `owners.mjs` run for the changed files); `report.html` and `marked/` paths.
- **Outputs.** `handoff.md` (`summary-format.md` §6).
- **Tools.** `node "${CLAUDE_PLUGIN_ROOT}/scripts/owners.mjs" <changed files> --repo . --json <run>/owners.json`; `gh` only with the user's explicit yes.
- **Done when.** `handoff.md` exists, addressed by name or handle (never email), at most five questions; the user has said how to deliver it.
- **Shown to the user.** The progress line, the note, the recipients, and one question: how to deliver it.

## Ground · System — `loupe:ground-system`

- **Purpose.** Write the design-system yardstick from evidence.
- **Inputs.** `discover.mjs` output; the design doc; token files; the shared component folder; the measured system (`book.mjs system`), or two or three live screens.
- **Outputs.** `.loupe/system.json` (`updated`, `sources`, `colors`, `roles`, `spacing`, `radii`, `fontSizes`, `weights`, `shadows`, `components`, `container`, `terms`, `rules[{ rule, source }]`) — the fields `cdp styles --tokens` reads are `spacing`, `radii`, `fontSizes`, `colors`; `.loupe/system.md`; `.loupe/system-sample-<screen>.json`.
- **Decided, from people and research.** `.loupe/system/aims.json`: `{ next, aims[{ id: "S1", kind, what, was, to, why, from: "user" | "research" | "page", source, pages, state, at, done }] }`; `state` goes `proposed` → `decided` → `in the app`, or `dropped`. `drawn.json`: what each drawn page changes, from the booklet's check, with the marks it was drawn for. Drawn → approved is decided → built is in the app. Decisions are written into `system.json` (its lists, `rules` with `aim`, and `decided.changes`) by `lib/system-aims.mjs`.
- **Measured, by itself.** `.loupe/system/`, git-ignored like the booklet: `pages/<page>.json` (what one booklet page is made of), `found.json` (all of them together: `tokens`, `colors`, `type`, `spacing`, `radii`, `shadows`, `breakpoints`, `times`, `components[{ name, file, uses, on, within, holds, variants[{ picture, css, uses, on }] }]`), `changes.json` (`{ at, added, gone, changed }`), `pictures/`. Written whenever booklet pages are copied, by `lib/system.mjs`. It fills fields of `system.json` that nobody wrote and names them in `auto`.
- **Tools.** `node "${CLAUDE_PLUGIN_ROOT}/scripts/discover.mjs" .`; Read, Grep; `cdp styles .loupe/system-sample-<screen>.json`.
- **Done when.** `system.json` parses and has the four scale fields; `system.md` lists the drift.
- **Shown to the user.** The progress line; a digest (scales, components, rules, drift) when called directly.

## Ground · References — `loupe:ground-references`

- **Purpose.** Capture a reference and say what to borrow and avoid.
- **Inputs.** A public URL or an image path; what the user likes about it; the profile's `viewports`.
- **Outputs.** `.loupe/references/<slug>/` — for a URL a whole study: `study.json` (each page with its parts: `header`, `section`, `footer`, `menu`, `opened`, `control`; `absent` says what the site doesn't have), a folder of pictures for each page, `index.html`, `desktop.png`, `mobile.png`, `styles.json`; for an image, the image; and `ref.json` (`name`, `source`, `added`, `for[]`, `borrow[]`, `avoid[]`, `learned[]` = `{ picture, note }`, `measured`); the profile's `references[]` entry; inside a run, `run.json` → `references[]`.
- **Tools.** `research --where [need]` (where to look); `research <url…> --for <screens> --pages 5` (study it whole); `research --check [slug]`.
- **Done when.** `research --check` exits 0 for each URL (every part taken, and something learned from a header, menu, section, footer and two other pages); an image has non-empty `borrow`.
- **Shown to the user.** The progress line; the reference in the gallery's `/refs`; its borrow and avoid lists.

## The whole app — `.loupe/app.json`

- **Purpose.** One list of every screen and state, used by the board, the review's scope and coverage, so nothing is missed. Skill: `loupe:app`.
- **Where.** The file `app` names in `.claude/loupe.json`; without one, `.loupe/app.json`.

```json
{
  "name": "My app",
  "url": "http://127.0.0.1:5173/",
  "watch": ["src"],
  "screens": [{ "group": "Home", "name": "Overview", "state": "Nothing set up yet", "path": "#sit=empty", "files": ["src/home.js"] }],
  "system": "system.html",
  "playbook": [{ "title": "The API", "file": "docs/api.yaml" }],
  "journeys": [{ "name": "Add an agent", "steps": ["Open Agents", "Press Add an agent"], "start": "#view=agents" }],
  "checks": [{ "name": "Every screen fits", "command": "./sweep.sh" }]
}
```

| Field | Meaning |
| --- | --- |
| `url` | where the app runs; on this computer, unless the profile has `safety.remoteApp: true` |
| `screens` | each `{ group, name, state?, theme?, path, files?, id? }`: a place, a screen in it, what it shows, and `light` or `dark` for its twin in the other theme. `path` is relative to `url` and stays at its address. The screen-id is made from group, name, state and theme, so it stays the same while they do |
| `screensFrom` | instead of `screens`: `{ "expression" }`, evaluated in the app's page in Loupe's own headless browser, giving the same objects. The result is kept in `.loupe/app-screens.json` |
| `watch` | files and folders whose changes reload the board; without it `src`, `app`, `pages` and `public` |
| `system` | a page of the app, or a `.md` file of the project; without it, `.loupe/system.md` |
| `playbook`, `journeys`, `checks` | documents, step-by-step tasks, and commands shown as text. Loupe never runs a check |

- **Every file** named must be inside the project; a link that leads out counts as outside. `app check` prints each problem as `code: sentence` and exits 1. No file → the list is guessed from the routes and marked so; a guess is never used as a review's scope.
- **The board.** `gallery .loupe --app`, or **Open** beside *The whole app* in the side panel → `/app` (`#screen=<id>&view=group&size=390x844`), `/app/playbook`, `/app/playbook/<n>`. It answers on 127.0.0.1 only, to its own pages only, and serves nothing of the project but the listed documents. The app runs in frames from its own address, so an app that forbids frames opens in a tab. A reload keeps the screen, size, search and scrolled group; what was typed or scrolled inside the app starts again.
- **Findings.** A screen's open findings are those of its newest full review, plus those of later one-defect fixes; matched by screen-id, else by address. Fixed, declined and denied ones are not open.
- **In a run.** `app scope <run>` writes `scope.md`; over 40 screens it needs `--group`, `--screen` or `--all`. `coverage` then wants `app-list` (the choice was made) and `<screen-id>:in-scope` for every chosen screen, also one added to the app since. A one-defect `fix` run needs neither.

## Explain — `loupe:explain`

- **Purpose.** Answer "what is this, where does it live, how do I use it" for one component.
- **Inputs.** A component name, a finding id, or an element (selector, `text=…`, or a description); the newest run's `findings.json`, `components.json`, `components-*.json`.
- **Outputs.** None on disk; the explain card (`summary-format.md` §7).
- **Tools.** `components usage <Name> .`; `components map <file> --repo .` (when no run has it); Read.
- **Done when.** The card names the file, the props with types, the variants, real call sites, and the states seen (or "not captured yet").
- **Shown to the user.** The explain card.

## Clean — `loupe:clean`

- **Purpose.** Leave nothing behind but the evidence that matters.
- **Inputs.** `.loupe/` (runs, launched-browser records, the gallery's pid).
- **Outputs.** Closed browsers Loupe launched and their profiles; the gallery stopped; temp folders and runs beyond `--keep` removed, except a finished project's and those with open findings or answers not applied yet. Another project's browsers and galleries are left open and named (`--everything` closes them). Never the brief, system model, references, decisions or profile.
- **Tools.** `clean .loupe [--keep 5] [--all] [--dry-run]`. At the end of a flow, while the user may still be looking: `clean .loupe --keep-gallery`.
- **Done when.** The script exits 0 and its list of what went has been shown.
- **Shown to the user.** One short list of what was removed (after a `--dry-run` when the user didn't ask for it).
