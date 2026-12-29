# CLAUDE.md — Loupe

Loupe is a **dual-provider visual design & UI QA plugin** for **Claude Code** and **Google Antigravity** (Node 22+, zero npm dependencies).

See [`AGENTS.md`](AGENTS.md) for the full repository layout and cross-provider rules, [`docs/expert.md`](docs/expert.md) for how Loupe reviews (tasks, challenge pass, severity, what a finding must say), and [`docs/pipeline.md`](docs/pipeline.md) for the stage-by-stage file contract.

---

## 1. The 5-Step Public Slash Commands

Only 5 numbered commands are surfaced in `/loupe:` (all other 45 skills have `user-invocable: false` + `disable-slash-command: true` and are invoked automatically by natural language):

| Command | Step |
| --- | --- |
| `/loupe:1-start` | Once per project: guided project brief, target screens, design system, profile, and the app as a booklet |
| `/loupe:2-research` | For a redesign or a new app only: detect project UI library docs (`research.mjs --detect-stack .`), know where to look (`--where`), study 2–4 products whole at all target sizes (menus, sections, footers, subpages), write what each part teaches (`--check`) + plan |
| `/loupe:3-design` | Marks, redraws and other layouts on the booklet's pages (no app code); a page is checked by itself once its marks are done |
| `/loupe:4-check` | A full review on request: screenshots, 9-axis critique, WCAG 2.2 AA a11y, per-size fit/controls/health sweeps; findings land on the pages (read-only) |
| `/loupe:5-build` | Build approved pages, findings and marks into the code, `compare` until the app matches (it then checks the page again), diff against the last run |

---

## 2. Complete Tool Matrix (`${CLAUDE_PLUGIN_ROOT}/scripts/`)

Always call Loupe's built-in scripts rather than ad-hoc commands:

| Stage | Script | Invocation |
| --- | --- | --- |
| Discover | `discover.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/discover.mjs" . --json <run>/discover.json` |
| Discover / Fix | `patterns.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/patterns.mjs" <conventions\|examples> ...` |
| Discover / Handoff | `owners.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/owners.mjs" <files...> --repo . --json <run>/owners.json` |
| Discover / Gallery | `app.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/app.mjs" <check\|list\|init>` · `scope <run> [--group <name>]… [--all]` (the whole app as one list, `.loupe/app.json`; the board is `gallery.mjs .loupe --app`) |
| Gallery | `screens.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/screens.mjs" . [--group <name>]… [--sizes WxH,…] [--flat]` (a clean picture of every screen and what opens in it, no marks → `.loupe/screens/`) |
| Design | `book.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/book.mjs" <copy [project]\|read\|wait\|done U1 "what changed"\|edits\|system\|build\|compare\|check\|hook> [.loupe]` (the booklet: the app as pages to mark, redraw, approve and build, `/book` in the gallery) |
| Research / System | `research.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/research.mjs" --detect-stack .` · `--where [need]` · `<urls...> --for "<screens>" --pages 5` · `--check` (a reference isn't studied until it exits 0) |
| Review / Fix | `cdp.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" <launch\|pages\|nav\|reload\|wait\|viewport\|shot\|inventory\|click\|key\|type\|measure\|eval\|styles\|a11y\|mark\|close>` |
| Review | `scroll.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/scroll.mjs" <list\|capture> ...` |
| Review / Critique / Explain | `components.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/components.mjs" sweep <run> <screen-id>` · `standards <run>` · `<map\|states\|usage> ...` |
| Review / Critique | `coverage.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/coverage.mjs" <run> --stage <review\|critique>` (a stage isn't done until it exits 0) |
| Review / Fix | `health.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/health.mjs" <run>/health-<id>.json --reload --seconds 6` |
| Review | `fit.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/fit.mjs" sweep <run> <screen-id>` |
| Review | `controls.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/controls.mjs" ...` |
| Review / Fix | `tells.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/tells.mjs" <run> <screen-id> --viewport 1440x900` (clutter and decoration) |
| Review / Fix | `stress.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/stress.mjs" <run> <screen-id>` (real content: longer text, long words, spacing, 200% zoom) |
| Review | `checkers.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/checkers.mjs" <run> <screen-id>` · `status` · `install` (ask the user first) (Lighthouse (axe, speed, good practice) and IBM Equal Access) |
| Critique / Elicit / Fix | `validate.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/validate.mjs" <run>/findings.json` |
| Summary / Fix | `report.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/report.mjs" <run>/findings.json` |
| Summary / Gallery | `gallery.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/gallery.mjs" .loupe` (opens `http://127.0.0.1:4477/` in Claude Code; routes to sidecar in Antigravity) |
| Elicit / Fix | `feedback.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/feedback.mjs" <read\|wait\|ack> <run>` |
| Clean | `clean.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/clean.mjs" .loupe --keep-gallery` |
| Clean | `finish.mjs` | `node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" .loupe` (the project is done: every run in one, the rest removed; only shows the plan without `--yes`) |

---

## 3. Claude Code Specifics & Dual-Provider Maintenance

- **Showing visuals in Claude Code:** Terminal chat cannot render images — always start `gallery.mjs .loupe` in the background (`http://127.0.0.1:4477/`, or the next port when another project has it: use the address it prints), build `report.html`, and list absolute paths for marked PNGs per [`docs/summary-format.md`](docs/summary-format.md).
- **In Orca** (`ORCA_CLI_COMMAND` is set) with the Loupe plugin approved, the same `gallery.mjs .loupe` opens the Loupe panel in Orca's right sidebar instead and exits. Point the user there, not at `127.0.0.1:4477`. **Send feedback** in it messages this session.
- **Feedback loop:** Always run `feedback.mjs read <run>` at the start of Elicit and each Fix cycle, and `feedback.mjs ack <run>` after applying verdicts/marks/note so the gallery UI updates to **"applied by Loupe"**.
- **Never break Antigravity when editing Loupe:**
  - Edit TypeScript under `src/` (never hand-edit generated `.mjs` files or bundled `assets/mcp-app.html` / `site/page.js`), then run `npm run verify` (`npm run typecheck && npm run build`) and commit the compiled outputs.
  - Keep root `package.json`, `plugin.json`, `rules/AGENTS.md`, and `sidecars/gallery/` in sync with `.claude-plugin/plugin.json`.
  - Any hidden skill must set both `user-invocable: false` and `disable-slash-command: true`.
  - Verify `node bench/feedback.mjs` passes **21/21** after any gallery/report/feedback change, `node bench/coverage.mjs` after any change to the review stages, craft skills, worker or rubric, `node bench/app.mjs` after any change to the app board, a skill or a version, `node bench/finish.mjs` after any change to `finish.mjs` or `clean.mjs`, `node bench/research.mjs` after any change to `research.mjs` or `lib/study.mjs`, `node bench/stack.mjs` after any change to `discover.mjs`, `lib/stack.mjs` or the UI libraries in `research.mjs`, `node bench/system.mjs` after any change to how pages are found, opened or measured, or to the design system's decisions (`lib/system-aims.mjs`), `node bench/book.mjs`, `node bench/path.mjs` and `node bench/check.mjs` after any change to `book.mjs` or `lib/book*.mjs`, `node bench/standards.mjs` after any change to the rubric's A checks, `lib/standards.mjs`, `lib/audit-page.mjs` or `checkers.mjs`, `node bench/update.mjs` after any change to how `gallery.mjs` starts, and `node bench/panel.mjs` after any side-panel change (it covers Orca and Antigravity).
