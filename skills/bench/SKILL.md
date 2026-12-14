---
name: bench
description: Benchmark the Loupe plugin itself — run its tool tests against planted-defect fixture pages, optionally run real audits of those pages and score them (recall, precision, severity, citations, format, false positives on a clean page), and show the scorecard with the trend. Use when working on Loupe, before and after changing a skill, tool or rubric, or when asked how well Loupe performs. Triggers — "benchmark Loupe", "run the Loupe bench", "how well does Loupe score".
argument-hint: "[tools | agent | all] [--fixtures settings,dashboard,clean-form]"
---

Benchmark Loupe from its own folder (`${CLAUDE_PLUGIN_ROOT}`). Synthetic fixtures only — never a user's app.

1. **Tools** (always; free, deterministic): `node "${CLAUDE_PLUGIN_ROOT}/bench/tools.mjs"`. Every planted defect a helper command must catch (contrast, names, targets, focus, structure, off-scale spacing, overflow, alt) and the clean page reporting nothing.
2. **Agent** (when asked, or `all`; costs model tokens — say roughly how much first and confirm unless the user already accepted it): `node "${CLAUDE_PLUGIN_ROOT}/bench/run.mjs" [--fixtures …]`. Real `claude -p` sessions audit each fixture with this plugin loaded; `score.mjs` compares the findings with the answer keys, and `adherence.mjs` checks each run followed its instructions, the pipeline's steps and its sources.
3. **Show** the scorecard in Loupe's standard voice:

```
**Loupe bench** — tools <p>/<n> · recall <r>% · precision <p>% · F1 <f> · severity <s>% · cited <c>% · format <m>% · control noise <k>
Adherence — <p>/<n> · instructions <a/b> · process <a/b> · grounding <a/b>  (agent runs only, from bench/adherence.mjs)
vs last run: <+/- per metric from bench/history.jsonl>

**Missed** — <fixture>: <defect id (rubric)>, …
**Unmatched findings** — <fixture>: <finding line>, …
**Cost** — <sessions> sessions · <seconds>s · $<cost>
Next: <the weakest area, and "run /loupe:improve to work on it">
```

Results land in `bench/results/<stamp>/`; the trend in `bench/history.jsonl`.
