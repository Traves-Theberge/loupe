---
name: stage-fix
description: Loupe stage 6. Apply the approved findings and chosen direction to the code, rebuild, re-capture and re-critique, looping until the screens are clean or the cycle cap is reached, with no new console errors and the project's checks passing.
user-invocable: false
---

# Fix

## Loop (profile `cycles`, default 3–5)

1. **Plan** — order approved findings by severity and by file. Prefer one change in a shared component over the same patch in five places. Use the project's tokens and primitives; extend the kit when a pattern repeats.
2. **Copy the house pattern** — before writing anything, `node "${CLAUDE_PLUGIN_ROOT}/scripts/patterns.mjs" examples "<what you're building>" .` and open the top matches: reuse the shared component they use, their imports, naming, export style and comment voice (`conventions.json`). A fix that introduces a second way of doing something the repo already does once is a regression, even if it looks right.
3. **Apply** — before changing an interactive component, read its pattern in the ARIA Authoring Practices and, for an A-finding, the axe rule page and the framework's accessibility guide (`docs/references.md`). Edit cleanly; keep behaviour, props and data flow unchanged unless the finding is about behaviour. Don't touch the profile's `protectedPaths`; if a fix needs the server or a protected file, mark the finding `wontfix` with the reason and recommend it in the Summary.
4. **Reload** — hot reload, or the profile's `build` then `cdp reload` / `cdp wait "document.readyState==='complete'"`.
5. **Check** — `cdp errors 3`: no new console errors. Re-capture the touched screens as `<run>/shots/<screen-id>-c<N>-<width>.png` (N = this cycle; the report shows the newest beside the original under *Before → after*), read them, and re-critique: did each finding go away, did anything regress, is there anything new at medium or high?
6. **Decide** — medium/high left or new: next cycle. Clean: stop.

Mark findings `fixed` as you confirm them on a screenshot (not when you've merely edited the code), then re-run `node "${CLAUDE_PLUGIN_ROOT}/scripts/validate.mjs" <run>/findings.json`.

## Finish

Run the profile's `verify` commands (typecheck, tests, build). Report failures honestly; don't claim done with a red check. Then clean up — `node "${CLAUDE_PLUGIN_ROOT}/scripts/clean.mjs" .loupe` closes the browsers Loupe launched, removes their temporary profiles, prunes old runs (keeps the newest 5; raw shots dropped where marked copies exist) — and Summary again with before → after marked images, and **Handoff** (`loupe:stage-handoff`) when code was changed or decisions were left for the owners. Never commit, push, deploy or restart unless the user and profile allow it.
