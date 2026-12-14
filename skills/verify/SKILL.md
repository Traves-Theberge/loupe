---
name: verify
description: Check a web UI for regressions with Loupe — re-capture and compare with the last run: what got fixed, what is still open, what broke. Use after a change, or when asked whether something broke.
argument-hint: "[screens — or blank for the last run's]"
---

Use the `loupe:look` skill in **verify** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no screens were given, use the last run's screens (with no earlier run, the brief's; with neither, ask). Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
