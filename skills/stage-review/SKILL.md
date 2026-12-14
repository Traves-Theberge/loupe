---
name: stage-review
description: Loupe stage 2. Capture every in-scope screen of the live app through Chrome DevTools — desktop and mobile viewports, meaningful states, full scroll coverage — and look at each screenshot. Produces the raw evidence the critique works from.
user-invocable: false
---

# Review

`cdp` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs"` — run from the project root, it takes the port and page from the profile's `cdp` block (`.claude/loupe.json`); pass `--port` / `--page` only to override.

## For each screen and state in `scope.md`

1. **Navigate** — `cdp nav <url|#hash>`, then `cdp wait "<condition that the screen is ready>"` (an element exists, a spinner is gone). A shared window can be moved by someone else: navigate before *every* capture and check the URL each `shot` prints.
2. **Map, then set the state** — `cdp inventory <run>/inventory-<screen>.json` lists every control, tab, dialog and form on screen (and flags dead links, unnamed and duplicated controls) — use it to choose states instead of guessing. Open dialogs and switch tabs with **`cdp click "text=<label>"`** — it refuses consequential labels (save, delete, send, reset…) and submit buttons, and reports what opened. Use `cdp eval` only for what `click` can't do (typing into an unsaved create form, scrolling a container). Never Save/Submit/Delete/Send, never toggle real settings (profile `safety`).
3. **Capture** — at the profile's `viewports` (default 1440x900 and 390x844), desktop first: `cdp shot <run>/shots/<screen-id>-1440.png 1440x900`, where the screen id includes the state (`settings-safety`, `editor-create-empty`). Long views: scroll the *scrolling container* with `cdp eval` and take `-top`, `-mid`, `-bottom` parts (`<screen-id>-top-1440.png`), or use `--full` when the document itself scrolls. Then mobile: `… <screen-id>-390.png 390x844`. Fix re-captures as `<screen-id>-c<N>-<width>.png` (cycle N); the report shows the newest beside the first as before → after.
4. **Look** — read every PNG. Note first impressions before measuring: what draws the eye first, what feels wrong.
5. **Measure** when something looks off — `cdp measure <sel> <sel>…` gives boxes, padding, margin, gap, type and colour, and the gaps and left-edge deltas between consecutive elements (evidence for L1/L2/L3); `cdp overflow` for stray horizontal scroll and clipping — **at each viewport**: `cdp --viewport 390x844 overflow` (overflow measures the live layout, so without `--viewport` it reports the desktop width); `cdp shot <file> --clip <sel>` to look closely at one element without reading a whole screen again.
6. **Health** — `cdp errors 3` once per screen: console errors are findings too.
6b. **Styles** — `cdp styles <run>/styles-<screen-id>.json --tokens .loupe/system.json` once per screen (desktop): the values in use and the ones off the system's scales — evidence for S1, T2, C1, L2.
7. **Accessibility** — `cdp a11y <run>/a11y-<screen>.json` on primary screens (every screen in a11y mode): measured contrast, names, alt, target sizes, structure, and the keyboard focus order (it presses Tab only — nothing is activated).

## Let the user watch

If the gallery is running (Summary §3), shots appear in it as you save them under the run folder — tell the user once, at the start of Review: "Capturing now — watch it fill in at http://127.0.0.1:4477/". For a long review, start the gallery here rather than waiting for Summary.

## Output

Screenshots under `<run>/shots/`, named `<screen-id>[-part]-<width>.png` (the screen id includes the state), and notes per screen (first impressions + measurements) for the critique. Delete any capture that shows a secret (QR codes, keys, tokens) and say so.
