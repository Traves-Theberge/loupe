---
name: discovery
description: Loupe stage 1. Learn the project and reach the live app before judging anything — read the loupe profile and standing decisions, the design system and shared components, the routes, connect to the DevTools page, and list the screens and states in scope.
---

# Discovery

Goal: know what "good" means *in this project* and be able to put any in-scope screen on screen.

## Steps

1. **Profile.** Read `.claude/loupe.json`. Missing → infer the same fields (below) and offer `/loupe:init` in the Summary. Read `.loupe/decisions.json` (standing preferences) if present.
2. **Design system.** Find and read, in this order: the profile's `designDoc`; `DESIGN.md`, `docs/design*`, `STYLEGUIDE*`; the token source (CSS variables, `tailwind.config`, `theme.ts`); the shared components folder (profile `components`, `components/ui`, a kit/hud folder). Extract the rules you will judge by: spacing scale, radii, type scale, colour roles, the primary/secondary button rule, form patterns, anything marked "never".
3. **Stack.** From `package.json`: framework, dev and build scripts, test/typecheck commands, Electron. Note how a change reaches the screen (hot reload vs build + reload).
4. **Routes.** From the profile, or the router (React Router, Next `app/`/`pages/`, Vue Router, hash routes). For each screen in scope note how to reach it and its states worth seeing: empty / filled / error / loading; create vs edit dialogs; tabs; long content.
5. **Reach it.** `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" pages`. Pick the page (`--page`). If nothing answers, follow the profile's `start` rule — start it only when `allowed`, otherwise tell the user exactly how and stop. For a web app with a running dev server, `cdp.mjs launch <url>` opens a browser.
6. **Scope list.** Write the screens and states you will capture into the run folder as `scope.md` — it is the checklist Review works from.

## Output

The run folder created, `scope.md`, and a short note of the rules you extracted (they go into the critique). In **discover** mode, go straight to Summary with the screen map.
