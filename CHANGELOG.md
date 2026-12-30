# Changelog

From `git log --oneline`, newest first.

## Unreleased

## 0.31.3 — 2026-12-29

- **Loupe's own screens are now fully responsive.** App-board, booklet, report/gallery, panel, system, and playbook toolbars adapt across desktop, sidebar, tablet, and phone widths with consistent Loupe icons and smooth overflow menus.
- **Small-screen sheets are genuinely dismissible.** Screens, Marks, More, annotation editors, and panel dialogs now provide explicit close controls, click-away, Escape, and focus return; rewrite/comment forms pop over the page instead of squeezing it.
- **Recommendations now follow the full evidence chain.** Loupe detects the project's core UI library, uses its official component and token docs, reads current repository examples plus their git history, and fills genuine gaps with cited primary research instead of inventing a pattern.

## 0.31.2 — 2026-12-29

- **Zoom the app board and booklet previews without changing their real viewport.** Single-screen previews now have Zoom in, Zoom out, percentage, and Fit controls, with scrolling, Ctrl/Cmd+wheel, `+`/`-`/`0` shortcuts, and zoom retained in the page address. Group previews keep their existing fit-to-card view.
- Added a tag-driven GitHub release workflow that validates `main`, repeats CI, checks every version and the matching changelog section, then creates or updates the release. Existing releases can be safely rerun with `workflow_dispatch`.

## 0.31.1 — 2026-12-29

- **Loupe opens in Copilot's side panel by default.** Onboarding, booklet, gallery, app-board, and review flows now open the Browser canvas instead of requiring the user to copy a localhost URL.
- **Canvas reuse is part of the provider contract.** Later gallery and booklet actions navigate the existing Loupe canvas, so Copilot does not accumulate duplicate panels.
- Added release-bench assertions for the Copilot Browser canvas path and automatic booklet opening.

## 0.31.0 — 2026-12-29

- **GitHub Copilot is now a first-class host.** Loupe can be installed from its Copilot marketplace with `copilot plugin marketplace add Traves-Theberge/loupe` and `copilot plugin install loupe@loupe`; the isolated install check discovers and loads all 50 skills.
- **One skill contract, three providers.** Every skill includes the same provider adapter for plugin-root resolution, host-native tools, arguments, worker fallback, and browser or side-panel output. Claude keeps `/loupe:<skill>`; Copilot and Antigravity use `/<skill>`, and all hosts can route plain-language requests.
- **Provider-neutral project profiles.** New projects write `.loupe/profile.json`. Existing `.claude/loupe.json` projects continue to work, while `.loupe/profile.json` wins if both exist.
- **Stricter plugin packaging.** Copilot rejected one unquoted YAML description during the release check; all 50 skill frontmatters now load successfully, and the app bench verifies that the provider adapter and install path cannot regress.
- Loupe stays on its strict TypeScript/Node 22 runtime with **zero runtime npm dependencies**. No per-platform binaries or second implementation are required.

## 0.30.0 — 2026-12-29

- **Rewritten in strict TypeScript from end to end.** All 112 Node modules (`scripts/`, `scripts/lib/`, `sidecars/gallery/`, `orca/`, `bench/`, `site/build.mjs`, `tools/build-web.mjs`) and both browser bundles (`assets/mcp-app.html`, `site/page.js`) now live under `src/` and compile cleanly under TypeScript 7 (`strict`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `@types/node` 22.x) and `esbuild` with **zero runtime dependencies**.
- **Faster, smaller browser bundles.** `assets/mcp-app.html` and `site/page.js` are bundled and minified by `esbuild` with HTML-safe `</script` escaping.
- **Hardened Antigravity sidecar & MCP server.** `scripts/mcp-server.mjs` reads its version dynamically from `plugin.json`; sidecar `POST /__root` rejects non-`.loupe` directories with `400`; `gallery.mjs` adds `referrer-policy: no-referrer` and fixes `--at <page>` CLI argument parsing; `POST /book/*` returns `400` instead of `500` on malformed JSON.
- **Automated CI.** Added `.github/workflows/ci.yml` to enforce `npm audit`, `npm run typecheck`, `npm run build`, compiled-output freshness (`git diff --exit-code`), `node --check`, and the unit/doc bench suites on PRs and pushes to `main`.

## 0.29.0 — 2026-12-29

- **It knows far more by name.** Loupe now recognises Python apps (Streamlit, Gradio, Dash, NiceGUI, Reflex, Panel, Shiny, Django, Flask and more), Blazor, ASP.NET, Laravel, Symfony, WordPress, Rails, Phoenix, and apps in Rust, Go and Java. It finds their pages, and says where they run and how to start them.
- **55 UI libraries, up from 18**, each with its documentation: Base UI, React Aria, HeroUI, Nuxt UI, Quasar, MudBlazor, Filament and others.
- Installed Python packages and build folders are no longer read as part of the project.

## 0.28.0 — 2026-12-29

- **Add things to a page.** **Add** puts in a heading, text, button, picture, box, circle or line. It goes after what is chosen, or into the box that is chosen, and looks like the app's own. Words can be typed at once.
- **Your own pictures.** Upload one, drop it on the page or paste it. **Replace the picture** swaps one in the same frame, for yours or one the app has. Its description is under More settings.
- **A small picture of every page** in the list. They are taken in the background and follow every change.
- Whoever builds the page is told what was added and where each picture is. What was undone is left out.
- **The web page** opens with the whole path, step by step: extract, mark, edit, redraw, approve, build.

## 0.27.0 — 2026-12-29

- **Click anything to change it.** Pages open ready to edit. A small toolbar opens beside what you click: rewrite, text size, bold, colours, align, duplicate, delete, and **Mark it**. Delete, Ctrl+D and undo work as you expect. **Use** is now **Preview**, and **Pick** is part of **Edit**.
- **Plain words.** Mark it, Redraw, Approve. Sizes are Desktop, Tablet and Phone. Everything finer is under More settings.
- **All of WCAG 2.2 AA.** Each of its 55 A and AA requirements now has a check. New to the scan: videos without captions, sound that starts by itself, blocked zoom, pages without a title, and personal fields that can't fill themselves in.
- **Lighthouse and IBM Equal Access.** Where you agree to install them, reviews run both and merge what they find with Loupe's own. They are optional, and nothing is uploaded.
- **A finding says what it rests on**, such as "WCAG 1.4.3: text stands out from its background", on the page, in the report and in the side panel.

