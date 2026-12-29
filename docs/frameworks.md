# Frameworks — how Loupe finds, reaches and reloads any web UI

Loupe judges the rendered page, so it works with anything that renders in a Chromium engine. What changes per stack is only **how to start it, where its routes and design system live, and how a change reaches the screen**. Discovery uses this table; a project profile (`.loupe/profile.json`) overrides it.

Detect by `package.json` dependencies, the package files of other languages (`requirements.txt`, `pyproject.toml`, `composer.json`, `Gemfile`, `mix.exs`, `*.csproj`, `Cargo.toml`, `go.mod`, `pom.xml`), a Python script's imports, and config files. `discover.mjs` does it (`lib/stack.mjs`), and says how each is started.

| Stack | Detect | Dev server (default URL) | Routes live in | Design system usually in | A change reaches the screen by |
| --- | --- | --- | --- | --- | --- |
| **Angular** | `@angular/core`, `angular.json` | `ng serve` (`:4200`) | `*.routes.ts`, `RouterModule.forRoot` | `styles.scss`, `_variables.scss`, Angular Material theme (`mat.define-theme`), `tailwind.config` | HMR / live reload |
| **Solid / SolidStart** | `solid-js`, `@solidjs/start` | `vite` / `vinxi dev` (`:3000`/`:5173`) | `src/routes/**` (file routes), `@solidjs/router` | CSS vars, `tailwind.config`, Kobalte / Ark UI | HMR |
| **React (Vite / CRA)** | `react`, `vite` | `vite` (`:5173`) / `:3000` | `react-router` config, `createBrowserRouter` | CSS vars, Tailwind, shadcn `components/ui`, MUI/Chakra theme | HMR |
| **Next.js** | `next` | `next dev` (`:3000`) | `app/**/page.tsx`, `pages/**` | `globals.css`, Tailwind, `components/ui` | Fast Refresh |
| **Remix / React Router 7** | `@remix-run/*`, `react-router` v7 | `:5173` / `:3000` | `app/routes/**`, `routes.ts` | as React | HMR |
| **Vue / Nuxt** | `vue`, `nuxt` | `vite` (`:5173`) / `nuxi dev` (`:3000`) | `router/index.ts`, `pages/**` (Nuxt) | CSS vars, Tailwind, Vuetify / PrimeVue / Nuxt UI theme | HMR |
| **Svelte / SvelteKit** | `svelte`, `@sveltejs/kit` | `vite` (`:5173`) | `src/routes/**/+page.svelte` | `app.css`, Tailwind, Skeleton / shadcn-svelte | HMR |
| **Qwik** | `@builder.io/qwik` | `vite` (`:5173`) | `src/routes/**` | CSS vars, Tailwind | HMR |
| **Astro** | `astro` | `astro dev` (`:4321`) | `src/pages/**` | `global.css`, Tailwind, Starlight theme | HMR |
| **Preact** | `preact` | `vite` (`:5173`) | `preact-iso` / router config | CSS vars, Tailwind | HMR |
| **Lit / web components** | `lit`, `@lit/*` | `vite` / `web-dev-server` (`:8000`) | app router or `index.html` | `:host` CSS custom properties, design tokens package | HMR / reload |
| **Ember** | `ember-source` | `ember serve` (`:4200`) | `app/router.js` | `app/styles/**` | live reload |
| **htmx / server-rendered** (any language) | `htmx.org`, framework files | the app server (`:3000`/`:8000`/`:4000`) | the server's routes file | `app/assets`, `static/css`, Tailwind | reload after a template/CSS change |
| **Plain HTML / static** | `index.html`, no framework | any static server (`npx serve`, `:3000`) | files | the CSS files | reload |
| **Electron** | `electron` | `electron . --remote-debugging-port=9222` | the renderer's router | as its renderer framework | reload, or rebuild the renderer then reload |
| **Tauri** | `@tauri-apps/api`, `src-tauri/` | the frontend dev server (open it in Chrome) | the frontend's router | as its frontend | HMR in the dev server |
| **Capacitor / Ionic** | `@capacitor/core`, `@ionic/*` | the web dev server (`:8100`/`:5173`) | the framework's router | Ionic theme variables (`variables.css`) | HMR |
| **Gatsby / Docusaurus / VitePress / Eleventy** | `gatsby`, `@docusaurus/core`, `vitepress`, `@11ty/eleventy` | `:8000` / `:3000` / `:5173` / `:8080` | `src/pages/**`, `docs/**` | theme CSS variables | HMR |
| **Streamlit** | `streamlit` (package file or import) | `streamlit run app.py` (`:8501`) | the script, `pages/*.py`, `st.Page` | `.streamlit/config.toml` `[theme]` | reruns on save |
| **Gradio** | `gradio` | `python app.py` (`:7860`) | one page, `demo.route` | `gr.themes.*`, `css=` | restart, or `gradio app.py` |
| **Dash** | `dash` | `python app.py` (`:8050`) | `register_page` | `assets/*.css`, Dash Bootstrap / Mantine theme | hot reload with `debug=True` |
| **NiceGUI / Reflex** | `nicegui`, `reflex` | `:8080` / `:3000` | `@ui.page`, `@rx.page` | `ui.colors`, Tailwind classes / `rx.theme` | reload on save |
| **Panel, Shiny, Solara, marimo, Mesop, Taipy, Chainlit** | the package | `:5006`, `:8000`, `:8765`, `:2718`, `:32123`, `:5000`, `:8000` | the script | the framework's theme, a CSS file | reload on save, or restart |
| **Django / Flask / FastAPI / FastHTML** | the package | `:8000` / `:5000` / `:8000` / `:5001` | `urls.py`, `@app.route`, `@app.get` | `static/`, templates | reload |
| **Blazor / ASP.NET** | `*.razor`, `*.cshtml` | `dotnet watch` (`:5000`, or as `launchSettings.json` says) | `@page` | `wwwroot/css`, `*.razor.css`, MudBlazor / Radzen theme | hot reload |
| **Laravel / Symfony / WordPress** | `composer.json`, a theme's `style.css` | `:8000` / `:8000` / the site's own | `routes/web.php`, attributes, templates | `resources/css`, Filament / Flux theme, `theme.json` | Vite HMR or reload |
| **Rails / Phoenix** | `Gemfile`, `mix.exs` | `:3000` / `:4000` | `config/routes.rb`, `router.ex` | `app/assets`, `assets/css` | reload |
| **Leptos / Dioxus / Yew, templ, Vaadin, Thymeleaf** | `Cargo.toml`, `go.mod`, `pom.xml` / `build.gradle` | `:3000` / `:8080` / `:8080` | the router | the CSS files | reload |
| **Hugo / Jekyll** | `hugo.toml`, `Gemfile` | `:1313` / `:4000` | `content/**` | the theme's CSS | live reload |
| **Flutter web** | `pubspec.yaml` + `web/` | `flutter run -d web-server` | `GoRouter`/`MaterialApp` routes | `ThemeData` | hot reload (`r`) |
| **Storybook** (any stack) | `.storybook/` | `storybook dev` (`:6006`) | stories (`iframe.html?id=…`) — great for capturing components in every state | the stack's | HMR |

## Notes

- **Reaching it.** A browser page needs a DevTools port: `cdp.mjs launch <url>` opens Chrome/Edge with one; an existing Chrome can be started with `--remote-debugging-port=9222`; Electron takes the same flag. Safari/Firefox-only rendering differences are out of scope — say so if the project targets them.
- **Shadow DOM** (Lit, Stencil, many design systems): `document.querySelector` stops at shadow roots. For selectors inside them, use `text=<exact text>` in findings, or a host selector plus a note; `cdp.mjs styles` samples light DOM only — say so in the critique when the design system lives in shadow DOM.
- **Canvas-rendered UIs** (Flutter web CanvasKit, some charts, games): there is no DOM to measure or mark. Critique from the screenshots alone, mark whole-screen findings (legend), and say that measurements are by eye.
- **Storybook** is often the best way to review a design system: each story is a component in one state, at a stable URL.
- **SSR flash / hydration**: wait for the app's ready signal (`cdp.mjs wait "…"`) rather than `readyState` alone — a server-rendered page can be "complete" before it is interactive.
