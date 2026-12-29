---
name: craft-responsive
description: Loupe craft — Responsive. Judge and annotate each screen size the project cares about on its own, phone first, and design what the layout should become there. Load in every critique and fix.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Responsive

Each size is its own design. The sizes that matter are in `run.json` → `viewports`; the user chose them, so spend the attention there.

Judge the narrowest size **before** the desktop (`viewports.mobile`: usually a phone, sometimes a side panel): open `shots/<screen-id>-<width>.png` and its scroll set, write what you see, and only then compare. For each size write `screens[].judged["<WxH>"]`, one honest sentence. A finding seen at both widths lists the other in `alsoAt`, so it is marked on both screenshots.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Fits** | `fit-<screen-id>-<w>.json`: nothing past an edge, page not widened, dialogs and bars fit | R6–R10 | https://www.w3.org/WAI/WCAG22/Understanding/reflow.html |
| **Adapts** | the layout changes shape, not just width | L9–L13 | https://web.dev/learn/design/macro-layouts |
| **Order** — the main thing first | what fills the first phone screen? | R2, L14 | craft |
| **Nothing vanishes** | what a phone hides is still one press away, and the menu says so | R1, X3 | https://www.nngroup.com/articles/progressive-disclosure/ |
| **Reach and touch** | targets 44×44 for main actions, 24×24 for all; space between neighbours | R5, A5 | https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html |
| **Navigation** | the current place and the way back are visible without opening a menu | R3 | craft |
| **Component-level** | cards and toolbars respond to their container, not only the window | L11 | https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries |

## On a phone

- Tables become rows or cards with two or three key values; toolbars keep the main action and fold the rest into a menu.
- Inputs at 16px or more, or iOS zooms the page on focus.
- A tall form keeps its submit in reach.
- Watch the short desktop (1280x640) too: it breaks dialogs the same way.

## Fix

- Let content set breakpoints: change the layout where it starts to look wrong.
- Start from the narrow layout and add columns as room allows.
- Cut words and boxes before shrinking type or padding.
- Re-capture at every size named in the finding, `viewport` and `alsoAt` both.
