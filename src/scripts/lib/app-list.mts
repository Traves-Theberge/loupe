// Loupe — a project's whole app as one list: .loupe/app.json read and checked, its screens
// (written there, or asked of the running page), or a guess from the routes. The board
// (scripts/lib/app-board.mjs), the review's scope (scripts/app.mjs) and coverage.mjs all
// use this one list, so they can't disagree. No side effects on import.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { basename, dirname, isAbsolute, join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connect, loadProfile, loaded, readLaunched, wait, writeJson } from './cdp-connect.mjs'
import type { CdpConnection } from './cdp-connect.mjs'
import { errorMessage } from './types.mjs'
import type { LoupeProfile } from './types.mjs'

const scripts = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const DEFAULT_FILE = '.loupe/app.json'
const CACHE = join('.loupe', 'app-screens.json')
const MAX_SCREENS = 5000

export interface AppDiagnostic {
  code: string
  message: string
}

export interface AppScreen {
  id: string
  group: string
  name: string
  title: string
  state?: string
  theme?: string
  path: string
  url: string | null
  files: string[]
  guessed?: boolean
}

export interface AppPlaybookDoc {
  title: string
  file: string
}

export interface AppJourney {
  name: string
  steps: string[]
  start: string | null
}

export interface AppCheck {
  name: string
  command: string
}

export interface AppSystemRef {
  file?: string
  url?: string
}

export interface AppSpec {
  name: string
  url: string | null
  watch: string[]
  screens: AppScreen[]
  screensFrom: { expression: string } | null
  system: AppSystemRef | null
  playbook: AppPlaybookDoc[]
  journeys: AppJourney[]
  checks: AppCheck[]
}

export interface LoadedApp extends AppSpec {
  from: 'app.json' | 'guessed' | null
  file: string
  profile: LoupeProfile
  guessed: boolean
  pending: boolean
  errors: AppDiagnostic[]
  warnings: AppDiagnostic[]
  start: string | null
}

export interface ProbeResult {
  ok: boolean
  code: string
  message: string
}

interface DiscoverResult {
  frameworks?: Array<{ url?: string; start?: string }>
  routes?: { files?: string[]; declared?: string[]; hash?: string[] }
  scripts?: { dev?: Array<{ name: string }> }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v)

const words = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

const hash = (...parts: string[]): string =>
  createHash('sha1').update(parts.join('\n')).digest('hex').slice(0, 6)

const readJson = <T = unknown,>(p: string): T | null => {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T
  } catch {
    return null
  }
}

export const isLocalHost = (host: string): boolean =>
  /^(localhost|[\w-]+\.localhost|127(\.\d{1,3}){3}|\[::1\])$/i.test(host)

/** `name` inside `project` as a full path, or null when it leads out — by `..`, a full path or a link. */
export function insideProject(project: string, name: unknown): string | null {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.includes('\0') ||
    isAbsolute(name) ||
    /^[a-z]:/i.test(name)
  ) {
    return null
  }
  const within = (base: string, p: string): boolean => {
    const r = relative(base, p)
    return !r.startsWith('..') && !isAbsolute(r)
  }
  const abs = resolve(project, name)
  if (!within(resolve(project), abs)) return null
  let real = abs
  while (!existsSync(real) && dirname(real) !== real) real = dirname(real)
  try {
    return within(realpathSync(project), realpathSync(real)) ? abs : null
  } catch {
    return null
  }
}

