---
name: craft-components
description: Loupe craft — Interactive components. Research the published standard for each control on the screen, compare every captured state with it, and polish buttons, inputs, menus, tabs, dialogs, tables and the rest. Load in Research, Critique and Fix.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Components

Interactive components are where an interface feels finished or not. Never judge them from a full-page shot.

1. **See them** — `components sweep <run> <screen-id>` captured every kind in every state at desktop and mobile. Read both contact sheets: `states/<screen-id>-sheet-<w>.png`, one row per component, states left to right in the printed order.
2. **Read the standard** — `components standards <run>` writes `standards.json`: per kind, its states, keys, rules and sources. Open at least one source per kind and the project library's page for it (WebFetch, else `curl -sL <url>`), and note `{ url, learned }` in `read`. Offline: `coverage skip <run> "standard:*" "no network"`.
3. **See it done well** — for the kinds that matter most here, look at how two or three real systems do it (component.gallery lists them) and borrow a specific trait.
4. **Judge** — each rule and key against the sheet and the `controls-*` files; write `verdict` (one sentence) and the `findings` it led to. A component that works but looks unfinished is a finding too.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Every state designed** | default, hover, focus, pressed, disabled, plus loading or selected where it applies; `LOOKS THE SAME` in the sweep output | C7, A7 | https://www.nngroup.com/articles/button-states-communicate-interaction/ |
| **Follows its pattern** | keys, roles and behaviour in `standards.json` | I11 | https://www.w3.org/WAI/ARIA/apg/patterns/ |
| **Clear ranking** | one filled button per view (a dialog is its own view); secondary and quiet ones look it | T3 | https://www.carbondesignsystem.com/building-blocks/core/components/button/guidelines |
| **Selected stays put** | a selected tab, row or segment changes colour or a line, never font weight, border width or size | I12 | https://web.dev/articles/cls |
| **State you can return to** | tabs, filters, sort and page are in the URL: reload and Back keep them | I16 | craft |
| **One layer** | a dialog never opens a dialog: a step, a panel or an inline change | X12 | craft |
| **The whole row** | a row that opens something is one real link stretched over it, with a sign of it before hover | I27 | craft |
| **One family** | same height, radius, padding and focus ring across buttons, inputs and selects on a row | S2, L8 | https://component.gallery/components/ |
| **Label says what happens** | a verb, sentence case; not "OK", "Submit" or "Click here" | I14 | https://design-system.service.gov.uk/components/button/ |
| **Responds at once** | feedback within 0.1 s; a working state past 1 s; progress past 10 s | I5 | https://www.nngroup.com/articles/response-times-3-important-limits/ |
| **Right control for the choice** | two or three options are visible (radio, segments), long lists are searchable, on/off that acts at once is a switch | I11 | https://www.w3.org/WAI/ARIA/apg/patterns/ |

## On a phone

- Read the mobile sheet on its own: rows often lose their padding, menus their width.
- Menus become sheets when they would cover most of the screen; dialogs fill the width and keep their footer in reach.
- Nothing depends on hover.

## Fix

- Fix the shared component, so every use improves; list the uses you checked.
- Use the library's own variants and parts before writing CSS.
- Re-run `components sweep` after the change and compare the sheets.
