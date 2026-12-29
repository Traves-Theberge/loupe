---
name: craft-build
description: Loupe craft — Building the fix. Turn a finding into a change that solves the cause, in the right layer, with every state, size and input covered, and a check that proves it. Load in Fix, in Handoff, and whenever a finding's fix is written.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Build

A fix is done when the cause is gone everywhere, not when one screenshot looks right.

## Before you write

1. **Reproduce it** at the size it was found.
2. **Find the cause.** Ask why until the answer is a line of code: a 14px gap → a margin on the child → no `gap` in the shared row.
3. **Pick the layer**, the highest one that is right: token → shared component → pattern or layout → this screen. Check who else uses it (`components usage`) before changing a shared one.
4. **Say what done looks like** — the finding's `accept` — before the edit.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **The cause, not the symptom** | no `!important`, magic number, `z-index: 9999` or fixed height to hide it | S6 | craft |
| **Nothing extra** | adds no sublabel, badge, box, stripe, gradient or icon nobody asked for: `loupe:craft-simplicity`; `tells` finds nothing new | X7, X8 | craft |
| **System values** | tokens and the kit's variants; a new value needs a reason | S1, S2 | https://www.designtokens.org/ |
| **Native first** | `button`, `a`, `dialog`, `label`, `fieldset`; a role is a promise to build its keyboard behaviour too | I11, A3 | https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/ |
| **Every state** | default, hover, focus-visible, pressed, disabled, loading, empty, error, long content | C7, I3 | https://www.nngroup.com/articles/button-states-communicate-interaction/ |
| **Every size** | what stacks, folds or hides at each profile size, written in the fix | L9, L12 | https://web.dev/learn/design/macro-layouts |
| **Every input** | mouse, touch and keyboard; focus goes somewhere sensible after open, close and delete | A6, I7 | https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html |
| **Real content** | holds under `stress`; logical properties (`margin-inline`) where the product ships right to left | I25 | https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values |
| **No cost elsewhere** | animates only `transform` and `opacity`; images have a size; nothing shifts | I26, I12 | https://web.dev/articles/cls |

## Write the fix so someone else could build it

Name the file or component, the change, the values as tokens, the states, and what happens at each size. Bad: "improve the card on mobile". Good: "`MemberRow`: below 600px stack name over role (`gap: var(--space-1)`), move Remove into the row's menu, keep the 44px row height."

Write `accept` as something to check, with a number, a state or a visible result: "At 390 the page is 390px wide", "After Escape, focus is on *Filter*". Never "looks better".

## On a phone

- Build the narrow layout first, then add.
- Check with touch: no hover, 44×44 for the main actions.

## Fix

- One cause per change; no tidying up of code nobody asked about.
- Afterwards run the finding's `accept`, then `components sweep`, `fit sweep` and `health` on the touched screens, and the project's own checks.
- If the right fix is bigger than what was approved, make the small safe one, and say what the bigger one is.