const slug = (s: string): string =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** A list of screens, checked: each gets an id that stays the same while its group and name do. */
function checkScreens(
  list: unknown[],
  {
    base,
    project,
    remote,
    add,
  }: {
    base: URL | null
    project: string
    remote: boolean
    add: (code: string, message: string) => void
  },
): AppScreen[] {
  const used = new Set<string>()
  const out: AppScreen[] = []
  if (list.length > MAX_SCREENS) {
    add('too-many', `the list has ${list.length} screens; ${MAX_SCREENS} is the most a board can hold`)
    return out
  }
  for (const [i, s] of list.entries()) {
    const which = `screen ${i + 1}`
    if (!isObject(s)) {
      add('wrong-type', `${which} should be an object with a group, a name and a path`)
      continue
    }
    // One screen in several states is one name with a `state` each, and a `theme` for its light or dark twin.
    const title = words(s.name)
    const state = words(s.state)
    const theme = words(s.theme).toLowerCase()
    const group = words(s.group) || 'Screens'
    const name = [title, state, theme].filter(Boolean).join(', ')
    if (theme && theme !== 'light' && theme !== 'dark') {
      add('wrong-type', `${which} ("${title}") has the theme "${theme}"; it can be light or dark`)
      continue
    }
    if (!title) {
      add('missing', `${which} needs a name`)
      continue
    }
    if (typeof s.path !== 'string') {
      add('missing', `${which} ("${name}") needs a path, such as "/settings" or "#view=home"`)
      continue
    }
    let url: URL | null = null
    if (base) {
      try {
        url = new URL(s.path, base)
      } catch {}
      if (!url || (url.origin !== base.origin && !(remote && /^https?:$/.test(url.protocol)))) {
        add(
          'not-local',
          `${which} ("${name}") leads away from the app: its path "${s.path}" isn't at ${base.origin}`,
        )
        continue
      }
    }
    const files: string[] = []
    for (const f of Array.isArray(s.files) ? s.files : []) {
      if (insideProject(project, f)) files.push(String(f).replaceAll('\\', '/'))
      else add('outside', `${which} ("${name}") names a file outside the project: ${f}`)
    }
    let id = words(s.id)
    if (id) {
      if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id)) {
        add('bad-id', `${which}: the id "${id}" can hold only small letters, numbers and dashes`)
        continue
      }
      if (used.has(id)) {
        add('duplicate', `two screens have the id "${id}"`)
        continue
      }
    } else {
      const full = [slug(group), slug(name)].filter(Boolean).join('-')
      id =
        full.length > 60 || !slug(name)
          ? `${full.slice(0, 50).replace(/-+$/, '') || 'screen'}-${hash(group, name)}`
          : full
      if (used.has(id)) id = `${id}-${hash(group, name, s.path)}`
      for (let n = 2, was = id; used.has(id); n++) id = `${was}-${n}`
    }
    used.add(id)
    out.push({
      id,
      group,
      name,
      title,
      ...(state ? { state } : {}),
      ...(theme ? { theme } : {}),
      path: s.path,
      url: url?.href ?? null,
      files,
    })
  }
  return out
}

/**
 * Check a parsed app.json. Returns { app, errors, warnings }; each problem is
 * { code, message }, the message a sentence for the person who wrote the file.
 */
