---
name: 5-build
description: "Build what was approved into the code — booklet pages, findings or one concrete fix — and prove the app matches."
argument-hint: "[blank for what was approved, or a fix, e.g. the button overflows on mobile]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


The request: $ARGUMENTS

1. **Approved pages.** `book.mjs build .loupe` lists them. Any there: build them as `loupe:book` (*Build it*) says, until `book.mjs compare .loupe` finds each one the same. It then checks the built page by itself: put right in the code what it says got worse.
2. **Approved findings or marks of a run**, or a goal in words: the `loupe:look` skill in **polish** mode, **redesign** when a layout is to be rethought, **fix** for one concrete defect. Read `<run>/feedback.json` first (`feedback.mjs read <run>`), and acknowledge it when applied (`feedback.mjs ack <run>`).
3. Then prove it: re-capture and compare with the last run, as `loupe:look` does in **verify** mode. Say what is fixed, still open and newly broken, with before and after pictures.

Fix the cause in the right layer, in the project's own patterns, and add no clutter. Only what was approved or asked for changes.
