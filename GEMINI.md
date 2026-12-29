# GEMINI.md — Loupe

Loupe is a **native Google Antigravity plugin + sidecar UI extension** (also shared with Claude Code and GitHub Copilot; Node 22+, zero runtime dependencies).

- **Complete runtime rules & 25-script Tool Matrix:** [`rules/AGENTS.md`](rules/AGENTS.md) (always loaded when the Loupe plugin is active) and [`AGENTS.md`](AGENTS.md).
- **Stage-by-stage file contract:** [`docs/pipeline.md`](docs/pipeline.md).

---

## Key Antigravity / Gemini Rules

1. **5-step numbered workflow:** In Antigravity surface `/1-start`, `/2-research`, `/3-design`, `/4-check`, `/5-build` (Claude Code uses the `/loupe:` namespace). Keep all other 45 skills hidden (`user-invocable: false` + `disable-slash-command: true`) and invoke them automatically from natural language.
2. **Always use Loupe's built-in scripts (`scripts/*.mjs`):**
   - Research & library docs: `node "<plugin_root>/scripts/research.mjs" --detect-stack .` + `research.mjs --where <need>` (where to look) + `research.mjs <urls...> --for "<screens>" --pages 5` (studies each reference whole: sections, open menus, footer, phone menu, subpages) + `research.mjs --check` (must exit 0) (never regress to default presets; pull official docs for detected UI libraries).
   - Live capture & checks: `cdp.mjs`, `scroll.mjs`, `components.mjs` (`sweep`, `standards`), `coverage.mjs`, `health.mjs`, `fit.mjs`, `controls.mjs`, `discover.mjs`, `patterns.mjs`, `owners.mjs`, `validate.mjs`, `report.mjs`, `clean.mjs`, `finish.mjs` (the project is done).
   - The whole app: `app.mjs check|list|init|scope` on `.loupe/app.json`, and `gallery.mjs .loupe --app` for the live board (**App** in the sidecar).
   - Sidecar & bidirectional feedback: `gallery.mjs .loupe` (auto-routes to `[Loupe](sidecar://loupe/gallery/)`) + `feedback.mjs read|wait|ack <run>`.
3. **Return screenshots directly in chat:** Always embed captured screenshots, marked PNGs, reference images, and before → after pairs inline (`![caption](file:///...)`) wrapped in structured Markdown tables, alongside `[Loupe](sidecar://loupe/gallery/)` when the sidecar is running.
4. **Windows PowerShell:** Use PowerShell syntax in `run_command` (no `&&` in Windows PowerShell 5.1) and pass hash routes as `"hash:/route"`.
5. **Verification before claiming done:** Edit TypeScript under `src/`, then run `npm run verify` (`npm run typecheck && npm run build`), `node --check scripts/*.mjs`, `node bench/feedback.mjs` (21/21), and `node scripts/fit.mjs --viewport 420x900` on sidecar UI changes (`clean: true`).
