---
name: summary
description: Loupe stage 4. Turn findings into something the user can see — numbered marks drawn on the live screenshots, an HTML report with every screen and finding, and a short chat summary that leads with the most important problems and shows the marked images.
---

# Summary

`cdp` = `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs"`.

## 1. Mark the screenshots

For each screen with findings, put the screen back in the same state (Review's steps) and run:

```
cdp mark <run>/findings.json <screen-id> <run>/marked/<screen-id>-1440.png 1440x900
```

It outlines each finding's element with a numbered badge (colour by severity: high red, medium amber, low blue) and captures. Findings without a selector are listed in a corner legend. Repeat at 390 for mobile findings. Read each marked PNG to check the marks landed on the right elements; fix any selector that missed and re-mark.

## 2. Build the report

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/report.mjs" <run>/findings.json
```

writes `<run>/report.html`: per screen, the marked image beside its numbered findings (axis, severity, detail, fix, status), plus a summary table. Give the user the path (it opens in any browser).

## 3. Tell the user, in chat

Keep it short and visual:

- **One line**: mode, screens covered, counts by severity.
- **What works** — one or two lines.
- **Top findings** — the highs, then the most visible mediums: `F3 · high · Settings › Keys — Clear deletes the key with no confirm`. At most ~8; the rest are in the report.
- **The marked images** — reference the marked screenshot paths for the screens that matter (the user's interface shows images you Read; mention each path so they can open it).
- **Over-complexity & dead behaviour** — called out separately; these are often the biggest wins.
- **System drift** — how far the screen strays from the design system (off-scale values, one-off components), as a count and the worst examples.
- **Against your references** — when references were in play, put the reference image beside the marked shot and list the *borrow* traits that are missing.
- After a Fix cycle: **before → after** per screen, what changed, what's left.

Then go to Elicit (unless the mode skips it).
