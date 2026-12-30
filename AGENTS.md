# AGENTS.md — Loupe

Loupe is a **multi-provider visual design & UI QA plugin** for **Claude Code**, **GitHub Copilot**, and **Google Antigravity** (Node 22+, zero runtime dependencies, Chrome DevTools Protocol).

For the complete Antigravity runtime rules, tool mappings, sidecar bridge, and rich chat output contract, see [`rules/AGENTS.md`](rules/AGENTS.md). For the full stage-by-stage file contract, see [`docs/pipeline.md`](docs/pipeline.md).

---

## 1. The 5-Step Public Workflow

All three hosts expose the same **5 numbered skills** (the everyday path is design, then build; all other 45 skills carry `user-invocable: false` + `disable-slash-command: true` and are invoked automatically by the agent). Claude Code prefixes them with `/loupe:`; Copilot and Antigravity use the skill name directly, for example `/1-start`.

1. `/loupe:1-start` — Project brief, target screens, design-system model, profile, and the app as a booklet; once per project (`skills/1-start/SKILL.md`)
2. `/loupe:2-research` — Detect project UI library/design system docs, search fresh award-winning apps online, capture all target screen sizes, write borrow/avoid + plan; for a redesign or a new app only (`skills/2-research/SKILL.md`)
3. `/loupe:3-design` — Marks, redraws and other layouts on the booklet's pages; no app code changes; each page is checked by itself once its marks are done (`skills/3-design/SKILL.md`)
4. `/loupe:4-check` — A full review on request: live screenshots, 9-axis critique, WCAG 2.2 AA a11y, per-size fit/controls/health sweeps; findings land on the booklet's pages — read-only (`skills/4-check/SKILL.md`)
5. `/loupe:5-build` — Build approved pages, findings and `U1`..`Un` marks into the code, compare the app with each page, which is then checked again by itself, verify against the last run (`skills/5-build/SKILL.md`)

---

## 2. Complete Tool Matrix (`scripts/*.mjs`)

Every script is standalone ESM Node 22+ with zero npm dependencies (`--help` prints usage):