export function checkApp(
  doc: unknown,
  { project = process.cwd(), remote = false }: { project?: string; remote?: boolean } = {},
): { app: AppSpec; errors: AppDiagnostic[]; warnings: AppDiagnostic[] } {
  const errors: AppDiagnostic[] = []
  const warnings: AppDiagnostic[] = []
  const add = (code: string, message: string): void => {
    errors.push({ code, message })
  }
  const app: AppSpec = {
    name: basename(resolve(project)),
    url: null,
    watch: [],
    screens: [],
    screensFrom: null,
    system: null,
    playbook: [],
    journeys: [],
    checks: [],
  }
  if (!isObject(doc)) {
    add('wrong-type', 'app.json should be an object: { "name", "url", "screens" }')
    return { app, errors, warnings }
  }
  if (words(doc.name)) app.name = words(doc.name)

  let base: URL | null = null
  const urlStr = typeof doc.url === 'string' ? doc.url : ''
  if (!words(doc.url)) {
    add('missing', 'app.json needs a url: where the app runs, such as "http://127.0.0.1:5173/"')
  } else {
    try {
      base = new URL(urlStr)
    } catch {}
    if (!base) {
      add('bad-url', `the url "${doc.url}" isn't a full address, such as "http://127.0.0.1:5173/"`)
    } else if (!/^https?:$/.test(base.protocol)) {
      add('bad-url', `the url has to start with http:// or https://, not ${base.protocol}`)
      base = null
    } else if (!remote && !isLocalHost(base.hostname)) {
      add(
        'not-local',
        `the url ${base.origin} isn't on this computer. To allow it, set "safety": { "remoteApp": true } in .claude/loupe.json`,
      )
      base = null
    }
  }
  app.url = base?.href ?? null

  const list = (key: string, each: (v: unknown, index: number) => void): void => {
    const items = doc[key]
    if (items === undefined) return
    if (!Array.isArray(items)) {
      add('wrong-type', `"${key}" should be a list`)
      return
    }
    items.forEach((v, i) => each(v, i + 1))
  }
  const file = (f: unknown, what: string): string | null => {
    const abs = insideProject(project, f)
    if (!abs) {
      add('outside', `${what} is outside the project: ${f}`)
      return null
    }
    if (!existsSync(abs)) warnings.push({ code: 'not-found', message: `${what} isn't there: ${f}` })
    return String(f).replaceAll('\\', '/')
  }
  list('watch', (f, i) => {
    const ok = file(f, `watched folder ${i}`)
    if (ok) app.watch.push(ok)
  })

  const from = doc.screensFrom
  if (doc.screens !== undefined && from !== undefined) {
    add('both-lists', 'give screens or screensFrom, not both')
  } else if (doc.screens === undefined && from === undefined) {
    add('no-list', 'app.json needs its list of screens: screens or screensFrom')
  } else if (from !== undefined) {
    if (!isObject(from) || !words(from.expression) || typeof from.expression !== 'string') {
      add(
        'missing',
        'screensFrom needs an expression, such as "TOUR.map(([group, name, hash]) => ({ group, name, path: \'#\' + hash }))"',
      )
    } else {
      app.screensFrom = { expression: from.expression }
    }
  } else if (!Array.isArray(doc.screens)) {
    add('wrong-type', '"screens" should be a list')
  } else if (!doc.screens.length) {
    add('no-list', 'the list of screens is empty')
  } else {
    app.screens = checkScreens(doc.screens, { base, project, remote, add })
  }

  // The design system: a document of the project, or a page of the app.
  if (doc.system !== undefined) {
    const sys = typeof doc.system === 'string' ? doc.system : ''
    if (!words(doc.system)) {
      add('wrong-type', '"system" should be a page of the app or a .md file')
    } else if (/\.mdx?$/i.test(sys)) {
      const f = file(sys, 'the design system')
      if (f) app.system = { file: f }
    } else if (base) {
      let u: URL | null = null
      try {
        u = new URL(sys, base)
      } catch {}
      if (u?.origin === base.origin) app.system = { url: u.href }
      else add('not-local', `the design system "${doc.system}" isn't at ${base.origin}`)
    }
  }
  list('playbook', (raw, i) => {
    const d = isObject(raw) ? raw : null
    if (!words(d?.file)) {
      add('missing', `document ${i} of the playbook needs a file`)
      return
    }
    const f = file(d!.file, `document ${i} of the playbook`)
    if (f) app.playbook.push({ title: words(d!.title) || basename(f), file: f })
  })
  list('journeys', (raw, i) => {
    const j = isObject(raw) ? raw : null
    if (!words(j?.name)) {
      add('missing', `journey ${i} needs a name`)
      return
    }
    let start: URL | null = null
    if (j!.start !== undefined && base) {
      try {
        start = new URL(String(j!.start), base)
      } catch {}
      if (start?.origin !== base.origin) {
        add('not-local', `journey ${i} ("${j!.name}") starts away from the app: ${j!.start}`)
        return
      }
    }
    app.journeys.push({
      name: words(j!.name),
      steps: (Array.isArray(j!.steps) ? j!.steps : []).map(String),
      start: start?.href ?? null,
    })
  })
  list('checks', (raw, i) => {
    const c = isObject(raw) ? raw : null
    const cmd = typeof c?.command === 'string' ? c.command : ''
    if (!words(c?.command)) {
      add('missing', `check ${i} needs a command`)
      return
    }
    app.checks.push({ name: words(c!.name) || cmd, command: cmd })
  })
  return { app, errors, warnings }
}

const settings = (project: string) => {
  const profile = loadProfile(project)
  const safety = profile.safety as { remoteApp?: boolean } | undefined
  const appPath = words(profile.app)
  return {
    profile,
    remote: safety?.remoteApp === true,
    file: appPath || DEFAULT_FILE,
    // the template names the usual file before anyone wrote it
    named: Boolean(appPath) && posix.normalize(appPath) !== DEFAULT_FILE,
  }
}

const cacheKey = (app: Pick<AppSpec, 'url' | 'screensFrom'>): string =>
  hash(app.url ?? '', app.screensFrom?.expression ?? '')

/**
 * The project's app without running anything: from app.json, with the screens last read
 * from the page when it uses screensFrom (`pending` until they were). `from` is null when
 * there is no app.json — loadApp() then guesses.
 */
