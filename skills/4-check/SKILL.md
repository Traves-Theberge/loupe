---
name: 4-check
description: "A full review when you want one — real screenshots, 9-axis critique, WCAG 2.2 AA accessibility, and what was found marked on the page (read-only)."
argument-hint: "[screens or focus, e.g. settings, or 'a11y on checkout', or 'what changed since last time']"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:look` skill in **audit** mode (**a11y** when asked for accessibility, contrast or WCAG; **verify** when asked what changed since the last run) on:

$ARGUMENTS

The booklet already checks a page by itself when it is redrawn and when it is built, for what got worse. This is the deeper look at how good a screen is, and nobody has to run it on the way to Build.

Changes no code. Walks the user's main tasks step by step, tries real content (long names, translations, 200% zoom), and looks for clutter and decoration that help nobody. Asks which screen sizes matter if it doesn't know yet, captures live screenshots and every state of every interactive component at desktop and mobile, compares each with its published standard, runs per-size fit/control/health checks, challenges its own findings, and marks each one with who it hurts and how to tell it is fixed.

When the project has a booklet, give each screen its id from `.loupe/app.json` in `findings.json`: the findings then show on that page by themselves, for the user to take or leave. Opens the gallery (`gallery.mjs`) and returns the marked screenshots in a structured per-screen report.
