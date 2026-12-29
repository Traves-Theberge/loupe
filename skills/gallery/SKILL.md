---
name: gallery
user-invocable: false
disable-slash-command: true
description: Open Loupe's live gallery in Antigravity's side pane, Orca's sidebar or the browser — the newest run's marked screenshots and findings, every past run, and your references. Use when the user wants to see Loupe's screenshots, findings or report again. Triggers — "show me the screenshots", "open the Loupe gallery", "show the report again".
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Start or connect the gallery: `node "<loupe-root>/scripts/gallery.mjs" .loupe` (in the background if starting standalone).

- **In Antigravity** (when the Loupe sidecar is running): `gallery.mjs` automatically switches the sidecar to this workspace's `.loupe/` directory and prints `pane: [Loupe](sidecar://loupe/gallery/)`. Surface the `[Loupe](sidecar://loupe/gallery/)` pill so the user can open/toggle the live side pane in one click, and include the newest run's `report.html` path.
- **In Orca** (when the Loupe plugin is approved): `gallery.mjs` opens the Loupe panel in Orca's right sidebar, prints `loupe gallery (Orca sidebar)` and exits. Tell the user it is there, and give the newest run's `report.html` path. If it starts the browser gallery instead, the plugin isn't installed or approved: say so once, with `orca plugin install Traves-Theberge/loupe`.
- **In GitHub Copilot:** start `gallery.mjs` in the background, then open the printed address in a Browser canvas in the side panel. Open `/book` for the booklet, `/` for reviews, `/app` for the app board, and `/refs` for references. Reuse the existing Loupe canvas instead of opening another one.
- **In Claude Code / standalone browser**: `gallery.mjs` opens the address it prints: `http://127.0.0.1:4477/`, or the next free port when another project's gallery has it (or says "already running" if it is). Tell the user, one line each: the gallery URL, `/runs` for every run, `/refs` for references, and the newest run's `report.html` path. If no browser can open here, give the report path and say why.

For the app itself rather than its screenshots ("show me the whole app"), use `loupe:app`: the same command with `--app`.

In every environment, the gallery shows the newest run's stepper (`run.json` → `stage`, `steps`) above its shots, marks, findings, and interactive Approve / Deny / Annotate / **Send feedback to Loupe** controls.
