# Loupe: the plan

Status: proposed on 2026-12-27. Built so far: step 1 (research in depth) and step 2 (the booklet: copy, pick, draw, send, answer, undo), step 6 (findings on pages, approve, build, compare), the first of step 5 (Edit), and the five new command names of step 3. The rest is not.

## 1. What Loupe is

**Your whole app as a booklet you can design in.** Every screen is a page you can mark, edit and try versions of. Your code changes only when you press **Build**.

It works from two doors:

- **An app that exists.** Loupe copies its screens into the booklet.
- **A new app.** Loupe asks what it is for, researches, proposes the list of screens, and draws the first pages. There is no code yet, and Build writes it.

After the first stage, both are the same booklet and the same flow.

## 2. The flow

Six stages. A stage has the same name as a command, in the app and in the chat.

```text
1 Start --> 2 Research --> 3 Design <--> 4 Check --> 5 Build --> 6 Ship
                              ^             |           |          |
                              +-- findings -+           |          |
                              +------ booklet matches the app -----+
```

| Stage | What happens | You decide | It ends with |
| --- | --- | --- | --- |
| **1 Start** | Existing: finds the app, copies every screen and what opens in it, reads the design system. New: asks about people, tasks and feel, then lists the screens | the list of screens is right | a booklet with every page |
| **2 Research** | studies whole products, not hero shots (section 6) | what to borrow and avoid | references, each with parts to learn from |
| **3 Design** | you mark, edit and ask for versions; the pages change | which version | approved pages |
| **4 Check** | runs the tools on pages; findings appear as marks beside yours | accept or dismiss each | no open high or medium finding on an approved page |
| **5 Build** | changes the code page by page, then compares the live app with the approved page and tests how it behaves | anything that differs | the app matches the booklet |
| **6 Ship** | pull request with before, page and after; questions for the code's owners; copies changed screens again | merge | a booklet that is true again |

A page is always in one state: **Draft, Marked, Approved, Built, Changed** (the code moved on without the booklet).

## 3. Classification and routing

One router reads every request. It settles three things in order, and says its choice in one line.

1. **Which door?** Does an app run or exist here? Existing or new.
2. **What kind of request?** The table below. If two fit, take the one that changes less.
3. **How much freedom?** Ask at each decision, or "just do it".

| You say | Route | Changes |
| --- | --- | --- |
| "what is this", "where do I change this" | **Answer**, no stage | nothing |
| "this button overflows on mobile" | **Quick fix**: 5, one defect, no booklet round | code |
| "what's wrong with settings", "is it accessible" | **4** | nothing |
| "make it better", "polish", "redesign", "try another layout" | **3**, then 4 | the booklet |
| "find references", "make it feel like Linear" | **2** | references |
| "I want to build an app that…" | **1** new, then 2 and 3 | the booklet |
| "add a screen for…" | **3**, a new page | the booklet |
| "build it", or the Build button | **5** | code |
| "did that break anything" | **5**, comparing only | nothing |
| "open a pull request", "tell the team" | **6** | a branch and a pull request |

The quick fix stays short on purpose. A misaligned button should not need a booklet.

## 4. Names

| Now | New | Why |
| --- | --- | --- |
| `1-setup` | `1-start` | also starts a new app |
| `2-research` | `2-research` | same |
| `4-improve` (design half) | `3-design` | designing no longer touches code |
| `3-inspect` | `4-check` | checks pages as well as the live app |
| `4-improve` (code half), `5-verify` | `5-build` | building includes proving it |
| Handoff | `6-ship` | pull request, owners, booklet |
| Run | Round | what it is to the user |
| Gallery, app board, pictures | Booklet | one place |
| Feedback, verdict, U1 | Mark | one word for yours and Loupe's |

## 5. What we have, and what needs refining

### Skills: 49 now, 7 after

