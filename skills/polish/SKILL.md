---
name: polish
user-invocable: false
disable-slash-command: true
description: Polish a web UI — audit, approve what you want to fix, and iterate in a screenshot-checked loop until clean.
argument-hint: "[screens and feel — e.g. the sidebar, calmer and tighter]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **polish** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no screens were given, use the brief's screens (with no brief, ask which screens to look at). Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
