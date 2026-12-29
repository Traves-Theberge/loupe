---
name: learn-system
user-invocable: false
disable-slash-command: true
description: Teach Loupe this project's design system — read the tokens, components and design docs, sample what the live app actually renders, and write .loupe/system.json and system.md with the drift. Use when the user says to use their design system, or after tokens or the design doc change. Triggers — "use our design system", "learn our tokens", "refresh the design system".
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:ground-system` skill: read the declared design system (docs, tokens, shared components), sample what the live app renders with `cdp.mjs styles`, reconcile the two, and write `.loupe/system.json` and `.loupe/system.md`.

Show `Loupe · System — reading tokens and components` first. Then show a short digest: the scales, the component inventory, the rules found (with sources), and the **drift** — values in use that aren't on any scale, each with an example element. Offer to run an audit grounded in it.
