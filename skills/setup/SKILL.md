---
name: setup
description: Set Loupe up for this project — a short guided brief (task, screens, the feel you want, design references to learn from, constraints), the design-system model and the project profile. Use on first use of Loupe in a project, or to update the brief. Triggers — "set up Loupe", "start over with Loupe", "update the brief".
---

Use the `loupe:stage-onboard` skill to set Loupe up here, even if a brief already exists (then show the current brief and offer to update it rather than starting over).

It looks at the project first, then asks one short round of questions — what the user wants from Loupe, which screens matter, the feel they're after, and which references to learn from (suggesting exemplars that fit those screens) — captures the chosen references, builds `.loupe/system.json`, and writes `.loupe/brief.json` and `.claude/loupe.json`. Add `.loupe/runs/` to `.gitignore`. Finish with the onboarding recap (`docs/summary-format.md` §5) and offer to start the run they asked for. There is no run folder here, so progress lines carry no `n/m` (`Loupe · Onboard — learning the project`).
