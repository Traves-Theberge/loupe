---
name: ground-system
description: Loupe stage 1 — Ground system, part of Discover (also used by Onboard and the learn-system skill). Builds (or refreshes) .loupe/system.json and system.md — tokens (colour roles, spacing, radii, type scale, shadows, motion), shared components and their variants, and the written rules — from the code and design docs, then checks them against the values the live app actually renders. Run in Discovery when no model exists or it is stale, and whenever the user says "use our design system".
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Design system

Contract: `<loupe-root>/docs/pipeline.md` → *Ground · System*. Show the progress line `Loupe · System — reading tokens and components` when called directly; inside Discover it is part of that step and has no line of its own.

The critique is only as good as its yardstick. This stage writes the yardstick down, from evidence, so every finding can say *which rule* it breaks.

## 1. Read the declared system (code and docs)

Start from `node "<loupe-root>/scripts/discover.mjs" .` (token sources ranked by custom-property count, Tailwind `@theme` files, theme configs, component folders, design docs) and `node "<loupe-root>/scripts/research.mjs" --detect-stack .` (detects third-party design systems / UI libraries such as shadcn/ui, Radix UI, Tailwind CSS, MUI, Angular Material, Chakra, Mantine, Ant Design, Polaris, Carbon, Fluent UI, Vuetify, daisyUI, Ionic). Then look, in this order, and record where each fact came from (for the token file *format*, see designtokens.org in `docs/references.md`):

- **UI library / design-system docs** — when `--detect-stack` finds a UI library or design system, pull in its official documentation, theming/token conventions, and component APIs (from the detected `docs`/`theming`/`components` URLs or docs search) and record them in `system.json` → `libraries` so Critique and Fix always use the library's native primitives and tokens instead of fighting it.

- **Design docs** — the profile's `designDoc`, `DESIGN.md`, `docs/design*`, `STYLEGUIDE*`, Storybook docs (`*.mdx`). Extract every *rule* ("one primary button per group", "labels in sentence case", "never colour as the only signal") verbatim with its source line.
- **Tokens** — CSS custom properties (`:root`, `@theme`, `[data-theme]`), `tailwind.config.*` (`theme.extend`), `theme.ts`/`tokens.json`/Style Dictionary output, CSS-in-JS theme objects. Capture: colour *roles* (background, surface, text, muted, border, accent, danger, success, warning) with values per theme; the spacing scale; radii; type scale (size / line-height / weight); shadows; motion durations and easings; breakpoints.
- **Words** — the product's own name for each main thing (project, workspace, run), from the menu, the docs and the types. Two names for one thing: record the one users see most, and note the other as drift.
- **Deliberate style** — anything `tells` would flag that is a choice here (capitals in the brand, a gradient, monospace labels). Record it under `rules` with its source, so it isn't reported on every run. No source: ask the user, don't assume.
- **Page container** — the shared width and side padding pages use.
- **Components** — the shared folder (profile `components`; `components/ui`, a kit or design-system package). For each: name, variants and sizes (from `cva`/props), and what it's for. Note the form, button, dialog and table primitives especially — they decide most findings.
- **Implemented precedent** — for each shared or domain component, run `node "<loupe-root>/scripts/patterns.mjs" examples "<component domain>" .` to find current call sites and `node "<loupe-root>/scripts/patterns.mjs" history "<component domain>" . --json <run>/precedent-<slug>.json` to see how the repository evolved that pattern. Treat a recent, repeated implementation as stronger evidence than an isolated old example; read the current source and at least one earlier change before calling something a house pattern.
- **Published authority** — `node "<loupe-root>/scripts/components.mjs" standards <kind…>` names the published interaction/accessibility standard. Open the project's library page first, then the standard. If neither answers a domain-specific question, load `loupe:research`, search a primary source (official framework/docs, standards body, design system), and save its URL plus what was learned in `system.json` or a scoped reference. Never invent a source, threshold or library behaviour from memory.

## 2. Read the rendered system (live)

Copying the app into the booklet measures all of it: every page, found by its links too, and everything that opens there, menus inside menus included. It is measured again whenever a page is copied, saved or built. Read it with:

```
node "<loupe-root>/scripts/book.mjs" system .loupe
```

`.loupe/system/found.json` holds all of it (each component's looks, with a picture and the pages it is on), `.loupe/system/changes.json` what changed since, and `/system` in the gallery shows it. No booklet yet: `book.mjs copy` makes one. What it couldn't open (a state behind data, a second role), and an app that can't be copied, sample by hand:

```
node "<loupe-root>/scripts/cdp.mjs" styles .loupe/system-sample-<screen>.json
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
  "libraries": [{ "name": "Radix UI Primitives", "docs": "https://www.radix-ui.com/primitives/docs/overview/introduction", "components": "https://www.radix-ui.com/primitives/docs/components/dialog", "evidence": [{ "url": "https://www.radix-ui.com/primitives/docs/components/dialog", "learned": "focus stays in the dialog and returns to the trigger" }] }],
  "precedent": [{ "query": "dialog editor", "current": ["src/components/ui/dialog.tsx"], "history": ["<commit>: dialog focus return"] }],
  "container": { "maxWidth": 1200, "paddingInline": 24 },
  "terms": { "project": "a customer's workspace; never \"workspace\" in the UI" },
  "rules": [{ "rule": "One solid button per group", "source": "DESIGN.md:42" }]
}
```

…and **`.loupe/system.md`**: the same as one page a human can read — principles, the scales, the component inventory, the words, the rules with sources, and a short *drift* list (values in use that aren't on a scale).

`decided` holds what the user agreed to and the app doesn't do yet; rules with an `aim` came from the user or from research they agreed to. Loupe writes both (`book.mjs system set | agree | drop | done`): never by hand. A finding against a decision is a real one, and the old value is no excuse.

Fields named under `auto` in `system.json` were filled in by the measuring: they say what the app *uses*, not what it *should* use. Go through them, correct them, and take each one you decide on out of `auto`; Loupe then leaves it as it is. The rest it keeps current by itself.

Refresh when the token files or design doc change (compare `updated` with their mtimes). Never edit the project's own design files from here — that's Fix's job, and only when approved.
