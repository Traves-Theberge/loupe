---
name: 3-design
description: "Design on the pages of the booklet — do the user's marks, redraw a page, try another layout. The app's code stays as it is."
argument-hint: "[marks, or a screen and what it should become, e.g. calmer settings]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:book` skill (*Do the marks*) for:

$ARGUMENTS

No booklet yet: make it first. Read what was sent with `book.mjs read`. For a redesign or a new screen, use `loupe:research` first when no reference in `.loupe/references/` fits it; for any other mark, don't. Then load `loupe:craft-redesign`, start from the task and what to remove, and draw it on the page itself. Look at every change at desktop and phone size and answer each mark in one sentence. Loupe checks the page by itself when its last mark is done: put right what got worse before you say it is ready. Leave approving to the user. Nothing in the app's code changes here: that is the `5-build` skill.
