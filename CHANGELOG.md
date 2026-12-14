# Changelog

From `git log --oneline`, newest first.

## 0.11.0 — 2026-12-14

- The stage contract (`docs/pipeline.md`): each stage's outputs are exactly the next stage's inputs.
- A quiet guided experience: one progress line per stage, `run.json` → `stage` and `steps` for the gallery's stepper, at most one tip per stage.
- Component awareness: Review maps components and captures every state; findings carry `component`; new `/loupe:explain`.
- Broken underneath: rubric D8 from `health.mjs`, and its own section in the summary.
- Full scroll coverage: Review captures every scroll position of the page and its panels.
- Fix runs at least one cycle (was three) and stops as soon as a capture is clean.
- `bench/feedback.mjs`: the gallery's feedback loop end to end with real DevTools input (mark, note, approve / deny / bulk, contract, reload, 403 / 404 / 413); `--agent` proves a real session acts on it.
- Elicit applies `feedback.json` before the autonomous rule, so a user's deny is never overridden; a deny is not turned into a standing rule. `look` can continue an existing run.
- `cdp a11y` measures everything rendered, not only what is in the viewport (text below the fold or in a scrolled panel was skipped), and always removes its hide-text style, even when a capture fails.
- Screenshots fail in seconds with the reason when the app's window is hidden or minimised (was a 60 s hang per call); frame waits no longer hang in hidden windows.
- `cdp click "text=…"` finds a control whose label is split across children, as `measure` and `mark` do.
- Critique: `evidence.source` is a references.md URL (validate warns otherwise); a failure the UI never reports is its own I5 finding beside the D8; the rubric no longer books mobile sideways scroll under both L4 and R1.
- Bench: adherence finds shots and marked images on Windows paths; the scorer matches exact rubric ids before same-axis ones; the clean-form control now has hover / active states (it broke the rubric's own C7).

## 0.10.0

- `cffd2a8` docs: real Loupe output in the README — review and marked screenshots from the synthetic fixture
- `e0f1e30` Loupe 0.10.0 — polish pass; components, scroll and health tools; close only what Loupe launched
- `fa09440` fix: proof-run repairs — writes allowed in bench, harmless clicks allowed, viewport-true overflow, no leaked browsers; /loupe:clean

## 0.9.0

- `c73fcb5` Loupe 0.9.0 — keeps the repo's patterns; finds prime developers; writes the handoff

## 0.8.0

- `1fb839f` Loupe 0.8.0 — benchmark and self-improvement; purpose-built tools; reference docs

## 0.7.0

- `d5240cf` Loupe 0.7.0 — clear calls for people and agents

## 0.6.0

- `12ca97c` Loupe 0.6.0 — one reporting format; Discovery stages each run; README rewritten

## 0.5.0

- `d690b9e` Loupe 0.5.0 — measured accessibility checks and a numbered critique rubric

## 0.4.0

- `5391cc0` Loupe 0.4.0 — the user sees what Loupe sees; any framework

## 0.3.0

- `57eb0e3` Loupe 0.3.0 — grounded in your design system and references; a first-run brief

## 0.2.0

- `6be0c00` Loupe 0.2.0 — an intent-routed pipeline with marked screenshots

## 0.1.0

- `90cf959` Loupe 0.1.0 — screenshot → critique → fix loop for web UIs
