---
name: handoff
user-invocable: false
disable-slash-command: true
description: Write a handoff note from the last Loupe run to the prime developers of the code it touched — found through CODEOWNERS and git history — with what changed, where to see it, and pointed questions about the decisions only they can make. Use when the user wants to tell the code owners, prepare a PR description, or ask the team about Loupe's findings. Triggers — "tell the team", "write it up for the owners", "draft a PR description from the run".
argument-hint: "[run id — blank for the newest] [anything to add or ask]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:stage-handoff` skill on the newest run in `.loupe/runs/` (or the one named) — append a `handoff` step to its `run.json` → `steps` and find the prime developers for the files it touched or reviewed, write `handoff.md` with pointed questions, show it, and ask how the user wants it delivered. Extra instructions from the user:

$ARGUMENTS
