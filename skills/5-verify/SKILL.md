---
name: 5-verify
description: "Step 5: Verify UI changes for regressions — re-capture and diff against the last Loupe run (fixed, still open, broken)."
argument-hint: "[screens — or blank to verify the last run]"
---

Use the `loupe:look` skill in **verify** mode on:

$ARGUMENTS

Re-captures the screens from the last run (or those named), compares against the previous findings, and returns embedded before → after screenshots with a clear fixed / open / regression summary.