## 0.26.0 — 2026-12-29

- **Every page, not only those on the list.** Copying the app follows its links, menus included, and adds the pages it finds to `.loupe/app.json`. Pages alike (`/orders/1`, `/orders/2`) are one. It never follows a link that signs out or changes something. `--listed` keeps to the list.
- **Menus inside menus.** What opens inside a menu, submenu, dropdown or dialog is opened too, up to six levels, by pressing or by pointing.
- **A design system that keeps itself.** Colours, type, spacing, corners, shadows and components are measured on every page and in everything that opens, each look of a component with its picture. It is measured again when a page is saved, copied or built, and says what changed. See it under System in the gallery, or with `book.mjs system`.
- **It follows what you want, too.** What a page changes is listed with the mark it was drawn for. Approve the page and it is decided; build it and it is in the app. Research proposes, and you agree or not. You can decide something yourself on the System page, take it back, and have your agent apply it.
- `.loupe/system.json` gets what is measured where nobody wrote anything. What you wrote is never replaced.
- **A web page**, https://traves-theberge.github.io/loupe/, from `site/`. It is published again when it or its pictures change on `main`.
- **A new README**, led by the booklet, with pictures in light and dark. `node bench/readme.mjs` takes them again.
- **The benchmark is blind.** Fixture comments that named the planted defects are stripped, and reviews load Loupe without its answer keys.
- **New benchmark pages:** a task to walk, three screens that disagree, a cluttered page, and a second page with nothing wrong.
- **Fairer scoring:** equivalent checks count, and real faults nobody planted are listed apart from unexplained findings.
- Fixed: `fit --tooltips` reported an empty error slot under a field as a tooltip that never opens.
- Fixed: `a11y` took the second of two buttons with the same path (cards, rows) for the end of the page. It skipped the focus checks on the rest and hinted at a keyboard trap.
- **A fixing benchmark** (`bench/fix.mjs`): two versions of Loupe improve the same page, and judges who don't know which is which use and compare the results.

## 0.25.0 — 2026-12-29

- **Refresh, everywhere.** A button at the top right of the side panel, the booklet, the app board and the reports. In the booklet it also takes the app's pages again. It turns until all of them are in, and keeps your place and what you wrote.
- **The arrows stay put.** In the booklet they keep their size and their distance from the tools at every window, page and page size.
- Fixed: after an update, opening the booklet or the board again showed the old Loupe, because its server was still running. The new version now takes its place, and an open booklet loads itself again.

## 0.24.0 — 2026-12-28

- **Checking happens by itself.** A page of the booklet is measured beside what it was, at desktop and phone size, once its last mark is done or it was changed by hand, and again when it is built. Only what got worse shows, as findings on the page: Fix it or Leave it. `book.mjs check` does it again after a fix.
- `/loupe:4-check` is the full review, for when you want one. The button in the booklet says Review this page.
- **Research only for a redesign or a new app.** A fix, a polish or a review no longer asks for references.
- **Setup once per project.** Its questions never come again, and a single fix, an accessibility look or a comparison doesn't ask them at all.

## 0.23.2 — 2026-12-28

- Fixed: "The app board did not start: Unknown command" in Orca, for the app board and the booklet. Orca now runs plugins on a program of its own that can't run scripts, so Loupe starts its boards with Node.
- Fixed: in the side panel, a review with nothing left to answer still said "Go on answering". It says Open.

## 0.23.1 — 2026-12-28

- **The booklet shows in the side panel.** Its screens are listed with what is going on in each, and one press opens that page. Every review has a button for it, and once a review has nothing left to answer the panel opens at the booklet.
- In the side panel, finished groups of findings fold while others are left. In a wide panel the tools stand above the picture, and a whole page starts at the top. Short hints fit the narrowest panel.
- A review whose findings are all settled says Done, not Ready to send.
- Fixed: a white flash when going from page to page with the arrows, from tab to tab, and on the app board. What was there stays until the next page is drawn.

## 0.23.0 — 2026-12-28

- **One path for a page:** marked, redrawn, approved, built. One button shows the next step: Send, Approve this page, Build.
- **Findings show on the pages** of the booklet, lettered, where they are. Fix it makes a mark of one, Leave it denies it in its review. "Check this page" asks for a review.
- **Build compares.** `book.mjs build` gives the agent each approved page with what changed and why. `book.mjs compare` holds the app against it at desktop and phone size and names what is off: the element, the value it should have, the value it has. The booklet shows the same after every save.
- **A page that matches is the app again:** its marks are done, its findings fixed, and it follows the app as before.
- **The commands follow the path:** `1-start`, `2-research`, `3-design`, `4-check`, `5-build`. They replace `1-setup`, `3-inspect`, `4-improve` and `5-verify`.
- The review page says whose turn it is and starts with the findings. Runs are now Reviews, listed by day and by what is left to answer.
- Arrows beside the booklet's tools go back and forth through the pages; so do the arrow keys.
- **Drawing is a tool now.** A drawn box stays while you write about it. Drag it, pull its eight handles, or use the arrow keys; it falls in line with what is on the page. Saved boxes can be moved too.
- **Edit by dragging:** pull an element's handles to size it, or drag it to another place among its neighbours. Escape takes a drag back.
- The highlight glides from element to element, follows its corners, shows its size, and stands out on any colour.
- The main button is about the page that is shown: marks sent on another page no longer hold up its check.
- On a phone, the booklet's Marks can be reached, and what you write about stays in sight.
- What another page or a film shows is copied as a picture, not a grey box.
- Fixed: on Windows, closing the gallery left its hidden browser running. Following an app no longer stops while its server restarts.

## 0.22.0 — 2026-12-28

