---
name: stage-onboard
description: Loupe stage 0 — Onboard. First-run intake — when Loupe is used in a project for the first time (no .loupe/brief.json), or the user asks to set Loupe up, guide them to state the task and intent, pick and capture the right design references, name constraints, and build the design-system model — then write the brief and profile every later run starts from. Short, friendly, and skippable.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Onboarding

Contract: `<loupe-root>/docs/pipeline.md` §0. Inside a run, set `run.json` → `stage: "onboard"`, this step `running`, and show the progress line (`Loupe · 1/6 Onboard — learning the project · next: four quick questions`) with the `onboard.auto` tip (`summary-format.md` §0). Called through the `setup` skill there is no run: the line has no `n/m`.

Loupe is only as good as what it's aiming at. The first run spends two or three minutes finding out — then never asks again. It is setup, not a step of the work.

Run this when `.loupe/brief.json` doesn't exist (or the user says "set up loupe", "start over", "new brief"). If the user's first message already says "just do it", or asks for one **fix**, an **a11y** or **verify** look, or a list of screens, ask nothing: infer a brief from the request and the code, write it marked `"inferred": true`, and continue — offer the full intake in the Summary.

## Before asking anything — look

Spend a minute so the questions are informed: read the profile if any, `package.json`, the design doc and tokens (a quick pass of `loupe:ground-system` §1), the router for the screen list, and take one desktop screenshot of the app's main screen if it's reachable. You'll use these to make the questions concrete ("I see a settings page, a chat and a dashboard — which matter?").

## The intake (one round of 4 questions, then references)

Use AskUserQuestion (Claude Code) or `ask_question` (Antigravity) when available; each question must stand on its own.

1. **The task** — what they want from Loupe right now, as modes in plain words, multi-select:
   *Find what's wrong* (audit) · *Make it clean and polished* (polish) · *Rethink a screen* (redesign) · *Fix something specific* (fix) · *Check accessibility* (a11y).
2. **Where** — the screens that matter most, from the routes you found (multi-select, plus "everything"). Under each, name the main thing people do there; the answer, with anything they say about who uses it, becomes `tasks` and `users`.
3. **The feel** — the direction they're after, multi-select: *calm & minimal* · *dense & powerful* · *friendly & warm* · *bold & expressive* · *native-app polish* — and anything that bugs them today (free text via "Other").
4. **Sizes** — "Which screen sizes should this work best at?", multi-select: *Phone (390 × 844)* · *Tablet (768 × 1024)* · *Laptop (1280 × 800)* · *Large desktop (1440 × 900)*; "Other" takes their own (a 420px side panel, 360 × 800). Say what the code suggests — breakpoints, a viewport meta, an Electron window's minimum size — and put "(Recommended)" on the one it points to. **Never skip this one.**

**Then, only when the task is a redesign or a new app, a second short round: references** (anything else skips this, and research with it) — products whose UI they'd like this to learn from. Offer 3–4 well-known, public exemplars *suited to the screens they picked* (see the list below) plus "I'll paste a link or image" and "No references". Recommend the one closest to their stated feel. Ask it together with the constraints check below when that is needed.

Then, for each reference chosen: capture and measure it with **`loupe:ground-references`** (separate headless browser, public pages only), and **show it to the user** — start/connect the gallery (Summary §3; references appear in `[Loupe](sidecar://loupe/gallery/)` or `http://127.0.0.1:4477/refs`) — then confirm **what to borrow / avoid** in one short follow-up, offering the traits you observed as options.

Optionally a last check, only if unclear from the code: **constraints** — "anything that must not change?" (brand colours, a layout the team loves, a component library), and whether Loupe may start the app itself.

## Sizes → the profile

| They pick | `mobile` | `desktop` | Added to `sizes` |
| --- | --- | --- | --- |
| Phone | `390x844` | | `390x844` |
| Tablet | | | `768x1024` |
| Laptop | | `1280x800` | `1280x800 1280x640` |
| Large desktop | | `1440x900` | `1440x900` |
| Their own (a side panel, a kiosk, `360x800`) | when under 600 wide | otherwise | as given |

