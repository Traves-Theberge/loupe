---
name: 4-improve
description: "Step 4: Polish, fix, or redesign your UI — apply approved findings or reference-anchored directions in a screenshot-checked loop until clean."
argument-hint: "[screens and goal — e.g. polish sidebar, redesign onboarding, or fix overflowing button]"
---

Use the `loupe:look` skill in **polish** mode (default), **redesign** mode (when asked to rethink/redesign a layout with reference-anchored directions), or **fix** mode (when fixing one concrete defect) on:

$ARGUMENTS

Reads any pending verdicts, `U1`..`Un` annotation marks, and general notes from `<run>/feedback.json` (`scripts/feedback.mjs read <run>`) first, acknowledges applied feedback (`feedback.mjs ack <run>`), iterates in a screenshot-checked loop until clean, and returns embedded before → after screenshots in chat.
