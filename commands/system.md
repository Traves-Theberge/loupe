---
description: Build or refresh Loupe's model of this project's design system (.loupe/system.json + system.md) from the code, the docs and the live app
---

Use the `loupe:system` skill: read the declared design system (docs, tokens, shared components), sample what the live app actually renders with `cdp.mjs styles`, reconcile the two, and write `.loupe/system.json` and `.loupe/system.md`.

Then show the user a short digest: the scales, the component inventory, the rules found (with sources), and the **drift** — values in use that aren't on any scale, each with an example element. Offer to run an audit grounded in it.
