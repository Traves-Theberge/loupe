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
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, type Dirent } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { installed, kindsOf, pagesOf } from './lib/stack.mjs'

interface PackageJson {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  scripts?: Record<string, string>
}

interface DetectedFramework {
  name: string
  url: string | null
  start?: string | null
}

type FrameworkCheck = readonly [name: string, test: () => boolean, url: string | null]

const args = process.argv.slice(2)
if (args.includes('--help')) {
  console.log('usage: discover.mjs [repo-dir] [--json out.json]')
  process.exit(0)
}

const out = args.includes('--json') ? args[args.indexOf('--json') + 1] : null
const root = resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') ?? '.')
if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error(`not a folder: ${root}\nusage: discover.mjs [repo-dir] [--json out.json]`)
  process.exit(2)
}

const SKIP = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.output',
  'out',
  'coverage',
  '.turbo',
  '.cache',
  'vendor',
  'target',
  '.loupe',
])
const rel = (p: string): string => relative(root, p).replaceAll('\\', '/')

const files: string[] = []
const walk = (dir: string, depth: number): void => {
  if (depth > 7 || files.length > 20000) return
  let entries: Dirent[]
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.storybook' && e.name !== '.claude') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) {
      if (!SKIP.has(e.name) && !installed(p)) walk(p, depth + 1)
    } else {
      files.push(p)
    }
  }
}
walk(root, 0)

const read = (p: string): string => {
  try {
    return readFileSync(p, 'utf8')
  } catch {
    return ''
  }
}

// package.json(s) — the root one plus workspace ones near the top
const pkgs = files
  .filter((f) => f.endsWith('package.json') && rel(f).split('/').length <= 3)
  .map((f) => ({
    path: rel(f),
    json: (() => {
      try {
        return JSON.parse(read(f)) as PackageJson
      } catch {
        return {} as PackageJson
      }
    })(),
  }))

const deps: Record<string, string> = Object.assign(
  {},
  ...pkgs.map((p) => ({ ...p.json.dependencies, ...p.json.devDependencies })),
)
const has = (d: string): boolean => Object.keys(deps).some((k) => k === d || k.startsWith(d + '/'))
const anyFile = (re: RegExp): boolean => files.some((f) => re.test(rel(f)))

