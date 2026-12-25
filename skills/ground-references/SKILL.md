---
name: ground-references
description: Loupe stage 1 — Ground references, part of Discover (also used by Onboard and /loupe:add-reference) — products, pages or images the user wants their UI to learn from ("make settings feel like Linear", a Figma export, a Dribbble shot, a competitor's checkout). Captures each reference at the same viewports, measures it, notes what to borrow and what to avoid, and keeps them in .loupe/references/ so critique and redesign can compare side by side.
user-invocable: false
disable-slash-command: true
---

# References

Contract: `${CLAUDE_PLUGIN_ROOT}/docs/pipeline.md` → *Ground · References*. Show `Loupe · Reference — capturing <name>` when called directly; inside Discover or Onboard it is part of that step.

A reference turns "make it nicer" into "make it like *this*, in *these* ways". Keep each one small, specific and measured.

Borrow how it **works** — structure, order, density, what it leaves out — before how it looks. Award galleries mostly show marketing pages: for an app screen, learn from products people use all day. Capitals, small labels over headings, gradients, glows and boxes in boxes go under `avoid`, however good the site is, unless the user asked for them (`loupe:craft-simplicity`).

## Adding a reference

Triggered by `/loupe:add-reference <url | image path> [what to borrow]`, or when the user names a product or attaches an image during Elicit.

1. **Capture.**
   - *URL* — open it in a separate browser so the user's app is untouched: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" --port 9333 launch <url> --headless`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" --port 9333 shot <ref>/desktop.png 1440x900` and `… shot <ref>/mobile.png 390x844` (the profile's `viewports` if different). Public pages only; never sign in to anything, never accept terms or cookies beyond dismissing a banner, never submit forms. If it needs a login, ask the user for a screenshot instead.
   - *Image* — copy it into the folder as given (Figma exports, screenshots, mood boards).
2. **Measure** (URLs) — `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" --port 9333 styles <ref>/styles.json`: type scale, spacing rhythm, radii, palette. For images, estimate the same by eye and say they're estimates. Then close the reference browser: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" --port 9333 close`.
3. **Describe** — what makes it work, as borrowable traits: density, row height, label style, how primary actions are shown, how much chrome, how sections are separated, motion. Ask the user (or infer from their words) **what to borrow** and **what to avoid** — a reference is never "copy everything".
4. **Store** — `.loupe/references/<slug>/` with `desktop.png`, `mobile.png` (or the image), `styles.json` when measured, and `ref.json`:

```json
{
  "name": "Linear — settings",
  "source": "https://linear.app/settings",
  "added": "2026-12-14",
  "for": ["settings", "forms"],
  "borrow": ["44px rows with label left, control right", "sections separated by space, no boxes", "one accent, used only for the primary action"],
  "avoid": ["its very low contrast secondary text"],
  "measured": { "rowHeight": 44, "fontSizes": [12, 13, 14], "radii": [6], "sectionGap": 32 }
}
```

and add `{ "name", "path", "for" }` to the profile's `references` list.

Respect copyright and brands: references are for learning patterns and proportions, not copying assets, logos, illustrations or text.

## Using references

- **Discovery** loads the references whose `for` matches the screens in scope.
- **Critique** adds evidence: "rows are 56px; the Linear reference you chose uses 44px — borrow: denser rows". Only against the traits under `borrow`; never penalise a difference the user didn't ask for.
- **Summary** shows reference and current screen side by side: list the reference in `run.json` → `references` as `{ "slug", "path": ".loupe/references/<slug>", "for": [screen-ids], "keep": true|false }` and `report.mjs` puts its `desktop.png` with the borrow and avoid lists in a *Reference* panel beside that screen. All references are also in the gallery's `/refs`.
- **Elicit (redesign)** offers directions *anchored* in references: "Direction A — Linear-style rows (ref) · Direction B — Stripe-style cards (ref)".
