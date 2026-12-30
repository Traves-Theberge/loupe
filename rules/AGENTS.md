# Loupe — Antigravity Runtime Rules & Complete Tool Matrix

Loupe is shared by **Google Antigravity**, **GitHub Copilot**, and **Claude Code**. This file is always active when the Loupe plugin is enabled in Antigravity. Follow it across all Loupe skills (`skills/*/SKILL.md`), docs (`docs/*.md`), and [`agents/worker.md`](../agents/worker.md). Read [`docs/providers.md`](../docs/providers.md) first when adapting a workflow to the active host.

---

## 1. The 5-Step Public Workflow & Native Intent Routing

Loupe surfaces **5 numbered skills** in exact lifecycle order (all other 45 skills are hidden from `/` via `user-invocable: false` + `disable-slash-command: true` and invoked automatically by the agent). Antigravity exposes them as `/1-start` through `/5-build`; Claude Code uses `/loupe:<name>`.

| Step / Command | User Intent | Routes To | Primary Output in Antigravity Chat |
| --- | --- | --- | --- |
| **`/loupe:1-start`** | Set up Loupe, brief, screens, design system, tokens; the app as a booklet | `loupe:stage-onboard` + `loupe:ground-system` + `loupe:book` | Brief recap + design-system digest + `[Loupe](sidecar://loupe/gallery/)` |
| **`/loupe:2-research`** | Research award-winning apps, gather UI references, make a redesign plan | `loupe:research` (`scripts/research.mjs`) | Detected library docs + each reference studied whole (open menus, sections, footer, phone menu, subpages) across **all target sizes** + Borrow/Avoid table + concrete plan (no code edits) |
| **`/loupe:3-design`** | Do the marks, redraw a page, try another layout, without touching code | `loupe:book` | Changed pages + one sentence per mark + `[Loupe](sidecar://loupe/gallery/)` |
| **`/loupe:4-check`** | Audit, critique, review, check WCAG 2.2 AA accessibility, or see what changed since the last run | `loupe:look` (`audit` / `a11y` / `verify`) | Embedded marked screenshots + per-screen findings table + `[Loupe](sidecar://loupe/gallery/)` |
| **`/loupe:5-build`** | Build approved pages, polish, fix defects, redesign in code | `loupe:book` (*Build it*), `loupe:look` (`polish` / `redesign` / `fix`, then `verify`) | Reads what was approved first → screenshot-checked loop → before → after + fixed / open / regression summary |

**Setup, research and checking are not steps to walk through.** Setup is once per project. Research is for a redesign or a new app, never for a fix. A booklet page is checked by itself when its last mark is done and again when it is built (`book.mjs done` and `compare` say what got worse): fix that, and never ask the user to run a check. `/loupe:4-check` is a full review, when they want one.

**Hidden natural-language utilities** (invoke automatically when asked in plain English):
- `loupe:app` ("show me the whole app", "where do I change this": the live board of every screen at `/app`) · `loupe:a11y` (WCAG 2.2 AA audit) · `loupe:fix` (single defect) · `loupe:gallery` (open side pane) · `loupe:explain` (explain component or `F3`) · `loupe:add-reference` (capture one URL/image) · `loupe:learn-system` (refresh `.loupe/system.json`) · `loupe:handoff` (draft owner note) · `loupe:clean` (close browsers, prune runs).

---

## 2. Complete Loupe Tool Matrix (`scripts/`)

Always use Loupe's built-in zero-dependency Node 22+ scripts (`node "<plugin_root>/scripts/<tool>.mjs" ...`) rather than improvising ad-hoc scripts.

