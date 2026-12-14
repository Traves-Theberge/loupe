---
description: Create .claude/loupe.json — the project profile loupe reads (URL, DevTools port, build, routes, safety rules)
---

Write a loupe project profile for this repository at `.claude/loupe.json`, starting from `${CLAUDE_PLUGIN_ROOT}/templates/loupe.json`.

1. Look before asking: `package.json` scripts (dev, build, test, typecheck), the framework and its default port, Electron (`main` + `--remote-debugging-port`), the router's routes, a design doc or tokens file, the component library folder, and anything that must never be touched (env files, server code, generated folders).
2. Fill in what you found. Leave out fields you could not determine rather than guessing.
3. Ask the user only for what you cannot find, in one question: whether loupe may start the app itself (`start.allowed`), and which actions are off limits in this app (`safety.never`, e.g. Save, Send, Pay, Delete) — offer sensible defaults.
4. Add the shots folder (default `.loupe/shots`) to `.gitignore`.
5. Show the user the finished profile and how to run `/loupe:review <screens>`.

If `.claude/loupe.json` already exists, show it and offer to update it instead of overwriting.
