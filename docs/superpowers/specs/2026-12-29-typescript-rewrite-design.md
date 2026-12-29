# Loupe Full TypeScript Rewrite & Antigravity Verification — Design Spec

**Date:** 2026-12-29  
**Baseline:** `main` @ `aeb43fd` (Loupe `0.29.0`)  
**Status:** Draft for review

---

## 1. Purpose & Success Criteria

Rewrite Loupe's entire JavaScript codebase into strict TypeScript — covering all Node modules (`scripts/`, `scripts/lib/`, `sidecars/gallery/`, `orca/`, `bench/`, `site/build.mjs`) and browser client scripts (`assets/mcp-app.html`, `site/page.js`) — while guaranteeing first-class compatibility with **Google Antigravity** alongside **Claude Code** and **Orca**.

### Success Criteria

1. **100% TypeScript source of truth:** Every `.mjs` module and browser client script is authored in strict TypeScript under `src/`.
2. **Zero runtime dependencies:** `typescript`, `@types/node`, and `esbuild` live strictly in `devDependencies`. End users running Loupe on Node 22+ never need `npm install` or a build step.
3. **Zero breaking changes to host manifests or skills:** `plugin.json`, `mcp_config.json`, `sidecars/gallery/sidecar.json`, `.claude-plugin/plugin.json`, `orca-plugin.json`, and all 50 skills continue to invoke the existing `.mjs` and HTML paths.
4. **Targeted fixes landed cleanly:** The four review bugs/hardening items (`--at` CLI arg parsing, `400` on malformed JSON in `book-server`, `/__root` path validation, dynamic MCP version) are fixed with tests, and the densest multi-statement one-liners in `stack.mts`, `book-server.mts`, and `checkers.mts` are made readable.
5. **All verification gates pass:** `npm run typecheck`, `npm run build`, `node --check` on all emitted `.mjs` files, all `bench/*.mjs` suites (including `bench/panel.mjs` 181/181 across Antigravity MCP and Orca), `node --test orca/worker.test.mjs`, and live Antigravity MCP App + sidecar checks.
6. **Automated CI:** `.github/workflows/ci.yml` verifies typechecking, build freshness (`git diff --exit-code`), syntax checks, and `bench/` tests on PRs and pushes to `main`.

---

## 2. Architecture: Repository Layout & Build Pipeline

### 2.1 Source-to-Output Mirror (`src/` → in-place runtime paths)

| Source (`src/`) | Compiler / Bundler | Emitted Runtime Output (committed) |
| --- | --- | --- |
| `src/scripts/*.mts` (25 CLI scripts) | `tsc -p tsconfig.json` | `scripts/*.mjs` |
| `src/scripts/lib/*.mts` (44+ lib modules + `types.mts`) | `tsc -p tsconfig.json` | `scripts/lib/*.mjs` |
| `src/sidecars/gallery/server.mts` | `tsc -p tsconfig.json` | `sidecars/gallery/server.mjs` |
| `src/orca/worker.mts`, `src/orca/worker.test.mts` | `tsc -p tsconfig.json` | `orca/worker.mjs`, `orca/worker.test.mjs` |
| `src/bench/**/*.mts` (24 benches + `demo/` + `lib/`) | `tsc -p tsconfig.json` | `bench/**/*.mjs` |
| `src/site/build.mts` | `tsc -p tsconfig.json` | `site/build.mjs` |
| `src/tools/build-web.mts` | `tsc -p tsconfig.json` | `tools/build-web.mjs` |
| `src/web/mcp-app.template.html` + `src/web/mcp-app.ts` | `esbuild` (`tools/build-web.mjs`) | `assets/mcp-app.html` |
| `src/web/site-page.ts` | `esbuild` (`tools/build-web.mjs`) | `site/page.js` |

**Why `.mts` for Node sources:** Under `module: "NodeNext"` and `moduleResolution: "NodeNext"`, `tsc` compiles `*.mts` directly to `*.mjs`, preserves `#!/usr/bin/env node` shebangs, and resolves relative `./foo.mjs` imports against `./foo.mts` with no rename step or `"type": "module"` ambiguity.

**Why compiled outputs are committed:** Antigravity loads Loupe from a git clone or junction (`~/.gemini/config/plugins/loupe`), Claude Code installs from the git marketplace, and Orca installs directly from the repo — none of these hosts run `npm install && npm run build`. Committing compiled artifacts guarantees zero-friction installation and zero runtime dependencies.

### 2.2 Package & Compiler Configuration

- **`package.json`:**
  - `private: true`
  - `engines: { "node": ">=22.0.0" }`
  - `dependencies`: none (omitted)
  - `devDependencies`: `typescript`, `@types/node`, `esbuild`
  - Scripts:
    - `typecheck`: `tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.web.json`
    - `build:node`: `tsc -p tsconfig.json`
    - `build:web`: `node tools/build-web.mjs`
    - `build`: `npm run build:node && npm run build:web`
    - `verify`: `npm run typecheck && npm run build`
