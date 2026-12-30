<p align="center">
  <img src="assets/banner.png" alt="Loupe. See every screen of your app. Mark it. Redraw it. Fix it." width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.31.2-345a3d?style=flat-square&labelColor=1c1e1c" alt="Version 0.31.2">
  <img src="https://img.shields.io/badge/node-22%2B-345a3d?style=flat-square&labelColor=1c1e1c" alt="Node 22 or later">
  <img src="https://img.shields.io/badge/dependencies-0-345a3d?style=flat-square&labelColor=1c1e1c" alt="No dependencies">
  <img src="https://img.shields.io/badge/license-MIT-345a3d?style=flat-square&labelColor=1c1e1c" alt="MIT license">
</p>

# Loupe

**Loupe is the design studio for your app**, whether it is years old or you started it this morning. Every screen becomes a page in a booklet. Make targeted changes or edits to any of them. Mark it, redraw, approve, and Loupe builds it into your code and compares the two until they match.

It is a plugin for **Claude Code**, **GitHub Copilot**, and **Google Antigravity**, with a side panel in **Orca**. It works with anything that runs in Chrome: React, Vue, Svelte, Angular and plain HTML; Streamlit, Gradio, Dash and Django in Python; Blazor, Laravel, Rails and Phoenix; Electron and Tauri. [All it knows by name](docs/frameworks.md).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/page-dark.png">
  <img src="assets/readme/page-light.png" alt="A page of the booklet. An area of the app is drawn around, and what should change is being written beside it. An earlier mark is answered: night colours, and the city in large type." width="100%">
</picture>

