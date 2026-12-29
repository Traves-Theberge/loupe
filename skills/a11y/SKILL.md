---
name: a11y
user-invocable: false
disable-slash-command: true
description: Check a web UI's accessibility with Loupe — measured WCAG 2.2 AA checks on every screen (contrast, accessible names, alt text, target size, keyboard focus order and visibility, structure), marked in your browser. Use when asked about accessibility, contrast, keyboard or screen-reader support. Triggers — "check accessibility", "is this accessible", "contrast check", "keyboard navigation", "WCAG audit".
argument-hint: "[screens — e.g. checkout and sign-up]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **a11y** mode — the mode is decided, so skip classification — on:

$ARGUMENTS

If no screens were given, use the brief's screens (with no brief, ask which screens to look at). Everything else — staging, grounding, the reporting format, safety — is as `loupe:look` describes.
