---
name: 3-inspect
description: "Step 3: Inspect your live UI — real screenshots, 9-axis critique, WCAG 2.2 AA accessibility, and numbered visual marks (read-only)."
argument-hint: "[screens or focus — e.g. settings, or 'a11y on checkout']"
---

Use the `loupe:look` skill in **audit** mode (or **a11y** mode if the user asks for accessibility / contrast / WCAG) on:

$ARGUMENTS

Changes no code. Captures live screenshots, runs per-size fit/control/health checks, marks every finding on the screenshots, opens/connects the Loupe sidecar (`gallery.mjs`), and returns embedded marked screenshots wrapped in a structured per-screen report.
