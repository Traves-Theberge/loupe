# How Loupe reports — one format, every time

Everything Loupe tells the user in chat uses one of the templates below, in this order, with these headings. Same words, same symbols, same finding line — so a user who has read one Loupe summary can read any of them at a glance. Fill the `<…>` parts; drop a section only where the template says it is optional. No preamble before the first line, no recap after the last.

## Shared parts

**Finding line** — always exactly this shape, one per line:

```
F3 · high · D7 · Settings › Keys — Clear deletes the key in one click with no confirm
```

`<id> · <severity> · <rubric id> · <screen> — <what's wrong, one sentence>`, where `<screen>` is `Screen › section` (always `›` between a screen and its part). Severity words are `high`, `medium`, `low` — never icons alone. When a fix status matters, append ` → fixed` / ` → still open` / ` → won't fix (<why>)`.

**Where to look** — always the first block after the headline:

```
Open: http://127.0.0.1:4477/  (live — updates as Loupe works)
Report: file:///…/.loupe/runs/<run>/report.html
```

If no browser can open: `No browser here — open the report file above, or the paths below.`

**Image paths** — absolute, in backticks, one per line, labelled by screen and width: `` Settings › Safety (1440) — `C:\…\marked\settings-safety-1440.png` ``. Only for the screens the summary talks about.

**Counts** — `<n> high · <n> medium · <n> low` (zeros included).

**Numbers** — findings are referred to by id everywhere (chat, questions, report). Never renumber between a summary and the questions that follow it.

---

## 1. Staging plan — before a run starts (Discovery)

```
**Loupe · <mode>** — <screens>, <n> states, desktop + mobile
Instructions: <the user's words for this run, or "from the brief">
References: <name (this run / kept)>, … — or "none"
Grounded in: <design doc / system.json> · rubric
Starting now. Open: http://127.0.0.1:4477/ to watch.
```

Five lines. If something blocks the start (app not running, scope unclear), replace the last line with the one thing needed.

## 2. Findings summary — after Critique (Summary)

```
**Loupe · <mode> · <screens>** — <n> high · <n> medium · <n> low

Open: http://127.0.0.1:4477/  (live)
Report: <file link>

**Works**
- <one line>
- <one line, optional>

**Fix first**
<finding line>        ← all highs, then the most visible mediums; at most 8
…

**Too complex / dead**                        (optional — only if there are X or D findings)
<finding line>
…

**Off-system**                                (optional — only if there are S findings)
<n> values off your scales — worst: <value ×count> (<example>), …
Against <reference>: missing <borrow trait>, …

**Accessibility**                             (optional — only if a11y ran)
<n> contrast · <n> unnamed controls · <n> small targets · <n> focus issues — <one-line worst>
Checked by eye only: <what automation can't check>

**Screens**
<image path lines for the screens above>

Next: <the question(s) that follow, or "fixing the highs and mediums now" if autonomous>
```

The rest of the findings are in the report — say so on the `Fix first` line if more than 8.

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

**Checks** — typecheck <pass|fail> · tests <n passed|n failed> · build <pass|fail> · console <clean|n errors>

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

## Questions (Elicit)

Every question starts with where to look and names findings by id: *"In the Loupe tab (Settings › Safety): F1–F4 are spacing, F7 is a dead button. Which should I fix?"* Options name the ids they cover. Recommended option first, marked "(Recommended)".

## The worker's report (agent → main session)

The `loupe:worker` agent reports in the same vocabulary so the main session can paste, not rewrite:

```
run: <run id> · mode: <mode> · screens: <list>
counts: <n> high · <n> medium · <n> low
findings: <path to findings.json>   report: <path>   marked: <dir>
top:
  <finding line>
  …
needs decision:
  <finding line> — <recommendation>
cycles: <k>  (fix runs only)
  cycle <k>: found <…> · planned <…> · action <…>
checks: typecheck … · tests … · build … · console …
blocked: <anything it needed but couldn't do, or "none">
```