- **The app is shown as places, screens and states.** The booklet and the board list each screen once, with its states and what opens from it below. A light or dark twin is a switch on the page. `app.json` takes `state` and `theme` for this.
- **The side panel has a home:** the review to go on with and its next step, the app (booklet and live board), then other reviews, references and projects. The booklet opens from there.
- The side panel says whose turn it is: Your turn, Ready to send, Sent, Applied.
- Routes are guessed as places too: `/settings/team-members` is Team members in Settings.
- **A new logo and banner:** an L whose foot curls into a lens, in the header, the side panel, the browser tab and the README.
- No Live badge: the booklet and the board only speak up when the app or the gallery stopped.
- What opens in a page is named by its first line of words, without counts and keys.
- Fixed: a slow app was copied and photographed while it still loaded. Loupe now waits for the page's own requests.
- Fixed: a screen that was renamed or left the app's list stayed in the booklet.

## 0.21.0 — 2026-12-27

A look of its own, clean pictures of every screen, and the app board closer at hand.

- **The booklet:** the whole app as pages you can design in, at `/book`. Loupe copies every screen and what opens in it as plain pages. Pick an element or draw around an area and say what should change, or change words, size, colour, space and order yourself. The agent redraws the page and answers beside your mark; undo, and the original, stay a press away. Your code changes only when you ask to build. `book.mjs`, `bench/book.mjs`.
- **The booklet follows your app live.** While it is open, a saved file shows in it by itself, about a second later: the page you are on first, then the rest. A page you redrew is never replaced; it says the app has changed and offers the new version.
- **Marks reach the chat:** to an agent that waits, to your Orca chat, or with your next message in Claude Code. They are saved the moment you add them, and say whether they were sent, are being done, or are done.
- **One curved frame:** header and sidebar are a single surface around the page, in the booklet, the reviews, the app board and the side panel.
- **Squircle corners, dropdown menus and tooltips of its own** everywhere. Tooltips also come up on keyboard focus, show shortcuts as keys, and close with Esc. A browser that can't draw one of these uses its own.
- **Open the board from the side panel:** Open, beside *The whole app* behind the back arrow, in Orca and Antigravity. It opens in your browser, and uses the board that already runs.
- **A new look** for the side panel, review pages, app board and Antigravity's pane: soft greys instead of black, one green, serif titles (Newsreader) over Instrument Sans, in light and dark. The host says light or dark; the colours are Loupe's own. `scripts/lib/look.mjs` holds them and `bench/look.mjs` checks them.
- **Research studies whole products.** It took one picture of the top of a page. Now it takes every section, each menu in the header while open, the footer, controls at rest and pointed at, the phone menu, and five more pages, and measures type, colour and space. `--where` says where to look for what you need; `--check` refuses a study that has gaps or that nobody looked at. It never gives consent, signs in or sends anything.
- **A picture of every screen, without marks:** "get me every screen" runs `screens.mjs`. It also takes what a press opens (menus, tabs, dialogs, sections), and never presses what could change something. Look through them under *Pictures* on the app board, or in `.loupe/screens/`.
- **The grid shows open findings** on each card, in the colour of the worst one, and keeps them up to date.
- **"Show whole group" opens at the screen you were on.**
- **Loupe has a list of its own screens**, 23 of them, served by `bench/own-ui.mjs` on made-up projects.
- Fixed: the panel's header said "Loading the latest run…" when Loupe wasn't answering.

## 0.20.0 — 2026-12-27

Finishing a project.

- **"I'm done with this project"** folds every review into one small one and removes the rest: the final picture of each screen and size, what is still open, what you turned down and why, the files changed, and how to reach each screen. The side panel, gallery, app board and Verify read it like any review, and later runs don't propose again what was turned down.
- **It shows the plan first**, removes nothing until the copy is checked, and stops when answers of yours weren't applied.
- **New:** `finish.mjs` and `bench/finish.mjs`.
- **`clean` keeps to its own project.** It used to close every browser and gallery Loupe had opened on the computer, another project's included.
- **`clean` no longer drops an old review with open findings** or answers not applied yet.
- **`cdp close` says "closed" once the browser has ended.** It used to say so after half a second and forget the browser, which then could never be closed.

## 0.19.0 — 2026-12-25

The whole app on one board.

- **`/app` in the gallery** shows every screen and state of a project in one searchable list: one at a time, or a whole group as a grid, at any of the project's sizes. The address remembers the place.
- **It is live:** a changed file reloads the app at the same place. When the app isn't running, or a page fails, the board says so and how to start it.
- **The playbook** at `/app/playbook`: the design system, journeys, documents, API operations, and checks as text to copy. Opening it never runs a command.
- **Findings on their screens**, with the last review's date, and a link from each finding back to its screen.
- **Reviews use the same list:** `app.mjs scope <run>` writes `scope.md` from `.loupe/app.json`, a long list by group with the choice recorded, and `coverage.mjs` fails for a chosen screen that wasn't captured.
- **New:** `app.mjs` (`check`, `list`, `init`, `scope`), `gallery.mjs --app`, and the hidden skill `loupe:app` for "show me the whole app" and "where do I change this". The side panels say how much of the app was reviewed.

## 0.18.3 — 2026-12-25

The side panel: quick fixes, and the 33 approved findings of its own review checked one by one.

- **A quick fix shows its plan**: each step, its note, and which one is under way. Its screenshots pair up as before and after, and a new result comes up by itself.
- **The state in the header is true**: a finished step no longer pulses as if it were running, a finished run says "Done", and one with unanswered findings says "Ready for you".
- **The shortcuts are one press away**: `?`, or Keys beside Undo.
- **The empty page** shows what will appear instead of a search glyph.
- **Rows answer the pointer** in light themes too, buttons have a visible edge, and titles get two lines on narrow panels.
- **Sizes in words, widest first**: "Phone 320, scrolled" instead of "320-s1". References have readable names.
- **Opening another review takes the keyboard along.**
- **`research.mjs` works in a project whose profile names its page**, and names a reference after the site.

## 0.18.2 — 2026-12-25

The side panel, checked with 0.18's own `stress.mjs` and `tells.mjs`.

- **A review opens on its next question, in view.** With many answers given it used to open at the top, with the current finding out of sight.
- **The list stays where you left it** after a look at the other reviews, or after drawing.
- **The header gives the review's state its own place**, on the right, and long project names can be read on hover.
- **Commas instead of dots** between words, and three lines for a title on the narrowest panel.
- The list no longer jumps when the first screenshot arrives.

