---
name: stage-elicit
description: Loupe stage 5 — Elicit. Get the user's direction before changing their UI — which findings to fix, which design direction to take, which trade-offs they accept — with questions tied to the numbered marks in the gallery. Records the answers in findings.json and decisions.json so they steer Fix and future runs.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Elicit

Contract: `<loupe-root>/docs/pipeline.md` §5. Inputs: `findings.json`, the gallery open on the marked images, `run.json` → `mode`.

**Start.** Set `run.json` → `stage: "elicit"`, this step `running`. Show the progress line (`Loupe · 5/7 Elicit — your call on 10 findings`).

**Read the user's own feedback first — always, autonomous or not.** Check `<run>/feedback.json` (or run `node "<loupe-root>/scripts/feedback.mjs" read <run>`). The gallery / Antigravity sidecar saves it whenever the user draws marks, presses *Approve* / *Deny*, adds a general note, or clicks **Send feedback to Loupe** — contract §User feedback and §5:

- each verdict sets its finding `approved` (approve) or `declined` (deny); the note goes to `decisions.json` → `answers` as `{ "question": "<F-id> (gallery)", "answer": "<approve|deny>: <note>" }`;
- each mark U<n> of kind `issue` or `idea` becomes a new finding: next free `F` id, `source: "user"`, `userMark: "U<n>"`, `title` = the note, `screen` / `viewport` from the mark, `shot` = the mark's `image`, `axis` and `evidence.rubric` chosen from the note and the marked area (`intent` / `I1` when unclear), `severity` `medium` (issue) or `low` (idea), `fix` = what the note asks for, `status: "approved"`;
- each `keep` mark becomes a standing rule in `.loupe/decisions.json` ("don't change <area>: <note>") instead of a finding;
- any top-level `note` is recorded in `decisions.json` → `answers` as `{ "question": "general (gallery)", "answer": "<note>" }` and steers Fix.

After recording the gallery feedback, run `node "<loupe-root>/scripts/feedback.mjs" ack <run>` so the gallery / Antigravity side pane immediately shows **"applied by Loupe"**.

Never re-ask what the user answered there, and say so in one line: *"Using your 2 marks and 3 verdicts from the gallery."* If the user mentions they marked things up, re-read the file.

**Waiting on interactive sidecar / gallery feedback (Antigravity & Claude Code):** When the gallery or Antigravity `[Loupe](sidecar://loupe/gallery/)` side pane is open and the user hasn't answered yet, you can either ask in chat (below) OR—especially in Antigravity and Orca—start `node "<loupe-root>/scripts/feedback.mjs" wait <run>` in the background so that the moment the user annotates, approves/denies, and clicks **Send feedback to Loupe** in the pane, you wake up automatically with their full feedback.

**Autonomous runs** (`run.json` → `autonomous`, or the user said so now): after the feedback, approve every high and medium that is still `open` — never one the user denied — write `decisions.json` — but add nothing to `.loupe/decisions.json` beyond `keep` marks: a deny is a verdict on this finding, not a standing rule, until the user says to remember it — set this step `skipped` (note: `autonomous` — or `autonomous, gallery feedback applied` when there was some), and go to Fix (or end, when the mode's steps stop here). Ask nothing.

The user decides; you make deciding easy. Ask few, sharp questions, each standing on its own (the user may only see the question dialog).

**Tell them they can answer in the gallery too** — once per session, as the stage's tip: *Tip: you can draw on any screenshot in the gallery and approve or deny findings there — Loupe reads it.*

**They must see what they're deciding on.** The gallery is open (Summary §3). Start each question with where to look: *"In the Loupe tab (Settings › Safety), F1–F4 are spacing…"*. For direction choices, save each variant's screenshot in the run folder first so it shows in the gallery, and name it in the option.

## What to ask

1. **What to fix** — group findings into 2–4 themes ("Spacing & alignment: F1, F4, F7", "Broken underneath: F2"), multi-select, recommended default first (all highs and mediums). Name the screen and the ids in each option.
2. **Judgement calls** — removing a feature, changing a documented convention, a safety trade-off, anything `needsDecision`. One question each: the current behaviour, your recommendation first and why, the alternative.
3. **Directions** (redesign) — load `loupe:craft-redesign`, work through its steps, then offer 2–3 directions that differ in structure: for each, its anchor, what it removes, which task gets shorter, and what it costs, with a reference where one fits. A quick throwaway variant (CSS applied with `cdp eval`, captured, reverted) helps.
4. **Standing preferences** — if an answer is a rule ("never red for off"), offer to remember it.

AskUserQuestion (Claude Code) or `ask_question` (Antigravity) when available (max 4 questions, 2–4 options, recommended first, marked "(Recommended)"); otherwise a short numbered list. Phrase as `summary-format.md` → *Questions*.

## Record

- `findings.json` — each finding the user answered: `approved` or `declined`. Re-run `node "<loupe-root>/scripts/validate.mjs" <run>/findings.json`.
- `<run>/decisions.json` — `{ "approved": [ids], "declined": [ids], "direction": { "id", "summary" } | null, "answers": [{ "question", "answer" }] }`, answers verbatim.
- `.loupe/decisions.json` — append `{ "rule", "why", "date" }` for each rule the user wants kept.

## Done

Set this step `done` (note: `6 approved, 2 declined`). Hand the approved findings and the direction to Fix. If the user declined everything, set `fix` and `handoff` `skipped` and end with the report path.