- **`tsconfig.json` (Node 22+):**
  - `target: "ES2023"`, `lib: ["ES2023"]`, `module: "NodeNext"`, `moduleResolution: "NodeNext"`
  - `rootDir: "./src"`, `outDir: "."`
  - `strict: true`, `noFallthroughCasesInSwitch: true`, `noImplicitOverride: true`, `skipLibCheck: true`, `isolatedModules: true`
  - `include: ["src/**/*.mts"]`, `exclude: ["src/web/**"]`
- **`tsconfig.web.json` (Browser scripts):**
  - `target: "ES2022"`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `module: "ESNext"`, `moduleResolution: "Bundler"`
  - `strict: true`, `noFallthroughCasesInSwitch: true`, `noEmit: true`, `skipLibCheck: true`
  - `include: ["src/web/**/*.ts"]`
- **`tools/build-web.mjs`:**
  - Uses `esbuild.build({ entryPoints: ['src/web/mcp-app.ts'], bundle: true, format: 'iife', target: 'es2022', write: false })` and injects the bundled script into `src/web/mcp-app.template.html` at a dedicated `<!-- LOUPE_APP_SCRIPT -->` marker, writing `assets/mcp-app.html`.
  - Uses `esbuild.build({ entryPoints: ['src/web/site-page.ts'], bundle: true, format: 'iife', target: 'es2022', outfile: 'site/page.js' })`.
- **`.gitignore`:** Add `node_modules/` and `*.tsbuildinfo` (do **not** ignore emitted `.mjs`, `assets/mcp-app.html`, or `site/page.js`).

---

## 3. Type Architecture & Shared Contracts

### 3.1 Shared Domain Types (`src/scripts/lib/types.mts`)

Centralize Loupe's file and wire contracts in `src/scripts/lib/types.mts`:

- **Reviews & Findings:** `Severity` (`'high' | 'medium' | 'low'`), `Axis`, `FindingStatus`, `Finding`, `ScreenEntry`, `FindingsDoc`, `RunMeta`, `RunSummary`, `RunProgress`.
- **Feedback & Annotations:** `MarkKind` (`'issue' | 'idea' | 'keep'`), `VerdictDecision` (`'approve' | 'deny'`), `MarkBox`, `UserMark`, `Verdict`, `FeedbackDoc`, `SaveFeedbackInput`, `SaveFeedbackResult`.
- **Panel & Wire Payloads:** `ImagePayload`, `ScreenPayload`, `ReferencePayload`, `ProjectEntry`, `RunPayload`, `McpRequest`, `McpResponse`, `McpToolResult`, `OrcaHostApi`.
- **App Board, Booklet & Design System:** `AppList`, `AppScreen`, `BookManifest`, `BookPageEntry`, `BookMark`, `BookPlan`, `DesignSystem`, `LoupeProfile`.
- **CDP & Checkers:** `CdpConnection`, `CdpTarget`, `FitReport`, `HealthReport`, `CheckersReport`, `StackDetectionResult`.

`src/web/mcp-app.ts` imports types directly via `import type { ... } from '../scripts/lib/types.mjs'`, keeping the browser inspector UI and Node MCP/Orca backends locked to the same protocol schema at compile time.

### 3.2 Strictness, Error Handling & Serialized Browser Functions

- **No `any` escape hatches** in domain logic. Use `unknown` for `JSON.parse`, HTTP bodies, CDP `Runtime.evaluate` values, and `catch (err: unknown)` blocks, paired with small type guards and a shared `errorMessage(err: unknown): string` helper.
- **Serialized browser functions:** Loupe injects several functions into live pages or sandboxed booklet iframes via `.toString()` (e.g., `inside.toString()` in `book-inside.mts`, `askIbm.toString()` in `checkers.mts`, `PAGE_HELPERS` in `cdp-connect.mts`). Compiling with `target: "ES2023"` ensures `tsc` strips type annotations cleanly without emitting external TypeScript helper calls into serialized functions. Every `.toString()` injection site is verified by the `bench/` suites.

---

## 4. Targeted Fixes Included in the Rewrite

All existing public CLI flags, HTTP endpoints, file formats, and `bench/` contracts remain unchanged, with five targeted improvements folded in:

