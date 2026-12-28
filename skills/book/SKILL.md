---
name: book
user-invocable: false
disable-slash-command: true
description: Loupe's booklet — copy a project's whole app into pages the user can mark, draw on and redesign by hand, do the marks they send by changing those pages, and answer each one. The app's own code stays as it is until they ask to build. Triggers — "mock the whole app", "make a booklet", "open the booklet", "let me annotate my app", "let me design it", "do my marks", "I sent you marks", "Continue the Loupe booklet", "build what I changed in the booklet".
---

# The booklet

`book` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/book.mjs"`. Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` → *The booklet*. Run from the project root.

## Make it, open it

1. It needs the list of screens, `.loupe/app.json`. None yet → write it first, as `loupe:app` says.
2. With the app running: `book copy .` (`--group` or `--screen` for some). Behind a sign-in: `--port N` of a browser that is signed in.
3. `node "${CLAUDE_PLUGIN_ROOT}/scripts/gallery.mjs" .loupe --standalone` in the background, and give the user its address with `/book`. In Antigravity it is **Booklet** in the Loupe pane.
4. Say how many pages, that **Pick** and **Draw** leave marks, **Edit** changes a page by hand, and that nothing touches their code.
   While it is open it follows the app: a saved file shows about a second later, except on pages they redrew. That needs true `watch` and `files` in `app.json`, and the app running.
5. Then `book wait .loupe`, in the background if you can be woken by it. It prints the marks once they press **Send**.

## Do the marks

Marks come from `book wait`, from `book read`, or with the user's next message. Each says the page, the element with its component and file, and what should change.

1. Look first: open the page's picture (`/book/page/<id>` with `cdp.mjs`), and load the craft skill the mark is about. A mark is the user's decision; don't argue it into something else.
2. Change `.loupe/book/pages/<id>.html`. `data-lp` numbers name elements: keep them. Use the page's own classes and variables. Never add a script; it won't run.
   - The same thing on many pages → `.loupe/book/theme.css`, loaded last on all of them.
   - "Try another layout" → change the page. Undo and Original bring back what was.
3. Look again at 1440 and 390 wide. Fix what your change broke.
4. `book done U1 "what changed"`, one plain sentence per mark. It shows beside the mark. Couldn't do it → say so in the answer, and why.
5. `book wait .loupe` again, until the user is done.

## Build it

Only when the user asks. `book edits .loupe` lists what they changed by hand; the finished marks say the rest. For each changed page, change the real files (the mark's file is where to start; "found by its text" is a guess to check), in the project's own patterns, as `loupe:stage-fix` does. Then compare the running app with the page at both sizes, and say what still differs.
