---
name: stage-handoff
description: Loupe stage 7 — Handoff. Write a message to the prime developers of the code a run touched — who they are from CODEOWNERS and git history, what Loupe found and changed, where to see it, and pointed questions about the decisions only they can make (design intent, convention conflicts, trade-offs, anything flagged needsDecision). Writes handoff.md; never sends it.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Handoff

Contract: `<loupe-root>/docs/pipeline.md` §7. Inputs: `changes.json`, `findings.json` (`needsDecision`, what was left), `decisions.json`, `owners.json`, the report and `marked/` paths.

**Start.** Set `run.json` → `stage: "handoff"`, this step `running` (appended to `steps` when called on its own through the `handoff` skill). Show the progress line with ` · next: how to deliver it`.

Loupe is a visitor in someone's codebase. When a run changes UI code — or finds things it shouldn't decide alone — the people who own that code get a short, specific note.

## 1. Who

Read `<run>/owners.json`; if it is missing or the changed files in `changes.json` aren't covered, run `node "<loupe-root>/scripts/owners.mjs" <changed files> --repo . --json <run>/owners.json` → CODEOWNERS for those paths, then the **prime developers** by recent commits and lines changed. Address the CODEOWNERS first, else the top one or two prime developers. Use names and GitHub handles only — never put an email address in the message.

## 2. What to ask — pointed, answerable, few

Ask only what Loupe could not settle from the code, the design system, the references or the docs. Good questions name the evidence and offer choices:

- **Intent** — "Settings › Billing hides the Cancel plan button behind a menu, while every other destructive action is a visible button (`src/settings/billing.tsx`). Was that deliberate? (a) yes, keep it hidden (b) no, show it like the others"
- **Convention conflicts** — "`profile-form.tsx` uses a hand-rolled modal while 9 other forms use the shared `Dialog` (`patterns.mjs examples`). Move it onto the kit? (a) yes (b) it's intentionally different because …"
- **needsDecision findings** — every finding flagged `needsDecision`, with Loupe's recommendation first.
- **Trade-offs Loupe made** — anything it chose between two documented options, so the owner can overrule.

At most 5 questions. Each stands alone: the screen, the evidence (file, finding id, marked image), the options, Loupe's recommendation. No questions Loupe could answer itself by reading.

## 3. The message

Write `<run>/handoff.md` in the format in `<loupe-root>/docs/summary-format.md` §6: greeting by name, one-line purpose, what changed (files, with the patterns followed), what was found and left, where to look (report path, marked images), the numbered questions, how to reply. For each finding left for them to build, give its `fix` and its `accept`, so they can start and know when it is done (`loupe:craft-build`). Plain, friendly, specific — a colleague's note, not a report dump.

## 4. Deliver — only as the user says

Show the user the message and the recipients. Then ask how it should go: leave it as a file, paste it into a pull request / issue (`gh` — only with the user's explicit yes, since that publishes it), or copy into chat for them to send. Never post, email or message anyone on your own.

## Done

`handoff.md` exists and the user has said how to deliver it. Set this step `done` (note: `to @owner, 3 questions`) and `run.json` → `stage: "done"`.
