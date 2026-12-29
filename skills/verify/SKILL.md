---
name: verify
user-invocable: false
disable-slash-command: true
description: Verify UI changes for regressions — re-capture and compare with the last Loupe run (fixed, open, broken).
argument-hint: "[screens — or blank to verify the last run]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **verify** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no screens were given, use the last run's screens (with no earlier run, the brief's; with neither, ask). Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