## 0.18.1 — 2026-12-25

The side panel, in its rarer states, and a browser that could be left open.

- **"Sent" only when Claude has it.** With no session open, or a busy one, the dock says "Saved. Ask Claude to continue" and offers Try again.
- **Approving no longer looks like a refresh.** Only the rows that changed are redrawn, and the picture stays until the next one is ready.
- **Denying always shows where to say why.** On a short panel that field had the cursor but was out of sight.
- **Short panels** give the finding more room and the picture less.
- **The panel can't get stuck on old results** when Claude writes while it is loading.
- **A press is no longer lost** when new results arrive in the middle of it.
- **Escape keeps your words** when editing a note as well, and a new note can be undone.
- **A long history of reviews is folded**, so your other projects stay in reach.
- The size picker's arrow sits beside its label.
- **`cdp launch` waits up to 45s on a busy machine** (`--timeout`), and closes a browser that never answers. One that came up late used to be left open for good.


## 0.18.0 — 2026-12-25

Loupe reviews like a **UX designer and a QA engineer**, not only a visual designer.

- **It walks your users' tasks.** Each run names one to three tasks; Critique goes through them step by step with the four questions of a cognitive walkthrough and writes `walkthrough.json`. The report shows where people get stuck.
- **Every finding argues its case:** who it hurts (`impact`), how to tell it is fixed (`accept`) and how sure Loupe is (`confidence`). A high can't rest on opinion. Findings are challenged before you see them, because studies of AI reviewers found about a quarter of their issues weren't real.
- **`docs/expert.md`** says how the expert works: the skills, the review, severity, and what Loupe can't know without real users.
- **It spots machine-made UI, and doesn't add to it.** `craft-simplicity` and `tells.mjs` cover needless text, sublabels, eyebrow labels, capitals, separators, stripes, gradients, glows, nested borders, badges, low-value numbers and dialogs on dialogs. Loupe's own fixes are held to the same rules.
- **Five more craft skills:** usability, navigation, data (tables and charts), QA, and build (from a finding to a fix in the right layer).
- **`craft-redesign`** is how Loupe designs a screen: the job, what to keep, what to drop, one anchor, structure, sizes, states, and the look last. Directions must differ in structure.
- **The older craft skills follow the same rules** (colour no longer allows a glow), references are borrowed for how they work, and `system.json` records the product's `terms`, page `container` and deliberate style.
- **Loupe's own report** drops the "·" separators, the capitals and monospace prose; state captions are no longer cut off; pressing a component copies its path alone.
- **`stress.mjs`** tries real content: text as long as a translation, one long word, the reader's own spacing, 200% zoom, and right to left.
- **Twenty-eight new rubric checks** (I15–I27, A16–A22, X7–X12, T12, L16), sources for each, and where WCAG 2.2, WCAG 3 and EN 301 549 stand.
- **`coverage.mjs` also asks for** the tasks, the walk, the argument and the stress test.
- Fixed: reduced motion (2.3.3) is AAA, not AA; three craft skills cited pages missing from `references.md`.
- `bench/tools.mjs --part 1/3` splits a long fixture over several browsers.

## 0.17.0 — 2026-12-25

The side panel refined, and the rest of the tool gaps from reviewing it.

- **Notes can be edited**, not only deleted, and an edit can be undone.
- **The open finding stays open when you change size**, if it is outlined there too.
- **The list rests between rows**: none is left half hidden under its heading.
- **Wide panels** show reviews and references side by side; **the narrowest** shows the whole drawing hint.
- **A quick fix under way says so**, instead of "No findings. This one is clean." Long requests get two lines in the title.
- **Fewer false alarms:** a heading that sticks inside a scrolling list, a pointer left over a control, and a `display: contents` main.
- **A busy machine no longer looks like a missing browser:** connecting is tried three times, and `cdp close` no longer forgets a browser that is still running (which left it open for good).
- **`cdp mark` leaves out what can't be seen**: transparent elements, and those behind something solid. Badges are smaller on narrow screens.
- **The fit sweep also tries a short window** (480px high) for dialogs and bars that put controls out of reach.
- **`health --do "drag …"`** watches what a gesture or a shortcut starts.
- **`cdp <command> --help`** prints that command only.
- **`coverage.mjs` says when UI files changed after the first capture.**

## 0.16.0 — 2026-12-25

Loupe reviewed **its own side panel**. The panel was redesigned from the findings, and the gaps the review hit in Loupe's tools were fixed.

**The panel**

- **New colour, type and layout.** Findings are drawn as thin outlines in their severity colour on a clean screenshot. `cdp mark` now keeps that unmarked view in `marked/clean/`.
- **Drawing gets the whole panel**, with a whole-page zoom; a press makes a box, and the note opens beside it. Escape keeps what you wrote.
- **Undo for a single answer**, Z / Ctrl+Z, and arrow keys, J / K, Enter and Escape throughout.
- **The list of reviews** shows how much of each is decided; references open in place; an empty project offers the request to send.

**The tools**

- **`cdp key` and `cdp type`** press real keys and say where focus lands, refused where a click would be.
- **`--media`** shows a screen with reduced motion, dark, light or more contrast.
- **The keyboard walk starts at the top of the page** and says when it did not reach every control. Zero stops used to pass.
- **A focus ring that is cut off** by the window or a scrolling box no longer counts as visible.
- **New checks:** field edges under 3:1, more than one Tab stop in a radio group, dialogs as a component, pressed that looks like hover.
- **Rings and hit areas drawn with `::before` or `::after`** are measured, not reported as missing or too small.
- **A title only counts when it holds the text that is cut.** Names leave out `aria-hidden` hints ("Approve", not "ApproveY").
- **Every size gets a screenshot**, and `coverage.mjs` fails without it.
- **`viewports.touch: false`** for narrow screens that are not phones.

## 0.15.0 — 2026-12-25

Reviews stop skipping things: **components, standards and the phone**.