| Script | Stage(s) | Exact Usage | Role |
| --- | --- | --- | --- |
| `discover.mjs` | Discover | `node scripts/discover.mjs . --json <run>/discover.json` | Maps framework, routes, tokens, components, design docs, Storybook |
| `app.mjs` | Discover, Gallery | `node scripts/app.mjs <check\|list\|init> [project]` / `scope <run> [--group <name>]… [--all]` | The project's whole app as one list (`.loupe/app.json`): checks it, prints it, and writes a run's `scope.md` from it |
| `screens.mjs` | Gallery | `node scripts/screens.mjs [project] [--group <name>]… [--screen <id>]… [--sizes WxH,…] [--flat] [--follow]` | A clean picture of every screen in the list, and of what a press opens in it (menus, tabs, dialogs, sections), with no marks → `.loupe/screens/` and **Pictures** on the app board. Never presses what could change something; says which it left |
| `book.mjs` | Design | `node scripts/book.mjs <copy [project]\|read\|wait\|done U1 "what changed"\|edits\|system\|hook> [.loupe]` | Copies every screen into `.loupe/book/` as plain pages to mark, draw on and edit (`/book` in the gallery); hands the user's marks to the agent and takes the answers. Never changes the app's code |
| `research.mjs` | Research, System | `node scripts/research.mjs --detect-stack .` / `--where [need]` / `<urls...> --for "<screens>" --pages 5` / `--check` | Detects 55 UI libraries + official docs; says where to look; studies each reference whole (every section, menu, footer, control, phone menu and subpage, measured at every target size); refuses a study with parts missing or not looked at |
| `cdp.mjs` | All browser stages | `node scripts/cdp.mjs [--port 9222] <launch\|pages\|nav\|reload\|wait\|viewport\|shot\|inventory\|click\|key\|type\|measure\|eval\|styles\|a11y\|mark\|close>` | Core DevTools driver; `mark` draws numbered finding overlays + `.json` sidecars |
| `scroll.mjs` | Review | `node scripts/scroll.mjs <list\|capture> ...` | Captures full-page and scrollable-panel positions |
| `components.mjs` | Review, Critique, Explain | `node scripts/components.mjs sweep <run> <screen-id>` / `standards <run>` / `<map\|states\|usage> ...` | `sweep` captures every kind of control in every state at desktop and mobile with a contact sheet; `standards` writes the published pattern, keys and rules per kind; maps DOM → source, props, call sites |
| `coverage.mjs` | Review, Critique | `node scripts/coverage.mjs <run> --stage <review\|critique>` | Fails while a screenshot, size, component state, standard or mobile mark is missing, and names the command for each |
| `health.mjs` | Review, Fix | `node scripts/health.mjs <out.json> --reload --seconds 6` | Records failed network requests, sockets, console errors, and uncaught exceptions (D6/D8) |
| `fit.mjs` | Review | `node scripts/fit.mjs sweep <run> <screen-id>` / `node scripts/fit.mjs --viewport <WxH>` | Sweeps fit, overflow, truncation, covered bars, tooltips, and controls across all sizes |
| `controls.mjs` | Review | `node scripts/controls.mjs ...` | Safely exercises menus, tabs, disclosures, and filters (respects click guards) |
| `tells.mjs` | Review, Fix | `node scripts/tells.mjs <run> <screen-id> --viewport 1440x900` | Measures clutter and decoration: capitals, labels over headings, separators, stripes, gradients, glows, nested borders, several main buttons, dialogs on dialogs |
| `stress.mjs` | Review, Fix | `node scripts/stress.mjs <run> <screen-id> [--rtl]` | Real content: text as long as a translation, one long word, the reader's spacing, 200% zoom; reports only what that breaks and puts the page back |
| `checkers.mjs` | Review | `node scripts/checkers.mjs <run> <screen-id>` · `status` · `install` | Lighthouse (axe, speed, good practice) and IBM Equal Access, merged with the WCAG requirement each failure breaks. Optional: fetched from npm into `~/.loupe/tools` only after the user agrees, never a dependency |
| `validate.mjs` | Critique, Elicit, Fix | `node scripts/validate.mjs <run>/findings.json` | Validates schema, rubric IDs, axes, and selectors |
| `report.mjs` | Summary, Fix | `node scripts/report.mjs <run>/findings.json` | Builds `<run>/report.html` + provides the shared Architectural Monochrome UI for the gallery & Antigravity sidecar |
| `gallery.mjs` | Summary, Gallery | `node scripts/gallery.mjs .loupe [--port 4477] [--standalone] [--app]` | Auto-routes to running Antigravity sidecar (`POST /__root`) or launches standalone browser gallery on `127.0.0.1:4477`. `--app` opens the app board at `/app`: every screen live, with its playbook and findings |
| `feedback.mjs` | Elicit, Fix | `node scripts/feedback.mjs <read\|wait\|ack> <run>` | Bidirectional feedback CLI: reads verdicts/marks/note, waits for **Send feedback**, and records `appliedAt` |
| `patterns.mjs` | Discover, Fix | `node scripts/patterns.mjs <conventions\|examples\|history> ...` | Learns house style, current examples, and their git history before editing |
| `owners.mjs` | Discover, Handoff | `node scripts/owners.mjs <files...> --repo . --json <run>/owners.json` | Resolves prime developers from `CODEOWNERS` + git history |
| `clean.mjs` | Fix, Clean | `node scripts/clean.mjs .loupe [--keep 5] [--keep-gallery] [--dry-run]` | Closes this project's Loupe browsers (another project's stay open; `--everything` closes all), cleans temp profiles, prunes old runs except those with open findings |
| `finish.mjs` | Clean | `node scripts/finish.mjs .loupe [--yes] [--anyway] [--keep-gallery]` | The project is done: folds every run into one `<stamp>-finished` run (final pictures, open findings, decisions and why), checks it, then removes the rest. Only shows the plan without `--yes` |

---

## 3. Repository Layout & Multi-Provider Rules

