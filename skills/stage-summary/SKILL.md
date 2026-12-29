---
name: stage-summary
description: Loupe stage 4 — Summary. Put the result where the user can see it — the HTML report, the live gallery following the run, and a short chat summary in the standard format that leads with the most important problems, lists what is broken underneath, and gives the marked images as paths.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Summary

Contract: `<loupe-root>/docs/pipeline.md` §4. Inputs: `findings.json` (valid), `marked/`, `run.json`, `components.json`, `health-*.json`.

**Start.** Set `run.json` → `stage: "summary"`, this step `running`. Show the progress line (`summary-format.md` §0), with ` · next: …` when Elicit follows.

## 1. Check the inputs

`node "<loupe-root>/scripts/validate.mjs" <run>/findings.json` — never report an invalid file. Every screen-width with findings should have `marked/<screen-id>-<width>.png` (Critique marks them; see `loupe:stage-critique` → *Mark*). If one is missing and the page can still be put in that state, mark it now with the same command; otherwise say so in the summary.

## 2. Build the report

```
node "<loupe-root>/scripts/report.mjs" <run>/findings.json
```

writes `<run>/report.html`: every finding, the marked images, a *Fits* grid of screens by sizes from the fit sweep's files, *Before → after* where Fix left `shots/<screen-id>-c<N>-<width>.png`, and a *Reference* panel for each `run.json` reference. It prints a `file://` link.

## 3. Show it where images render

- **In Antigravity (rich chat + side pane):**
  1. Connect the sidecar: run `node "<loupe-root>/scripts/gallery.mjs" .loupe` and include the `[Loupe](sidecar://loupe/gallery/)` pill in your response for interactive Approve / Deny / Annotate controls.
  2. **Embed the marked screenshots directly in chat** (`![Screen (width)](file:///abs/path/to/marked/<screen>-<w>.png)`) wrapped inside a clean, structured per-screen report (severity table, findings with fixes, what works, and before → after images after Fix — see `rules/AGENTS.md` §5).
  3. Include a clickable link to `[report.html](file:///...)`.
- **In Claude Code (terminal):** The user cannot see images in a terminal; never write "see the screenshot above".
  1. **The live gallery** — once per session, in the background: `node "<loupe-root>/scripts/gallery.mjs" .loupe`. It opens `http://127.0.0.1:4477/` (the next free port when another project has it: give the user the address it prints) and follows the run. In Orca with the Loupe plugin it opens the panel in the right sidebar instead (it prints `Orca sidebar`): say "in the Loupe panel, right sidebar" and leave the URL out. Where no browser can open (remote, CI), skip it and say so.
  2. **The report file** — the link from §2; add `--open` when there is no gallery.
  3. **Clickable paths** — each marked image as an absolute path in backticks.
- **In GitHub Copilot:** after starting the gallery, open the review URL in the Browser canvas in the side panel by default. Reuse the Loupe canvas, then include `[report.html](file:///...)` and the before/after images in chat when present.

## 4. Tell the user — in the standard format

Use `<loupe-root>/docs/summary-format.md` exactly: §2 after a critique (with the *Sizes* line when the run has `fit-*` files, findings that hold at one size naming it — `at 390x844` — *Broken underneath* when there are D8 findings and *Components* when `components.json` has entries), §4 in verify mode, §8 in discover mode. The finding line, the "Open:" block first, image paths last; optional sections only with content; at most one tip; no preamble, no recap.

## Done

`report.html` exists, the gallery is up or its absence stated, the message is sent. Set this step `done` (note: `report ready`). Then Elicit, unless the mode skips it.
