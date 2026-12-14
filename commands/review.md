---
description: Look at part of this app's UI with Loupe — classify the request, then Discovery → Review → Critique → Summary → Elicit (→ Fix)
argument-hint: <screens or request, e.g. "audit settings" or "polish the checkout form">
---

Use the `loupe:loupe` skill for this request:

$ARGUMENTS

Follow it from the top: classify the intent into a mode, name the scope, then run that mode's stages — showing the user the marked screenshots in Summary and asking for direction in Elicit before fixing anything they haven't approved.

If the request is empty, ask the user which screens to look at and what they want (an audit, a polish, a redesign, a specific fix, or a check after a change).
