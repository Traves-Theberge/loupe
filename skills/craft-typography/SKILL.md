---
name: craft-typography
description: Loupe craft — Typography. Judge and improve type — scale, hierarchy, measure, line height, weight, casing, numerals, wrapping, and text that survives zoom and a phone. Load when critiquing, polishing or redesigning any screen with text.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Typography

Type does most of the work in an interface. Ask first: with the words blurred, can you still tell title, section, body and meta apart?

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Hierarchy** — one page title, each level clearly distinct | neighbouring levels differ in size by about 1.2× or by a weight step; `styles-<screen-id>.json` → font sizes in use | T1 | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ |
| **A scale, not a pile** — few sizes, reused | off-scale sizes in `styles` → `offScale`; more than about six sizes on one screen is usually a pile | T2 | https://web.dev/learn/design/typography |
| **Measure** — comfortable line length | 45–90 characters for long reading text; app text uses its container's width; never over 80 for WCAG AAA. `cdp measure` width ÷ font size × 2 ≈ characters | L6, L13 | https://practicaltypography.com/line-length.html |
| **Line height** — by size and measure | body 1.4–1.7, headings 1.1–1.3; longer lines need more | T6 | https://practicaltypography.com/line-spacing.html |
| **Emphasis** — by weight or size, not both plus colour | secondary text recedes yet still passes contrast | T4, A1 | https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html |
| **Casing** — sentence case | no capitals, short labels included, unless the brand's system sets them | T5 | https://practicaltypography.com/summary-of-key-rules.html |
| **Numbers** — columns and counters line up | `font-variant-numeric: tabular-nums`, right-aligned | T8 | https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric |
| **Survives the reader** — zoom and spacing | nothing lost at 200% text, or at line height 1.5×, paragraph 2×, letter 0.12×, word 0.16× the font size | T9 | https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html |
| **Wrapping** — no lonely last word in a heading | `text-wrap: balance` on headings, `pretty` on prose | T10 | https://developer.mozilla.org/en-US/docs/Web/CSS/text-wrap |
| **Families** — one, or two with different jobs | three or more on a screen | T11 | https://practicaltypography.com/summary-of-key-rules.html |

## On a phone

- Headings sized for desktop wrap to four lines at the narrowest size: scale them down with `clamp()`, keeping the ratio to body.
- Body stays at its desktop size or grows; meta never drops under 11px.
- Check that names, amounts and errors are not cut (T7).

## Fix

- Snap to the project scale; with none, propose one: a body size, one ratio, six steps at most.
- Fluid sizes mix units — `clamp(1.25rem, 1rem + 1.2vw, 1.75rem)` — so zoom still works; never `vw` alone.
- `max-width: 65ch` on articles, help and terms only; app text fills its container.
- Use unitless line heights.
