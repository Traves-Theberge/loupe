---
name: 1-start
description: "Set up, once per project: brief, screens and design system, and the whole app as a booklet of pages."
argument-hint: "[optional: update the brief, or start fresh]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


This is setup: once per project.

**GitHub Copilot default:** every time this skill opens the booklet, start
`gallery.mjs .loupe --standalone` if it is not running, open the printed
`/book` address in a Browser canvas in the side panel, and reuse the existing
Loupe canvas instead of opening another one. Fall back to the URL only when a
Browser canvas is unavailable.

**Already set up** (`.loupe/brief.json` and `.loupe/book/book.json` exist): ask nothing. Open the booklet, say in one line that it is ready and what waits in it. Change the brief only when the request says what to change, or says to start over. When only the booklet is missing, make it (2).

1. Use the `loupe:stage-onboard` skill to set Loupe up for this project.
2. Then make the booklet with the `loupe:book` skill (its list of screens first, as `loupe:app` says), open it, and say what the user can do on a page. In GitHub Copilot, opening it means the Browser canvas in the side panel, not only printing a localhost URL.
3. `node "<loupe-root>/scripts/checkers.mjs" status`. If Lighthouse and IBM Equal Access aren't installed, ask once whether to add them (free, from npm, about 120 MB, into `~/.loupe/tools`): reviews then get their second opinion. On a yes, `checkers.mjs install`. On a no, go on; Loupe works without them.

The request: $ARGUMENTS
