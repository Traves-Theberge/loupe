---
name: research
user-invocable: false
disable-slash-command: true
description: Research UI references in depth — know where to look, study whole products (menus, sections, footers, subpages, phone menus) across all target screen sizes, pull in official design-system/UI-library docs when the project uses one, measure tokens, and write a grounded plan.
argument-hint: "[screen type, aesthetic, or URLs — e.g. dark sidebar inspector, no purple]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Loupe — research

The request: $ARGUMENTS

Contract: `<loupe-root>/docs/pipeline.md` → *Ground · References* & `loupe:ground-references`. `research` = `node "<loupe-root>/scripts/research.mjs"`.

Show the progress line `Loupe · Research — checking the stack, then studying <n> products whole` (`summary-format.md` §0).

## 1. Detect the project's Design System / UI Library & pull its official docs

Always inspect the project first:

```
node "<loupe-root>/scripts/research.mjs" --detect-stack .
```

- If the project uses a design system or UI component library (e.g. **shadcn/ui, Radix UI, Tailwind CSS, Material UI, Angular Material, Chakra UI, Mantine, Ant Design, Vuetify, Polaris, Carbon, Fluent UI, daisyUI, Ark UI, Ionic**):
  - **Pull in its official documentation, component APIs, and theming/token guides** (via the detected `docs` / `theming` / `components` URLs, web search, or documentation MCP tools like Context7 if available).
  - Ground every recommendation in the library's **native primitives, variants, and design tokens** — never propose custom CSS hacks that fight the library or duplicate components it already ships.
  - Record the library's docs & token rules in your plan (and in `.loupe/system.json` if running `ground-system`).
  - For a domain question not answered there, search the framework/library's official domain guide, the standards body, or the project's saved references. Record each page actually opened as `{ url, learned }`. Do not research from generic examples when a primary source exists.
- Whether or not a library is detected, run `patterns.mjs examples` for the current implementation and `patterns.mjs history` for its evolution. Historical precedent explains why the project looks and behaves this way; it does not override the library or a current standard.
- If the evidence is still missing, state the gap explicitly, perform a narrow web search for current primary references, and save the strongest result. Recommendations without a cited answer remain labelled as Loupe judgement rather than being presented as a standard.

## 1b. Research the components and the standards, not only the look

A redesign fails on its buttons and menus before it fails on its hero. For the screens in the request:

1. List the interactive components: `node "<loupe-root>/scripts/components.mjs" sweep <run> <screen-id>` when the app runs (else from the code), and look at the sheets it makes.
2. `node "<loupe-root>/scripts/components.mjs" standards <run>` (or `standards button tab select …` without a run) gives the published pattern, keys, states and sources for each. Open them, and the project library's page for each component, and note `{ url, learned }`.
3. Look at how two or three strong design systems solve the ones that matter most (https://component.gallery/components/), and write one line per component: *what it is now → what the standard and the best examples do → what to change*.
4. Load `loupe:craft-components` and the craft skills the request touches (usability, simplicity, navigation, data, typography, layout, colour, accessibility, responsive, forms, motion, content) and use their thresholds in the plan.

The plan follows `loupe:craft-redesign`: job, what to keep, inventory, anchor, structure, sizes, states, and the look last. It starts from the **tasks** (the brief's `tasks`; which steps it removes or makes clearer), then has a **Components** table and a line for **each target size** — phone first.

## 2. Know where to look

Say what you need before you search: a whole flow, a menu, a table, an empty screen, a typeface. Then:

```
node "<loupe-root>/scripts/research.mjs" --where            # every need
node "<loupe-root>/scripts/research.mjs" --where navigation # one
```

It gives the best first place, searches that work, and sources. Then:

- URLs the user gave come first. Otherwise choose **2–4 products**, each for a reason you can say: one people use for the same job, one that is best at the hardest part of this screen, one from outside the category.
- **Galleries point the way; study the product itself.** A gallery shows one picture, often of a marketing page.
- **To see a real app without an account**, study its help pages, changelog, templates or live demo. Its home page is an advert for it.
- Search with your own web search tool. The built-in `--preset` lists are for when there is no web.
- Public pages only: never sign in, and never get round a paywall or a check for people. When a site turns Loupe away, choose another.

## 3. Study each one whole

```
node "<loupe-root>/scripts/research.mjs" <url1> <url2> <url3> --for "<screens>" --pages 5
```

A reference is never one picture of the hero. For each address this takes the whole page and cuts it into header, sections and footer; opens every menu in the header, and the phone menu; takes its controls at rest and pointed at, and tabs and sections that unfold; and does the same for `--pages` more pages, those matching `--for` first, then product, pricing, help, changelog and sign-up. It measures type by its job, colours, radii, gaps and widths at each size.

- Sizes come from the profile, else phone, tablet and desktop. A side panel: `--target sidebar`.
- About a minute for each site. Run it in the background and carry on with section 1b.
- Everything is in `.loupe/references/<slug>/`: `index.html` to look through, `study.json` for the list, one folder for each page. *without …* in the output says what a site doesn't have.
- Pages it chose badly: run it on the better address with a `--slugs` of its own.

## 4. Look at the parts, and write down what each teaches

Open the pictures of the parts that matter to the request, at phone and desktop; at least the header, one open menu, a section, the footer, and two other pages. In `ref.json`:

- `learned`: `[{ "picture": "home/menu-product-12-1440x900.png", "note": "four columns by task, each link with a line that says what it does" }]`. What it does and why it works, with a number where there is one.
- `borrow` and `avoid`: what this project should take, and what it should not, each specific enough to build from.

```
node "<loupe-root>/scripts/research.mjs" --check
```

**Research isn't done until this exits 0.** It names a part that was not taken, or taken and not looked at. Then propose what this project's design system should take from it, one line for each value or rule, with the reason and the address. It is a proposal: the user agrees or not at `/system`, or tells you (`system agree S1`, `system drop S1`).

```
node "<loupe-root>/scripts/book.mjs" system set "Card corners" --was 16px --to 4px --from research --why "flat, tight lists fit more" --source <url>
node "<loupe-root>/scripts/book.mjs" system set "Menus" --to "Group by task, never more than seven in a group" --from research --why "…" --source <url>
```

Then compare across references: put the same part of each side by side (all menus, all footers), and say what the good ones share.

## 5. Present references visually & propose a concrete plan

- **In Antigravity:** Embed the parts that matter directly in chat (an open menu, a section, a footer, at phone and desktop: `![Linear, Product menu (1440x900)](file:///...)`) wrapped in a structured comparison table (`Reference | Screen Sizes & Tokens | Borrow | Avoid`), include the **detected UI library / design-system documentation links** that the plan will build on, and present concrete redesign directions or an actionable plan artifact (copying PNGs into `<artifactDir>/refs/` if creating a Markdown artifact with a `carousel`). Surface `[Loupe](sidecar://loupe/gallery/)` when the sidecar is running.
- **In Claude Code:** Connect/open the gallery (`/refs`) and give the structured comparison table, detected library docs, clickable file paths, and concrete redesign plan.

Never touch application source code during `research` — stop after presenting the grounded references, library docs, and plan so the user can approve a direction before implementation.