```text
src/                          # Strict TypeScript source of truth (.mts for Node -> in-place .mjs; src/web/*.ts -> esbuild)
package.json                  # Zero runtime dependencies; devDependencies only (typescript, @types/node, esbuild)
tsconfig.json                 # Node 22+ strict ESM config (src/**/*.mts -> in-place .mjs)
tsconfig.web.json             # Browser strict TS config for src/web/ (mcp-app.ts, site-page.ts)
plugin.json                   # Copilot + Antigravity plugin manifest
.claude-plugin/               # Claude Code plugin + marketplace manifests
rules/AGENTS.md               # Antigravity always-on plugin runtime rules
orca-plugin.json              # Orca sidebar plugin manifest (its panel is assets/mcp-app.html, shared with Antigravity)
orca/worker.mjs               # Orca plugin worker (compiled from src/orca/worker.mts) + worker.test.mjs
sidecars/gallery/             # Antigravity native auxiliary side-pane extension (sidecar.json + compiled server.mjs)
skills/                       # 5 public numbered commands (1-start..5-build) + 45 hidden internal/utility skills
agents/worker.md              # Autonomous worker prompt (Review, Critique, Fix)
scripts/                      # 25 zero-dependency Node 22+ CLI tools + lib/ (compiled from src/scripts/)
docs/                         # expert.md (who Loupe is when it reviews) · pipeline.md · rubric.md · references.md · frameworks.md · summary-format.md
bench/                        # Deterministic fixtures, feedback.mjs (21 checks), panel.mjs (both panel hosts), panel-host.mjs, tools.mjs, adherence.mjs (compiled from src/bench/)
```

### When modifying Loupe itself

- **Edit TypeScript under `src/`, never hand-edit generated `.mjs` files**, then run `npm run verify` (`npm run typecheck && npm run build`) and commit the updated compiled outputs so every host works directly from a clone with zero install step.
- **Keep zero runtime npm dependencies** (`dependencies` must stay empty; build tools belong in `devDependencies` only) and Node 22+ ESM compatibility across all `scripts/` and `sidecars/`.
- **Preserve multi-provider compatibility:**
  - Keep `package.json`, `plugin.json` (Copilot and Antigravity), `.claude-plugin/plugin.json` (Claude Code marketplace compatibility) and `orca-plugin.json` (Orca) valid and at the same version.
  - `assets/mcp-app.html` (built from `src/web/mcp-app.template.html` + `src/web/mcp-app.ts`) runs in both Orca (`window.orca`) and MCP App hosts; an Orca answer must stay under 1 MiB, so images go through `loupe_get_image`.
  - Hide any non-public skill with **both** `user-invocable: false` (Claude Code) and `disable-slash-command: true` (Antigravity).
  - Scope Antigravity side-pane CSS strictly under `body.sidecar` in `src/scripts/report.mts` so standalone `report.html` and Claude Code's browser gallery stay untouched.
- **Verify before finishing:**
  - `npm run verify` (`npm run typecheck && npm run build`)
  - `node --check scripts/*.mjs` and `node --check sidecars/gallery/server.mjs`
  - `node bench/feedback.mjs` (must pass **21/21**)
  - `node bench/coverage.mjs` after changing `scripts/coverage.mjs`, the stage or `craft-*` skills, the worker or the rubric (all must pass)
  - `node bench/finish.mjs` after changing `finish.mjs`, `clean.mjs` or `scripts/lib/finished.mjs`
  - `node bench/book.mjs`, `node bench/path.mjs` and `node bench/check.mjs` after changing `book.mjs`, `lib/book*.mjs`, `lib/find-text.mjs` or `lib/quiet-tab.mjs`
  - `node bench/system.mjs` after changing `lib/app-find.mjs`, `lib/system*.mjs`, `lib/quiet-tab.mjs` or `lib/book-copy.mjs`
  - `node bench/look.mjs` after changing Loupe's own colours or fonts (`scripts/lib/look.mjs`, the `:root` in `assets/mcp-app.html`), and `node bench/screens.mjs` after changing `screens.mjs`
  - `node bench/app.mjs` after changing the app board (`scripts/app.mjs`, `scripts/lib/app-*.mjs`, `/app` in the gallery) or a version, a skill or a count in these documents (`--part <name>` runs one part)
  - `node bench/own-ui.mjs` serves every screen of Loupe itself, as `.loupe/app.json` lists them: look there (`gallery.mjs .loupe --app`) after a change to the panel, gallery or board, and add a new state to both
  - `node bench/panel.mjs` and `orca plugin test .` after changing the panel, `scripts/lib/app-data.mjs`, `scripts/mcp-server.mjs` or `orca/` (all must pass)
  - `node scripts/fit.mjs --viewport 420x900` against the sidecar UI when changing `scripts/report.mjs` (must report `clean: true`)
