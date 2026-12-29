---
name: app
user-invocable: false
disable-slash-command: true
description: Show a project's whole app on Loupe's board — every screen and state in one list, live while files change, with its playbook and Loupe's findings — and say which files a screen comes from. Also writes and updates .loupe/app.json, the list itself. Triggers — "show me the whole app", "show me every screen", "open the app board", "where do I change this", "which file is this screen", "how does this app work", "a picture of every screen", "screenshots of every screen and sub-screen without marks", "add this screen to the list".
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# The whole app

Contract: `<loupe-root>/docs/pipeline.md` → *The whole app*. `app` = `node "<loupe-root>/scripts/app.mjs"`. Run from the project root.

## "Show me the whole app"

1. `app check`. It prints each problem in plain words; fix `.loupe/app.json` until it exits 0. "Guessed from the routes" means there is no list yet: open the board anyway, say that it is a guess, and offer to write the list (below).
2. `node "<loupe-root>/scripts/gallery.mjs" .loupe --app`, in the background. It prints `app board: <address>` and opens it. In Antigravity it is **App** in the Loupe pane; in Orca it opens in the browser, because Orca's panel can't show live pages. The user can open it without you: **Open** beside *The whole app*, behind the panel's back arrow (when the project has a list).
3. Tell the user the address, how many screens in how many groups, and that the **Playbook** link holds the design system, journeys, documents and checks. A link to one screen is `<address>#screen=<id>`; to a group as a grid, add `&view=group`.

The board says when the app isn't running and how to start it. Start it yourself only when the profile's `start.allowed` is true. The board never runs a command: `checks` are text to copy.

## "Get me a picture of every screen"

`node "<loupe-root>/scripts/screens.mjs" .`, with the app running. It takes every screen in the list and what a press opens in it, with nothing drawn on top. `--group` or `--screen` for some, `--sizes 1440x900,390x844` for other sizes, `--flat` for the screens alone. Tell the user how many screens and sub-screens, the path of `.loupe/screens/index.html`, and what it did not open and why. They are also **Pictures** on the board.

## "Where do I change this"

1. Find the screen: `app list` (`--group <name>` for one group), by the name or address the user gives, or the `#screen=<id>` in the link they paste.
2. Its `files` in `.loupe/app.json` are the answer. None there → `node "<loupe-root>/scripts/components.mjs" map` on that screen, or Grep for words seen on it; then add what you found to the screen's `files`, so the next answer is immediate.
3. Answer with the file and line, and the board's link to the screen: it reloads when the file is saved. Changing it is a normal edit, or `loupe:fix` when something is wrong with it.

## Writing the list

`app init` writes `.loupe/app.json` from the routes. It never overwrites one. Then make it true:

- **Place, screen, state.** `group` is a place in the app, `name` the screen as people know it, `state` what it shows. Lines with the same `group` and `name` are one screen; the first is how it usually looks. Never put the state, the theme or "opened by a press" in a name or a group. The same screen in the other theme gets the same `state` and `"theme": "light"` or `"dark"`: `{ "group": "Settings", "name": "Members", "state": "None yet", "path": "/settings/members?state=empty" }`. Each state worth seeing is a line of its own: nothing yet, loading, not answering, one, very many, long names, not allowed, each dialog and step that has an address.
- **`screensFrom`** instead of `screens` when the app already keeps such a list in its page. It is evaluated in the page, in Loupe's own browser, never in Node. `app list --refresh` reads it again.
- **`files`** for each screen: the one or two someone would open to change it. **`watch`**: the folders whose changes reload the board.
- **`playbook`**: documents that exist (controls, API, decisions). **`journeys`**: what people come to do, step by step. **`checks`**: the project's own commands. Never make one up.
- A state with no address can't be on the board. Say which ones are missing; a small `?state=` switch in the app's development build is the user's decision.

Set `"app": ".loupe/app.json"` in `.loupe/profile.json`, run `app check`, and commit the file with the project if the user commits. When a change adds a screen or a state, add its line: a review takes its screens from this list and fails for one it didn't capture.