`mobile` and `desktop` are the two sizes that get screenshots, component sheets and marks; every size in `sizes` gets the fit sweep and a written verdict. A narrow size that is **not a phone** (a side panel, a small desktop window) also gets `viewports.touch: false`, so it is measured with a mouse and not as a touch screen. With only small sizes picked, set `desktop` to the largest of them; with only large ones, set `mobile` to the smallest. Large desktop wins over Laptop for `desktop`.

Write them to `brief.json` → `sizes` and `.loupe/profile.json` → `viewports`. Nobody to ask (autonomous, "just do it"): use all four with Phone and Large desktop captured, and say so in the recap.

## Reference starting points (suggest, never impose)

| Screen type | Exemplars to offer |
| --- | --- |
| Settings & preferences | Linear settings · Vercel dashboard settings · GitHub settings · macOS System Settings |
| Forms & editors | Stripe Checkout · Linear issue editor · Notion page properties · Figma property panels |
| Dashboards & data | Vercel analytics · Stripe dashboard · Grafana · PostHog |
| Chat & assistants | ChatGPT · Claude.ai · Slack · Linear comments |
| Lists & tables | Linear issues · Airtable · GitHub pull requests |
| Onboarding & empty states | Linear onboarding · Notion templates · Raycast |
| Marketing & landing | Stripe · Vercel · Linear homepage |

Pick by the user's feel too: *calm & minimal* → Linear, Vercel; *dense & powerful* → Grafana, Airtable; *friendly & warm* → Notion, Slack; *native polish* → macOS, Raycast.

## Write it down

- **`.loupe/brief.json`**:

```json
{
  "created": "2026-12-14",
  "task": ["polish"],
  "screens": ["settings", "editors"],
  "users": ["admins of small teams, new to the product"],
  "tasks": ["Invite a teammate", "Change the billing address"],
  "feel": ["calm & minimal"],
  "sizes": ["390x844", "768x1024", "1440x900"],
  "bugs": "forms feel rough; too many lines and boxes",
  "references": ["linear-settings", "stripe-checkout"],
  "constraints": ["keep the dark theme and the cyan accent"]
}
```

- `users` and `tasks` are what the user said, or what the code and README show (then add `"inferred": true`). Never make up a persona.
- The profile (`.loupe/profile.json`) — create or update it from `<loupe-root>/templates/loupe.json`, filling `url`, `cdp`, `start` (with `allowed` — whether Loupe may start the app), `verify`, `references` and `system`; drop what doesn't apply.
- **`.loupe/app.json`** — every screen and state of the app in one list, with `loupe:app` → *Writing the list*: `node "<loupe-root>/scripts/app.mjs" init`, make it true, then `app.mjs check`. Name it as `app` in the profile. Reviews take their screens from it, and the board (`gallery.mjs .loupe --app`) shows them live. A quick start may leave it out: drop `app` from the profile, and offer it in the recap.
- Build the design-system model with **`loupe:ground-system`** if it doesn't exist yet (`.loupe/system.json` with `spacing`, `radii`, `fontSizes`, `colors`).
- Standing rules from the constraints go into `.loupe/decisions.json`.

## Finish

Done when `brief.json` parses, the profile has `url` and `cdp`, the system model exists, and each chosen reference has `borrow` and `avoid`. Inside a run, set this step `done` (note: `brief written`).

The **onboarding recap** in the standard format (`<loupe-root>/docs/summary-format.md` §5) — task, screens, feel, sizes, references with what to borrow and avoid, constraints, the design-system digest — and the next step, which is usually to start the run they asked for right away ("Starting the polish of Settings now"). Later runs read the brief in Discovery: the *feel* and *references* steer the critique, the *constraints* are never proposed against.