[Website](https://traves-theberge.github.io/loupe/) | [The booklet](#the-booklet) | [The design system](#the-design-system) | [Install](#install) | [How it goes](#how-it-goes) | [Reviews](#reviews) | [The side panel](#the-side-panel) | [Safety](#safety) | [For contributors](#for-contributors)

## The booklet

Loupe copies your app screen by screen, with the menus and dialogs that open from each one. The copy is safe to change: your code stays as it is until you say **Build**.

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/cover-dark.png">
  <img src="assets/readme/cover-light.png" alt="The booklet's cover, with the app's name and its contents: Tonight, A gig, Venues and Tickets">
</picture>
<b>The whole app, in order.</b> Places, screens, and what opens from each.
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/phone-dark.png">
  <img src="assets/readme/phone-light.png" alt="The same page of the booklet at phone size">
</picture>
<b>Every size.</b> Desktop, phone, and the sizes you choose.
</td>
</tr>
</table>

| Tool | Key | What it does |
| --- | --- | --- |
| **Edit** | `E` | Click anything to change it. A small toolbar opens beside it. Double-click words to rewrite them, drag to move or resize |
| **Add** | `A` | Put in a heading, text, button, picture or shape, in your app's own look. Drop your own pictures on the page, or replace one that is there |
| **Draw** | `D` | Draw around an area and say what should change |
| **Preview** | `V` | Click through the pages as you would the app |

- **For new apps too.** Loupe looks at how the best apps do it and brings you ideas (`/loupe:2-research`). Once your first screen is up, click it and start designing.
- **Your marks go to your agent.** Press **Redraw** and it redraws the page and answers each one. Not quite right? Say so on the mark.
- **It checks itself.** Each redrawn page is measured against the original at desktop and phone size. You only hear about what got worse.
- **It stays true to your app.** Save a file and its page updates. **Refresh** takes them all again.
- **Nothing is lost.** Undo, redo, and a look at the original are always there.

### The app, live

The same screens also open live on one board: `gallery.mjs .loupe --app`. It shows one screen or a whole group at any size, reloads when you save, and says what is still open on each. The list of screens is `.loupe/app.json`, which Loupe makes from your routes.

## The design system

Loupe goes to every page your app links to, opens every menu, submenu and dialog, and measures what all of it is made of: colours, type, spacing, corners, shadows and components, each with a picture and where it is used. It is under **System**, beside the booklet.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/system-dark.png">
  <img src="assets/readme/system-light.png" alt="The design system of a gigs app: its old and new headers and menus side by side, and the four posters it found as a component" width="100%">
</picture>

It keeps up with you:

- **What you change** on a page is listed with the mark it was drawn for. Approve the page and it is decided. Build it and it is in the app.
- **What research finds** is a proposal, with its reason and source. You agree or you don't.
- **What you decide** in your own words holds for the whole app. **Apply** has your agent draw it for you to approve.

## Install

You need Node 22 or later, Chrome or Edge, and your app running on your computer.

**Claude Code**

```text
/plugin marketplace add Traves-Theberge/loupe
/plugin install loupe@loupe
```

**GitHub Copilot CLI**

```bash
copilot plugin marketplace add Traves-Theberge/loupe
copilot plugin install loupe@loupe
```

**Orca**, for the side panel beside Claude Code. Orca lists the access it asks for and prints the command that approves it.

```bash
orca plugin install Traves-Theberge/loupe
```

**Google Antigravity**, from a clone of this repository:

```bash
# macOS and Linux
ln -s "$(pwd)" ~/.gemini/config/plugins/loupe
```

```powershell
# Windows
New-Item -ItemType Junction -Path "$env:USERPROFILE\.gemini\config\plugins\loupe" -Target (Get-Location)
```

Then, with your app running, open your project and invoke Loupe. Claude Code
uses the plugin namespace:

```text
/loupe:1-start
```

In GitHub Copilot and Antigravity, the same public skill is `/1-start`; all
three hosts also route a plain-language request such as "set up Loupe for this
project" to it. The remaining public skills are `2-research`, `3-design`,
`4-check`, and `5-build`.

Loupe asks a few questions, copies your app and opens the booklet.

## How it goes

Most days you only need **design, then build**.

| Command | When | What happens | Changes your code |
| --- | --- | --- | --- |
| `/loupe:1-start` | Once per project | Learns your app, its design system and its screens, and makes the booklet | No |
| `/loupe:2-research` | For a redesign or a new app | Looks at how the best products do it, on every size, and brings you ideas to pick from | No |
| `/loupe:3-design` | Any time | You mark and edit pages, Loupe redraws them, you approve | No |
| `/loupe:4-check` | When you want a full review | Looks at every screen, size and control, and puts what it finds on the pages | No |
| `/loupe:5-build` | When you have approved something | Builds it in your code's own patterns, and compares until the app matches the page | Only what you approved |

You can also just ask:

- "This button overflows on mobile. Fix it."
- "Check the accessibility of the sign-in page."
- "Show me the whole app."
- "Make the settings page feel more like Linear."
- "I'm done with this project, clean up Loupe."

## Reviews

A full review walks your users' main tasks, tries the controls at every screen size you care about, and judges each screen on nine things: layout, typography, colour, responsiveness, controls, complexity, dead ends, your design system and accessibility (WCAG 2.2 AA). Each finding is lettered on the page, with why it matters and how to fix it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/findings-dark.png">
  <img src="assets/readme/findings-light.png" alt="A page of the booklet with three findings on it. The first, No gig on a page for finding gigs, is open, with Fix it and Leave it" width="100%">
</picture>

Press **Fix it** to turn a finding into a mark, or **Leave it**, and Loupe remembers that you chose to. Every finding rests on a numbered check in [the rubric](docs/rubric.md), your own design system or a product you like. [How Loupe reviews](docs/expert.md) has the rest.

## The side panel

<table>
<tr>
<td width="42%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/panel-dark.png">
  <img src="assets/readme/panel-light.png" alt="The side panel: a finding on its screenshot, its fix, and Approve and Deny">
</picture>
</td>
<td valign="top">

Loupe sits beside your chat in **Orca** and **Antigravity**.

- **Follows your work.** It shows the newest review and updates as it goes. In Orca it changes project when you do.
- **Quick to answer.** Approve or deny each finding, or draw a note on the screenshot.
- **Back to the right chat.** **Send** gives your answers to the agent that asked.
- **Opens the booklet** in your browser, at the page you choose.

| Key | |
| --- | --- |
| `J` `K` | Next and previous finding |
| `Y` `N` | Approve, deny |
| `A` | Draw a note |
| `C` | Before and after |
| `Z` | Undo |

Without a side panel, the same review opens in your browser.

</td>
</tr>
</table>

## Safety

Loupe is made to look at real apps with real data in them.

- **Your code changes only when you approve.** Loupe never commits, pushes or deploys.
- **It doesn't press what matters.** Save, Delete, Send, Pay and the like are never clicked, nor anything you add to the list.
- **It is served only on your computer.** The booklet and reviews are in a `.loupe` folder in your project. Your agent sees them, as it sees your code.
- **It leaves your app alone.** It doesn't start or restart it unless you allow it.

When a project is finished, ask Loupe to clean up. It shows what stays and what goes before it removes anything, and keeps what a later change will need.

## For contributors

Loupe has **zero runtime dependencies**: end users need no packages to install. All 25 scripts under `scripts/` are compiled ESM Node modules (`src/` holds the strict TypeScript sources for `scripts/`, `scripts/lib/`, `sidecars/`, `orca/`, `bench/`, `site/`, and browser client bundles under `src/web/`), and each script explains itself with `--help`. Five skills are commands. All other 45 specialized, utility, pipeline, and maintainer skills are hidden from `/` and start from plain English.

When developing Loupe itself (devDependencies: `typescript`, `@types/node`, `esbuild`):

```bash
npm install
npm run typecheck    # strict check on Node (tsconfig.json) and browser (tsconfig.web.json)
npm run build        # emits .mjs from src/**/*.mts and bundles src/web/ into assets/mcp-app.html + site/page.js
npm run verify       # typecheck + build
```

| Read | For |
| --- | --- |
| [AGENTS.md](AGENTS.md) | How the repository is laid out, and the rules for both hosts |
| [docs/pipeline.md](docs/pipeline.md) | Every stage, script and file |
| [docs/rubric.md](docs/rubric.md) | The numbered checks |
| [docs/frameworks.md](docs/frameworks.md) | What Loupe knows about each framework |
| [CHANGELOG.md](CHANGELOG.md) | What changed |

<details>
<summary><b>The scripts</b></summary>

| For | Scripts |
| --- | --- |
| The app and its booklet | `app.mjs`, `book.mjs`, `screens.mjs`, `discover.mjs`, `patterns.mjs`, `owners.mjs` |
| Research | `research.mjs` |
| Looking and testing | `cdp.mjs`, `scroll.mjs`, `components.mjs`, `health.mjs`, `fit.mjs`, `controls.mjs`, `tells.mjs`, `stress.mjs`, `checkers.mjs` |
| Findings | `coverage.mjs`, `validate.mjs`, `report.mjs`, `feedback.mjs` |
| What you see | `gallery.mjs`, `mcp-server.mjs` |
| Upkeep | `clean.mjs`, `finish.mjs`, `render-assets.mjs` |

</details>

<details>
<summary><b>The tests</b></summary>

```bash
node bench/book.mjs        # the booklet: copy, mark, send, answer, edit, undo
node bench/path.mjs        # one page, from a finding to the built app
node bench/check.mjs       # the check that runs by itself
node bench/app.mjs         # the whole app on one board
node bench/panel.mjs       # the side panel, in Orca and in Antigravity
node bench/feedback.mjs    # answers, from the page to the agent
node bench/coverage.mjs    # a review that skipped something fails
node bench/research.mjs    # studying a product whole
node bench/stack.mjs       # knowing what a project is made with
node bench/system.mjs      # every page and nested menu, and the design system
node bench/standards.mjs   # all of WCAG 2.2 AA, Lighthouse and IBM Equal Access
node bench/screens.mjs     # a clean picture of every screen
node bench/finish.mjs      # finishing a project
node bench/update.mjs      # a new version takes over from the old
node bench/look.mjs        # Loupe's own colours
orca plugin test .         # the Orca side
```

`node bench/readme.mjs` takes the pictures on this page again.

</details>

## Releases

Release tags are published by [the Release workflow](.github/workflows/release.yml).
The workflow accepts only `v*` tags whose commits are already on `main`. It
repeats the dependency audit, type checks, build, generated-output check,
JavaScript syntax checks, and release benches; verifies every package/plugin
version; extracts the matching `CHANGELOG.md` section; and then creates or
updates the GitHub release.

To rerun an existing release safely:

```bash
gh workflow run release.yml -f tag=v0.31.2
```

## License

[MIT](LICENSE) © Traves Theberge
