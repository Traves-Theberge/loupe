---
name: stage-fix
description: Loupe stage 6 — Fix. Apply the approved findings and chosen direction to the code in the repo's own patterns, rebuild, re-capture and re-critique; stop as soon as a fresh capture shows no medium or high findings, loop again only while some remain (up to the cycle cap), with no new console errors or broken requests and the project's checks passing.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Fix

Contract: `<loupe-root>/docs/pipeline.md` §6. Inputs: `findings.json` (status `approved`), `decisions.json` (direction), `conventions.json`, `scope.md` (how to reach each screen), the profile's `build`, `verify`, `cycles`, `safety.protectedPaths`. `cdp` = `node "<loupe-root>/scripts/cdp.mjs"` · `health` = `node "<loupe-root>/scripts/health.mjs"`.

**Start.** Set `run.json` → `stage: "fix"`, this step `running`. Unless you are the worker, show the progress line each cycle (`Loupe · 6/7 Fix — cycle 1`).

**Fix mode** (one named defect, no Critique): first reproduce it on the Review screenshot, then write it to `findings.json` as `F1`, `approved`, with its rubric id, axis, selector and component — then the loop below.

**User marks and verdicts.** At the start of every cycle re-read `<run>/feedback.json` (`node "<loupe-root>/scripts/feedback.mjs" read <run>`): new verdicts change what's approved; new marks become approved findings (`source: "user"`, as in Elicit); any new general `note` steers the cycle. After incorporating new feedback, run `node "<loupe-root>/scripts/feedback.mjs" ack <run>` so the gallery / Antigravity side pane shows it was received. Findings from the user's marks are fixed like any other and reported by their mark id too ("U1 → F12 fixed").

## Loop — at least `cycles.min` (default 1), at most `cycles.max` (default 5)

One clean cycle is enough: stop as soon as a fresh capture shows no medium or high finding; loop again only while some remain, up to the max.

1. **Plan** — load `loupe:craft-build` and `loupe:craft-simplicity` (they bind what you add). Reproduce each finding, find its cause, and pick the layer to fix it in; no `accept` yet (the user's own marks)? Write it now. For a chosen direction or a new section, load `loupe:craft-redesign` too. Order approved findings by severity and by file. One change in a shared component beats the same patch in five places. Use the project's tokens and primitives.
2. **Copy the house pattern** — `node "<loupe-root>/scripts/patterns.mjs" examples "<what you're building>" .` and `node "<loupe-root>/scripts/patterns.mjs" history "<what you're building>" . --json <run>/precedent-fix.json`; open the top current matches and at least one earlier implementation, then reuse their components, imports, naming, export style and comment voice (`conventions.json`). A second way of doing something the repo already does once is a regression (S6). The finding's `component.file` is usually where the fix belongs.
3. **Apply** — load the craft skill for what you're changing (`loupe:craft-typography`, `-layout`, `-colour`, `-accessibility`, `-components`, `-responsive`, `-forms`, `-motion`, `-content`, `-navigation`, `-data`). Before changing an interactive component, read its entry in `<run>/standards.json` (or `components standards <kind>`), its ARIA Authoring Practices pattern, the project library's page, and the current plus historical repo precedent. For an A-finding also open the axe rule page (`docs/references.md`). When no authoritative answer is present, use `loupe:research` to find an official primary source and record what it established. Keep behaviour, props and data flow unless the finding is about behaviour. A D8 fix that needs the server or a protected path: mark `wontfix` with the reason and recommend it.
4. **Reload** — hot reload, or the profile's `build` then `cdp reload` and `cdp wait "document.readyState==='complete'"`.
5. **Check** — for each touched screen, in its state: `cdp shot <run>/shots/<screen-id>-c<N>-<width>.png <W>x<H>` at both widths and every size in the finding's `viewport` and `alsoAt` (add `--scroll top|bottom|<px>|<sel>` for the position where the finding was, if it was in a scroll capture); `health <run>/health-<screen-id>-c<N>.json --reload --seconds 6` for a screen reached by navigation, or `health <run>/health-<screen-id>-c<N>.json --seconds 6 --click "text=<label>"` (repeatable) for one reached by a click (no new failures, no new console errors); for any change to a component, `components sweep <run> <screen-id>` again and read both sheets: every state still designed, on the phone too; `node "<loupe-root>/scripts/tells.mjs" --viewport <WxH>` shows nothing the first capture didn't have; for an I25 or T9 finding, `node "<loupe-root>/scripts/stress.mjs" <run> <screen-id>` again. For a change to a shared component or pattern, look at one sibling screen that uses it as well (I22). Read each shot and re-critique: does each finding's `accept` hold — checked, not assumed — did anything regress, is there anything new at medium or high (add it as `open`)?
6. **Decide** — medium or high left, or new, and under the max: next cycle. Otherwise stop.

Mark findings `fixed` only once their `accept` holds and they are seen fixed on a screenshot (or a clean health file for D8), never on the edit alone; `wontfix` with the reason in `fix`. Re-run `node "<loupe-root>/scripts/validate.mjs" <run>/findings.json`. Append the cycle to `<run>/changes.json` (`files[{ path, why, findings }]`, `cycles[{ n, fixed, new }]`) and update this step's note (`cycle 2 of 5`).

## Finish

1. Run the profile's `verify` commands (typecheck, tests, build); record them in `changes.json` → `checks` with `console` and `health`. A red check is reported red — never "done" with one.
2. `node "<loupe-root>/scripts/report.mjs" <run>/findings.json` to rebuild the report with before → after.
3. Show the after-fix summary (`summary-format.md` §3) — unless you are the worker, which reports instead.
4. Set this step `done` (note: `fixed 6 of 7, 2 cycles`). Then Handoff when files changed or a finding is `needsDecision`; otherwise set `handoff` `skipped`.
5. `node "<loupe-root>/scripts/clean.mjs" .loupe --keep-gallery` — closes the browsers Loupe launched and prunes old runs while the gallery stays up.

Never commit, push, deploy or restart unless the user and profile allow it; never edit `protectedPaths`.
