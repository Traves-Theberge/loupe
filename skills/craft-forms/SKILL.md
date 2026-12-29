---
name: craft-forms
description: Loupe craft — Forms. Judge and improve labels, input width, grouping, validation, errors, defaults and submission. Load when a screen has inputs — settings, editors, sign-in, checkout, filters.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Forms

The best form asks less. Count the fields and ask what happens if each one is removed.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Labels** — visible, above the field | a placeholder never stands in for one | A3, I9 | https://www.nngroup.com/articles/form-design-placeholders/ |
| **Instructions** — only where people would get it wrong | the format goes in the label, up front; no second line that repeats the label (X7) | I13 | https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html |
| **Errors** — next to the field, in words, with the way out | typed content is kept; colour is not the only sign; a long form also has a summary at the top | I13 | https://design-system.service.gov.uk/components/error-message/ |
| **Width hints at the answer** | a postcode field is not 600px wide | I9 | https://design-system.service.gov.uk/components/text-input/ |
| **The browser helps** | `autocomplete`, `type`, `inputmode` on personal fields | I13 | https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html |
| **Grouping** — related fields under a heading | one column; two only for pairs such as first and last name | L3, L12 | https://web.dev/learn/forms |
| **Submit** — says what it does | stays enabled and explains what is missing; shows it is working | I14, I5 | https://design-system.service.gov.uk/components/button/ |
| **Fewest fields** | good defaults; rare options behind a disclosure | X3, X4 | https://www.nngroup.com/articles/progressive-disclosure/ |

## On a phone

- One column, full-width inputs, the right keyboard for each field.
- Submit in reach, not under the on-screen keyboard.

## Fix

- Validate when a field is left, not on each key; clear the error as soon as it is fixed.
- Tie the message with `aria-describedby` and set `aria-invalid`.
- Trigger errors only in an unsaved form; never submit real data.