- **Every interactive component, in every state, on desktop and phone.** `components.mjs sweep <run> <screen-id>` finds each kind of control and puts all their states on one image per size. It was a manual loop, and it got skipped.
- **Each control is held to its published standard.** `components.mjs standards <run>` lists the pattern, keys, rules and sources for the kinds a screen uses, plus your UI library's docs. Critique must read them and write a verdict. The worker can now open web pages.
- **The phone is judged first and marked too.** A finding seen at several sizes lists them in `alsoAt` and is drawn on each screenshot; every size gets a written verdict, shown in the report.
- **Loupe asks which sizes to optimise for**, once, and remembers.
- **Nine craft skills** with thresholds, sources and fixes: typography, layout, colour, accessibility, components, responsive, forms, motion and content. Thirteen new rubric checks go with them.
- **`coverage.mjs` fails a stage that skipped something** and prints the command for each missing piece. Real gaps need a recorded reason.
- **Headless screenshots are several times faster.** A focus ring drawn by a wrapper no longer counts as "no visible change".

## 0.14.2 — 2026-12-25

Loupe in **many projects at once**, a polished side panel, and bugs found by stress-testing it.

- **The panel always shows the project you are in.** In Orca a focused project without a review shows as empty (it showed the last project Loupe ran on), a `.loupe` further inside a monorepo is found, and a workspace on another machine shows nothing. In Antigravity the open folder decides (MCP roots, else the folder it started in), not the last project used in any window.
- **Each project gets its own browser gallery:** `gallery.mjs` takes the next free port instead of opening another project's.
- **Feedback reaches that project's session.** Projects running side by side no longer overwrite each other's record of it (`scripts/lib/lock.mjs`).
- **A back arrow** leads from a review to the list of every run and project, and from another project back to the current one. An empty project offers the others right away; two with the same name show the folder above.
- **An answer is never lost:** when a save fails, the panel says "Not saved yet" and tries again until it is in. Before, it stayed ticked on screen and was missing from `feedback.json`.
- **Checking for updates is cheap:** it read every file under `.loupe` every two seconds (seconds of work in a project with thousands); now only the run list and the open run.
- **Live updates no longer stop** while a text field or the size picker has focus (so "applied by Loupe" arrives after sending a note with Enter).
- **Look and feel:** details line up under their title and the fix is labelled; section headings stay in view and count what is left; slim scrollbars and a matching picker; a short motion when a finding opens or is decided; Send stays quiet until there is something to send.
- **Parallel runs close their own browsers.** Launches were recorded in a shared list without a lock, so one run could drop another's entry and `cdp close` then refused it.
- **While Claude works** the panel says what it is doing, with placeholders; an empty project and a failed load say what to do next.

## 0.14.1 — 2026-12-24

The side panel, refined on a realistic run (several screens, real marks).

- **One picker** for every screen and size, on one row at any width; **After** (`C`) switches to the fixed version at the same spot.
- **The list no longer jumps:** every screenshot gets the same height. A mark that runs past the screenshot is cut to its edge, and close-ups stop near real size.
- **Approve all can be undone**, and its button shows only on its own group.
- Rows say where a finding is (`Overview 390`); the open one adds what kind. The panel has a heading, and Undo a full-size target.

## 0.14.0 — 2026-12-24

Loupe in **Orca's sidebar**, answering the Claude session that ran it.

