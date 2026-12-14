---
name: gallery
description: Open Loupe's live gallery in the browser — the newest run's marked screenshots and findings, every past run, and your references. Use when the user wants to see Loupe's screenshots, findings or report again. Triggers — "show me the screenshots", "open the Loupe gallery", "show the report again".
---

Start the gallery if it isn't running, in the background: `node "${CLAUDE_PLUGIN_ROOT}/scripts/gallery.mjs" .loupe` — it opens `http://127.0.0.1:4477/`, and says "already running" if it is. It shows the newest run's stepper (`run.json` → `stage`, `steps`) above its shots, marks and findings. Then tell the user, one line each: the gallery URL, `/runs` for every run, `/refs` for references, and the newest run's `report.html` path. If no browser can open here, give the report path and say why.
