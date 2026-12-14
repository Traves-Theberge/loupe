---
name: stage-summary
description: Loupe stage 4. Turn findings into something the user can see — the marked screenshots (drawn by whoever ran the critique, usually the loupe:worker), an HTML report with every screen and finding, the live gallery, and a short chat summary that leads with the most important problems and shows the marked images.
user-invocable: false
---

# Summary

`cdp` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs"`.

## 1. Mark the screenshots

**Who marks:** whoever ran Review and Critique, while the page is still in each state — normally the `loupe:worker` agent, which loads this section for the command. Its `marked:` line says where the images are; Summary in the main conversation then only shows and reports (§2–4). Mark here yourself only when Review and Critique ran in this conversation, or a marked image is missing.

First `node "${CLAUDE_PLUGIN_ROOT}/scripts/validate.mjs" <run>/findings.json` — don't mark or report an invalid file. Then, for each screen with findings, put the screen back in the same state (Review's steps) and run:

```
cdp mark <run>/findings.json <screen-id> <run>/marked/<screen-id>-1440.png 1440x900
```

It outlines each finding's element with a numbered badge (colour by severity: high red, medium amber, low blue) and captures. Findings without a selector are listed in a corner legend. Repeat at 390 for mobile findings. Read each marked PNG to check the marks landed on the right elements; fix any selector that missed and re-mark.

## 2. Build the report

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/report.mjs" <run>/findings.json
```

writes `<run>/report.html`: a summary table of every finding, then per screen the marked image beside its numbered findings (axis, severity, rubric id, detail, measurement, source, fix, status, *needs decision*), **Before → after** where Fix left `shots/<screen-id>-c<N>-<width>.png` re-captures, and a **Reference** panel (image, borrow, avoid) for each `run.json` reference with an image for that screen. Give the user the path (it opens in any browser).

## 3. Show it — where images actually render

The user **cannot see images in a terminal**: Claude Code shows text, and the screenshots you Read are visible to you, not to them. Never write "see the screenshot above" or rely on an image appearing in chat. Put the images where they render:

1. **The live gallery** — start it once per session, in the background, and leave it running:
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/gallery.mjs" .loupe` (Bash, run in background). It opens `http://127.0.0.1:4477/` in the user's browser and follows the run: new shots, marks and findings appear on their own. If it says "already running", it is — don't start another.
   In environments where the browser can't be opened (remote/SSH, CI, a cloud session), skip it and say so; use 2 and 3.
2. **The report file** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/report.mjs" <run>/findings.json` writes `report.html` and prints a `file://` link. Add `--open` when there is no gallery.
3. **Clickable paths** — in chat, give each marked image as an absolute path in backticks (`C:\…\marked\settings-1440.png`) so the user can open it from their terminal or editor.

If the client *does* render images inline (e.g. a desktop or IDE surface that displays Markdown images), you may also embed `![F3 · Settings](file:///…/marked/settings-1440.png)`, but always alongside the gallery and paths — never instead of them.

## 4. Tell the user, in chat — in the standard format

Use the templates in `${CLAUDE_PLUGIN_ROOT}/docs/summary-format.md` exactly: **§2 Findings summary** after a critique, **§3 After a fix cycle** after Fix, **§4 Verify result** in verify mode. Same headings, same order, the standard finding line (`F3 · high · D7 · Settings › Keys — …`), the "Open:" block first, absolute image paths last. Optional sections appear only when they have content. No preamble, no closing recap.

Then go to Elicit (unless the mode skips it).