- **Orca plugin (`orca-plugin.json`, `orca/worker.mjs`).** The Antigravity inspector page now also runs as an Orca panel: it follows the focused workspace and its newest run, updates live, and uses Orca's theme. Images travel in slices (Orca caps an answer at 1 MiB).
- **Send feedback reaches the right session.** `gallery.mjs` and `feedback.mjs wait` record the Orca session they run in; the panel messages that chat, or types into that terminal only when its agent is idle. Unsure which: it asks. While `feedback.mjs wait` is running it alone wakes the agent (`feedback.waiting`).
- **`gallery.mjs` opens the Orca panel** when the plugin is approved, else the browser as before (`--standalone` forces the browser).
- **Panel fixes, in Antigravity too:** every screen, size and after-fix shot can be picked (only the first image was reachable); `A` / `Escape` toggle annotating, as the button said; an edit made just before switching runs is no longer lost; a failed save says so instead of claiming success; a screen no longer shows images of another whose id starts the same; answering keeps scroll and focus; captures show before the critique; a finding's id shows it on the screenshot; `sent` / `applied by Loupe` in the dock.
- **The panel, redesigned**, in both hosts. The screenshot leads; each finding is a state circle, a title and one quiet line; one opens at a time, with the screenshot moved and dimmed around it. Approving goes on to the next undecided finding, denying asks why. The dock says how many are decided. Runs, workspaces and references are behind the title. Works from 200px (Orca's sidebar is about 220px) and goes side by side from 640px. `J` / `K` move, `Y` / `N` answer, press the screenshot to zoom, drag to pan. Learned from Frame.io, Things 3, Tide Guide and Figma's UI3.
- **`research.mjs` fails on a dead address** (exit 1, nothing saved) instead of keeping a picture of the browser's error page. A reference folder can hold a `ui.png`, the product itself, which the panel shows before the captured page.
- **One data layer** for both panels: `scripts/lib/app-data.mjs`.
- **Bench:** `bench/panel.mjs` drives the panel with real input in both hosts; `orca plugin test .` runs the worker against Orca's stand-in host.

## 0.13.0 — 2026-12-24

Native **Google Antigravity** plugin + sidecar UI extension, Architectural Monochrome Inspector sidebar, bidirectional feedback loop, multi-size reference research with UI-library doc detection, and a focused 5-step public `/` command surface (preserving 100% Claude Code compatibility).

- **Native Antigravity plugin & runtime bridge:** Added root `plugin.json` (`assets/logo.png`, `suggestedPrompts`), `rules/AGENTS.md` (always-on Antigravity tool mapping, `${CLAUDE_PLUGIN_ROOT}` resolution, sidecar routing, and rich chat output contract), plus root `AGENTS.md`, `CLAUDE.md`, and `GEMINI.md` with the complete 15-script Tool Matrix.
- **Native Antigravity Sidecar UI Extension (`sidecars/gallery/`):** Zero-dependency Node sidecar (`sidecar.json` + `server.mjs`) rendering Loupe's live gallery directly in Antigravity's auxiliary side pane (`SIDECAR_UI_ENTRYPOINT_AUX_PANE`) with dynamic multi-workspace switching (`POST /__root`, `/projects` switcher, `GET /__status`). `scripts/gallery.mjs` auto-detects a running sidecar and routes the workspace's `.loupe/` directory to it, printing `[Loupe](sidecar://loupe/gallery/)` (falling back to standalone browser mode on Claude Code or with `--standalone` / `--port`).
- **Architectural Monochrome Inspector sidebar (`scripts/report.mjs`):** Grounded in live captured references (Linear, Vercel Geist, Raycast, Resend, shadcn/ui, Zed) — edge-to-edge 1px hairline bands (zero nested-box fatigue, zero purple/AI gradients), Geist-style `⌘K` Command Palette + `◐` System/Dark/Light theme switcher, unified canvas toolbar (`Fit | 100%`, `Pin`, `⤢`, `Annotate A`), interactive Before/After wipe slider, clickable `.mk` screenshot hotspots, Linear-style filter pills, `J`/`K`/`Y`/`N`/`A`/`?` keyboard triage, `⌖ Locate` button, and a 52px frosted bottom dock with live triage progress hairline and Raycast-style `#e6e6e6` CTA. Verified `fit.mjs --viewport 420x900` → `clean: true` and `bench/feedback.mjs` → **21/21**.
- **Bidirectional feedback loop (`scripts/feedback.mjs`):** Added `read`, `wait`, and `ack` commands plus `submittedAt`, `appliedAt`, and general `note` fields in `feedback.json` and the gallery's **Send feedback** button — Antigravity wakes automatically when the user submits from the side pane and updates the UI to **"applied by Loupe"** on `ack`.
- **Multi-size reference research & UI-library doc detection (`scripts/research.mjs`):** Detects 18 design systems & UI libraries (`--detect-stack`, e.g., shadcn/ui, Radix, Tailwind, MUI, Angular Material, Chakra, Mantine, Ant Design, Polaris, Carbon, Fluent UI, Vuetify, daisyUI, Ionic) with official docs/theming URLs; captures fresh domain-matched references across all target screen sizes (`390x844,768x1024,1440x900` by default, `--target sidebar|all|responsive|mobile|tablet|desktop`, or `.claude/loupe.json` `viewports.sizes`) with per-viewport `styles-<vp>.json`.
- **Logical 5-step public `/` commands:** Surfaced **5 numbered workflow commands** in exact order (`1-setup`, `2-research`, `3-inspect`, `4-improve`, `5-verify`) and hid all other 22 legacy/utility/pipeline/maintainer skills from `/` in both Claude Code (`user-invocable: false`) and Antigravity (`disable-slash-command: true`) while keeping them agent-callable via natural language.
- **Rich embedded chat reports in Antigravity:** Updated `rules/AGENTS.md`, `skills/look/SKILL.md`, `skills/stage-summary/SKILL.md`, and `docs/summary-format.md` so Antigravity embeds marked screenshots, reference images, and before → after pairs directly in chat wrapped in structured Markdown tables alongside `[Loupe](sidecar://loupe/gallery/)`.
- **Brand assets & SVG-to-PNG rendering pipeline (`scripts/render-assets.mjs`):** Added Architectural Monochrome `assets/logo.png` (synced to `.claude-plugin/icon.png`) and `assets/banner.png`, plus a zero-dependency headless Chromium pipeline (`node scripts/render-assets.mjs`) that restyles and renders `assets/pipeline.svg` and `assets/example.svg` into Retina `@2x` monochrome PNGs (`assets/pipeline.png`, `assets/example.png`) for the README and docs.

## 0.12.2 — 2026-12-14

Eight gaps found reviewing an Electron app whose window was often hidden (`document.visibilityState` 'hidden': no frames, no matchMedia change events, exit animations that never finish).

- **`fit sweep` reloads at each size on a hidden window.** It resized without reloading, so state JavaScript decides from the width (matchMedia-driven icon-only headers) stayed at the window's size and produced false findings. Now, after the viewport is held, the page is reloaded and left to settle before anything is measured, then reloaded once more at the window's own size with its URL (hash) and scroll put back. On by default when the window is hidden and no dialog is open (a reload would close it); `--reload` forces it, `--no-reload` turns it off; the summary's `reload` says which and why, each size says `reloaded`, and each size's finding `kinds` are in the summary.
- **Tooltips are closed properly, and never a "fixed bar".** After each probe the mouse leaves, pointerleave and blur go to the trigger, then Escape while its tooltip is still up; one left mounted in its closed state for an exit animation a hidden window never plays gets the `animationend` it waits for (`closed: { clean, stuck }`). `fit` ignores `role=tooltip`, `[data-slot*=tooltip]` (not triggers) and Radix popper wrappers when finding fixed bars and covered content — a lingering tooltip was reported as a high `covered`.
- **Truncated text a row reveals is info.** A truncation whose rest can be read — a title, tooltip or aria-label, a control it sits in that opens (`aria-expanded` / `aria-haspopup`) or a link, or an About / details / eye / expand control in its own row — is `info` (`fullText`: `title`, `tooltip`, `aria-label`, `expands`, `link`, `row-control`); only one nothing reveals is `medium`. Counts no longer differ by size on the same rows: there was a cap at the first 30 in document order (now all are counted, `truncated.total`, and up to 30 listed, unrevealed first), nested truncations counted twice (now once), and text a fraction of a pixel too wide (cut with an ellipsis, yet `scrollWidth` equal to `clientWidth`) missed at some widths (now measured with a range).
- **`controls`: "NO_RESULTS is not defined".** The filter check's pattern was a module constant that had to be injected beside the page functions using it; it now lives inside them, so no evaluation can miss it.
- **`cdp drag <from> <to>` and `cdp draw "<x,y> <x,y> …"`** — raw `Input.dispatchMouseEvent` (left button held along the path) or, with `--touch`, `Input.dispatchTouchEvent`, for canvases, drawing surfaces, sliders and drag-and-drop. Points are viewport pixels, selectors, or with `--within <sel>` offsets or percentages of an element's box. A press on a control the guard refuses is refused. When the page received none of the input, the same events are dispatched in the page (`via: "dom-events"`).
- **Click guard: `--allow "<reason>"`, and two safe phrasings.** "Send … to chat / composer / prompt / clipboard" (attaches, sends nothing) and "Remove <file>" / "Remove attachment" on a chip beside a draft now pass with an `exempt` reason; real Send, Remove and the rest stay refused. `cdp click --allow "<reason>"` (and `drag` / `draw`) presses a refused element anyway — never one in the profile's `safety.never` — and logs it to stderr, the output's `allowed` and `$TMP/loupe/allowed.jsonl`.
- **`cdp eval --out <file>` and `--max N`.** Output past 12,000 characters was cut silently; now `--out` writes the whole result, `--max` sets the stdout limit (every printing command), and a cut says so on stderr.
- **`cdp click` falls back when the press changed nothing.** Radix tabs activate on mousedown / focus; on a hidden window real mouse input may never arrive, so the click reported success while the tab stayed put. When a mouse press leaves no DOM change, focus move or change in the target's state (`aria-selected`, `aria-expanded`, `data-state`…), the pointer / mouse / click sequence and focus are dispatched on the element; `via`, `tried` and `worked` say which path did it.
- **Bench** — a tool-only fixture `hidden` (33 checks: the sweep with and without reload on a minimised window and its restored hash and scroll; a tooltip that waits for animationend; truncation reveals and counts at two sizes; `draw`, `draw --touch`, `drag` and their in-page fallback; the guard's exemptions, refusals and `--allow`; click's fallback on `?lost`, which swallows trusted input; `eval` cut, `--max` and `--out`), and two `controls` checks (no ReferenceError; a filter narrows). `fit`'s titled truncation is now `info`. `node bench/tools.mjs`: 176 checks (was 141); `node bench/feedback.mjs`: 21/21.

## 0.12.1 — 2026-12-14

Two false positives from `scripts/controls.mjs` on a real Settings page, fixed at the source.

- **Selected options aren't hover failures.** A control that is selected or checked (`aria-checked`, `aria-selected` or `aria-pressed` true, `data-state` on / checked / active, `data-active`) whose hover or active look doesn't change is now `info` — "selected — no hover change is expected" — not a C7 failure. Plain buttons are unchanged.
- **Switches look past the track.** A switch's hover and active count a change on its track, its thumb (child elements, `::before` / `::after`), or the label or row around it, with `:hover` forced there too.
- **Filters find the list they filter.** `narrows` counts the visible items of every list-like region in the closest main (or section), nearest the input first, and types up to three words; any region that lost items, or a new "no results" message, passes. Nothing changing anywhere is severity `unknown` — "could not find the list it filters — check by hand" — never high. The text is still cleared and the lists checked restored.
- `failures` can carry severity `unknown` (a check that couldn't be decided); critique treats it as not a finding.
- `controls.mjs` printed JSON cut off at 20,000 characters when no `--json` was given, which can't be parsed; long output is now printed compact and whole.
- **Bench** — the `controls` fixture gains a segmented control whose selected option has no hover change, a switch whose hover is on its row, a "Find a setting" input that filters a list further down the page (beside a link strip that doesn't change), and a search box that filters nothing. `node bench/tools.mjs`: 141 checks (was 130).

## 0.12.0 — 2026-12-14

Every screen is checked at every size, every control is tried, and the critique says how the layout should use each size. Default in Review — not an extra.

- **`scripts/fit.mjs`** — what doesn't fit at a size: elements past an edge (outermost, with the cause: an `auto` grid track, a row that won't wrap, a table, nowrap text, a fixed width), the page widened past the emulated width (`innerWidth` 855 at a 390 phone), content clipped sideways, dialogs and sheets too big or with a footer button out of reach even scrolled into view, truncated text and whether the rest can be read, content under fixed or sticky bars at the end of the scroll. Skips `aria-hidden`, decorative and sr-only content. Selectors are unique, for `cdp mark`.
- **`fit --tooltips`** — hovers every tooltip trigger (Radix, `role=tooltip`, `aria-describedby`, `[data-tooltip]`), nearest the edges first, with the real mouse then a pointermove of `pointerType: mouse`; tooltips off screen, clipped by their own max-height, over 300 characters; native `title`s as info. Escape only while its own tooltip is up, so an open dialog stays open.
- **`scripts/controls.mjs`** — every control: name, hover / active / focus-visible (forced; a ring on a wrapper through `:focus-within` counts), disabled looks disabled next to its enabled twin, target size (WCAG 2.5.8 with the spacing exception), icon-only name and tooltip; inputs' label, placeholder fit, width, under-16px text on phones (info); menus, selects, comboboxes and popovers opened through the guarded path and checked for fit, `overflow: hidden` clipping, readable options, ArrowDown, Escape and focus return, then closed — no option is ever picked; tabs, disclosures and filter inputs exercised and put back. Guarded exactly like `cdp click` (one shared `guardOf`), plus real switches: never pressed, reported `notExercised: "guarded — …"`.
- **`fit sweep <run> <screen-id>`** — fit, tooltips and controls at every size in the profile's new `viewports.sizes` (default `390x844 768x1024 1280x800 1280x640 1440x900`; 1440 and 390 stay the capture sizes), writing `fit-`, `tooltips-` and `controls-<screen-id>-<w>.json`. A held `cdp viewport` is released for it and held again after.
- **Rubric** — R6 fits at every size · R7 page never wider than the window · R8 dialogs fit, footer reachable · R9 tooltips fit · R10 fixed bars cover nothing; I6 menus open and fit · I7 keyboard in menus · I8 safe controls work · I9 inputs fit · I10 icon-only controls explain themselves; and *uses the size well*: L9 tablet adapts · L10 data reshapes on phones · L11 toolbars collapse · L12 mobile forms · L13 wide screens. The I family is now "Intent, completeness & interaction".
- **Critique** reads the per-size files, writes findings per size with `viewport: "390x844"` and concrete fixes, and judges each size for how the layout should be optimised there. **Summary** has one line per size; finding lines say `at 390x844`.
- **`validate.mjs`** checks a finding's `viewport` (a width or `WxH`), warns when it isn't one of the run's sizes or is missing on a per-size check. **`cdp mark`** tells 1280x800 from 1280x640.
- **Report and gallery** — a *Fits* grid of screens by sizes with issue counts and a per-size line; findings show their size; the gallery's run list carries the per-size line.
- **Click guard** — the default never-list adds `restart`, `reboot`, `wake` and `shut down`.
- **Bench** — tool-only fixtures `fit` and `controls` (the bugs a real app had, and Delete / Save / Restart / a switch whose presses are recorded and must stay at zero), new checks on `clean-form` (clean at 390 and 1440), `dashboard`, `states`, `scroll-panel` and `settings`; a `fits` check for the report's grid; a model-bench fixture `sizes` that never breaks but uses 390, 768 and 1440 badly, scored with a new *size* agreement metric; adherence expects the sweep's files. `node bench/tools.mjs`: 130 checks (was 65).

## 0.11.1 — 2026-12-14

Tool repairs from a real run against an Electron app with a hidden window at device pixel ratio 1.2. Each has a check in `bench/tools.mjs` (new fixture `tooling.html`, run in its own browser at scale 1.2 and minimised where the check needs a really hidden window).

- `cdp click` and `health --click`: when the mouse can't reach the element (covered, a tiny or hidden window) or input isn't answered, the full press is dispatched on it — pointerdown, mousedown, focus, pointerup, mouseup, click with `pointerType: 'mouse'`, button 0 (`via: "dom-events"`) — so Radix / Headless UI tabs and menus switch. Was a bare `element.click()`, which they ignore.
- Every tool prints one line when the page's window is hidden: captures may be blank or stale; bring it on screen.
- `cdp a11y` pixel contrast: captures with the text shown and hidden and only measures text whose pixels change between them; a flat capture or one that isn't the viewport's shape is unmeasured. No more measured 1:1 for visible text (stale frames, gradient-clipped text).
- `cdp a11y` under 200 CSS px either side (a collapsed window) warns and skips target sizes (`targetsSkipped`) instead of reporting every control as too small.
- Crops land on their element: `shot --clip` and `components states` clip in document pixels (scroll offsets added — they were 60–80 px high after any scroll), scroll into view instantly, and work at any device pixel ratio.
- `components states` puts back every scroll position it changed (page and inner panels).
- `cdp viewport off` re-reads the size after the release settles and says when the window is hidden.
- `cdp mark`: a selector that matches several elements marks the one on screen, says how many matched, and the sidecar carries `ambiguous: n`; the critique stage says to scope selectors.
- Scroll carry-over only between commands at the same size; another size starts at the top, and the page's own scroll positions are put back after an emulated command.
- `run.json` steps: the gallery reads `id` as well as `name`; `validate.mjs` warns about `id`, unknown stage names and statuses in a `run.json` beside the findings.
- `cdp launch --scale <dpr>`; bench `toolsOnly` fixtures stay out of the model benchmark.

## 0.11.0 — 2026-12-14

- The stage contract (`docs/pipeline.md`): each stage's outputs are exactly the next stage's inputs.
- A quiet guided experience: one progress line per stage, `run.json` → `stage` and `steps` for the gallery's stepper, at most one tip per stage.
- Component awareness: Review maps components and captures every state; findings carry `component`; new `/loupe:explain`.
- Broken underneath: rubric D8 from `health.mjs`, and its own section in the summary.
- Full scroll coverage: Review captures every scroll position of the page and its panels.
- Fix runs at least one cycle (was three) and stops as soon as a capture is clean.
- `bench/feedback.mjs`: the gallery's feedback loop end to end with real DevTools input (mark, note, approve / deny / bulk, contract, reload, 403 / 404 / 413); `--agent` proves a real session acts on it.
- Elicit applies `feedback.json` before the autonomous rule, so a user's deny is never overridden; a deny is not turned into a standing rule. `look` can continue an existing run.
- `cdp a11y` measures everything rendered, not only what is in the viewport (text below the fold or in a scrolled panel was skipped), and always removes its hide-text style, even when a capture fails.
- Screenshots fail in seconds with the reason when the app's window is hidden or minimised (was a 60 s hang per call); frame waits no longer hang in hidden windows.
- `cdp click "text=…"` finds a control whose label is split across children, as `measure` and `mark` do.
- Critique: `evidence.source` is a references.md URL (validate warns otherwise); a failure the UI never reports is its own I5 finding beside the D8; the rubric no longer books mobile sideways scroll under both L4 and R1.
- Bench: adherence finds shots and marked images on Windows paths; the scorer matches exact rubric ids before same-axis ones; the clean-form control now has hover / active states (it broke the rubric's own C7).

## 0.10.0

- `cffd2a8` docs: real Loupe output in the README — review and marked screenshots from the synthetic fixture
- `e0f1e30` Loupe 0.10.0 — polish pass; components, scroll and health tools; close only what Loupe launched
- `fa09440` fix: proof-run repairs — writes allowed in bench, harmless clicks allowed, viewport-true overflow, no leaked browsers; /loupe:clean

## 0.9.0

- `c73fcb5` Loupe 0.9.0 — keeps the repo's patterns; finds prime developers; writes the handoff

## 0.8.0

- `1fb839f` Loupe 0.8.0 — benchmark and self-improvement; purpose-built tools; reference docs

## 0.7.0

- `d5240cf` Loupe 0.7.0 — clear calls for people and agents

## 0.6.0

- `12ca97c` Loupe 0.6.0 — one reporting format; Discovery stages each run; README rewritten

## 0.5.0

- `d690b9e` Loupe 0.5.0 — measured accessibility checks and a numbered critique rubric

## 0.4.0

- `5391cc0` Loupe 0.4.0 — the user sees what Loupe sees; any framework

## 0.3.0

- `57eb0e3` Loupe 0.3.0 — grounded in your design system and references; a first-run brief

## 0.2.0

- `6be0c00` Loupe 0.2.0 — an intent-routed pipeline with marked screenshots

## 0.1.0

- `90cf959` Loupe 0.1.0 — screenshot → critique → fix loop for web UIs
