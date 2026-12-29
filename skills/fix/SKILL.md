---
name: fix
user-invocable: false
disable-slash-command: true
description: Fix one specific UI problem with Loupe — reproduce it on a screenshot, fix it, and show before and after. Use when the user names a concrete visual defect, like a button overflowing on mobile. Triggers — "this button overflows on mobile", "fix the misaligned header", "the dialog is cut off".
argument-hint: "[the defect — e.g. the save button overflows at 390px]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **fix** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no defect was given, ask what is wrong and where. Find the screen it is on from the user's words (or the routes); capture only that screen. Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
