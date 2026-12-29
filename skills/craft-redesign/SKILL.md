---
name: craft-redesign
description: Loupe craft — Designing a screen. Go from the user's task to a layout that is simple, has one strong anchor and fits every size, without the generic machine-made look. Load before proposing directions, planning a redesign, or building a new screen or section.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Redesign

Start from what people do here, not from how it should look. A screen built from "a header, some cards and a table" looks like every other one.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Work in this order

Write each step in `notes.md` under `## Design`, a line or two each. Don't draw before step 4.

1. **Job** — who opens this screen, to do what, how often (the brief's `tasks`)?
2. **Keep** — what works today (`works` in the findings) and what people rely on: shortcuts, places, words.
3. **Inventory** — list everything on the screen now. Mark each: *needed to act*, *useful sometimes*, *nobody would miss it*. The first stays, the second goes behind a press, the third goes.
4. **Anchor** — name the one thing the screen is about and give it the size and the first place. Everything else gets quieter.
5. **Structure** — group what is used together, put each control by what it changes, and choose the form that suits the data: rows to compare, one column to fill in, a list and a detail to work through.
6. **Sizes** — say what the layout becomes at each size in `run.json` → `viewports`, phone first.
7. **States** — empty, loading, error, one, many, very long, no permission.
8. **Look, last** — the project's tokens and components. Something new needs a reason.

## Directions

Offer two or three that differ in **structure**, not in colour or corner radius. For each say: the anchor, what it removes, which task gets shorter and by which steps, and what it costs. Recommend one. If you can't say what two of them trade against each other, they are the same direction.

## Judge

Check a direction, or a finished redesign, against these before showing it:

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **One anchor** | squint at the shot: one thing leads, and it is the one named in step 4 | L14 | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ |
| **The task got shorter** | walk it again: no more steps than before, all four questions still yes | I15 | https://www.nngroup.com/articles/cognitive-walkthroughs/ |
| **Nothing needed was lost** | every *needed to act* item is still there; every *sometimes* item is one press away | X3, I1 | https://www.nngroup.com/articles/progressive-disclosure/ |
| **It belongs to this product** | beside a sibling screen: same container, title, buttons and words | I22, S2 | craft |
| **It isn't the generic look** | no row of KPI tiles on top, no grid of equal cards with an icon each, no box around every section, no gradient headline; `tells` finds nothing new | X5, X8, X10 | craft |
| **It isn't bland either** | cover the logo: does the content itself give the page its character? | L14, T1 | craft |
| **It holds** | `fit` at every size, `stress` with real content | R6, I25 | https://www.w3.org/WAI/WCAG22/Understanding/reflow.html |

## On a phone

- Design it first: with room for one thing, you find out which one it is.
- What a desktop shows side by side becomes steps, not a longer page.

## Fix

- Build structure, then states, then sizes, then look; take a screenshot after each.
- Change the sibling screens that share the pattern, or say which ones now differ (I22).
- Remove the old styles and components nothing uses any more.
