---
name: craft-usability
description: Loupe craft — Usability. Walk the user's tasks step by step, judge the product against the ten usability heuristics, compare screens with each other, and spot deceptive patterns. Load first in every critique, and when planning a redesign.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Usability

A screen can be beautiful and still not let people do what they came for. Walk the task before judging the screen.

## Walk each task

For each `- task:` in `scope.md`, start where the user starts and act as that user, on the phone if that is where they are. At **every step** answer four questions with true or false (https://www.nngroup.com/articles/cognitive-walkthroughs/):

| Field | Question | A "no" usually means |
| --- | --- | --- |
| `tries` | Will they know this step is needed? | a missing instruction, a hidden prerequisite |
| `notices` | Will they see the control that does it? | below the fold, behind a menu, too quiet |
| `connects` | Will they understand that it does what they want? | a vague label, an icon alone, the system's words |
| `progress` | Afterwards, will they see that it worked? | no confirmation, no change, a silent failure |

Answer from what is on the screen, not from what you know about the code. Any "no" fails the step and becomes a finding. Write `walkthrough.json`:

```json
{ "tasks": [{ "id": "invite", "task": "Invite a teammate", "who": "new admin", "size": "390x844",
  "steps": [{ "screen": "members", "action": "press Invite", "tries": true, "notices": false, "connects": true, "progress": true,
              "why": "Invite is only in the ⋯ menu", "finding": "F4" }],
  "verdict": "They get there, but only after opening every menu." }] }
```

The click guard still holds: stop before Save, Send, Pay or Delete, and judge that step from its label, its states and the code (`why`: "not pressed: judged from the code").

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Status** — the system always says what it is doing | something visible changes for every action; loading, saved and failed are told apart | I5, A14 | https://www.nngroup.com/articles/ten-usability-heuristics/ |
| **The user's words** — not the system's | ids, table names and internal terms on screen; ordering people wouldn't expect | I14, I17 | https://www.nngroup.com/articles/ten-usability-heuristics/ |
| **A way out** — cancel, back, undo | from every dialog and step; Back returns to the same place with filters, scroll and typing kept | I16 | https://www.nngroup.com/articles/user-control-and-freedom/ |
| **The same everywhere** | lay the shots side by side: the same thing has the same name, place, look and behaviour on every screen, and follows what other products do | I22 | https://www.nngroup.com/articles/consistency-and-standards/ |
| **Errors prevented** | good defaults, limits stated, impossible choices off; confirm only what is serious and can't be undone, name the thing, label the buttons with the action | D7, I13 | https://www.nngroup.com/articles/confirmation-dialog/ |
| **Recognise, don't recall** | nothing to remember from one screen to the next; options, recent items and formats are shown | I17 | https://www.nngroup.com/articles/recognition-and-recall/ |
| **Fast for regulars** | count the steps of the most repeated task: shortcuts, bulk actions, remembered choices | I18 | https://www.nngroup.com/articles/flexibility-efficiency-heuristic/ |
| **Nothing that doesn't help** | each element: what breaks if it goes? | X1, X5 | https://www.nngroup.com/articles/ten-usability-heuristics/ |
| **Errors explained** | near the cause, in plain words, with the way out, and the typing kept | I13 | https://www.nngroup.com/articles/error-message-guidelines/ |
| **Help where it is needed** | in context and about the task, in the same place on every page | I17 | https://www.w3.org/WAI/WCAG22/Understanding/consistent-help.html |
| **Honest** | no preselected extras, hidden costs, false urgency, guilt in the decline button, or cancelling made harder than signing up | I21 | https://www.deceptive.design/types |

## On a phone

- Walk at least one task at the phone size from start to end: interruptions, one hand, a keyboard over half the screen.
- What hover explained on the desktop has to be said some other way.

## Fix

- Fix the earliest step that fails; later ones often fix themselves.
- Undo beats a confirmation, and a good default beats a question.
- Keep the filter, tab and page in the URL, so Back and reload work.
- Deceptive patterns are `needsDecision`: say plainly what it does to people, that regulators act on it, and offer the honest version. Don't give legal advice.
