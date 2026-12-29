---
name: 2-research
description: "For a redesign or a new app: research award-winning UI references online, capture them at your exact target screen size, and write a grounded plan. Not needed for a fix."
argument-hint: "[screen type, aesthetic, or URLs — e.g. dark sidebar inspector, no purple]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Research belongs to a **redesign** or a **new app**. When the request is a fix or a polish, say in one line that it needs none and do it with `loupe:look`, unless the user still wants references.

Use the `loupe:research` skill (`scripts/research.mjs`) to:
1. Detect any design system or UI component library in the project (`research.mjs --detect-stack .`) and pull in its official documentation, component APIs, and theming guides.
2. Know where to look for what this screen needs (`research.mjs --where`), and choose 2–4 products for reasons you can say (never regressing to default presets).
3. Study each one **whole**, across **all target screen sizes**: every section, menu, footer and control, the phone menu, and the pages behind the first. Never one picture of the hero.
4. Write what each part teaches until `research.mjs --check` exits 0, show the parts in chat, and write a grounded plan before touching code.

The request: $ARGUMENTS