| Now | Decision |
| --- | --- |
| 5 numbered commands | become the 6 above |
| `look` (router) | **keep, rewrite** as `loupe`, with section 3 |
| `audit` `polish` `redesign` `fix` `verify` `a11y` `research` `setup` | **merge**: they only name a mode the router can pick |
| 8 `stage-*` | **merge** into the command that runs them, as reference files |
| 16 `craft-*` | **keep the content**, as reference files read when needed |
| `app` `gallery` `explain` `handoff` `clean` | **merge** into the router and stages |
| `ground-system` `ground-references` `learn-system` `add-reference` | **merge** into 1 and 2 |
| `bench` `improve` | **move out** of the plugin; they are for whoever develops Loupe |

Why: hiding a skill needs a setting per host, and Cursor's docs name none, so all 49 could appear in its menu. Seven are also easier to route. The risk is that a request no longer finds its skill, so `bench/adherence.mjs` must score no worse than today before the old ones go.

### Tools: 23 scripts

One door, `loupe <word>`, in front of the scripts that exist.

| Group | Tools | Needs |
| --- | --- | --- |
| **See** | `cdp` `screens` `scroll` `components` | good. Copying a page is new |
| **Measure** | `fit` `controls` `health` `tells` `stress`, a11y | good. Findings must land on booklet pages |
| **Know** | `discover` `patterns` `owners` `app` | good. `app` becomes the booklet's list of pages |
| **Research** | `research` | **weakest**: one window-sized picture per site (section 6) |
| **Mark** | `feedback` | extend: marks on any page, with element, component and source file |
| **Prove** | `coverage` `validate` | extend: is a page built as approved? is a reference studied? |
| **Show** | `gallery` `report` `mcp-server` | merge into one app (section 7) |
| **Tidy** | `clean` `finish` | keep |
| Maintainers | `render-assets` | move out |
| **New** | `book` (copy, edit, version, undo), `build` (compare), `ship` (pull request) | |

### Screens: 23 now

| Now | Decision |
| --- | --- |
| Board: one screen, whole group | **become the Booklet** |
| Pictures | **merge**: a view of the Booklet |
| Playbook | **becomes System**: colours, type, components, journeys |
| References | **becomes Research**, by part instead of one picture |
| Newest review, all reviews, finished review | **become History**; open findings move onto pages |
| Side panel: 16 states | **redesign** as an inbox (section 8) |

## 6. Research that goes deep

Today `research.mjs` opens an address and takes one picture of the window at each size. It never scrolls, opens a menu or follows a link.

**A studied reference has:**

- the whole page, scrolled to the end, cut into its sections
- the header, and every dropdown in it, open
- the footer
- five or more other pages, chosen for the job: product, pricing, docs, sign-up, settings
- the phone version, with its menu open
- buttons, fields, tabs and cards, with their hover and focus
- measured type, colour, spacing, widths and section heights

`coverage` refuses a reference with parts missing, or with parts nobody noted anything from.

**Knowing where to look.** The need picks the source:

