# Loupe

**Autonomous visual QA and UI polish for Claude Code.** Loupe looks at your running app the way a designer would — through real screenshots — then fixes what it sees, and looks again.

```
render → screenshot (desktop + mobile) → critique → fix → reload → screenshot … until clean
```

Each cycle it captures the live UI through the Chrome DevTools Protocol, reads every screenshot, and critiques it on seven axes:

1. **Layout & alignment** — grids, overlaps, stray horizontal scroll, spacing rhythm, dead space
2. **Typography & hierarchy** — sizes, truncation, whether the primary action stands out
3. **Colour, contrast & polish** — WCAG AA, token consistency, radii, shadows, breathing room
4. **Responsiveness & clipping** — cut-off, cramped or squashed elements
5. **Intent & completeness** — against your request and earlier feedback
6. **Over-complexity** — more controls, boxes, lines or helper text than the job needs
7. **Dead behaviour** — buttons that do nothing, wrong counts, unreachable states

Then it plans concrete fixes, applies them, checks the console for new errors, and goes again — 3 to 5 cycles — before reporting per iteration with before/after findings and the final screenshots.

## Install

```text
/plugin marketplace add Traves-Theberge/loupe
/plugin install loupe@loupe
```

(The repo is private: your GitHub credentials must be able to read it.)

## Use

```text
/loupe:init                         # write .claude/loupe.json for this project (optional)
/loupe:review settings page         # run the loop on some screens
/loupe:review make the checkout form cleaner and simpler
```

Or ask for it in conversation — "use the loupe agent on the onboarding flow".

## Requirements

- Node 22+ (the helper uses built-in `fetch` and `WebSocket`; no dependencies).
- A Chromium-based target with a DevTools port:
  - **Web apps:** run your dev server; Loupe can open a browser for you with `cdp.mjs launch <url>`.
  - **Electron:** start it with `--remote-debugging-port=9222`.
  - **An existing Chrome:** start it with `--remote-debugging-port=9222`.

## Project profile — `.claude/loupe.json`

Optional, but it makes Loupe faster and safer. See [`templates/loupe.json`](templates/loupe.json):

| Field | What it's for |
| --- | --- |
| `url`, `cdp.port`, `cdp.page` | Where the app is and which DevTools page to drive |
| `start.command`, `start.allowed` | How to start the app — and whether Loupe may (default: it asks you) |
| `build`, `reload` | How changes reach the screen (`reload` after a build, or hot reload) |
| `verify` | Typecheck / test / build commands to run before finishing |
| `designDoc`, `components` | The design rules and shared components it must follow and extend |
| `viewports` | Desktop and mobile sizes (default `1440x900`, `390x844`) |
| `routes` | Screens and how to reach them |
| `safety.never`, `safety.protectedPaths` | Actions it must never trigger, files it must never touch |
| `cycles` | Min / max loop iterations |

## Safety

Loupe works against live apps, often with real data. By default it never presses Save / Submit / Delete / Send / Pay, never toggles real settings, never types into live message boxes, never starts or restarts your app unless the profile allows it, and never commits or pushes. It fills forms only in unsaved create dialogs and cancels them, and deletes screenshots that capture secrets.

## The helper — `scripts/cdp.mjs`

Usable on its own:

```text
node scripts/cdp.mjs [--port 9222] [--page TEXT] <command>
  launch <url> [--headless]        open a browser with DevTools on --port
  pages                            list debuggable pages
  nav <url | #hash>                navigate
  wait "<js condition>" [ms]       poll until truthy
  reload                           reload and wait for load
  shot <file.png> [WxH] [--full]   screenshot at an emulated viewport
  eval "<js>"                      evaluate in the page
  errors [seconds] [--reload]      console errors and exceptions (exit 1 on error)
  overflow                         elements past the viewport or clipped
```

`LOUPE_PORT`, `LOUPE_PAGE` and `LOUPE_BROWSER` set the defaults.

## Layout

```
.claude-plugin/plugin.json        plugin manifest
.claude-plugin/marketplace.json   lets this repo be added as a marketplace
agents/loupe.md                   the agent: the loop, the critique, the report
commands/review.md                /loupe:review
commands/init.md                  /loupe:init
scripts/cdp.mjs                   DevTools helper
templates/loupe.json              project profile template
```

## License

MIT