| Stage | Script | Exact Invocation | Purpose / Output |
| --- | --- | --- | --- |
| **Discover** | `discover.mjs` | `node "<root>/scripts/discover.mjs" . --json <run>/discover.json` | Maps frameworks, routes, token files, components, design docs, Storybook |
| **Discover** | `patterns.mjs` | `node "<root>/scripts/patterns.mjs" conventions . --json <run>/conventions.json` · `history "<domain>" . --json <run>/precedent.json` | Extracts house style and historical implementations |
| **Discover** | `owners.mjs` | `node "<root>/scripts/owners.mjs" <files...> --repo . --json <run>/owners.json` | Finds prime developers from `CODEOWNERS` + git history |
| **Discover / Gallery** | `app.mjs` | `node "<root>/scripts/app.mjs" <check\|list\|init> .` · `scope <run> [--group <name>]… [--all]` | The project's whole app as one list (`.loupe/app.json`): checks it, prints it, writes `scope.md` from it. **When the project has one, `scope.md` comes from it** |
| **Gallery** | `screens.mjs` | `node "<root>/scripts/screens.mjs" . [--group <name>]… [--screen <id>]… [--sizes WxH,…] [--flat]` | A clean picture of every screen in the list, and of what a press opens in it (menus, tabs, dialogs, sections), with no marks → `.loupe/screens/` and **Pictures** on the app board. Never presses what could change something; says which it left. |
| **Design** | `book.mjs` | `node "<root>/scripts/book.mjs" <copy [project]\|read\|wait\|done U1 "what changed"\|edits\|system\|hook> [.loupe]` | Copies every screen into `.loupe/book/` as plain pages to mark, draw on and edit (`/book` in the gallery); hands the user's marks to the agent and takes the answers. Never changes the app's code |
| **Research / System** | `research.mjs` | `node "<root>/scripts/research.mjs" --detect-stack .` | Detects 55 UI libraries/design systems (shadcn, Radix, Tailwind, MUI, Angular Material, etc.) and prints official docs/theming URLs |
| **Research** | `research.mjs` | `node "<root>/scripts/research.mjs" <url1> <url2> --for "<screens>" --pages 5` · `--where [need]` · `--check` | Studies each reference whole in its own browser: every section, menu, footer, control, the phone menu and the pages behind it, measured at each size. `--where` says where to look; `--check` must exit 0. `--target sidebar` for `420x900,1440x900` |
| **Review / Fix** | `cdp.mjs` | `node "<root>/scripts/cdp.mjs" <launch\|pages\|nav\|reload\|wait\|viewport\|shot\|inventory\|click\|key\|type\|measure\|eval\|styles\|a11y\|mark\|close>` | Core Chrome DevTools driver (use `"hash:/route"` on Windows/Git Bash; `mark` draws numbered badges + `.json` sidecars) |
| **Review** | `scroll.mjs` | `node "<root>/scripts/scroll.mjs" <list\|capture> ...` | Captures every scroll position of the page and scrollable inner panels |
| **Review / Critique** | `components.mjs` | `node "<root>/scripts/components.mjs" sweep <run> <screen-id>` · `standards <run>` · `<map\|states\|usage> ...` | `sweep`: every control in every state at desktop and mobile, one contact sheet per size. `standards`: the published pattern, keys and rules per kind — read the sources, record the verdict |
| **Review / Critique** | `coverage.mjs` | `node "<root>/scripts/coverage.mjs" <run> --stage <review\|critique>` | Lists every missing size, component state, standard and mobile mark with its command — **a stage isn't done until it exits 0** |
| **Review / Fix** | `health.mjs` | `node "<root>/scripts/health.mjs" <run>/health-<id>.json --reload --seconds 6` | Watches failed network requests, sockets, console errors, and uncaught exceptions (D6 / D8) |
| **Review** | `fit.mjs` | `node "<root>/scripts/fit.mjs" sweep <run> <screen-id>` (or `--viewport 420x900`) | Runs fit, tooltip, and control sweeps across every size in `viewports.sizes` (R6–R10, I6–I10, T7) |
| **Review** | `controls.mjs` | `node "<root>/scripts/controls.mjs" ...` | Safely exercises menus, tabs, disclosures, and filter inputs (never presses guarded actions) |
| **Review / Fix** | `tells.mjs` | `node "<root>/scripts/tells.mjs" <run> <screen-id> --viewport 1440x900` | Measures clutter and decoration (X5, X7, X8, X12, T3, T5, T12); candidates, not verdicts |
| **Review / Fix** | `stress.mjs` | `node "<root>/scripts/stress.mjs" <run> <screen-id>` | Real content on primary screens: text as long as a translation, one long word, the reader's spacing, 200% zoom (I25, T9); puts the page back |
| **Review** | `checkers.mjs` | `node "<root>/scripts/checkers.mjs" <run> <screen-id>` · `status` · `install` | Lighthouse (axe, speed, good practice) and IBM Equal Access; `install` only after the user agrees |
| **Critique / Elicit / Fix** | `validate.mjs` | `node "<root>/scripts/validate.mjs" <run>/findings.json` | Validates schema, rubric IDs, axes, and selectors — **must print `valid` before marking or reporting** |
| **Summary / Fix** | `report.mjs` | `node "<root>/scripts/report.mjs" <run>/findings.json` | Generates `<run>/report.html` (marked images, Fits grid, Before/After wipe slider, References) |
| **Summary / Gallery** | `gallery.mjs` | `node "<root>/scripts/gallery.mjs" .loupe` | Connects the running Antigravity sidecar to `.loupe/` and prints `[Loupe](sidecar://loupe/gallery/)` (or launches standalone browser on port `4477`). With `--app` it also prints the app board's address: **App** in the pane |
| **Elicit / Fix** | `feedback.mjs` | `node "<root>/scripts/feedback.mjs" <read\|wait\|ack> <run>` | Reads verdicts/marks/note (`read`), wakes automatically when the user clicks **Send feedback** (`wait`), and marks `appliedAt` (`ack`) |
| **Fix** | `patterns.mjs` | `node "<root>/scripts/patterns.mjs" examples "<what>" .` · `history "<what>" .` | Finds current and historical repo examples to mirror (prevents S6 regressions) |
| **Cleanup** | `clean.mjs` | `node "<root>/scripts/clean.mjs" .loupe --keep-gallery` | Closes Loupe-launched browsers and prunes old runs while keeping the gallery/sidecar up |
| **Finish** | `finish.mjs` | `node "<root>/scripts/finish.mjs" .loupe` | "I'm done with this project": shows what one kept run would hold and what would go; with `--yes` does it. Skill `loupe:clean` |

