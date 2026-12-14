---
name: discovery
description: Loupe stage 1. Learn the project and reach the live app before judging anything — read the loupe profile and standing decisions, the design system and shared components, the routes, connect to the DevTools page, and list the screens and states in scope.
---

# Discovery

Goal: know what "good" means *in this project* and be able to put any in-scope screen on screen.

## Steps

1. **Profile and brief.** Read `.claude/loupe.json` and `.loupe/brief.json` (task, screens, feel, references, constraints — from onboarding). No brief → run `loupe:onboard` first. Read `.loupe/decisions.json` (standing preferences) if present. The brief's *feel* and *references* steer the critique; its *constraints* are never proposed against.
2. **Ground it.**
   - *Design system* — load `.loupe/system.json` / `system.md`. Missing, or older than the token files and design doc → run the **`loupe:system`** skill first. This is the yardstick: scales, colour roles, components, rules with sources.
   - *References* — load the references (profile `references`, `.loupe/references/*/ref.json`) whose `for` matches the screens in scope: their images and their *borrow* / *avoid* lists. If the user names a product or shares an image now, add it with **`loupe:references`**.
   - *Live drift* — `cdp.mjs styles --tokens .loupe/system.json` on each screen in scope during Review; off-scale values become evidence for the critique.
3. **Stack.** Identify the framework with `${CLAUDE_PLUGIN_ROOT}/docs/frameworks.md` (Angular, Solid, React/Next/Remix, Vue/Nuxt, Svelte/SvelteKit, Qwik, Astro, Lit, Ember, htmx/server-rendered, plain HTML, Electron, Tauri, Capacitor, Flutter web, Storybook…): its dev server and default URL, where routes and the design system live, how a change reaches the screen, and its caveats (shadow DOM, canvas rendering, hydration). Note test/typecheck/build commands from `package.json` or the project's own tooling.
4. **Routes.** From the profile, or the router (React Router, Next `app/`/`pages/`, Vue Router, hash routes). For each screen in scope note how to reach it and its states worth seeing: empty / filled / error / loading; create vs edit dialogs; tabs; long content.
5. **Reach it.** `node "${CLAUDE_PLUGIN_ROOT}/scripts/cdp.mjs" pages`. Pick the page (`--page`). If nothing answers, follow the profile's `start` rule — start it only when `allowed`, otherwise tell the user exactly how and stop. For a web app with a running dev server, `cdp.mjs launch <url>` opens a browser.
6. **Scope list.** Write the screens and states you will capture into the run folder as `scope.md` — it is the checklist Review works from.

## Output

The run folder created, `scope.md`, and a short note of the rules you extracted (they go into the critique). In **discover** mode, go straight to Summary with the screen map.
