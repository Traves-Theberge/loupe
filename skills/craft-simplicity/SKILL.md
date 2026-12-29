---
name: craft-simplicity
description: Loupe craft — Simplicity. Find and remove what makes an interface busy or machine-made — needless words, sublabels, badges, boxes, decoration, low-value numbers — and keep Loupe's own fixes free of it. Load in every critique, and before writing any UI.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Simplicity

AI-made interfaces fail the same way each time: they explain too much, box everything and decorate what has no meaning. For each thing on the screen ask what the user could no longer do without it. If the answer is nothing, delete it.

These rules bind Loupe twice: when it judges, and **when it writes UI**. A fix that adds one of these is a regression.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

`tells <run> <screen-id>` measures the rows marked *tells*. Its results are candidates: look at each one before it becomes a finding, and merge those with one cause. Judge the rest by reading the screen.

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Every word is needed** | cover a sentence: can people still act? Then it goes. Useful but secondary goes in a tooltip | X7 | https://www.nngroup.com/articles/ten-usability-heuristics/ |
| **One label per field** | no second line under it, except an error or a format people would get wrong (*tells* `hint`) | X7 | https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html |
| **Each fact once per page** | the same number, name or status shown twice | X2 | craft |
| **Literal words** | no slogans, cute headings or "X, not Y"; no code names or jargon; one word per concept on every screen | I14, I22 | https://primer.style/product/getting-started/foundations/content/ |
| **No decoration** | small labels over headings, "01 02", words joined by · or \|, coloured left stripes, gradients, glows, pulsing dots, sparkles (*tells*); icons that say nothing | X8 | craft |
| **No capitals** | sentence case everywhere (*tells* `caps`) | T5 | https://practicaltypography.com/summary-of-key-rules.html |
| **Monospace is for machine text** | code, commands, ids; never menu options or prose (*tells* `mono`) | T12 | craft |
| **Badges mark exceptions** | "Failed" earns one; "Active" on every row, or a plain fact, doesn't | X9 | craft |
| **Numbers people act on** | each count, timestamp, KPI tile and share bar: what would someone do differently? Nothing → remove | X10 | craft |
| **Only what applies** | a section with nothing to say is hidden; an empty state shows only when the user can fill it, with the button to do so | X11 | https://www.nngroup.com/articles/empty-state-interface-design/ |
| **Few borders, never nested** | space first (*tells* `nested-border`) | X5, C6 | craft |
| **Colour means something** | take it away: is anything lost? | C2, C8 | https://www.nngroup.com/articles/color-enhance-design/ |
| **One main thing** | one dominant element and one filled button per view; a dialog is its own view (*tells* `primaries`) | T3, L14 | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ |
| **Summary first** | long lists stop at a sensible length with "Show more" | X3 | https://www.nngroup.com/articles/progressive-disclosure/ |
| **No dialog on a dialog** | *tells* `nested-modal`; use a step, a panel or an inline change | X12 | craft |
| **The whole row works** | a row that opens something is clickable all over, with a sign of it before hover | I27 | craft |
| **Controls sit by what they change** | a filter above its list, not in the page header | L16 | https://lawsofux.com/ |
| **Nothing moves** | hover, selection and loading keep the size: reserve the space, never change font weight on selection; one skeleton shaped like the result, and no flash of "empty" before the data | I12 | https://web.dev/articles/cls |

## Where two rules meet

- **Tooltip or text?** What people need in order to act stays on the page. A tooltip also opens on focus, and on a phone it needs a tap, so it only ever holds the extra.
- **One label or an instruction?** WCAG asks for an instruction when a format can't be guessed. Put it in the label ("Date, DD/MM/YYYY"); a second line is the last resort.
- **Text width.** App text uses the shared container and its full width before wrapping or truncating. Only long reading (an article, help, terms) gets a limit (L6, L13).
- **Whole-row click.** One real link or button stretched over the row, not a click handler on a `div`, so the keyboard works and other buttons in the row stay separate.
- **Logos for names.** Show the logo of a brand, dependency or integration instead of the word when people know it; its name stays as the accessible name, and as text when the logo is obscure.
- **Plain, not bland.** Removing isn't the goal in itself: keep one strong visual anchor per page — the main content, big and clear.

## On a phone

- Everything said above counts double: cut before you shrink.
- The main content starts on the first screen; so does it on a 14-inch laptop (about 1440 × 800 with the browser's bars).

## Fix

- Delete, then merge, then move to a tooltip, and only then restyle.
- Make the change on every sibling page, with the component that is already there.
- Before calling it done, run `tells` again on each touched screen: it reports nothing that wasn't there before.
