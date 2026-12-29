---
name: craft-colour
description: Loupe craft — Colour theory. Judge and improve palette, proportion, meaning, contrast, accent use, depth, and light and dark themes. Load when critiquing, polishing or redesigning any screen.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Colour

Colour directs attention and carries meaning; everything else should be quiet. Squint: the first thing you see should be the thing that matters.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Proportion** — mostly neutral, some support, a little accent | about 60 / 30 / 10; the accent on the main action and the current place only | C8 | https://www.nngroup.com/articles/color-enhance-design/ |
| **Few hues** — each with a job | at most two primary and two secondary colours; `styles` → colours in use | C1, C8 | https://www.nngroup.com/articles/color-enhance-design/ |
| **Meaning** — red, green and amber mean one thing each | never the only signal: pair with an icon or words | C2, A11 | https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html |
| **Text contrast** | 4.5:1, large text 3:1: `a11y` → `contrast`; check `contrastUnmeasured` by eye | A1 | https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html |
| **Control contrast** — borders, icons, focus rings, switch tracks | 3:1 against what is next to them | A2 | https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html |
| **One loud thing** | one saturated element per view; no glows, gradients or coloured side stripes (`tells`) | C3, X8 | craft |
| **States shift predictably** | hover and pressed move the same way on every component: read the `states/*-sheet-<w>.png` rows together | C7 | https://www.nngroup.com/articles/button-states-communicate-interaction/ |
| **Colour isn't decoration** | take each colour away: if nothing is lost, it goes. A normal state ("Active") needs none | C2, X9 | https://www.nngroup.com/articles/color-enhance-design/ |
| **Neutrals agree** — one temperature | warm and cool greys mixed on one screen | C8 | craft |
| **Both themes designed** | if there is a dark theme, capture it too: raised surfaces get lighter, saturated colours calm down, contrast is measured again | C9 | https://web.dev/articles/color-scheme |

## On a phone

- Contrast is judged again: text over images and tinted bars lands differently at the narrowest size.
- Outdoors and dimmed screens punish pale greys — treat a bare 4.5:1 on key text as a minimum, not a goal.

## Fix

- Change the token, not the instance.
- Name colours by role (`--danger`, `--surface-raised`), not by hue.
- When contrast fails, move lightness first and keep the hue.
- Set `color-scheme` so native controls and scrollbars follow the theme.
- Remove a colour before adding one.