---

## 3. Plugin Root (`<loupe-root>`) & Antigravity Tool Mapping

Resolve `<loupe-root>` as the absolute path two levels above the loaded
`skills/<name>/SKILL.md`. The complete cross-provider mapping is in
[`docs/providers.md`](../docs/providers.md).

| Loupe skill reference | Antigravity tool |
| --- | --- |
| `Read` (including PNG/JPEG/WebP shots) | `read_file` |
| `Bash` | `run_command` (PowerShell syntax on Windows; never use `&&` in Windows PowerShell 5.1) |
| `Edit` / `Write` | `edit_file` / `write_file` |
| `Glob` / `Grep` | file/text search tools or `run_command` |
| `AskUserQuestion` | `ask_question` |
| `Skill` (`loupe:<name>`) | `read_file` on `<loupe-root>/skills/<name>/SKILL.md` |
| `Agent` (`loupe:worker`) | `invoke_subagent` with `TypeName: "self"`, `Role: "Loupe Worker"` (passing `<loupe-root>/agents/worker.md`, mode, run folder, user words, `autonomous`, decisions, and `<loupe-root>`) |

---

## 4. Native Antigravity MCP App & Bidirectional Feedback Loop

Loupe ships a native Antigravity **MCP App** (`mcp_config.json` → `scripts/mcp-server.mjs` → `ui://loupe/app.html`, plus fallback sidecar `sidecars/gallery/`):

