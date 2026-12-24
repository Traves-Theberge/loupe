---
name: clean
user-invocable: false
disable-slash-command: true
description: Clean up after Loupe — close the browsers it launched and delete their temporary profiles, stop the gallery, remove stray temp folders, and prune old runs (keeping the newest few, with their marked screenshots and reports). Never touches the brief, design-system model, references or decisions. Use when the user asks to tidy up Loupe's files or processes, or at the end of a session. Triggers — "clean up Loupe", "close Loupe's browsers", "stop the gallery", "prune old runs".
argument-hint: "[--keep 5] [--all] [--keep-gallery] [--slim] [--dry-run]"
---

Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` → *Clean*. Show `Loupe · Clean — tidying up` (`docs/summary-format.md` §0).

Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/clean.mjs" .loupe $ARGUMENTS` from the project root. If the user gave no flags, do a `--dry-run` first, show what would go, and run it for real once they agree. Report what was removed in one short list. This call stops the gallery too; the end of a pipeline flow uses `--keep-gallery` instead, so the user can keep looking. Kept runs keep all their files — `findings.json` and the report point at `shots/`; `--slim` (only when the user asks to save space) removes, from kept runs other than the newest, the raw shots no finding refers to.