export function readApp(project: string): LoadedApp {
  const { profile, remote, file, named } = settings(project)
  const startCfg = profile.start as { command?: unknown } | undefined
  const base = {
    from: null as LoadedApp['from'],
    file,
    profile,
    guessed: false,
    pending: false,
    errors: [] as AppDiagnostic[],
    warnings: [] as AppDiagnostic[],
    start: words(startCfg?.command) || null,
  }
  const none = checkApp({}, { project }).app
  const abs = insideProject(project, file)
  if (!abs) {
    return {
      ...none,
      ...base,
      from: 'app.json',
      errors: [{ code: 'outside', message: `.claude/loupe.json names an app file outside the project: ${file}` }],
    }
  }
  if (!existsSync(abs)) {
    return {
      ...none,
      ...base,
      ...(named
        ? {
            from: 'app.json' as const,
            errors: [{ code: 'no-file', message: `.claude/loupe.json names ${file}, but there is no such file` }],
          }
        : {}),
    }
  }
  let doc: unknown
  try {
    doc = JSON.parse(readFileSync(abs, 'utf8'))
  } catch (e) {
    return {
      ...none,
      ...base,
      from: 'app.json',
      errors: [{ code: 'bad-json', message: `${file} isn't valid JSON: ${errorMessage(e)}` }],
    }
  }
  const { app, errors, warnings } = checkApp(doc, { project, remote })
  const out: LoadedApp = { ...app, ...base, from: 'app.json', errors, warnings }
  if (app.screensFrom && !errors.length && app.url) {
    const seen = readJson(join(project, CACHE)) as { key?: string; screens?: unknown[] } | null
    if (seen?.key === cacheKey(app) && Array.isArray(seen.screens)) {
      out.screens = checkScreens(seen.screens, {
        base: new URL(app.url),
        project,
        remote,
        add: (code, message) => errors.push({ code, message }),
      })
    } else {
      out.pending = true
    }
  }
  return out
}

/** readApp(), or a guess from the routes discover.mjs finds. */
export async function loadApp(project: string): Promise<LoadedApp> {
  const app = readApp(project)
  if (app.from) return app
  const found = await new Promise<DiscoverResult>((done) =>
    execFile(
      process.execPath,
      [join(scripts, 'discover.mjs'), project],
      { maxBuffer: 1 << 26, windowsHide: true },
      (_, out) => {
        try {
          done(JSON.parse(out) as DiscoverResult)
        } catch {
          done({})
        }
      },
    ),
  )
  const url =
    words(app.profile.url) ||
    found.frameworks?.find((f: { url?: string }) => f.url)?.url ||
    'http://localhost:3000'
  // A route that needs a value ("/members/:id") can't be opened as it is.
  const paths: string[] = [
    ...new Set([
      ...(found.routes?.files ?? []),
      ...(found.routes?.declared ?? []),
      ...(found.routes?.hash ?? []),
    ] as string[]),
  ]
    .filter((r) => !/[:*[\]$()]/.test(r))
    .map((r) => (/^[/#]/.test(r) ? r : `/${r}`))
  const list = placesOf([...new Set(paths.length ? paths : ['/'])])
  const { app: guess, errors } = checkApp({ url, screens: list }, { project, remote: settings(project).remote })
  return {
    ...app,
    ...guess,
    errors,
    from: 'guessed',
    guessed: true,
    start:
      app.start ??
      (found.scripts?.dev?.[0]
        ? `npm run ${found.scripts.dev[0].name}`
        : (found.frameworks?.find((f: { start?: string }) => f.start)?.start ?? null)),
    screens: guess.screens.map((s) => ({ ...s, guessed: true })),
  }
}

/** Routes as places people know: "/settings/team-members" is Team members in Settings. */
export function placesOf(paths: string[]): { group: string; name: string; path: string }[] {
  const word = (t: string): string => {
    try {
      t = decodeURIComponent(t)
    } catch {}
    t = t.replace(/^[\w-]+=/, '').replace(/[-_]+/g, ' ').trim()
    return t && t[0].toUpperCase() + t.slice(1)
  }
  const parts = (p: string): string[] => p.replace(/^[/#!?]+/, '').split('/').map(word).filter(Boolean)
  const all = paths.map((path) => ({ path, at: parts(path) }))
  const shared = (g: string): boolean => all.filter((x) => x.at[0] === g).length > 1
  const list = all.map(({ path, at }) =>
    !at.length
      ? { group: 'Main', name: 'Home', path }
      : shared(at[0])
        ? { group: at[0], name: at.slice(1).join(', ') || 'Overview', path }
        : { group: 'Main', name: at.join(', '), path },
  )
  const order = [...new Set(['Main', ...list.map((s) => s.group)])]
  return list.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
}

const freePort = (): Promise<number> =>
  new Promise((ok, no) => {
    const s = createServer()
    s.once('error', no)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      const port = addr && typeof addr === 'object' ? addr.port : 0
      s.close(() => ok(port))
    })
  })

const cdp = (port: number, ...a: string[]): Promise<{ code: number | null; err: string }> =>
  new Promise((done) => {
    const c = spawn(process.execPath, [join(scripts, 'cdp.mjs'), '--port', String(port), ...a], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    })
    let err = ''
    c.stderr.on('data', (d) => (err += d))
    c.on('close', (code) => done({ code, err }))
  })

/** Is the app there? { ok, code, message } — `unframed` when it forbids being shown inside a page. */
export async function probe(url: string, ms = 2500): Promise<ProbeResult> {
  try {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(ms) })
    r.body?.cancel().catch(() => {})
    if (r.status >= 400) {
      return { ok: false, code: 'page-failed', message: `The app answers, but this page fails with ${r.status}.` }
    }
    const ancestors = /frame-ancestors([^;]*)/i.exec(r.headers.get('content-security-policy') ?? '')?.[1]
    if (r.headers.get('x-frame-options') || (ancestors && !/\*|localhost|127\.0\.0\.1/.test(ancestors))) {
      return {
        ok: false,
        code: 'unframed',
        message: "The app doesn't allow being shown inside another page. Open its screens in a tab instead.",
      }
    }
    return { ok: true, code: '', message: '' }
  } catch (e) {
    // Busy is not gone: a dev server can take a while over its first build.
    if ((e as { name?: string })?.name === 'TimeoutError') {
      return { ok: false, code: 'slow', message: `The app at ${new URL(url).origin} is taking a long time to answer.` }
    }
    return { ok: false, code: 'not-running', message: `The app isn't running at ${new URL(url).origin}.` }
  }
}

