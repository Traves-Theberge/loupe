---
name: stage-review
description: Loupe stage 2 — Review. Capture every in-scope screen of the live app through Chrome DevTools at desktop and mobile, with every scroll position of the page and its panels, every state of every interactive component, a health watch of the requests, sockets and exceptions behind each screen, and — at every profile size — whether it fits, whether its tooltips fit, and whether every control works and shows its states. Produces the evidence Critique judges, named exactly as docs/pipeline.md says.
user-invocable: false
---

# Review

Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` §2. Inputs: `scope.md`, `run.json` → `viewports`, `.loupe/system.json`, the profile's `safety`. Every file below is per `<screen-id>` (screen plus state, e.g. `editor-create-empty`).

`cdp` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs"` · `components` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/components.mjs"` · `health` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/health.mjs"` · `scroll` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/scroll.mjs"` · `fit` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/fit.mjs"` · `controls` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/controls.mjs"`. Run from the project root; the profile supplies the port and page.

**Start.** Set `run.json` → `stage: "review"`, this step `running`. Unless you are the worker, show the progress line (`summary-format.md` §0) — `Loupe · 2/5 Review — capturing 4 screens` — and, if the gallery is running and it hasn't been said, where to watch.

## For each line in `scope.md`

1. **Reach it** — `cdp nav <url>`, `cdp nav /path` or, for a hash route, `cdp nav "hash:/settings"` (or `cdp nav --hash settings`) — never a bare `"#/settings"`, which Git Bash rewrites (or set `MSYS_NO_PATHCONV=1`). Then `cdp wait "<the screen is ready>"`. A shared window can be moved by someone else: navigate before every capture and check the URL each command prints. A state reached by a click (a dialog, a tab) is opened by the health watch itself (step 2); `cdp click "text=<label>"` alone is for getting back into it later. Both use real mouse input, refuse consequential labels and submit buttons, and report the URL, dialogs, selected tabs and whether the URL changed. Use `cdp eval` only for what `click` can't do (typing into an unsaved create form). Never Save, Submit, Delete, Send or toggle a real setting.
2. **Health** — what's behind the screen:
   - reached by navigation: `health <run>/health-<screen-id>.json --reload --seconds 6`, then navigate back to the state if the reload reset it;
   - reached by a click: `health <run>/health-<screen-id>.json --seconds 6 --click "text=<label>"` — it watches while it clicks; repeat `--click` for a path of several clicks (tab, then dialog).
   It records failed and blocked requests, socket drops, console errors and uncaught exceptions. Exit 1 means something failed — evidence for D6 / D8, not a reason to stop.
3. **Capture** — desktop first: `cdp shot <run>/shots/<screen-id>-1440.png 1440x900`, then `cdp shot <run>/shots/<screen-id>-390.png 390x844` (the profile's `viewports` if different). `--scroll top|bottom|<px>|<sel>` scrolls first. For a sequence at one size (click, scroll, shot) hold it instead: `cdp viewport 390x844` … `cdp viewport off` — nothing is resized between commands; while it holds, a command at another size is refused until `cdp viewport off`.
4. **Scroll** — nothing below the fold or inside a panel goes unseen. At each width:
   `scroll --viewport 1440x900 list --json <run>/scroll-<screen-id>-1440.json`
   If any area hides content: `scroll --viewport 1440x900 capture <run>/shots/<screen-id>-scroll-1440` — every area, top to bottom, positions restored afterwards; it writes `<prefix>-<area>-NN.png` (`…-scroll-1440-page-01.png`, `…-scroll-1440-<panel>-02.png`). Repeat with `390x844` and `…-scroll-390`. Read every scroll shot.
5. **Map** — `cdp inventory <run>/inventory-<screen-id>.json` (controls, forms, dialogs, tabs, and `suspicious`: dead links, unnamed and duplicated controls) and `components map <run>/components-<screen-id>.json --repo .` (which component each element is, its file, its props).
6. **Component states** — for each interactive component type in the map (button, link, input, select, switch, tab, menu item, row action…), one representative instance:
   `components states "<selector>" <run>/states/<screen-id>-<component>`
   It writes `<run>/states/<screen-id>-<component>.json` itself. It forces default, hover, focus, focus-visible and active without clicking, saves a cropped shot per state, and lists the style changes; `noVisibleChange` names states that look identical to default. Then the **prop-driven states** — disabled, loading, error, empty, selected, long content:
   - if the project has Storybook (`discover.json`), find the component's stories and capture each state's story: `cdp nav "<storybook>/iframe.html?id=<story-id>"`, then `cdp shot <run>/states/<screen-id>-<component>-<state>.png --clip "#storybook-root > *"`;
   - otherwise trigger them only safely: an empty list through a filter, an error by invalid input in an unsaved create form, long content by typing into an unsaved field — then cancel. Never change saved data;
   - what you could not reach goes in `notSeen`.
7. **Styles** — `cdp styles <run>/styles-<screen-id>.json --tokens .loupe/system.json` at desktop.
8. **Accessibility** — `cdp a11y <run>/a11y-<screen-id>.json` on `primary` screens (every screen in a11y mode). It presses Tab only. `contrast` lists failures, `contrastFromPixels` the text on gradients or images that passed when measured from the pixels, and `summary.contrastUnmeasured` counts text it could not measure at all.
9. **Every size — fit, tooltips, controls.** Default for every screen-id, not only when something looks off. With the screen in its state:
   `fit sweep <run> <screen-id>`
   It runs at each size in `run.json` → `viewports.sizes` (default `390x844 768x1024 1280x800 1280x640 1440x900`) and writes, per size, `fit-<screen-id>-<w>.json` (past an edge with the cause, page widened past the window, clipped sideways, dialogs too big or with an unreachable footer, truncation and whether the rest can be read, content under fixed bars), `tooltips-<screen-id>-<w>.json` (each trigger hovered: off screen, clipped, too long; native `title`s) and `controls-<screen-id>-<w>.json` (every control: name, hover / active / focus-visible, disabled look, target size; inputs' label, placeholder and width; menus opened, checked for fit, clipping, readable options, ArrowDown, Escape and focus return, then closed; tabs, disclosures and filters exercised and put back). It prints one line per size. A size held by `cdp viewport` is released for the sweep and held again afterwards.
   - **Open dropdowns only in the states `scope.md` lists; never save.** The sweep never picks an option and never presses what `cdp click` refuses (Save, Submit, Delete, Send, Pay, Connect, Restart, Wake…, the profile's `safety.never`, submit buttons) or a real switch — those are judged from their states and listed as `notExercised: "guarded — …"`.
   - A dialog or sheet in scope gets its own sweep while it is open — that is where `dialog-too-big` and `dialog-footer-unreachable` come from. Check the short size (1280x640) with particular care.
   - Look at the screen at each size where the sweep reported something — `cdp shot <run>/shots/<screen-id>-<w>.png <WxH>` for a size other than the two capture sizes — so Critique can see it, and so you can judge **how the layout uses that size** (L9–L13), not only whether it breaks.
10. **Look and measure** — read every PNG. Note the first impression before measuring: what draws the eye, what feels wrong. When something looks off: `cdp measure <sel> <sel>…` (boxes, gaps, edge deltas — L1–L3), `cdp shot <file> --clip <sel>` to look closely.
11. **Write it down** — append `## <screen-id>` to `<run>/notes.md` (first impression; each measurement in one line; the sweep's per-size line, e.g. `390 · 3 issues · 768 · 1 issue · 1280 · clean · 1280x640 · 1 issue · 1440 · clean`; states not reached and why), merge the screen's components into `<run>/components.json` (pipeline.md §2 shape: `file`, `screens`, `selector`, `states` with `shot` and `changes`, `notSeen`), and tick the line in `scope.md` (`- [x]`). Update this step's `note` in `run.json` (`2 of 4 screens`).

