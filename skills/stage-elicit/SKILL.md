---
name: stage-elicit
description: Loupe stage 5 — Elicit. Get the user's direction before changing their UI — which findings to fix, which design direction to take, which trade-offs they accept — with questions tied to the numbered marks in the gallery. Records the answers in findings.json and decisions.json so they steer Fix and future runs.
user-invocable: false
---

# Elicit

Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` §5. Inputs: `findings.json`, the gallery open on the marked images, `run.json` → `mode`.

**Start.** Set `run.json` → `stage: "elicit"`, this step `running`. Show the progress line (`Loupe · 5/7 Elicit — your call on 10 findings`). In autonomous runs set this step `skipped` (note: `autonomous`), approve every high and medium, and go to Fix.

**Read the user's own feedback first.** If `<run>/feedback.json` exists (the gallery saves it when the user draws marks or presses *approve* / *deny* on findings), apply it before asking anything — contract §User feedback and §5: verdicts become `approved` / `declined`; each mark U<n> becomes a finding with `source: "user"` and `userMark`, already `approved` (`keep` marks become standing rules instead). Never re-ask what the user answered there, and say so in one line: *"Using your 2 marks and 3 verdicts from the gallery."* If the user mentions they marked things up, re-read the file.

The user decides; you make deciding easy. Ask few, sharp questions, each standing on its own (the user may only see the question dialog).

**Tell them they can answer in the gallery too** — once per session, as the stage's tip: *Tip: you can draw on any screenshot in the gallery and approve or deny findings there — Loupe reads it.*

**They must see what they're deciding on.** The gallery is open (Summary §3). Start each question with where to look: *"In the Loupe tab (Settings › Safety), F1–F4 are spacing…"*. For direction choices, save each variant's screenshot in the run folder first so it shows in the gallery, and name it in the option.

## What to ask

1. **What to fix** — group findings into 2–4 themes ("Spacing & alignment: F1, F4, F7", "Broken underneath: F2"), multi-select, recommended default first (all highs and mediums). Name the screen and the ids in each option.
2. **Judgement calls** — removing a feature, changing a documented convention, a safety trade-off, anything `needsDecision`. One question each: the current behaviour, your recommendation first and why, the alternative.
3. **Directions** (redesign) — 2–3 genuinely different directions, each one sentence on what changes and what it optimises, anchored in references where possible. A quick throwaway variant (CSS applied with `cdp eval`, captured, reverted) helps.
4. **Standing preferences** — if an answer is a rule ("never red for off"), offer to remember it.

AskUserQuestion when available (max 4 questions, 2–4 options, recommended first, marked "(Recommended)"); otherwise a short numbered list. Phrase as `summary-format.md` → *Questions*.

## Record

- `findings.json` — each finding the user answered: `approved` or `declined`. Re-run `node "${CLAUDE_PLUGIN_ROOT}/scripts/validate.mjs" <run>/findings.json`.
- `<run>/decisions.json` — `{ "approved": [ids], "declined": [ids], "direction": { "id", "summary" } | null, "answers": [{ "question", "answer" }] }`, answers verbatim.
- `.loupe/decisions.json` — append `{ "rule", "why", "date" }` for each rule the user wants kept.

## Done

Set this step `done` (note: `6 approved · 2 declined`). Hand the approved findings and the direction to Fix. If the user declined everything, set `fix` and `handoff` `skipped` and end with the report path.
