---
name: clean
user-invocable: false
disable-slash-command: true
description: >-
  Clean up after Loupe — close the browsers it launched and delete their temporary profiles,
  stop the gallery, remove stray temp folders, and prune old runs (keeping the newest few,
  with their marked screenshots and reports). Never touches the brief, design-system model,
  references or decisions. Use when the user asks to tidy up Loupe's files or processes, at
  the end of a session, or when a project is finished: then it folds every review into one
  small one with all a later change needs, and removes the rest. Triggers include "I'm done
  with this project", "finish the project", "archive the reviews", "clean up Loupe", "close
  Loupe's browsers", "stop the gallery", and "prune old runs".
argument-hint: "[finish] [--keep 5] [--all] [--keep-gallery] [--slim] [--dry-run]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Contract: `<loupe-root>/docs/pipeline.md` → *Clean*. Show `Loupe · Clean — tidying up` (`docs/summary-format.md` §0).

Is the **project** done, or is this only tidying? Done → *Finishing* below.

## Tidying

Run `node "<loupe-root>/scripts/clean.mjs" .loupe $ARGUMENTS` from the project root. If the user gave no flags, do a `--dry-run` first, show what would go, and run it for real once they agree. Report what was removed in one short list. This call stops the gallery too; the end of a pipeline flow uses `--keep-gallery` instead, so the user can keep looking. Kept runs keep all their files — `findings.json` and the report point at `shots/`; `--slim` (only when the user asks to save space) removes, from kept runs other than the newest, the raw shots no finding refers to.

It closes only this project's browsers and gallery, and names the others it left open. Close those (`--everything`) only when the user says so.

## Finishing

`finish` = `node "<loupe-root>/scripts/finish.mjs"`. From the project root:

1. `finish .loupe` changes nothing. It prints what it would `keep`, `remove` and `drop`, and why it would `stop`.
2. **`stop`** → deal with it first: apply the user's answers (`loupe:stage-fix`) and `feedback.mjs ack <run>`, or let the run end. `--anyway` only when the user says to leave it.
3. **Pictures from before the last change** → these are what later work is compared with. When the app runs, take them again with `cdp shot --viewport <WxH>` into the newest run, as `shots/<screen-id>-c<next cycle>-<width>.png`; how to reach each screen is in `scope.md`. When it doesn't, say which pictures are old.
4. Tell the user in a few lines what stays, what goes (runs, size) and what is still open. Ask once. Deleting reviews can't be undone.
5. `finish .loupe --yes`. Then give the path of `finished.md` and the report, and offer the `git add` line it prints. Say first that the pictures may show private data: they decide whether it is committed.

Afterwards nothing special is needed: a new request starts from the brief, system and decisions, and `loupe:verify` compares with the kept pictures.
