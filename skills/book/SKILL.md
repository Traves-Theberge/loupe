---
name: book
user-invocable: false
disable-slash-command: true
description: Loupe's booklet — copy a project's whole app into pages the user can mark, draw on and redesign by hand, do the marks they send by changing those pages, and answer each one. The app's own code stays as it is until they ask to build. Triggers — "mock the whole app", "make a booklet", "open the booklet", "let me annotate my app", "let me design it", "do my marks", "I sent you marks", "Continue the Loupe booklet", "build what I changed in the booklet".
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# The booklet

`book` = `node "<loupe-root>/scripts/book.mjs"`. Contract: `<loupe-root>/docs/pipeline.md` → *The booklet*. Run from the project root.

## Make it, open it

1. It needs the list of screens, `.loupe/app.json`. None yet → write it first, as `loupe:app` says. It needn't be complete: the copy follows the app's links and adds the pages it finds, with `files` left empty.
2. With the app running: `book copy .` (`--group` or `--screen` for some). Behind a sign-in: `--port N` of a browser that is signed in.
   It opens every menu, submenu, dropdown and dialog, whatever is inside them too. Read what it says at the end: fill in `files` for pages it added, give a clumsy name a better one, and name to the user anything it says it didn't follow or open. What only shows in a state it can't reach (another role, no data, an error) isn't in it: say so.
   It also measures the design system: `book system .loupe` in words, **System** in the gallery with pictures. It follows every later copy, save and build.
3. `node "<loupe-root>/scripts/gallery.mjs" .loupe --standalone` in the background. In GitHub Copilot, open the printed `/book` address in the Browser canvas in the side panel by default and reuse that canvas for later booklet pages. In Antigravity it is **Booklet** in the Loupe pane. If the host has no canvas, give the user the printed `/book` address.
4. Say how many pages, that clicking anything lets them change it or **Mark it**, **Draw** marks an area, **Preview** follows links, and that nothing touches their code.
   While it is open it follows the app: a saved file shows about a second later, except on pages they redrew. That needs true `watch` and `files` in `app.json`, and the app running.
5. Then `book wait .loupe`, in the background if you can be woken by it. It prints the marks once they press **Redraw**.

## Do the marks

Draw with what the app has: `book system .loupe` lists its colours, type, spacing and components. A new value or a new look of a component needs a reason. What stands under *Decided* there is what the user wants and the app doesn't do yet: draw with it. What is only *Proposed* waits for their answer.

**What the user wants of the whole app is a decision, not only a mark.** "Buttons should always be round", "calmer colours everywhere", "never two dialogs": keep it at once, in their words, then draw it (theme.css when it is for all pages):

`book system set "Buttons" --to "Fully round" --why "<their words>" .loupe` (`--was` and a value such as `999px` or `#114488` when there is one; a token by its name, `--accent`).

A change on one page needs nothing of this: Loupe compares the drawn page with what it was and lists each difference with its mark. Approved, it is decided; built, it is in the app. **Apply** on the System page sends you what is decided and not in the app: draw it, let the user approve, build. A rule that can't be measured: `book system done S2` once the code follows it.

Marks come from `book wait`, from `book read`, or with the user's next message. Each says the page, the element with its component and file, and what should change.

1. Look first: open the page's picture (`/book/page/<id>` with `cdp.mjs`), and load the craft skill the mark is about. A mark is the user's decision; don't argue it into something else.
2. Change `.loupe/book/pages/<id>.html`. `data-lp` numbers name elements: keep them. Use the page's own classes and variables. Never add a script; it won't run.
   - The same thing on many pages → `.loupe/book/theme.css`, loaded last on all of them.
   - "Redesign this", or a new screen → `loupe:research` first when no reference in `.loupe/references/` fits. Any other mark needs no research.
   - "Try another layout" → change the page. Undo and Original bring back what was.
3. Look again at 1440 and 390 wide. Fix what your change broke.
4. `book done U1 "what changed"`, one plain sentence per mark. It shows beside the mark. Couldn't do it → say so in the answer, and why.
   With the last mark of a page, `done` also **checks the page by itself** against what it was, at desktop and phone size, and says what got worse. Fix that, then `book check --page <id>`. What the user's mark asked for wins: say so instead of undoing it. Never ask the user to run a check.
5. `book wait .loupe` again, until the user is done.

## What was found

A review with screen ids from `app.json` shows its findings on the pages by itself, lettered A, B, C. **Fix it** makes a mark of one, **Leave it** denies it in that run. What Loupe's own check found is among them. Asked to review a page (`book read` says so): run `loupe:look` in audit mode on that screen, under that id.

## Build it

The user approves a page when it is as they want it, then presses **Build**. You get it as you get marks, or with `book build .loupe`: for each page the design file, the original, the address, the code files, and every mark and hand edit. What they added (a heading, a box, a picture of theirs) is listed with the element it follows: build it from the app's own components, copy the picture to where the app keeps its pictures, and write its alternative text when they left it empty. Never build a page that isn't approved; a page changed after approval has to be approved again.

1. Change the project's own code, in its own patterns, as `loupe:stage-fix` does. A mark's file is where to start; "found by its text" is a guess to check. A change that belongs to all pages goes where they share it. *In the design system* in the brief names the values to change: change the token or the component once.
2. `book compare .loupe` copies those screens again and compares them with the design at desktop and phone size. It says how near each is and names what differs: the element, the value it should have, the value it has. While the booklet is open the same happens at each save, and the user sees it.
3. Repeat until each says `built`. That page is then the app's own again, its marks are done and its findings fixed. Something that can't match (live numbers, a better way in the code): say what and why, and leave **Good enough** to the user. `--accept` only when they said so.
   A built page is checked once more by itself, and `compare` says what got worse: put it right in the code.
4. Test how it behaves, not only how it looks: press what changed, look at its other states, run the project's checks.
5. Rules in `theme.css` that are now in the code: empty them once every page is built.