const FRAMEWORKS: readonly FrameworkCheck[] = [
  ['TanStack Start', () => has('@tanstack/react-start') || has('@tanstack/solid-start'), 'http://localhost:3000'],
  ['Gatsby', () => has('gatsby'), 'http://localhost:8000'],
  ['Docusaurus', () => has('@docusaurus/core'), 'http://localhost:3000'],
  ['VitePress', () => has('vitepress'), 'http://localhost:5173'],
  ['Eleventy', () => has('@11ty/eleventy'), 'http://localhost:8080'],
  ['Angular', () => has('@angular/core') || anyFile(/(^|\/)angular\.json$/), 'http://localhost:4200'],
  ['SolidStart', () => has('@solidjs/start'), 'http://localhost:3000'],
  ['Solid', () => has('solid-js'), 'http://localhost:5173'],
  ['Next.js', () => has('next'), 'http://localhost:3000'],
  [
    'Remix / React Router 7',
    () => has('@remix-run/react') || (has('react-router') && /^\D*7/.test(deps['react-router'] ?? '')),
    'http://localhost:5173',
  ],
  ['Nuxt', () => has('nuxt'), 'http://localhost:3000'],
  ['Vue', () => has('vue'), 'http://localhost:5173'],
  ['SvelteKit', () => has('@sveltejs/kit'), 'http://localhost:5173'],
  ['Svelte', () => has('svelte'), 'http://localhost:5173'],
  ['Qwik', () => has('@builder.io/qwik'), 'http://localhost:5173'],
  ['Astro', () => has('astro'), 'http://localhost:4321'],
  ['Preact', () => has('preact'), 'http://localhost:5173'],
  ['React', () => has('react'), 'http://localhost:5173'],
  ['Lit', () => has('lit'), 'http://localhost:8000'],
  ['Stencil', () => has('@stencil/core'), 'http://localhost:3333'],
  ['Alpine.js', () => has('alpinejs'), null],
  ['Ember', () => has('ember-source'), 'http://localhost:4200'],
  [
    'htmx',
    () => has('htmx.org') || files.some((f) => /\.(html|erb|jinja|j2|heex|blade\.php|tmpl)$/.test(f) && read(f).includes('hx-')),
    null,
  ],
  ['Electron', () => has('electron'), null],
  ['Tauri', () => has('@tauri-apps/api') || anyFile(/(^|\/)src-tauri\//), null],
  [
    'Capacitor / Ionic',
    () => has('@capacitor/core') || has('@ionic/core') || has('@ionic/react') || has('@ionic/angular'),
    'http://localhost:8100',
  ],
  ['Flutter web', () => anyFile(/(^|\/)pubspec\.yaml$/), null],
  ['Storybook', () => anyFile(/(^|\/)\.storybook\//) || has('storybook'), 'http://localhost:6006'],
]

const frameworks: DetectedFramework[] = FRAMEWORKS.filter(([, test]) => test()).map(([name, , url]) => ({ name, url }))
// A server's own pages come first: what it carries from npm is there to serve them.
for (const k of kindsOf(root, files).reverse()) frameworks.unshift(k)
if (!frameworks.length && anyFile(/(^|\/)index\.html$/)) frameworks.push({ name: 'Plain HTML', url: null })

const scripts: Record<string, string> = Object.assign({}, ...pkgs.map((p) => p.json.scripts ?? {}))
const pick = (re: RegExp) => Object.entries(scripts).filter(([k]) => re.test(k)).map(([k, v]) => ({ name: k, run: v }))

// Routes: file-route folders and declared paths
const routeFiles = files.filter(
  (f) =>
    /(^|\/)(app|pages|routes|src\/routes|src\/pages|src\/app)\/.*\.(tsx|jsx|ts|js|vue|svelte|astro|mdx?)$/.test(rel(f)) &&
    !/\.(test|spec|stories)\./.test(f) &&
    !/(^|\/)(api|_components|components)\//.test(rel(f)),
)
const fileRoutes = routeFiles
  .map(
    (f) =>
      rel(f)
        .replace(/^.*?(app|pages|routes)\//, '/')
        .replace(/\/(page|index|\+page|\+layout|layout|route)\.[a-z]+$/, '/')
        .replace(/\.[a-z]+$/, '')
        .replace(/\/+$/, '') || '/',
  )
  .filter((r, i, a) => a.indexOf(r) === i)
  .slice(0, 80)

const declared = pagesOf(root, files)
for (const f of files.filter((f) => /\.(tsx?|jsx?|vue)$/.test(f) && /rout/i.test(f) && !/node_modules/.test(f)).slice(0, 60)) {
  for (const m of read(f).matchAll(/\bpath\s*:\s*['"`]([^'"`]+)['"`]/g)) declared.push(m[1])
}

// Hash routes: literal '#/a/b' strings, plus routes built from a list —
// `const VIEWS = ['console', 'settings']` with `location.hash = '/' + view`
// or `hash.split('/')[0]` checked against it. Lists in other files read
// through a helper of the hash file with a known route (`deepLink('agent')`
// next to `const TABS = [...]`) become sub-routes: `#/agent/<tab>`.
const hashRoutes: string[] = []
const hashFiles: string[] = []
const stringArrays = (t: string): Array<{ name: string; items: string[] }> =>
  [...t.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*\[\s*((?:['"`][a-z][\w-]*['"`]\s*,?\s*){2,})\]/g)].map(
    (m) => ({
      name: m[1],
      items: [...m[2].matchAll(/['"`]([a-z][\w-]*)['"`]/g)].map((x) => x[1]),
    }),
  )
const routeish = /view|route|page|tab|section|screen|panel|step/i

for (const f of files.filter((f) => /\.(tsx?|jsx?|vue|svelte)$/.test(f)).slice(0, 4000)) {
  const t = read(f)
  if (!/location\.hash|hashchange|createWebHashHistory|createHashRouter|HashRouter|useHash/.test(t)) continue
  hashFiles.push(f)
  for (const m of t.matchAll(/['"`]#\/([a-z][\w\-/]*)['"`]/g)) hashRoutes.push('#/' + m[1].replace(/\/+$/, ''))
  // The hash is computed from a variable, or parsed and compared with a list: the list names the routes.
  const built =
    /location\.hash\s*=\s*(?!['"]#?\/?[\w-]*['"])/.test(t) ||
    /hash[\s\S]{0,80}?\.split\(\s*['"]\/['"]\s*\)/.test(t) ||
    /\.hash\.(?:slice|replace|substring)\(/.test(t)
  if (!built) continue
  for (const arr of stringArrays(t)) {
    if (routeish.test(arr.name) || new RegExp(`\\b${arr.name}\\b[^\\n]{0,40}\\.includes\\(`).test(t)) {
      for (const x of arr.items) hashRoutes.push('#/' + x)
    }
  }
}

// Sub-routes through a helper of a hash file: helper('agent') in a file that also has a route-ish list.
const helpers = new Set(
  hashFiles.flatMap((f) => [...read(f).matchAll(/export\s+(?:function|const)\s+([a-zA-Z_$][\w$]*)/g)].map((m) => m[1])),
)
const top = new Set(hashRoutes.map((r) => r.split('/')[1]))
for (const f of files.filter((f) => /\.(tsx?|jsx?|vue|svelte)$/.test(f)).slice(0, 4000)) {
  const t = read(f)
  for (const h of helpers) {
    for (const m of t.matchAll(new RegExp(`\\b${h}\\(\\s*['"]([a-z][\\w-]*)['"]`, 'g'))) {
      if (!top.has(m[1])) continue
      for (const arr of stringArrays(t)) {
        if (routeish.test(arr.name)) {
          for (const x of arr.items) hashRoutes.push(`#/${m[1]}/${x}`)
        }
      }
    }
  }
}

// Tokens
const css = files.filter((f) => /\.(css|scss|sass|less|pcss)$/.test(f) && !/\.min\./.test(f))
const tokenFiles = css
  .map((f) => ({ path: rel(f), vars: (read(f).match(/--[\w-]+\s*:/g) ?? []).length }))
  .filter((t) => t.vars >= 5)
  .sort((a, b) => b.vars - a.vars)
  .slice(0, 10)
const themeConfigs = files
  .filter((f) =>
    /(^|\/)(tailwind\.config\.[cm]?[jt]s|theme\.[jt]sx?|tokens?\.(json|[jt]s)|design-tokens?\.json|variables\.(s?css))$/.test(
      rel(f),
    ),
  )
  .map(rel)
const tailwindV4 = css.filter((f) => /@theme\b/.test(read(f))).map(rel)

// Components and docs
const componentDirs = [
  ...new Set(
    files
      .filter((f) => /\/(components\/ui|components\/common|components\/shared|ui\/components|design-system|ds|kit)\//.test(rel(f)))
      .map((f) => rel(f).replace(/\/[^/]+$/, '')),
  ),
].slice(0, 12)
const designDocs = files
  .filter((f) => /(^|\/)(DESIGN|STYLEGUIDE|design[-_]?system|BRAND)[^/]*\.mdx?$/i.test(rel(f)) || /\/docs\/design[^/]*\.mdx?$/i.test(rel(f)))
  .map(rel)

const profile = existsSync(join(root, '.loupe', 'profile.json'))
  ? '.loupe/profile.json'
  : existsSync(join(root, '.claude', 'loupe.json'))
    ? '.claude/loupe.json'
    : null
const loupe = {
  profile,
  brief: existsSync(join(root, '.loupe', 'brief.json')),
  system: existsSync(join(root, '.loupe', 'system.json')),
  references: existsSync(join(root, '.loupe', 'references')) ? readdirSync(join(root, '.loupe', 'references')).length : 0,
}

const result = {
  root: root.replaceAll('\\', '/'),
  frameworks,
  scripts: {
    dev: pick(/^(dev|start|serve|develop)$/),
    build: pick(/^build/),
    test: pick(/^test/),
    typecheck: pick(/type.?check|^tsc|^check$/),
    storybook: pick(/storybook/),
  },
  routes: {
    files: fileRoutes,
    declared: [...new Set(declared)].slice(0, 80),
    hash: [...new Set(hashRoutes)].sort().slice(0, 80),
  },
  tokens: { cssVariables: tokenFiles, configs: themeConfigs, tailwindTheme: tailwindV4 },
  components: componentDirs,
  designDocs,
  loupe,
  scanned: files.length,
}

const json = JSON.stringify(result, null, 2)
if (out) {
  mkdirSync(dirname(resolve(out)), { recursive: true })
  writeFileSync(out, json + '\n', 'utf8')
}
console.log(json)
