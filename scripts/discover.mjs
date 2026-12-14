#!/usr/bin/env node
// Loupe — map a repository's UI in one call (instead of a dozen Grep/Glob calls).
//
//   node scripts/discover.mjs [repo-dir] [--json out.json]
//
// Reports, as JSON: the framework(s) (per docs/frameworks.md), package scripts
// (dev / build / test / typecheck / storybook), the likely dev URL, routes
// (file-based route folders and paths declared in router configs), design-token
// sources (CSS custom properties with counts, Tailwind / theme configs), shared
// component folders, design docs, and Loupe's own files if present. Read-only;
// skips node_modules, build output and VCS folders.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--help')) {
  console.log('usage: discover.mjs [repo-dir] [--json out.json]')
  process.exit(0)
}
const out = args.includes('--json') ? args[args.indexOf('--json') + 1] : null
const root = resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') ?? '.')
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.svelte-kit', '.output', 'out', 'coverage', '.turbo', '.cache', 'vendor', 'target', '.loupe'])
const rel = (p) => relative(root, p).replaceAll('\\', '/')

const files = []
const walk = (dir, depth) => {
  if (depth > 7 || files.length > 20000) return
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.storybook' && e.name !== '.claude') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1) }
    else files.push(p)
  }
}
walk(root, 0)
const read = (p) => { try { return readFileSync(p, 'utf8') } catch { return '' } }

// package.json(s) — the root one plus workspace ones near the top
const pkgs = files.filter((f) => f.endsWith('package.json') && rel(f).split('/').length <= 3).map((f) => ({ path: rel(f), json: (() => { try { return JSON.parse(read(f)) } catch { return {} } })() }))
const deps = Object.assign({}, ...pkgs.map((p) => ({ ...p.json.dependencies, ...p.json.devDependencies })))
const has = (d) => Object.keys(deps).some((k) => k === d || k.startsWith(d + '/'))
const anyFile = (re) => files.some((f) => re.test(rel(f)))

