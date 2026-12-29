---
name: craft-layout
description: Loupe craft — Layout. Judge and improve structure — alignment, spacing rhythm, grouping, density, balance, reading order and what each screen size should become. Load when critiquing, polishing or redesigning any screen.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Layout

Layout says what belongs together and what matters. Squint at the shot: the groups and the main thing should still be obvious.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Edges** — few vertical lines, all shared | left edges within 2px: `cdp measure <sel> <sel>…` → `leftEdgeDelta` | L1 | https://web.dev/learn/design/macro-layouts |
| **Rhythm** — the same relationship, the same gap | gaps on the spacing scale; section→section identical across the page | L2 | https://m3.material.io/foundations/layout/understanding-layout/spacing |
| **Grouping** — space inside a group smaller than space around it | label→field < field→field < section→section | L3 | https://lawsofux.com/ |
| **Emphasis** — size and space follow importance | the thing people came for gets the most room and comes first | L7, L14 | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ |
| **Order** — seen order = DOM order = Tab order | compare `a11y.focus.order` with the shot; `order` and grid placement break it | L15, A6 | https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html |
| **Separation** — space first, hairline second, box last | a box inside a box, or a line and a gap doing one job | C6, X5 | craft |
| **Controls by what they change** | a filter above its list, a row's action in its row | L16 | https://lawsofux.com/ |
| **Same kind, same size** | cards, buttons and fields side by side share height, width and baseline: `cdp measure` on the set | L1, L16 | craft |
| **First screen** | on a 14-inch laptop (about 1440 × 800) the main content starts without scrolling | L14 | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ |
| **One page container** | every page shares its width and side padding; content uses that width before it wraps or is cut | I22, L13 | craft |
| **Density** — fits the job | a tool used all day may be dense; a page read once should not be | L7 | craft |
| **Every size has its own layout** | L9 tablet, L10–L12 phone, L13 wide; `fit-<screen-id>-<w>.json` | L9–L13 | https://web.dev/learn/design/micro-layouts |

## On a phone

- One column, in the order of importance — not the order the desktop columns happened to stack.
- Main action within reach of a thumb and never under a fixed bar.
- Side padding of 16px or more on the system scale; the page never scrolls sideways.

## Fix

- Put gaps on the parent (`gap`), not margins on the children.
- Grid tracks as `minmax(0, 1fr)` so long content cannot widen the page.
- Prefer container queries when a component lives in both a sidebar and a page.
- Remove a wrapper before adding one.
