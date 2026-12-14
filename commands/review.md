---
description: Run the loupe loop (screenshot → critique → fix) on part of this app's UI
argument-hint: <screens or request, e.g. "settings page" or "make the checkout form cleaner">
---

Run the `loupe` agent (from the loupe plugin) on this request:

$ARGUMENTS

Hand it:
- the request above, verbatim;
- any feedback the user gave earlier in this conversation about these screens;
- whether `.claude/loupe.json` exists here (if not, say so — it will infer, and suggest `/loupe:init`).

If the request is empty, ask the user which screens to look at before starting. When the agent reports, relay its summary: what changed, the final screenshots, what is left, and any decisions it needs from the user.