Delete any capture that shows a secret (QR codes, keys, tokens) and say so in `notes.md`.

**When a tool fails, say so — don't paper over it.** Every tool prints `warning: the window is hidden …` once when the app's window isn't on screen, and `cdp a11y` warns when the layout viewport is under 200 CSS px (a collapsed window — target sizes are then not measured; hold a real size with `cdp viewport`). A shot that fails with "the page's window is hidden or minimised" means the app's window isn't on screen: never copy another capture in its place, never restore or raise the user's window yourself. In an interactive run, ask the user once to bring the window on screen; in an autonomous run, record what could not be captured in `notes.md` and the worker's report, and carry on with what can be measured without pixels (`inventory`, `styles`, `a11y`, `health`). Any other tool error or ad-hoc workaround (a patched page function, a selector found by `eval`) goes in the worker's report as a Loupe gap.

## Done

Every scope line is ticked or explained in `notes.md`; each screen-id has both widths, `scroll-*` per width (plus scroll shots wherever content was hidden), `inventory-*`, `components-*`, `styles-*`, `health-*`, and `fit-*`, `tooltips-*` and `controls-*` at every size; each interactive component type has `states/*.json`; every PNG has been read. Set this step `done` with a note like `4 screens · 5 sizes · 18 scroll shots · 9 component states · 2 health failures`.