1. **`gallery.mts` CLI positional `root` parsing:** Skip the value following `--at` in addition to `--port` when locating the positional `.loupe` path (using `args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--port' && args[i - 1] !== '--at')`).
2. **`book-server.mts` malformed JSON handling:** Wrap `JSON.parse(await readBody(...))` in `try/catch` inside `posted()` and return `400 Bad Request` (matching `gallery.mts`'s `/feedback` and `/__root` endpoints) instead of letting a `SyntaxError` bubble to `500`.
3. **`gallery.mts` sidecar `/__root` hardening:** Require the resolved path in `POST /__root` to have `basename(resolved) === '.loupe'` (or point to an existing directory containing Loupe state) and reject arbitrary non-Loupe directories, while preserving Antigravity host-proxy origins (`plugin://`, `vscode-webview://`) and CLI loopback calls.
4. **`mcp-server.mts` dynamic version:** Read `serverInfo.version` from `plugin.json` (matching `gallery.mjs`) instead of hardcoding `'0.29.0'`.
5. **Readability cleanup:** Expand the densest multi-statement one-liners in `stack.mts`, `book-server.mts`, and `checkers.mts` into readable multi-line TypeScript with explicit types and identical runtime behavior.

---

## 5. Incremental Migration Waves

Each wave must leave the repository in a fully passing state (`npm run typecheck && npm run build` + relevant `bench/` suites green) before moving to the next wave:

1. **Wave 0 — Toolchain & Types:** Create `package.json`, `tsconfig.json`, `tsconfig.web.json`, `tools/build-web.mjs`, `.gitignore`, and `src/scripts/lib/types.mts`. Install devDependencies and confirm baseline build/tests.
2. **Wave 1 — Core Libraries (`src/scripts/lib/*.mts`):** Migrate all 44 `scripts/lib/` modules bottom-up (leaf helpers → `cdp-connect`, `app-data`, `orca` → `app-*`, `book-*`, `system-*`, `study`). Verify: `bench/stack.mjs`, `bench/standards.mjs`, `bench/look.mjs`, `bench/coverage.mjs`, `bench/finish.mjs`.
3. **Wave 2 — CLI Scripts (`src/scripts/*.mts`):** Migrate all 25 CLI scripts (`cdp`, `report`, `gallery`, `mcp-server`, `book`, `app`, `research`, `checkers`, `fit`, `controls`, `components`, `coverage`, `discover`, `feedback`, `finish`, `health`, `owners`, `patterns`, `render-assets`, `screens`, `scroll`, `stress`, `tells`, `validate`, `clean`) with the targeted fixes from Section 4. Verify: `bench/feedback.mjs`, `bench/app.mjs`, `bench/book.mjs`, `bench/check.mjs`, `bench/path.mjs`, `bench/system.mjs`, `bench/screens.mjs`, `bench/update.mjs`.
4. **Wave 3 — Host Integrations (`src/sidecars/`, `src/orca/`, `src/site/`):** Migrate `sidecars/gallery/server.mts`, `orca/worker.mts`, `orca/worker.test.mts`, and `site/build.mts`. Verify: `bench/panel.mjs` (181/181) and `node --test orca/worker.test.mjs`.
5. **Wave 4 — Browser Client Scripts (`src/web/`):** Extract `assets/mcp-app.html`'s inline JS into `src/web/mcp-app.ts` + `src/web/mcp-app.template.html` and migrate `site/page.js` into `src/web/site-page.ts`, wired through `tools/build-web.mjs`. Verify: `bench/panel.mjs`, `bench/look.mjs`, and `node site/build.mjs`.
6. **Wave 5 — Bench & Demo Suite (`src/bench/`):** Migrate all 24 `bench/*.mjs` (plus `bench/demo/`, `bench/lib/`) to `src/bench/**/*.mts`. Verify the complete suite.
7. **Wave 6 — Antigravity End-to-End Verification & CI:** Execute the Antigravity verification checklist (Section 6) and add `.github/workflows/ci.yml`.

---

## 6. Antigravity Verification & CI

### 6.1 Antigravity Verification Checklist

1. **Plugin & Junction Integrity:** Verify `plugin.json`, `mcp_config.json`, `sidecars/gallery/sidecar.json`, and `rules/AGENTS.md` are valid and resolve cleanly via `~/.gemini/config/plugins/loupe`.
2. **MCP App Protocol (`scripts/mcp-server.mjs`):**
   - Run automated stdio JSON-RPC checks for `initialize` (asserting dynamic version matches `plugin.json`), `tools/list`, `resources/read` (`ui://loupe/app.html`), `loupe_open`, `loupe_get_run`, `loupe_save_feedback`, and `loupe_list_projects`.
   - Invoke the live `loupe_open` MCP tool inside Antigravity to confirm the side pane / MCP App renders with zero console errors.
3. **Sidecar Server (`sidecars/gallery/server.mjs`):**
   - Launch with `ANTIGRAVITY_SIDECAR_WEB_PORT` set; verify `/__status`, `POST /__root` (accepts valid `.loupe`, rejects arbitrary paths), `/book`, `/app`, `/system`, `/runs`, and `node scripts/fit.mjs --viewport 420x900` (`clean: true`).
4. **Cross-Host Regression:** Confirm `bench/panel.mjs` passes 181/181 across both Antigravity MCP and Orca hosts, and `node --check` passes across all emitted `.mjs` files.

### 6.2 GitHub Actions CI (`.github/workflows/ci.yml`)

Run on `push` to `main` and all `pull_request` events (Ubuntu, Node 22):
- `npm ci`
- `npm run typecheck`
- `npm run build`
- `git diff --exit-code` (ensures committed `.mjs`, `assets/mcp-app.html`, and `site/page.js` never drift from `src/`)
- Syntax check (`node --check` on all emitted `.mjs`)
- Non-browser/unit `bench/` tests (`bench/stack.mjs`, `bench/standards.mjs`, `bench/coverage.mjs`, `bench/finish.mjs`, `bench/look.mjs`, `node --test orca/worker.test.mjs`)
