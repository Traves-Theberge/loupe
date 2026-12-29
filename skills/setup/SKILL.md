---
name: setup
user-invocable: false
disable-slash-command: true
description: Set up Loupe for this project — guided brief, target screens, design references, and design-system model.
argument-hint: "[optional — update brief or start fresh]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:stage-onboard` skill to set Loupe up here, once per project. A brief that exists stays: change only what the request names, or start over when it says so, and ask nothing else.

It looks at the project first, then asks one short round of questions — what the user wants from Loupe, which screens matter, the feel they're after, and, only for a redesign or a new app, which references to learn from — captures those, builds `.loupe/system.json`, and writes `.loupe/brief.json` and `.loupe/profile.json`. Add `.loupe/runs/` to `.gitignore`. Finish with the onboarding recap (`docs/summary-format.md` §5) and offer to start the run they asked for. There is no run folder here, so progress lines carry no `n/m` (`Loupe · Onboard — learning the project`).
