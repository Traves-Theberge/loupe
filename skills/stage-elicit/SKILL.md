---
name: stage-elicit
description: Loupe stage 5. Get the user's direction before changing their UI — which findings to fix, which design direction to take, which trade-offs they accept — with questions tied to the numbered marks on the screenshots. Records the answers so they steer the fix and future runs.
user-invocable: false
---

# Elicit

The user decides; you make deciding easy. Ask few, sharp questions, each standing on its own (the user may only see the question dialog).

**Make sure they can see what they're deciding on.** Before asking, the gallery must be open (Summary §3) — a question about "F3" is meaningless if the marked screenshot isn't in front of them. Start each question with where to look: *"In the Loupe tab (Settings · Safety), F1–F4 are spacing…"*. For direction choices, put each variant's screenshot in the run folder first so it shows in the gallery, and name it in the option.

## What to ask

1. **What to fix** — group findings into 2–4 themes ("Spacing & alignment: F1, F4, F7", "Dead buttons: F2, F9"), multi-select, with a recommended default (all highs and mediums). Name the screen and the mark numbers in each option so the user can match them to the marked images.
2. **Judgement calls** — anything where taste or product intent decides: removing a feature, changing a documented convention, a safety trade-off. One question each; state the current behaviour, your recommendation first and why, and the alternative.
3. **Directions** (redesign mode) — 2–3 genuinely different directions for the screen, each in a sentence of what changes and what it optimises ("Writing-first: editor fills the panel, metadata in a side column — fastest to author"). Where it helps, sketch each as a quick throwaway variant (a branch of CSS applied with `cdp eval`, captured, then reverted) and reference the screenshot in the option.
4. **Standing preferences** — if the user's answer is a rule ("never red for off"), offer to remember it.

Phrase questions as `docs/summary-format.md` → *Questions* describes: where to look first, findings by id, recommended option first.

Use the AskUserQuestion tool when available (max 4 questions, 2–4 options each, recommended option first). Otherwise ask in a short numbered list.

## Record

- Update each finding's `status` in `findings.json` (`approved` / `declined`) and write `<run>/decisions.json` with the answers verbatim.
- Append rules the user wants kept to `.loupe/decisions.json` (`{ "rule": "...", "why": "...", "date": "..." }`).

Then hand the approved findings and chosen direction to Fix. If the user declines everything, end with the report path.
