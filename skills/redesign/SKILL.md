---
name: redesign
user-invocable: false
disable-slash-command: true
description: Redesign a screen — propose reference-anchored directions, then build the one you choose and verify with screenshots.
argument-hint: "[screen and goal — e.g. onboarding flow, cleaner layout]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **redesign** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no screens were given, use the brief's screens (with no brief, ask which screens to look at). Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