const FRAMEWORKS = [
  ['Angular', () => has('@angular/core') || anyFile(/(^|\/)angular\.json$/), 'http://localhost:4200'],
  ['SolidStart', () => has('@solidjs/start'), 'http://localhost:3000'],
  ['Solid', () => has('solid-js'), 'http://localhost:5173'],
  ['Next.js', () => has('next'), 'http://localhost:3000'],
  ['Remix / React Router 7', () => has('@remix-run/react') || (has('react-router') && /^\D*7/.test(deps['react-router'] ?? '')), 'http://localhost:5173'],
  ['Nuxt', () => has('nuxt'), 'http://localhost:3000'],
  ['Vue', () => has('vue'), 'http://localhost:5173'],
  ['SvelteKit', () => has('@sveltejs/kit'), 'http://localhost:5173'],
  ['Svelte', () => has('svelte'), 'http://localhost:5173'],
  ['Qwik', () => has('@builder.io/qwik'), 'http://localhost:5173'],
  ['Astro', () => has('astro'), 'http://localhost:4321'],
  ['Preact', () => has('preact'), 'http://localhost:5173'],
  ['React', () => has('react'), 'http://localhost:5173'],
  ['Lit', () => has('lit'), 'http://localhost:8000'],
  ['Ember', () => has('ember-source'), 'http://localhost:4200'],
  ['htmx', () => has('htmx.org') || files.some((f) => /\.(html|erb|jinja|j2|heex|blade\.php|tmpl)$/.test(f) && read(f).includes('hx-')), null],
  ['Electron', () => has('electron'), null],
  ['Tauri', () => has('@tauri-apps/api') || anyFile(/(^|\/)src-tauri\//), null],
  ['Capacitor / Ionic', () => has('@capacitor/core') || has('@ionic/core') || has('@ionic/react') || has('@ionic/angular'), 'http://localhost:8100'],
  ['Flutter web', () => anyFile(/(^|\/)pubspec\.yaml$/), null],
  ['Storybook', () => anyFile(/(^|\/)\.storybook\//) || has('storybook'), 'http://localhost:6006'],
]
const frameworks = FRAMEWORKS.filter(([, test]) => test()).map(([name, , url]) => ({ name, url }))
if (!frameworks.length && anyFile(/(^|\/)index\.html$/)) frameworks.push({ name: 'Plain HTML', url: null })

const scripts = Object.assign({}, ...pkgs.map((p) => p.json.scripts ?? {}))
const pick = (re) => Object.entries(scripts).filter(([k]) => re.test(k)).map(([k, v]) => ({ name: k, run: v }))

// Routes: file-route folders and declared paths
const routeFiles = files.filter((f) => /(^|\/)(app|pages|routes|src\/routes|src\/pages|src\/app)\/.*\.(tsx|jsx|ts|js|vue|svelte|astro|mdx?)$/.test(rel(f)) && !/\.(test|spec|stories)\./.test(f) && !/(^|\/)(api|_components|components)\//.test(rel(f)))
const fileRoutes = routeFiles.map((f) => rel(f).replace(/^.*?(app|pages|routes)\//, '/').replace(/\/(page|index|\+page|\+layout|layout|route)\.[a-z]+$/, '/').replace(/\.[a-z]+$/, '').replace(/\/+$/, '') || '/').filter((r, i, a) => a.indexOf(r) === i).slice(0, 80)
const declared = []
for (const f of files.filter((f) => /\.(tsx?|jsx?|vue)$/.test(f) && /rout/i.test(f) && !/node_modules/.test(f)).slice(0, 60)) {
  for (const m of read(f).matchAll(/\bpath\s*:\s*['"`]([^'"`]+)['"`]/g)) declared.push(m[1])
}
const hashRoutes = []
for (const f of files.filter((f) => /\.(tsx?|jsx?)$/.test(f)).slice(0, 3000)) {
  const t = read(f)
  if (t.includes('location.hash') || t.includes('hashchange')) for (const m of t.matchAll(/['"`]#\/([a-z][\w-]*)['"`]/g)) hashRoutes.push('#/' + m[1])
}

// Tokens
const css = files.filter((f) => /\.(css|scss|sass|less|pcss)$/.test(f) && !/\.min\./.test(f))
const tokenFiles = css.map((f) => ({ path: rel(f), vars: (read(f).match(/--[\w-]+\s*:/g) ?? []).length })).filter((t) => t.vars >= 5).sort((a, b) => b.vars - a.vars).slice(0, 10)
const themeConfigs = files.filter((f) => /(^|\/)(tailwind\.config\.[cm]?[jt]s|theme\.[jt]sx?|tokens?\.(json|[jt]s)|design-tokens?\.json|variables\.(s?css))$/.test(rel(f))).map(rel)
const tailwindV4 = css.filter((f) => /@theme\b/.test(read(f))).map(rel)

// Components and docs
const componentDirs = [...new Set(files.filter((f) => /\/(components\/ui|components\/common|components\/shared|ui\/components|design-system|ds|kit)\//.test(rel(f))).map((f) => rel(f).replace(/\/[^/]+$/, '')))].slice(0, 12)
const designDocs = files.filter((f) => /(^|\/)(DESIGN|STYLEGUIDE|design[-_]?system|BRAND)[^/]*\.mdx?$/i.test(rel(f)) || /\/docs\/design[^/]*\.mdx?$/i.test(rel(f))).map(rel)

const loupe = {
  profile: existsSync(join(root, '.claude', 'loupe.json')) ? '.claude/loupe.json' : null,
  brief: existsSync(join(root, '.loupe', 'brief.json')),
  system: existsSync(join(root, '.loupe', 'system.json')),
  references: existsSync(join(root, '.loupe', 'references')) ? readdirSync(join(root, '.loupe', 'references')).length : 0,
}

const result = {
  root: root.replaceAll('\\', '/'),
  frameworks,
  scripts: { dev: pick(/^(dev|start|serve|develop)$/), build: pick(/^build/), test: pick(/^test/), typecheck: pick(/type.?check|^tsc|^check$/), storybook: pick(/storybook/) },
  routes: { files: fileRoutes, declared: [...new Set(declared)].slice(0, 80), hash: [...new Set(hashRoutes)].slice(0, 40) },
  tokens: { cssVariables: tokenFiles, configs: themeConfigs, tailwindTheme: tailwindV4 },
  components: componentDirs,
  designDocs,
  loupe,
  scanned: files.length,
}
const json = JSON.stringify(result, null, 2)
if (out) writeFileSync(out, json)
console.log(json)
