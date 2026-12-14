---
name: stage-review
description: Loupe stage 2. Capture every in-scope screen of the live app through Chrome DevTools — desktop and mobile viewports, meaningful states, full scroll coverage — and look at each screenshot. Produces the raw evidence the critique works from.
user-invocable: false
---

# Review

`cdp` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" [--port N] [--page TEXT]`.

## For each screen and state in `scope.md`

1. **Navigate** — `cdp nav <url|#hash>`, then `cdp wait "<condition that the screen is ready>"` (an element exists, a spinner is gone). A shared window can be moved by someone else: navigate before *every* capture and check the URL each `shot` prints.
2. **Set the state** — open the dialog, switch the tab, fill an *unsaved* create form with realistic placeholder text, trigger the empty state by filtering. Use `cdp eval` to click by text or selector. Never Save/Submit/Delete/Send, never toggle real settings (profile `safety`).
3. **Capture** — desktop first: `cdp shot <run>/shots/<screen>-<state>-1440.png 1440x900`. Long views: scroll the *scrolling container* with `cdp eval` and take `-top`, `-mid`, `-bottom`, or use `--full` when the document itself scrolls. Then mobile: `… 390x844`.
4. **Look** — read every PNG. Note first impressions before measuring: what draws the eye first, what feels wrong.
5. **Measure** when something looks off — `cdp eval` for `getBoundingClientRect()`, computed padding/margins/gaps, font sizes, contrast colours; `cdp overflow` for stray horizontal scroll and clipping.
6. **Health** — `cdp errors 3` once per screen: console errors are findings too.
7. **Accessibility** — `cdp a11y <run>/a11y-<screen>.json` on primary screens (every screen in a11y mode): measured contrast, names, alt, target sizes, structure, and the keyboard focus order (it presses Tab only — nothing is activated).

## Let the user watch

If the gallery is running (Summary §3), shots appear in it as you save them under the run folder — tell the user once, at the start of Review: "Capturing now — watch it fill in at http://127.0.0.1:4477/". For a long review, start the gallery here rather than waiting for Summary.

## Output

Screenshots under `<run>/shots/`, named `<screen>-<state>[-part]-<width>.png`, and notes per screen (first impressions + measurements) for the critique. Delete any capture that shows a secret (QR codes, keys, tokens) and say so.
