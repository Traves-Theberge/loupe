# How Loupe reports — one format, every time

Everything Loupe tells the user in chat uses one of the templates below, in this order, with these headings. The files and fields each template draws on are in [`pipeline.md`](pipeline.md). Same words, same symbols, same finding line — so a user who has read one Loupe summary can read any of them at a glance. Fill the `<…>` parts; drop a section only where the template says it is optional. No preamble before the first line, no recap after the last.

## Shared parts

**Finding line** — always exactly this shape, one per line (a finding created from the user's own gallery mark ends with ` · yours (U1)`):

```
F3 · high · D7 · Settings › Keys — Clear deletes the key in one click with no confirm
F5 · high · R7 · Settings › Keys at 390x844 — the section tabs widen the page to 855px
```

`<id> · <severity> · <rubric id> · <screen>[ at <WxH>] — <what's wrong, one sentence>`, where `<screen>` is `Screen › section` (always `›` between a screen and its part) and ` at <WxH>` is the finding's `viewport` — always there when the finding holds at one size (every R6–R10, I6–I10 and L9–L13 finding), left out when it holds at every size. Severity words are `high`, `medium`, `low` — never icons alone. When a fix status matters, append ` → fixed` / ` → still open` / ` → won't fix (<why>)`.

**Where to look** — always the first block after the headline:

- **In Antigravity:** Include the `[Loupe](sidecar://loupe/gallery/)` side-pane pill (when running), a clickable `[report.html](file:///...)` link, and **embed the marked screenshots / reference images / before → after pairs directly in chat** (`![Screen (width)](file:///...)`) wrapped in structured per-screen Markdown tables (see `rules/AGENTS.md` §6).
- **In Claude Code (terminal):**

```
Open: http://127.0.0.1:4477/  (live — updates as Loupe works; use the address `gallery` printed, each project has its own port)
Report: file:///…/.loupe/runs/<run>/report.html
```

  In Orca, when `gallery` printed `Orca sidebar`, the first line is `Open: the Loupe panel in Orca's right sidebar  (live — updates as Loupe works)`.

If no browser can open: `No browser here — open the report file above, or the paths below.`

**Image paths** — absolute, in backticks, one per line, labelled by screen and width: `` Settings › Safety (1440) — `C:\…\marked\settings-safety-1440.png` ``. Only for the screens the summary talks about.

**Counts** — `<n> high · <n> medium · <n> low` (zeros included).

**Sizes** — one line, from the fit sweep's files (the report's *Fits* grid in short): each checked size's `<w>` and its high and medium issues across the screens, `clean` when there are none — `Sizes: 390 · 3 issues · 768 · 1 issue · 1280 · clean · 1280x640 · 1 issue · 1440 · clean`.

**Numbers** — findings are referred to by id everywhere (chat, questions, report). Never renumber between a summary and the questions that follow it.

---

## 0. Progress line and tips

**Progress line** — every stage begins with exactly one quiet line, plain text, no bold:

```
Loupe · 2/5 Review — capturing 4 screens
Loupe · 3/5 Critique — judging 4 screens · next: you choose what to fix
Loupe · 6/7 Fix — cycle 2 of 5
Loupe · Explain — reading Button
```

`Loupe · <n>/<m> <Stage> — <what is happening now, a few words>[ · next: <what the user will be asked>]`

- `<n>/<m>` is the step's position in `run.json` → `steps` and their count; outside a run (setup, learn-system, add-reference, explain, clean) leave it out.
- `<Stage>` is the step name, capitalised: Onboard, Discover, Review, Critique, Summary, Elicit, Fix, Handoff.
- Add ` · next: …` only when the next step asks the user something (Elicit, a direction, how to deliver a handoff). Nothing else is ever announced ahead.
- When the worker runs several stages, the line names the first and what follows: `Loupe · 2/5 Review — capturing 4 screens, then critique`. The gallery's stepper (`run.json` → `stage`, `steps`) shows the rest live.
- Never more than one progress line per stage; no "Now I will…" prose around it.

**Tips** — at most one per stage, only when its condition holds, never one already shown this session (check the conversation and `run.json` → `tips`, and add the id when you show one). One muted line, in italics, directly under the progress line:

```
*Tip: Say "fix F1–F4, skip F7" to answer by id.*
```

No tips in autonomous runs, and the worker never shows them.

| Stage | Id | Show when | Tip |
| --- | --- | --- | --- |
| onboard | `onboard.auto` | asking the intake questions | Say "just do it" any time and Loupe infers the brief and works without stopping. |
| onboard | `onboard.refs` | the user chose no references | Add one later with /loupe:add-reference <url or image>. |
| discover | `discover.attach` | the run has no references | Paste a link or image with any request to use it as this run's reference. |
| discover | `discover.narrow` | more than 6 screens in scope | Name a part ("Settings › Keys") to keep a run short. |
| review | `review.watch` | the gallery is running | Shots appear in the gallery as they're taken. |
| review | `review.stories` | prop-driven states weren't reachable and there's no Storybook | Stories for disabled, loading and error states let Loupe capture them too. |
| critique | `critique.system` | no `.loupe/system.json` | /loupe:learn-system makes findings cite your own tokens. |
| summary | `summary.explain` | a finding carries `component` | /loupe:explain F3 shows the component behind a finding — file, props, call sites. |
| summary | `summary.rubric` | first summary of the session | Each id (L2, D7) is a check in Loupe's rubric, so runs judge the same way. |
| elicit | `elicit.ids` | asking what to fix | Answer by id: "fix F1–F4, skip F7". |
| elicit | `elicit.remember` | an answer sounds like a rule | Say "always" or "never" and Loupe will remember it for next time. |
| fix | `fix.verify` | the flow is ending | After your own changes, /loupe:verify compares with this run. |
| handoff | `handoff.replies` | the note has questions | Owners can reply "1a, 2b"; Loupe reads the answers into decisions next run. |
| explain | `explain.point` | the user named a finding or a component | You can point at anything: /loupe:explain "the Save button". |
| clean | `clean.dry` | the user ran clean without flags | /loupe:clean --dry-run lists what would go first. |

---

## 1. Staging plan — before a run starts (Discovery)

```
**Loupe · <mode>** — <screens>, <n> states, desktop + mobile
Instructions: <the user's words for this run, or "from the brief">
References: <name (this run / kept)>, … — or "none"
Grounded in: <design doc / system.json> · rubric
Steps: <Discover → Review → Critique → Summary → Elicit> — <when the user is asked next: "I'll ask what to fix after the summary" / "no questions until the end">
Starting now. Open: http://127.0.0.1:4477/ to watch.
```

Six lines; `Steps` is `run.json` → `steps` in order. If something blocks the start (app not running, scope unclear), replace the last line with the one thing needed.

## 2. Findings summary — after Critique (Summary)

```
**Loupe · <mode> · <screens>** — <n> high · <n> medium · <n> low
Sizes: <w> · <n issues | clean> · …          ← one line, every checked size

Open: http://127.0.0.1:4477/  (live)
Report: <file link>

**Works**
- <one line>
- <one line, optional>

**Fix first**
<finding line>        ← all highs, then the most visible mediums; at most 8
…

**Tasks**                                     (optional — only if walkthrough.json has any)
<task> — <n of n steps clear | stuck at "<action>" (F-id)>
…

**Too complex / dead**                        (optional — only if there are X or D findings)
<finding line>
…

**Off-system**                                (optional — only if there are S findings)
<n> values off your scales — worst: <value ×count> (<example>), …
Against <reference>: missing <borrow trait>, …

**Broken underneath**                         (optional — only if there are D8 findings)
<finding line>        ← failed or blocked requests, dropped sockets, uncaught exceptions
<n> failed requests · <n> socket drops · <n> exceptions across <n> screens

**Accessibility**                             (optional — only if a11y ran)
<n> contrast (<n> unmeasured) · <n> unnamed controls · <n> small targets · <n> focus issues — <one-line worst>
Checked by eye only: <what automation can't check, including text `cdp a11y` couldn't measure (`summary.contrastUnmeasured`)>

**Components**                                (optional — only if components.json lists any)
<n> types on screen · <n> with no hover change · <n> with no visible focus · <n> states not seen — /loupe:explain <name or F-id> for any

**Screens**
<image path lines for the screens above>

Next: <the question(s) that follow, or "fixing the highs and mediums now" if autonomous>
```

A *Fix first* line whose finding has `confidence: "judgement"` ends with ` · my judgement`. When a finding depends on what users know or want, the last line before `Next:` names the quick user test that would settle it (`docs/expert.md`).

The rest of the findings are in the report — say so on the `Fix first` line if more than 8. A finding appears in one section only: D8 findings go under *Broken underneath*, not *Fix first*.

## 3. After a fix cycle (Fix → Summary)

```
**Loupe · fixed <n> of <m>** — <screens> · cycle <k> of <max>

Open: http://127.0.0.1:4477/  (before → after)

**Fixed**
<finding line> → fixed
…

**Left**
<finding line> → still open / won't fix (<why>)
…

**Checks** — typecheck <pass|fail> · tests <n passed|n failed> · build <pass|fail> · console <clean|n errors> · health <clean|n failures>

**Screens**
<screen> — before `<path>` → after `<path>`
…

Next: <what happens now — another cycle, a question, or done>
```

A red check is reported as red — never "done" with a failing check.

## 4. Verify result (verify mode)

```
**Loupe · verify · <screens>** — <n> regressions · <n> fixed since <run id> · <n> still open

Open: http://127.0.0.1:4477/

**Regressions**
<finding line>  (new)
…

**Still open**
<finding line>
…

Next: <fix the regressions? / nothing to do>
```

## 5. Onboarding recap (first run)

```
**Loupe is set up** — <task> on <screens>

Feel: <words>
References: <name> (borrow: <traits>; avoid: <traits>), …
Constraints: <list or "none">
Design system: <n> colours · <n>-step spacing · <n> components · <n> rules — `.loupe/system.md`

Open: http://127.0.0.1:4477/refs  (your references)
Next: <starting the first run now / what to run>
```

---

## 6. Handoff note (to the prime developers) — `<run>/handoff.md`

```
Hi <name(s) or @handles>,

Loupe <audited | polished | redesigned> <screens> <today / on date> <at <user>'s request>. <one line on why>.

**Changed** (following <the patterns it copied — e.g. the shared Dialog component, the class helper, kebab-case files>)
- `<file>` — <what and why, one line>
…

**Found and left** — <n> findings; the ones you may want to see:
<finding line>
…

**See it** — report: `<path>` · before / after: `<paths>`

**Questions for you**
1. <screen> — <the situation with evidence>. <(a) …  (b) …>. Loupe's suggestion: <a/b, why>.
2. …

Reply inline (1a, 2b…) or in the PR — Loupe reads the answers into `.loupe/decisions.json` next run.
```

## 7. Explain card (`/loupe:explain`)

```
**Loupe · explain · <Name>** — `<file>`
<one line: what it is for, from its doc comment or how it's used>

**Props**
- `<prop>`: `<type>` — <doc, or "no doc">  (default `<value>`)
…

**Variants** — <axis>: <a> · <b> · <c>; <axis>: …      (optional — only if it has variants)

**Used in** — <n> places
- `<file:line>` — `<the call, one line>`
…                                                      (at most 4)

**States seen** — default · hover <changes|no change> · focus-visible <changes|no change> · <prop state> (<storybook|app>) · not seen: <states>
**On screen** — <Screen › part> · findings <F-ids or "none">

Next: <a suggestion, e.g. "/loupe:fix F7 to give it a focus ring", or "nothing to do">
```

Props come from `components usage`; states and screens from the newest run's `components.json`. If no run captured it: `**States seen** — not captured yet (run /loupe:audit on <screen>)`. If the name is ambiguous, list the candidates (`alsoMatched`) on one line and ask which.

## 8. Screen map (discover mode)

```
**Loupe · discover** — <n> screens · <n> states

Open: http://127.0.0.1:4477/

**Screens**
- <Screen> — `<route>` · states: <list> · reached by <how>
…

Next: <which mode to run, on which screens>
```

## Questions (Elicit)

Every question starts with where to look and names findings by id: *"In the Loupe tab (Settings › Safety): F1–F4 are spacing, F7 is a dead button. Which should I fix?"* Options name the ids they cover. Recommended option first, marked "(Recommended)".

## The worker's report (agent → main session)

The `loupe:worker` agent reports in the same vocabulary so the main session can paste, not rewrite:

```
run: <run id> · mode: <mode> · screens: <list>
counts: <n> high · <n> medium · <n> low
stage: <the last step it finished>   steps: <name status, …>
findings: <path to findings.json>   report: <path>   marked: <dir>
evidence: <n> shots · <n> scroll shots · <n> component states · coverage <complete|n skipped: which and why> · health <clean|n failures>
sizes: <w> · <n issues | clean> · …   (the fit sweep, every checked size)
top:
  <finding line>
  …
needs decision:
  <finding line> — <recommendation>
cycles: <k>  (fix runs only — details in changes.json)
  cycle <k>: found <…> · planned <…> · action <…>
checks: typecheck … · tests … · build … · console …
blocked: <anything it needed but couldn't do, or "none">
gaps: <each Loupe tool that failed, answered wrongly or needed an ad-hoc workaround — the command, what happened, what was done instead — or "none">
```
