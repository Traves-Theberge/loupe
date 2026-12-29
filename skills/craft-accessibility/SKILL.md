---
name: craft-accessibility
description: Loupe craft — Accessibility. Judge and repair names, roles, keyboard, focus, structure, targets, zoom, status messages and motion against WCAG 2.2 AA and the ARIA Authoring Practices. Load on every critique and fix, not only in a11y mode.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Accessibility

Accessibility is part of every review, not a mode. Tools find about a third of the problems; the rest need the keyboard, the shots and judgement.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Keyboard** — everything reachable, in a sensible order, never trapped | `a11y` → `focus.order`; `controls` → `arrowKeys`, `escapeCloses`, `focusReturns` | A6, I7 | https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html |
| **Focus** — always visible, never hidden behind a bar | `states/*` → `noVisibleChange` with `focus-visible`; `focus.offscreen` | A7, A8 | https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html |
| **Names and roles** | `a11y.names`; a placeholder is not a name; an icon button needs one | A3 | https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html |
| **Right pattern for the widget** | keys and roles in `standards.json` | I11 | https://www.w3.org/WAI/ARIA/apg/patterns/ |
| **Targets** | 24×24 at least, unless spaced, inline or duplicated elsewhere | A5 | https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html |
| **Structure** — headings, landmarks, lists, labels in the code, not only in the look | `a11y.structure` | A9 | https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html |
| **Status is announced** | saving, results and errors reach a screen reader without moving focus (`role=status`, `role=alert`) | A14 | https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html |
| **Zoom and reflow** | 200% text; 320px wide with no sideways scroll | A12, T9 | https://www.w3.org/WAI/WCAG22/Understanding/reflow.html |
| **No drag-only actions** | a click or tap does the same | A15 | https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html |
| **Motion can be turned off** | `prefers-reduced-motion` is respected | A13 (AAA) | https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html |
| **Never trapped** | Tab leaves every widget; Escape leaves a dialog | A16 | https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html |
| **Say what you see** | the accessible name contains the visible label, so voice control works | A17 | https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html |
| **Signing in** | paste and password managers work; nothing is asked twice | A18 | https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html |
| **Time and movement** | limits can be extended; what moves by itself can be paused | A20 | https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html |
| **No surprises** | focus or a choice never submits or moves the page | A21 | https://www.w3.org/WAI/WCAG22/Understanding/on-input.html |

All 55 requirements of WCAG 2.2 A and AA are in the rubric (A1–A38). These are the ones most often missed: captions (A23), sound that starts by itself (A24), one-letter shortcuts (A28), flashing (A29), gestures without a button (A30).

## On a phone

- Aim for 44×44 on the main controls; 24×24 is only the floor.
- Hover-only content and row actions need another way in.
- Never block pinch zoom or lock the orientation (A22).

## Fix

- Native element first (`button`, `dialog`, `label`); ARIA only when none fits.
- Read the ARIA pattern before changing a widget, and the axe rule page before closing an A-finding.
- `:focus-visible` with a 2px ring at 3:1 and an offset; never `outline: none` alone.
- Say in the summary what was checked only by eye.
