---
name: ground-system
description: Loupe stage 1 — Ground system, part of Discover (also used by Onboard and /loupe:learn-system). Builds (or refreshes) .loupe/system.json and system.md — tokens (colour roles, spacing, radii, type scale, shadows, motion), shared components and their variants, and the written rules — from the code and design docs, then checks them against the values the live app actually renders. Run in Discovery when no model exists or it is stale, and whenever the user says "use our design system".
user-invocable: false
disable-slash-command: true
---

# Design system

Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` → *Ground · System*. Show the progress line `Loupe · System — reading tokens and components` when called directly; inside Discover it is part of that step and has no line of its own.

The critique is only as good as its yardstick. This stage writes the yardstick down, from evidence, so every finding can say *which rule* it breaks.

## 1. Read the declared system (code and docs)

Start from `node "${CLAUDE_PLUGIN_ROOT}/scripts/discover.mjs" .` (token sources ranked by custom-property count, Tailwind `@theme` files, theme configs, component folders, design docs) and `node "${CLAUDE_PLUGIN_ROOT}/scripts/research.mjs" --detect-stack .` (detects third-party design systems / UI libraries such as shadcn/ui, Radix UI, Tailwind CSS, MUI, Angular Material, Chakra, Mantine, Ant Design, Polaris, Carbon, Fluent UI, Vuetify, daisyUI, Ionic). Then look, in this order, and record where each fact came from (for the token file *format*, see designtokens.org in `docs/references.md`):

- **UI library / design-system docs** — when `--detect-stack` finds a UI library or design system, pull in its official documentation, theming/token conventions, and component APIs (from the detected `docs`/`theming`/`components` URLs or docs search) and record them in `system.json` → `libraries` so Critique and Fix always use the library's native primitives and tokens instead of fighting it.

- **Design docs** — the profile's `designDoc`, `DESIGN.md`, `docs/design*`, `STYLEGUIDE*`, Storybook docs (`*.mdx`). Extract every *rule* ("one primary button per group", "labels in sentence case", "never colour as the only signal") verbatim with its source line.
- **Tokens** — CSS custom properties (`:root`, `@theme`, `[data-theme]`), `tailwind.config.*` (`theme.extend`), `theme.ts`/`tokens.json`/Style Dictionary output, CSS-in-JS theme objects. Capture: colour *roles* (background, surface, text, muted, border, accent, danger, success, warning) with values per theme; the spacing scale; radii; type scale (size / line-height / weight); shadows; motion durations and easings; breakpoints.
- **Words** — the product's own name for each main thing (project, workspace, run), from the menu, the docs and the types. Two names for one thing: record the one users see most, and note the other as drift.
- **Deliberate style** — anything `tells` would flag that is a choice here (capitals in the brand, a gradient, monospace labels). Record it under `rules` with its source, so it isn't reported on every run. No source: ask the user, don't assume.
- **Page container** — the shared width and side padding pages use.
- **Components** — the shared folder (profile `components`; `components/ui`, a kit or design-system package). For each: name, variants and sizes (from `cva`/props), and what it's for. Note the form, button, dialog and table primitives especially — they decide most findings.

## 2. Read the rendered system (live)

On two or three representative screens (one dense, one form, one dialog), sample what is actually drawn:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" styles .loupe/system-sample-<screen>.json
```

Every colour (normalised to hex), font size, weight, line height, radius, spacing value and shadow in view, counted, with an example selector each.

## 3. Reconcile and write

- Values used often but **not declared** → candidate tokens (note them) or drift (findings later).
- Declared tokens **never used** → mention, don't act.
- Where code and docs disagree, the code that ships wins for "what is"; the doc wins for "what should be" — record both.

Write **`.loupe/system.json`** (machine-readable — `cdp.mjs styles --tokens` reads `spacing`, `radii`, `fontSizes`, `colors`):

```json
{
  "updated": "2026-12-14",
  "sources": ["DESIGN.md", "src/styles/tokens.css", "src/components/ui/button.tsx"],
  "colors": ["#0b0f17", "#e8ebf2", "#8b93a7", "#22d3ee"],
  "roles": { "text": "#e8ebf2", "muted": "#8b93a7", "accent": "#22d3ee", "danger": "#ef4444" },
  "spacing": [0, 2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 40, 48],
  "radii": [6, 8, 12, 16],
  "fontSizes": [11, 12, 12.5, 13, 14, 16, 20],
  "weights": [400, 500, 600, 700],
  "shadows": ["0 8px 24px rgba(0,0,0,.35)"],
  "components": { "Button": ["primary", "ghost", "danger"], "Dialog": [], "Field": [] },
  "container": { "maxWidth": 1200, "paddingInline": 24 },
  "terms": { "project": "a customer's workspace; never \"workspace\" in the UI" },
  "rules": [{ "rule": "One solid button per group", "source": "DESIGN.md:42" }]
}
```

…and **`.loupe/system.md`**: the same as one page a human can read — principles, the scales, the component inventory, the words, the rules with sources, and a short *drift* list (values in use that aren't on a scale).

Refresh when the token files or design doc change (compare `updated` with their mtimes). Never edit the project's own design files from here — that's Fix's job, and only when approved.
