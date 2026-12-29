---
name: bench
user-invocable: false
disable-slash-command: true
description: Benchmark the Loupe plugin itself — run its tool tests against planted-defect fixture pages, optionally run real audits of those pages and score them (recall, precision, severity, citations, format, false positives on a clean page), and show the scorecard with the trend. Use when working on Loupe, before and after changing a skill, tool or rubric, or when asked how well Loupe performs. Triggers — "benchmark Loupe", "run the Loupe bench", "how well does Loupe score".
argument-hint: "[tools | agent | all] [--fixtures invite,orders,launchpad,clean-list,…]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Benchmark Loupe from its own folder (`<loupe-root>`). Synthetic fixtures only — never a user's app.

1. **Tools** (always; free, deterministic): `node "<loupe-root>/bench/tools.mjs"` and `node "<loupe-root>/bench/coverage.mjs"` (does the gate notice what a run skipped). Every planted defect a helper command must catch (contrast, names, targets, focus, structure, off-scale spacing, overflow, alt) and the clean page reporting nothing.
2. **Agent** (when asked, or `all`; costs model tokens — say roughly how much first and confirm unless the user already accepted it): `node "<loupe-root>/bench/run.mjs" [--fixtures …] [--out <dir outside the plugin>]`. Fixtures (default: all; `--fixtures` takes a comma list): `invite` (a task to walk), `orders` (three screens that disagree), `launchpad` (clutter), `clean-form` and `clean-list` (controls: nothing to find) tell versions apart best; `settings`, `dashboard`, `scroll-panel`, `states`, `sizes`, `broken-fetch` are single screens that a good review finds in full. To compare versions: `--plugin <other copy>`, with its own `--port`, `--serve` and `--out`. Reviews are blind: comments are stripped and answer keys are out of reach. Real `claude -p` sessions audit each fixture with this plugin loaded and write to `<temp>/loupe-bench/<stamp>/` unless `--out` says otherwise — never inside the plugin folder, where Claude Code refuses the writes. `run.mjs` scores the run when it ends; to re-score a results folder: `node "<loupe-root>/bench/score.mjs" <that dir> --no-history` (compares the findings with the answer keys; `--no-history` keeps a re-score out of the trend) and `node "<loupe-root>/bench/adherence.mjs" <that dir>` (checks each run followed its instructions, the pipeline's steps and its sources).
3. **Show** the scorecard in Loupe's standard voice:

```
**Loupe bench** — tools <p>/<n> · recall <r>% · precision <p>% (<k> known faults, <u> unexplained) · F1 <f> · severity <s>% · cited <c>% · format <m>% · control noise <k>
Adherence — <p>/<n> · instructions <a/b> · process <a/b> · grounding <a/b>  (agent runs only, from bench/adherence.mjs)
vs last run: <+/- per metric from bench/history.jsonl>

**Missed** — <fixture>: <defect id (rubric)>, …
**Unmatched findings** — <fixture>: <finding line>, …
**Cost** — <sessions> sessions · <seconds>s · $<cost>
Next: <the weakest area, and tell the user to load the `improve` skill to work on it>
```

Results land in `<temp>/loupe-bench/<stamp>/` (or `--out`); the trend in `<loupe-root>/bench/history.jsonl`. `clean.mjs` prunes old bench results beyond `--keep`.
