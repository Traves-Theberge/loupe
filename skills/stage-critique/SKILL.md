---
name: stage-critique
description: Loupe stage 3 — Critique. Judge every captured screen, scroll position and component state on the nine axes (layout, typography, colour, responsive, intent, complexity, dead, system, a11y), including what is broken behind the UI; rate each finding, tie it to an element, its component and a concrete fix, cite the rubric; write and validate findings.json, then mark the findings on the screen while it is still in state.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Critique

Contract: `<loupe-root>/docs/pipeline.md` §3. `cdp` = `node "<loupe-root>/scripts/cdp.mjs"` · `components` = `…/scripts/components.mjs` · `coverage` = `…/scripts/coverage.mjs`.

**You are the expert in `<loupe-root>/docs/expert.md`** — read it first: how a review goes, where a model goes wrong, severity, and what a finding must say.

**The craft skills are how you judge**; load any that isn't in your context with the Skill tool: `loupe:craft-usability`, `loupe:craft-simplicity`, `loupe:craft-qa`, `loupe:craft-typography`, `loupe:craft-layout`, `loupe:craft-colour`, `loupe:craft-accessibility`, `loupe:craft-components`, `loupe:craft-responsive`, `loupe:craft-content` on every screen; `loupe:craft-navigation` when the run covers several screens or there is a menu, search or filters; `loupe:craft-data` for tables, charts and dashboards; `loupe:craft-build` when writing fixes; `loupe:craft-redesign` in redesign mode; `loupe:craft-forms` where there are inputs; `loupe:craft-motion` where things open, load or move.

**Start.** Set `run.json` → `stage: "critique"`, this step `running`. Unless you are the worker, show the progress line (`summary-format.md` §0).

## Inputs — read all of them

