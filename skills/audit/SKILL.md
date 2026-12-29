---
name: audit
user-invocable: false
disable-slash-command: true
description: Audit a web UI — real screenshots, 9-axis critique, and numbered visual marks without changing code.
argument-hint: "[screens — e.g. settings and billing]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **audit** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no screens were given, use the brief's screens (with no brief, ask which screens to look at). Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
