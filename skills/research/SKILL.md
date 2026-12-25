---
name: research
user-invocable: false
disable-slash-command: true
description: Research award-winning UI references online, capture them across all target screen sizes, pull in official design-system/UI-library docs when the project uses one, measure tokens, and write a grounded plan.
argument-hint: "[screen type, aesthetic, or URLs — e.g. dark sidebar inspector, no purple]"
---

# Loupe — research

The request: $ARGUMENTS

Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` → *Ground · References* & `loupe:ground-references`. `research` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/research.mjs"`.

Show the progress line `Loupe · Research — checking stack, discovering references, and capturing all target sizes` (`summary-format.md` §0).

## 1. Detect the project's Design System / UI Library & pull its official docs

Always inspect the project first:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/research.mjs" --detect-stack .
```

- If the project uses a design system or UI component library (e.g. **shadcn/ui, Radix UI, Tailwind CSS, Material UI, Angular Material, Chakra UI, Mantine, Ant Design, Vuetify, Polaris, Carbon, Fluent UI, daisyUI, Ark UI, Ionic**):
  - **Pull in its official documentation, component APIs, and theming/token guides** (via the detected `docs` / `theming` / `components` URLs, web search, or documentation MCP tools like Context7 if available).
  - Ground every recommendation in the library's **native primitives, variants, and design tokens** — never propose custom CSS hacks that fight the library or duplicate components it already ships.
  - Record the library's docs & token rules in your plan (and in `.loupe/system.json` if running `ground-system`).

## 1b. Research the components and the standards, not only the look

A redesign fails on its buttons and menus before it fails on its hero. For the screens in the request:

1. List the interactive components: `node "${CLAUDE_PLUGIN_ROOT}/scripts/components.mjs" sweep <run> <screen-id>` when the app runs (else from the code), and look at the sheets it makes.
2. `node "${CLAUDE_PLUGIN_ROOT}/scripts/components.mjs" standards <run>` (or `standards button tab select …` without a run) gives the published pattern, keys, states and sources for each. Open them, and the project library's page for each component, and note `{ url, learned }`.
3. Look at how two or three strong design systems solve the ones that matter most (https://component.gallery/components/), and write one line per component: *what it is now → what the standard and the best examples do → what to change*.
4. Load `loupe:craft-components` and the craft skills the request touches (usability, simplicity, navigation, data, typography, layout, colour, accessibility, responsive, forms, motion, content) and use their thresholds in the plan.

The plan follows `loupe:craft-redesign`: job, what to keep, inventory, anchor, structure, sizes, states, and the look last. It starts from the **tasks** (the brief's `tasks`; which steps it removes or makes clearer), then has a **Components** table and a line for **each target size** — phone first.

## 2. Discover 2–4 strong, domain-matched exemplars (do NOT regress to defaults)

- If the user gave URLs, capture those.
- Otherwise, **actively search the web** (`search_web` / web search) for genuinely award-winning, best-in-class public applications, design systems, or live UI showcases that match the user's **specific domain, screen type, and constraints** (e.g., Apple Design Award winners, Awwwards / Godly / Mobbin exemplars, or top products in their exact category).
- **Never lazily fall back to the built-in `--preset` list** — presets are strictly an offline fallback or for when the user explicitly asks for them.
- Prefer products people use for this job over award galleries, which mostly show marketing pages; borrow structure and behaviour before looks (`loupe:ground-references`).
- Public pages only — never sign in, never bypass paywalls or CAPTCHAs.

## 3. Capture across ALL relevant screen sizes

Never evaluate a responsive app at only one viewport. Match the capture viewports to every size the app actually targets:

- **Full responsive web app (default):** `--target responsive` (`390x844,768x1024,1440x900`) or `--target all` (`390x844,768x1024,1280x800,1440x900`) — or omit `--target` to automatically use `.claude/loupe.json` → `viewports.sizes`.
- **Sidebar / IDE side pane:** `--target sidebar` (`420x900,1440x900`) so you inspect both narrow panel ergonomics and full desktop layout.
- **Phone-only / Tablet-only / Custom:** `--target mobile` (`390x844`), `--target tablet` (`768x1024`), or `--viewports <WxH>,<WxH>,...`.

Run in one command (isolated headless browser on port `9333`, never touching the user's app):

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/research.mjs" <url1> <url2> <url3> --viewports 390x844,768x1024,1440x900 --for "<screens>"
```

## 4. Look at every captured viewport & synthesize Borrow / Avoid

- **Read the captured screenshots across every target viewport** (`390x844.png`, `768x1024.png`, `1440x900.png`, or `420x900.png`) — pay special attention to **how the reference adapts across breakpoints** (navigation collapse, column shifts, typography scaling, spacing rhythm, sticky actions).
- Update each `.loupe/references/<slug>/ref.json` with specific, measurable **borrow** and **avoid** traits anchored in both visual inspection and `styles-<vp>.json` tokens.

## 5. Present references visually & propose a concrete plan

- **In Antigravity:** Embed the captured reference screenshots directly in chat (`![Name (390x844)](file:///...)`, `![Name (1440x900)](file:///...)`) wrapped in a structured comparison table (`Reference | Screen Sizes & Tokens | Borrow | Avoid`), include the **detected UI library / design-system documentation links** that the plan will build on, and present concrete redesign directions or an actionable plan artifact (copying PNGs into `<artifactDir>/refs/` if creating a Markdown artifact with a `carousel`). Surface `[Loupe](sidecar://loupe/gallery/)` when the sidecar is running.
- **In Claude Code:** Connect/open the gallery (`/refs`) and give the structured comparison table, detected library docs, clickable file paths, and concrete redesign plan.

Never touch application source code during `research` — stop after presenting the grounded references, library docs, and plan so the user can approve a direction before implementation.