- **Yardsticks, in order:** this run's `instructions` and `references` (`run.json`), the brief's feel and constraints, `.loupe/system.json` (with `decided`: what the user agreed to and the app doesn't follow yet), the references' `borrow` / `avoid`, `.loupe/decisions.json`, then `<loupe-root>/docs/rubric.md`.
- **Evidence, per screen-id in `scope.md`:**
  - `shots/<screen-id>-<width>.png` **and every** `shots/<screen-id>-scroll-<width>-<area>-NN.png` — a defect below the fold or inside a scrolled panel counts as much as one in the first view;
  - `notes.md` (first impressions, measurements);
  - `inventory-<screen-id>.json` → `suspicious` seeds D1, D2, X1 (confirm each with a safe `cdp click`);
  - `styles-<screen-id>.json` → S1, T2, C1, L2;
  - `a11y-<screen-id>.json` → A-findings: `contrast` holds the failures (A1); `contrastFromPixels` holds text on gradients or images that passed when measured from the pixels (not findings); `summary.contrastUnmeasured` counts text it could not measure — check those by eye on the shot;
  - `states/<screen-id>-<component>.json` → `noVisibleChange` with `hover` or `active` → **C7**; with `focus-visible` → **A7**. Look at the state shots before writing either;
  - `components.json` → `notSeen` and the prop-driven state shots → I3;
  - `health-<screen-id>.json` → `failed`, `sockets`, `exceptions` → **D8**; `consoleErrors` → D6. Name the request or error and what the user was doing; one finding per distinct cause, with a count. Then look at the screen after the failure: if the UI never tells the user (a status stuck on "Loading…", a spinner that never ends, no error message near the control), that is a **separate I5 finding** on the element that should have spoken — the broken request (D8) and the missing feedback (I5) are fixed in different places, so they are two findings;
  - `tells-<screen-id>.json` → clutter and decoration, each with its rubric id (X5, X7, X8, X12, T3, T5, T12): candidates, so look first; merge what shares a cause; not a finding when the brand or `system.json` does it on purpose;
  - `stress-<screen-id>.json` → what real content breaks: `longer`, `word`, `rtl` → **I25**; `spacing`, `zoom` → **T9**. A `word` result counts only where people's own data goes (a name, an address), not in fixed text. One cause (a fixed height, a missing wrap) is one finding, whatever the number of cases;
  - `checkers-<screen-id>.json` → `found` are measured failures from Lighthouse and IBM Equal Access, with their rubric id: merge them with Loupe's own by element and requirement, one cause one finding, and put the requirement's page in `evidence.source`. `look` is for your eyes, never a finding by itself. Speed goes to **I26**, as a hint. A score is not a finding;
  - `components-<screen-id>.json` → the component behind each finding's element;
  - **every size** — `fit-<screen-id>-<w>.json`, `tooltips-<screen-id>-<w>.json` and `controls-<screen-id>-<w>.json` for each size in `run.json` → `viewports.sizes` (see *Per size* below).
- **Authority:** `<loupe-root>/docs/references.md` when a threshold or behaviour is in doubt; cite it in `evidence.source`. For a component or domain pattern, evidence follows this order: current repository examples and `<run>/precedent-*.json`, `.loupe/system.json` rules and library docs, published `standards.json` sources, then saved references. If those do not answer it, invoke `loupe:research` to find and read a primary official source; record the URL and what it established before judging. Never quote a threshold from memory when it matters.

Judge against the yardsticks first, then general craft. Be harsh and specific; name what works, briefly. A finding about a value names the token or rule it breaks (`spacing scale has 12 and 16, not 14 — system.json`); one about style names the reference trait (`Linear ref: 44px rows`). A difference from a reference trait the user didn't ask to borrow is not a finding.

## Order of work

1. **Walk the tasks** in `scope.md`, step by step on the live screens (`loupe:craft-usability`), and write `walkthrough.json`. Every "no" is a finding (I15, or the more exact check).
2. **Phone first.** For each screen, judge the mobile shot, its scroll set and its component sheet before the desktop ones (`loupe:craft-responsive`), and write findings from it. The phone is not a footnote to the desktop.
3. **Components against their standard.** `components standards <run>` writes `standards.json`, one entry per kind of control. For each: open a source and the project library's page; run `patterns history "<kind> <domain>" . --json <run>/precedent-<kind>.json`; read the current house example and one useful earlier implementation; record all web material in `read: [{ url, learned }]`, compare the sheets and `controls-*` files with its rules and keys, then write `verdict` and `findings`. Historical context explains intent; it does not excuse a current standard violation. Polish counts: a control that works but looks unfinished beside its peers is a finding (`loupe:craft-components`).
4. **Then the craft skills**, axis by axis, at every size.
5. **Then across screens** — the shots side by side: names, places, look and behaviour that differ for the same thing (I22). This is the step a model skips.
6. **Challenge the list** (`expert.md` → *The challenge pass*): prove each high and medium wrong or keep it, merge repeats, note what you dropped, set `confidence`, then rate severity over the whole list.

## The nine axes

1. **layout** — grids, overlaps, stray horizontal scroll, edges, padding and gaps, balance, dead space, and the layout optimised for each size (L9–L13).
2. **typography** — scale, line height, truncation, casing; the heading and primary action win, secondary copy recedes.
3. **colour** — contrast, token consistency, radius harmony, depth, one loud thing, designed interaction states (C7).
4. **responsive** — at every profile size: things past an edge, a page wider than the window, dialogs and tooltips that don't fit, bars covering content (the `fit` and `tooltips` files), cramped items, squashed media, unreachable controls.
5. **intent** — the request, earlier feedback, standing decisions, every state designed, and every control working: menus that open and fit, keyboard in menus, safe controls doing what they say, inputs that fit (the `controls` files); and whether people can finish what they came for, find their way, get out, and trust it (I15–I26).
6. **complexity** — more controls, fields, boxes, borders or sentences than the job needs; duplicates; nested chrome; decoration, badges and numbers that change nothing (X7–X12).
7. **dead** — controls that do nothing, links to nowhere, wrong counts, impossible states, console errors (D6), and what's behind the UI broken (D8).
8. **system** — off-scale values, one-off components where a shared one exists, documented rules broken, missing *borrow* traits. Group repeats with a count.
9. **a11y** — WCAG 2.2 AA, measured: contrast, names, alt, targets, focus order and visibility, structure.

## Per size — fits, controls, and layout optimised for the size

Judge each size on its own. For every high or medium entry in the per-size files, write a finding or say in `notes.md` why it isn't one; give every such finding the size it was seen at in `viewport` (`"390x844"`), and say the size in the title or detail (*at 390x844*):

| File → entry | Rubric |
| --- | --- |
| `fit` → `past-edge`, `clipped` | R6 (name the cause `fit` gives: an `auto` grid track → `minmax(0, 1fr)`; a row that won't wrap → wrap, scroll or collapse) |
| `fit` → `page-widened` | R7 — name the culprit selector |
| `fit` → `dialog-too-big`, `dialog-footer-unreachable` | R8 |
| `fit` → `covered` | R10 |
| `fit` → `truncated` with `fullText: "none"` | T7 — the others (`title`, `tooltip`, `aria-label`, `expands`, `link`, `row-control`) are `info`: the rest can be read, not a finding |
| `tooltips` → `tooltip-off-screen`, `tooltip-clipped`, `tooltip-long` | R9; `native-title` on an icon-only control → I10 |
| `controls` → `opens`, `fits`, `notClipped`, `readable` | I6 |
| `controls` → `arrowKeys`, `escapeCloses`, `focusReturns`, `closed` | I7 |
| `controls` → `switchesPanel`, `opensRegion`, `narrows` | I8 |
| `controls` → `placeholderFits`, `widthFits` (`mobileFontSize` only when the brief targets phones) | I9 |
| `controls` → `tooltip` | I10 · `name` / `label` → A3 · `focusVisible` → A7 · `target` → A5 · `hover` / `active` → C7 · `disabledLooksDisabled` → C4 |

One defect seen at several sizes is **one finding**: `viewport` is the smallest size it appears at and `alsoAt` lists the others (`["1440x900"]`), so `mark` draws it on each — unless the fix differs by size, then it is one finding per size. A control failing the same check on many instances of one component is one finding with a count, pointed at the component. A guarded control (`notExercised: "guarded — …"`) is never a D1 "does nothing" finding: it was not pressed. A `controls` entry with severity `unknown` (a filter whose list wasn't found) is not a finding: look at the shot or check it by hand, and note what you saw.

Then go past "doesn't break": **is the layout right for this size?** Look at the shot for each size (the capture sizes, and any per-size shot Review took) and apply L9–L13 — at 768, a desktop two-column layout squashed rather than adapted (L9); at 390, a table that should be stacked rows or cards (L10), a toolbar that should collapse into a menu (L11), a form that should be single-column with full-width inputs and reachable actions — a sticky footer on a tall form (L12); at 1440 and up, prose over ~75 characters a line or one narrow column in a sea of space (L13). Each such finding names the size and what the layout should become there, concretely: *"At 390x844 the six-column members table scrolls sideways; show each member as a card with name, role and last active, and keep the table from 768 up."*

## Severity

From how many people meet it, how hard it is to get past, and whether it keeps happening (`expert.md`):

- **high** — stops or misleads people on a main task, loses their work or money, or shuts someone out. Needs evidence: `measured` or `observed`.
- **medium** — people get through, but slower, unsure or annoyed; or it is clearly unfinished.
- **low** — refinement.

## Write `<run>/findings.json`

Each finding: one defect, observable on a screenshot (or in a health file), with a fix you could implement now. Bad: "spacing is inconsistent". Good: "28px above *Network* vs 16px above *Shell*; use the 28px section gap for both (`FormSection` in form.tsx)." Write the file early (screens first, findings as you go) so the gallery fills in.

```json
{
  "run": "20261214-0130-settings",
  "mode": "audit",
  "request": "the user's words",
  "screens": [
    { "id": "settings-safety", "name": "Settings › Safety", "route": "#/settings", "state": "default",
      "shots": { "1440": "shots/settings-safety-1440.png", "390": "shots/settings-safety-390.png" },
      "sizes": "390: 3 issues, 768: 1 issue, 1280: clean, 1280x640: 1 issue, 1440: clean",
      "judged": { "390x844": "Rows wrap well, but the save bar covers the last switch.", "1440x900": "Clear rail and calm rows; gaps between groups are uneven." },
      "scroll": ["shots/settings-safety-scroll-1440-main-1.png", "shots/settings-safety-scroll-1440-main-2.png"],
      "works": ["Clear section rail", "Rows read in one line each"] }
  ],
  "findings": [
    { "id": "F1", "screen": "settings-safety", "viewport": "390x844", "alsoAt": ["1440x900"], "axis": "layout", "severity": "medium",
      "title": "Uneven gap between groups",
      "detail": "28px above Network, 16px above Shell.",
      "selector": "text=Network",
      "component": { "name": "FormSection", "file": "src/components/ui/form.tsx" },
      "shot": "shots/settings-safety-scroll-1440-main-2.png",
      "impact": "Someone scanning for Shell reads it as part of Network and misses it.",
      "fix": "Use the 28px section gap for both: `gap` on `FormSection`, not a margin on Shell.",
      "accept": "Both gaps measure 28px at 390 and 1440.",
      "confidence": "measured",
      "evidence": { "rubric": "L2", "source": null, "rule": "section gap 28px — system.json spacing", "reference": null, "measured": "28 vs 16" },
      "status": "open" }
  ]
}
```

Field rules — `validate.mjs` enforces them:

- `id` — `F1`, `F2`, … unique, never renumbered later.
- `screen` — a screen-id listed in `screens`. Every screen-id in `scope.md` is listed, with or without findings; its `sizes` is the sweep's per-size line (from `fit sweep`'s output or `notes.md`); its `judged` has one honest sentence for **every** size in `run.json` → `viewports`, written while looking at that size's shot.
- `viewport` — the size it was seen at, `"390x844"` (one of `run.json` → `viewports`; a bare width `"390"` is still accepted). Required on every finding from a per-size check (R6–R10, I6–I10, L9–L13) — `validate` warns without it; omit it only for a finding that holds at every size (it is then marked at every size).
- `alsoAt` — the other sizes it shows at. Check the element on the phone shot before leaving `390x844` out.
- `axis` — exactly one of `"layout"`, `"typography"`, `"colour"`, `"responsive"`, `"intent"`, `"complexity"`, `"dead"`, `"system"`, `"a11y"`. Nothing else — not `"accessibility"`, `"color"`, `"type"`, `"behaviour"`. It must match the prefix of `evidence.rubric`: L layout · T typography · C colour · R responsive · I intent · X complexity · D dead · S system · A a11y.
- `severity` — `"high"`, `"medium"` or `"low"`.
- `impact` — one sentence: who it hurts, doing what. `accept` — how to tell it is fixed: a number, a state, a visible result. `confidence` — `"measured"` (with the number in `evidence.measured`), `"observed"` or `"judgement"` (never on a high). All three on every finding of yours; `coverage` asks.
- `fix` — written so someone else could build it (`loupe:craft-build`): the file or component, the change, tokens, states, sizes.
- `evidence.rubric` — a check id that exists in `docs/rubric.md` (e.g. `L2`, `D8`, `A7`).
- `evidence.source` — the URL, exactly as listed in `docs/references.md`, of the authority the finding rests on (every `A` finding has one, e.g. the WCAG Understanding page); `null` when there is none. Never a run file, a doc name or prose: tool output (`health-…json`, `a11y-…json`) and numbers go in `measured`, a token or documented rule in `rule`.
- `selector` — a CSS selector or `text=<exact text>` that `cdp mark` can resolve; never `:contains`. Scope it to the screen so it matches one element (`main nav button[aria-current]`, not `button[aria-current]`, which also matches a header logo); `mark` says when a selector matched several (`selector matches N elements`, sidecar `ambiguous: N`) — scope it and re-mark. Omit for whole-screen findings and for D8 findings with no element.
- `component` — `{ "name", "file" }` from `components-<screen-id>.json` when the element belongs to a known component; omit when unknown.
- `shot` — only when the defect is seen in a scroll capture or a state shot rather than the first view: that file's path.
- `status` — `"open"` here; Elicit sets `approved` / `declined`, Fix sets `fixed` / `wontfix`.
- Optional booleans: `needsDecision` (a call only the user or owner can make — put your recommendation in `fix`) and `regression` (verify mode).

In **verify** mode, compare with `run.json` → `previous`: mark each old finding `fixed` or still `open`, and add regressions flagged `"regression": true`.

**Validate**: `node "<loupe-root>/scripts/validate.mjs" <run>/findings.json` — fix every error before marking.

## Mark — while the screen is still in state

For each screen-id with findings, put the screen back in its state (Review's steps) and mark it at **every size its findings hold at — the phone as well as the desktop**:

```
cdp mark <run>/findings.json <screen-id> <run>/marked/<screen-id>-390.png 390x844
cdp mark <run>/findings.json <screen-id> <run>/marked/<screen-id>-1440.png 1440x900
```

A finding at another size is marked at that size: `cdp mark <run>/findings.json <screen-id> <run>/marked/<screen-id>-768.png 768x1024` (`<w>` as in the per-size files: `…-1280x640.png 1280x640`). `mark` draws only the findings whose `viewport` or `alsoAt` matches the size it runs at.

One call per screen-width does it all. Badges are numbered and coloured by severity; findings sharing an element share one outline; findings whose selector matches nothing go in a corner legend. A finding whose element is off screen or scrolled out of its panel is scrolled into view by `mark` itself and drawn on its own image, `marked/<screen-id>-<width>-s<n>.png` (scroll positions are put back) — no manual scrolling. `--scroll top|bottom|<px>|<sel>` scrolls the page first. Each image gets a sidecar written by `mark`, `marked/<image-without-.png>.json` (`[{ id, x, y, w, h, badge, cut?, ambiguous? }]` in image pixels) — the gallery reads it; don't write it yourself. Read each marked PNG; fix any selector that missed, re-validate and re-mark.

## Done

`coverage <run> --stage critique` exits 0 — it names each unwalked task, unargued finding, unjudged size, unread standard and unmarked screenshot with what to do; record what can't be done with `coverage skip <run> <item> "<reason>"`. `validate` prints `valid`; every screen-id is in `screens`; every scroll shot, state file and health file was judged; every per-size file was judged and every size was looked at for L9–L13; every screen-width with findings has a marked image you have checked. Set this step `done` with the counts as its note (`2 high, 5 medium, 3 low`).
