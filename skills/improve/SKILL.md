---
name: improve
user-invocable: false
disable-slash-command: true
description: Improve the Loupe plugin itself, recursively and measurably — benchmark it, find the weakest area (missed defect types, false positives, format slips, slow or costly steps, tool gaps), change the skill, rubric, tool or prompt responsible, re-benchmark, and keep the change only if the score improves with no regression. Use when working on Loupe and asked to make it better, optimise it, or fix what the benchmark shows. Triggers — "improve Loupe", "make Loupe better at accessibility", "fix what the bench shows".
argument-hint: "[focus — e.g. recall on accessibility, fewer false positives, cost] [--rounds 3]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Loupe improving Loupe. Work in the plugin's own repository (`<loupe-root>`), on a branch, one hypothesis at a time.

## The loop (default 3 rounds)

1. **Baseline.** Run `loupe:bench` (tools always; agent level on the fixtures that matter for the focus — confirm the cost once). Save the scorecard as the baseline.
2. **Diagnose.** From the scorecard and the run folders (`<temp>/loupe-bench/<stamp>/<fixture>/`, or the `--out` you gave), find the single biggest, most fixable weakness. Read the evidence before guessing:
   - *Missed defects* — did the tool not detect it (fix `scripts/`), did the critique not look for it (sharpen `docs/rubric.md` or the stage skill), or did it find it but cite the wrong axis (clarify the rubric)?
   - *Unmatched / false positives* — taste presented as defects, findings against the clean page: tighten the rubric's thresholds or the critique's "cite the yardstick" rule.
   - *Repeats* — one cause reported as several findings: sharpen *The challenge pass* in `docs/expert.md`.
   - *Severity wobble* — the same defect rated differently between runs: sharpen the three questions in `docs/expert.md`, not the rubric's column.
   - *Fixes that add clutter* — `tells` finds more after Fix than before: tighten `loupe:craft-simplicity` or `loupe:craft-build`.
   - *Format slips* — missing fields, wrong id shape: make `docs/summary-format.md` and the critique schema stricter or add validation.
   - *Cost and time* — too many screenshots read, repeated captures, redundant steps: cut work in the stage skills (crop with `--clip`, reuse captures, batch commands).
   - *Tool friction* — the run used long `eval` snippets or many Grep calls for something a tool should do: add or extend a helper command and teach the skill to use it.
3. **Change one thing.** The smallest edit that addresses that weakness. Never weaken a safety rule, never special-case a fixture (no fixture names, selectors or answers in skills or tools — that's overfitting), never edit the answer keys to raise a score.
4. **Re-benchmark** the same level and fixtures.
5. **Keep or revert.** Keep only if the target metric improved and nothing else regressed beyond noise (±3 points on agent metrics; tools must stay at 100%). Otherwise revert and note why.
6. **Log** every round in `bench/IMPROVEMENTS.md`: date, weakness, hypothesis, change (files), before → after, kept or reverted.

## Also

- When the benchmark is too easy (perfect scores) or misses a class of real-world problem the user reported, **add a fixture** with planted defects and an answer key — a new page, synthetic, with `truth.json` and `toolChecks`. A harder benchmark is an improvement too.
- Finish with a summary: rounds, what was kept, the scorecard before → after, and the branch to review. Don't merge, push or bump the version without the user.