- **Auto-open Loupe side-by-side with chat:** Call the `loupe_open` MCP tool (server `loupe_loupe`) with `{ root: "<abs-path-to-.loupe>", run: "<run-id>" }` (or `{}` for the latest run). It declares both `aux_pane` (auto-opens next to chat) and `global` (adds **Loupe** directly to Antigravity's left sidebar).
- **Direct bidirectional feedback (`app.sendMessage`):** Users approve/deny findings, draw `U1`..`Un` annotation boxes (`A`), add a general note, and click **Send feedback** — the MCP App saves `<run>/feedback.json` via `loupe_save_feedback` AND calls `app.sendMessage()` to send the feedback straight back into the active conversation automatically.
- **CLI feedback helpers (all providers):**
  - **Read:** `node "<plugin_root>/scripts/feedback.mjs" read <run>`
  - **Acknowledge:** After recording verdicts/marks/note into `findings.json` / `decisions.json`, run `node "<plugin_root>/scripts/feedback.mjs" ack <run>`.

---

## 5. Research & Design-System Grounding Rules

When executing `/loupe:2-research` (or grounding any redesign):
1. **Detect the stack first:** Run `node "<plugin_root>/scripts/research.mjs" --detect-stack .`. If a UI library or design system is detected, pull in its official documentation, component primitives, and theming/token guides so recommendations use native library components instead of custom CSS hacks.
2. **Never regress to default presets:** Actively search the web for fresh, domain-matched award-winning applications fitting the user's screen type and aesthetic constraints (presets are strictly an offline/explicit fallback).
3. **Study whole products, not heroes:** Ask where to look first (`research.mjs --where <need>`), then study each reference at the project's sizes with its menus, sections, footer, phone menu and at least five pages (`research.mjs <urls...> --for "<screens>" --pages 5`). Open the parts, write what each teaches under `learned` in `ref.json` with `borrow` and `avoid`, and go on only when `research.mjs --check` exits 0.

---

## 6. Returning Screenshots & Structured Reports Directly in Antigravity Chat

Antigravity renders Markdown images, tables, and artifact carousels natively. Whenever Loupe completes **Research**, **Summary**, **Verify**, **Fix**, or **Onboard**:

1. **Header & quick links:** Run title, mode, severity counts, `[Loupe](sidecar://loupe/gallery/)` pill (when running), and clickable `[report.html](file:///...)` link.
2. **Embed screenshots directly in chat:** Use standard Markdown image syntax with forward-slash `file:///` URIs (`![Settings › Workspace — 1440](file:///C:/path/to/.loupe/runs/<run>/marked/settings-1440.png)`), wrapped with:
   - What works (1–2 bullets)
   - Structured findings or reference comparison table (`ID | Severity | Rubric | Finding | Recommended Fix` or `Reference | Screen Sizes & Tokens | Borrow | Avoid`)
   - Per-size fit/control status when a sweep ran
3. **Before → After proof (Fix / Verify):** Embed both before (`marked/<screen>-<w>.png`) and after (`shots/<screen>-c<N>-<w>.png`) screenshots right under the fixed findings.
4. **Large runs (3+ screens) or redesign plans:** Also write a Markdown artifact (copying PNGs into `<artifactDir>/loupe-<run>/` or `<artifactDir>/refs/` first so `carousel` slides render natively).
5. **Human-first output:** Never dump raw JSON/CLI logs or hide screenshots behind plain backticked paths.

---

## 7. Safety & Verification Guardrails

- Never press **Save / Submit / Delete / Send / Pay / Connect / Restart / Wake** (or `safety.never` labels), never toggle real settings, never type into live message boxes, never commit/push/deploy, and never edit `protectedPaths`.
- Never mark a finding `fixed` from code edits alone — always re-capture and visually verify on a fresh screenshot.
- Never report an invalid `findings.json` — `validate.mjs` must pass first.