| Need | Look in |
| --- | --- |
| Real app screens without an account | the product's own help pages, changelog and demo, such as [Grafana Play](https://play.grafana.org/) |
| Whole flows | [Page Flows](https://pageflows.com/), [Mobbin](https://mobbin.com/), [Refero](https://refero.design/) (much of it may need an account) |
| Headers, footers, calls to action | [Navbar Gallery](https://www.navbar.gallery/), [Footer](https://www.footer.design/), [CTA Gallery](https://www.cta.gallery/) |
| One component, in many systems | [Component Gallery](https://component.gallery/components/), [Design Systems Surf](https://designsystems.surf/) |
| Empty screens, checklists | [Empty States](https://emptystat.es/), [Checklist Design](https://www.checklist.design/) |
| Tasks and forms, with evidence | [GOV.UK patterns](https://design-system.service.gov.uk/patterns/), [Baymard](https://baymard.com/ux-benchmark), [NN/g](https://www.nngroup.com/articles/) |
| Type and colour | [Typewolf](https://www.typewolf.com/), [Fonts In Use](https://fontsinuse.com/), [Realtime Colors](https://www.realtimecolors.com/) |
| Overall craft | [Apple Design Awards](https://developer.apple.com/design/awards/), [Awwwards](https://www.awwwards.com/websites/), [Minimal Gallery](https://minimal.gallery/) |

All of these answered on 2026-12-27; that shows they are up, not how good they are. Land-book, Lapa and Nicelydone refused automated visits, so Loupe won't use them. Galleries only point the way: Loupe then studies the product itself.

## 7. The application

One web app on your computer, with four places.

| Place | Holds |
| --- | --- |
| **Booklet** (home) | pages on the left, the page in the middle, marks on the right |
| **Research** | references by part: all headers together, all footers together |
| **System** | colours, type, spacing and components; one change reaches every page |
| **History** | every round: what was asked, what changed, undo |

**Tools on a page:** Pick, Draw, Edit, Versions, Compare, size. Pick works as React Grab does: choose an element and it brings its component, source file, selector and markup.

**One main button**, which changes with the state: *Send 3 marks*, *Approve page*, *Build 4 pages*, *Open pull request*.

## 8. The sidebar

The booklet needs room, so the sidebar is an **inbox**: what needs you now, and a way in.

1. The stage, and what Loupe is doing
2. What needs you: a question, a version to pick, a difference to accept
3. Your marks and where each one is: saved, sent, read, done
4. **Open booklet**

Orca and Antigravity use this same panel today. Orca's can't show live pages, so it opens the booklet in the browser.

## 9. The plugin on each host

One set of skills, scripts and pages, with a thin adapter for each host.

| | Claude Code | Antigravity | Cursor | GitHub Copilot |
| --- | --- | --- | --- | --- |
| Today | works | works | nothing | nothing made for it |
| Manifest | `.claude-plugin/plugin.json` | `plugin.json` | `.cursor-plugin/plugin.json` | `plugin.json`; its CLI also reads `.claude-plugin/` |
| Skills | `skills/` | `skills/` | `skills/` | `skills/` |
| Panel | Orca's sidebar, or the browser | its own pane | MCP Apps are supported; to try | browser; MCP Apps not found in the docs |
| Marks added to your next message | yes, by a hook | to check | not documented | not for hooks in a file |
| After the agent stops | hook | to check | a hook can send a follow-up message | to check |

Cursor's docs now sit at docs.grok.com, where cursor.com sends readers. Parts of the Cursor and Copilot hook pages were read only in summary, so each cell is tested in the real app before it is promised.

**Marks into the chat.** The base must work everywhere, so it is Loupe's own MCP server: the agent asks for marks, and can wait for them. On top of it, the fastest way each host has:

1. an agent that is waiting gets them at once
2. Orca: a message to the chat
3. Claude Code: added to your next message. Cursor: a follow-up when the agent stops
4. **Copy**, always

A mark is saved before it is sent. It says *sent* only when the chat took it, and *read* only when the agent opened it.

## 10. Known limits

- A page shows a screen; it doesn't run the app. Saving, loading and live data are tested in Build.
- Pages hold whatever was on screen, which may be private. The booklet stays out of git unless you choose otherwise.
- Screens behind a sign-in need a browser you signed in to.
- Copying was tried on Loupe's own 23 screens at 1440x900 only: 17 with no visible difference, 6 off by 0.1% to 13%, the worst with something open on top. Other apps, phones, canvas and closed shadow roots are unproven.

## 11. Order of work

| # | Build | Done when |
| --- | --- | --- |
| 1 | **Research in depth** | three real products studied with every part in section 6, and a missing part fails the check |
| 2 | **Booklet: copy, mark, send, update** | on Loupe and one other app: mark a page, it changes, the mark is answered, and nothing is lost if anything closes midway |
| 3 | **Skills, names and routing** | 7 skills, the routing table passes as a test, adherence no worse than today |
| 4 | **The app and the sidebar** | the four places and the inbox replace the old screens |
| 5 | **Edit, versions, new pages, new apps** | a new app goes from one sentence to approved pages |
| 6 | **Check on pages, Build, compare** | a deliberate mistake in the code is caught |
| 7 | **Cursor and Copilot** | install, route, mark and receive on each, tested in the real app |
| 8 | **Ship** | one change goes from request to pull request, and the booklet matches |
