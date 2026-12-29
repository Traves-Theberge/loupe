---
name: craft-content
description: Loupe craft — Words and empty states. Judge and improve labels, headings, help, errors, empty states and tone. Load in every critique; the words are part of the design.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Content

Read only the words on the shot, top to bottom. Do they tell someone new what this is and what to do next?

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Plain and specific** | common words, active voice, sentence case | I14 | https://primer.style/product/getting-started/foundations/content/ |
| **Literal** | no slogans, cute headings or "X, not Y"; the customer's words, not the team's | I14, I17 | https://primer.style/product/getting-started/foundations/content/ |
| **Buttons name the action** | "Delete project", not "Yes" or "Continue" | I14 | https://design-system.service.gov.uk/components/button/ |
| **Links make sense alone** | never "click here" or "learn more" ×5 | I14 | https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html |
| **Empty states** — only where the user can add what is missing: say what goes here and give the button to do it | an empty table with only "No data" fails; a section that doesn't apply is hidden, not empty | I3, X11 | https://www.nngroup.com/articles/empty-state-interface-design/ |
| **Errors** — what happened and how to fix it | no codes alone, no blame | I13, I5 | https://design-system.service.gov.uk/components/error-message/ |
| **One name per thing** | "workspace" and "project" for the same object; compare the screens, and `system.json` → `terms` | I14, I22 | https://www.nngroup.com/articles/ten-usability-heuristics/ |
| **Needed** | cover each sentence: can people still act? Then cut it (`loupe:craft-simplicity`) | X7 | craft |
| **Nothing said twice** | a hint repeating its label; the same fact twice on a page | X2 | craft |
| **True** | the words match what the control does | I4 | craft |

## On a phone

- Long labels wrap or are cut first here: shorten the words before shrinking the type.
- Put the useful word first; the end is what gets truncated.

## Fix

- Offer the exact new words in `fix`, not "improve copy".
- Keep the product's own terms and voice from the brief.
- Cut a sentence before rewriting it.
