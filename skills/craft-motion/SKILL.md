---
name: craft-motion
description: Loupe craft — Motion and feedback. Judge and improve transitions, loading, response time and reduced motion. Load when a screen has transitions, async actions, dialogs, menus or loading states.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Motion

Motion explains a change: where something came from, that a press was heard. If it explains nothing, remove it.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Duration** | 100–500 ms; about 100 ms for a hover or toggle, more for larger moves; the shortest that is not jarring. `cdp styles` / `cdp eval` on `transition-duration` | I12 | https://www.nngroup.com/articles/animation-duration/ |
| **Purpose** | it links a cause to an effect; it never delays the task | I12 | https://www.nngroup.com/articles/animation-duration/ |
| **Consistent** | one or two durations and curves from tokens | S1 | craft |
| **Can be turned off** | `prefers-reduced-motion: reduce` removes movement, keeps the state change | A13 | https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html |
| **Response** | 0.1 s feels instant; past 1 s show work; past 10 s show progress and a way to cancel | I5 | https://www.nngroup.com/articles/response-times-3-important-limits/ |
| **Interaction speed** | INP at 200 ms or less is good, over 500 ms is poor | I12 | https://web.dev/articles/inp |
| **No layout jumps** | one skeleton shaped like the result, never "empty" flashing first; hover and selection change no size and no font weight | I12 | https://web.dev/articles/cls |
| **Nothing moves for show** | pulsing dots, shimmer on finished content, things that float or loop: remove (`tells` → `pulse`) | X8, A20 | craft |

## On a phone

- Slower devices show every dropped frame: animate `transform` and `opacity` only.
- Sheets move from the edge they are attached to.

## Fix

- Transition named properties, never `all`.
- Skeletons for content with a known shape, a spinner in the button for an action.
- Wrap movement in `@media (prefers-reduced-motion: no-preference)`.
