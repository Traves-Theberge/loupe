---
name: 2-research
description: "Step 2: Research award-winning UI references online, capture them at your exact target screen size, and write a grounded redesign plan."
argument-hint: "[screen type, aesthetic, or URLs — e.g. dark sidebar inspector, no purple]"
---

Use the `loupe:research` skill (`scripts/research.mjs`) to:
1. Detect any design system or UI component library in the project (`research.mjs --detect-stack .`) and pull in its official documentation, component APIs, and theming guides.
2. Discover fresh, domain-matched award-winning UI references online (never regressing to default presets).
3. Capture every reference across **all target screen sizes** (`390x844,768x1024,1440x900`, `--target sidebar`, or `.claude/loupe.json` → `viewports.sizes`), measure per-viewport CSS tokens, embed the reference screenshots in chat, and write a grounded plan before touching code.

The request: $ARGUMENTS