/**
 * The screens of an app that uses screensFrom, asked of its own page in a headless browser
 * Loupe starts and closes; never evaluated here. Remembered in .loupe/app-screens.json.
 */
export async function resolveScreens(
  project: string,
  { port = null, patience = 4000 }: { port?: number | null; patience?: number } = {},
): Promise<LoadedApp> {
  const app = readApp(project)
  if (!app.screensFrom || !app.url || app.errors.some((e) => !['page-error', 'not-local'].includes(e.code))) {
    return app
  }
  const fail = (code: string, message: string): LoadedApp => ({
    ...app,
    screens: [],
    pending: false,
    errors: [{ code, message }],
  })
  const up = await probe(app.url)
  if (!up.ok && !['unframed', 'slow'].includes(up.code)) {
    return fail(up.code, `${up.message}${app.start ? ` Start it with: ${app.start}` : ''}`)
  }
  const at = port ?? (await freePort())
  let conn: CdpConnection | null = null
  try {
    const started = await cdp(at, 'launch', app.url, '--headless')
    if (started.code) {
      return fail('no-browser', `Loupe couldn't start its browser: ${started.err.trim().split('\n')[0]}`)
    }
    conn = await connect({ port: at, warnHidden: false })
    await loaded(conn)
    let list: unknown = null
    let said = ''
    for (const end = Date.now() + patience; ; ) {
      try {
        list = await conn.evaluate(app.screensFrom.expression)
        said = Array.isArray(list) && list.length ? '' : 'it gave no list of screens'
      } catch (e) {
        list = null
        said = errorMessage(e).replace(/^page exception: /, '').split('\n')[0]
      }
      if (!said || Date.now() > end) break
      await wait(300)
    }
    if (said) {
      return fail(
        'page-error',
        `The page's list of screens can't be read: ${said}. The page may have an error, or screensFrom may be out of date.`,
      )
    }
    const errors: AppDiagnostic[] = []
    const screens = checkScreens(list as unknown[], {
      base: new URL(app.url),
      project,
      remote: settings(project).remote,
      add: (code, message) => errors.push({ code, message }),
    })
    if (errors.length) return { ...app, screens: [], pending: false, errors }
    writeJson(join(project, CACHE), {
      key: cacheKey(app),
      at: new Date().toISOString(),
      screens: screens.map(({ url: _url, title, ...s }) => ({ ...s, name: title })),
    })
    return { ...app, screens, pending: false, errors: [] }
  } finally {
    conn?.close()
    const mine = readLaunched().find((b) => Number(b.port) === at)
    await cdp(at, 'close')
    // The browser lets go of its folder a moment after it ends; nobody has to wait for that.
    if (mine?.profile) {
      rm(mine.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => {})
    }
  }
}

/** A group's screens, each with its states: [{ title, states }]. */
export const titlesOf = (screens: AppScreen[]): { title: string; states: AppScreen[] }[] => {
  const by = new Map<string, AppScreen[]>()
  for (const s of screens) by.set(s.title, [...(by.get(s.title) ?? []), s])
  return [...by].map(([title, states]) => ({ title, states }))
}

/** The groups of a list, in its order: [{ name, screens }]. */
export function groupsOf(screens: AppScreen[]): { name: string; screens: AppScreen[] }[] {
  const by = new Map<string, AppScreen[]>()
  for (const s of screens) by.set(s.group, [...(by.get(s.group) ?? []), s])
  return [...by].map(([name, list]) => ({ name, screens: list }))
}
