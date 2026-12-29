// Loupe — the app board's side of the gallery: /app and what it asks for. Shared by the
// browser gallery and the Antigravity sidecar (both are scripts/gallery.mjs).
//
//   /app             the board: every screen in one list, one screen or a whole group
//   /app/data.json   the list, the sizes, what is wrong with app.json
//   /app/now.json    asked every second: did a watched file or the list change, is the app
//                    there, does ?screen=<id> open
//   /app/playbook   the design system, journeys, documents and checks; /app/playbook/<n> one
//                    document of app.json's list
//   /app/pictures   the clean pictures screens.mjs took of every screen and what opens in it
//
// It answers only its own pages, serves nothing of the project but what app.json lists, and
// never runs a command: `checks` and how to start the app are text to copy.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { listedAs, reviewsOf, reviewStamp } from './app-findings.mjs'
import { isLocalHost, loadApp, probe, readApp, resolveScreens } from './app-list.mjs'
import type { AppDiagnostic, LoadedApp } from './app-list.mjs'
import { boardPage } from './app-page.mjs'
import { pictureFiles, picturesPage, readPictures } from './app-pictures.mjs'
import { documentPage, playbookPage } from './app-playbook.mjs'
import { createWatch } from './app-watch.mjs'
import type { FolderWatch } from './app-watch.mjs'
import { profileSizes } from './cdp-connect.mjs'
import type { LoupeProfile } from './types.mjs'

const USUAL = ['src', 'app', 'pages', 'public'] // watched when app.json doesn't say
const APART = 3000 // the page is asked for its list again at most this often
const RETRY = 10000 // and after it couldn't say, although nothing changed

const JSON_TYPE = 'application/json'
const HTML = 'text/html; charset=utf-8'

export interface CreateBoardOptions {
  root: () => string | null | undefined
  port: () => number | string
  sidecar?: boolean
  nav?: () => string
  send: (res: ServerResponse, code: number, type: string, body: string | Buffer) => void
}

export interface BoardHandler {
  (req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean>
  linkTo(screen: { id?: string; route?: string } | null | undefined): string | null
}

interface ProbeCacheEntry {
  ok: boolean
  code?: string
  message?: string
  at: number
}

interface AskedEntry {
  key: string
  app: { errors: AppDiagnostic[] }
  changes: number
  at: number
}

interface ReviewCacheEntry {
  stamp: string
  of: Map<string, unknown>
}

interface ProjectState {
  project: string
  loupe: string
  guess: LoadedApp | null
  asked: AskedEntry | null
  asking: Promise<void> | null
  watch: FolderWatch | null
  probes: Map<string, ProbeCacheEntry>
  reviews?: ReviewCacheEntry
}

export function createBoard({
  root,
  port,
  sidecar = false,
  nav = () => '',
  send,
}: CreateBoardOptions): BoardHandler {
  // One project at a time; the sidecar can switch.
  let at: ProjectState | null = null
  const here = (): ProjectState | null => {
    const loupe = root()
    if (!loupe) return null
    const project = dirname(loupe)
    if (at?.project !== project) {
      at?.watch?.close()
      at = {
        project,
        loupe,
        guess: null,
        asked: null,
        asking: null,
        watch: null,
        probes: new Map(),
      }
    } else {
      at.loupe = loupe
    }
    return at
  }

  /** The app now. A guess is made once; screensFrom is asked of the page in the background. */
  const current = async (p: ProjectState): Promise<LoadedApp> => {
    const app = readApp(p.project)
    if (!app.from) {
      p.guess ??= await loadApp(p.project)
      return p.guess
    }
    p.guess = null
    if (!app.screensFrom || app.errors.some((e) => e.code !== 'not-local')) return app
    // Asked again after a change, and until the app runs. What was read before stays on show meanwhile.
    const key = JSON.stringify([app.url, app.screensFrom])
    const { changes } = watching(p, app).now()
    const asked = p.asked?.key === key ? p.asked : null
    const since = asked ? Date.now() - asked.at : Infinity
    const wrong = asked?.app.errors[0]?.code
    const again =
      since > APART &&
      (asked?.changes !== changes ||
        (wrong === 'not-running'
          ? app.url !== null && (await check(p, app.url)).code !== 'not-running'
          : Boolean(wrong) && since > RETRY))
    if (again && !p.asking) ask(p, key, changes)
    if (!asked) return app
    return { ...app, pending: false, errors: asked.app.errors }
  }

  const ask = (p: ProjectState, key: string, changes: number): void => {
    p.asking = resolveScreens(p.project)
      .catch((e: unknown) => ({
        errors: [
          {
            code: 'no-browser',
            message: String(
              typeof e === 'object' && e !== null && 'message' in e
                ? (e as { message: unknown }).message
                : e,
            ),
          },
        ],
      }))
      .then((app) => {
        p.asked = { key, app: app as { errors: AppDiagnostic[] }, changes, at: Date.now() }
        p.asking = null
      })
  }

  const watching = (p: ProjectState, app: LoadedApp): FolderWatch => {
    const names = app.watch.length
      ? app.watch
      : USUAL.filter((d) => existsSync(join(p.project, d)))
    if (p.watch?.names !== names.join('\n')) {
      p.watch?.close()
      p.watch = createWatch(p.project, names)
    }
    return p.watch
  }

  /** The app's answer for an address, remembered a few seconds: shorter while something is wrong. */
  const check = async (p: ProjectState, url: string): Promise<ProbeCacheEntry> => {
    const page = url.replace(/#.*$/, '')
    const was = p.probes.get(page)
    if (was && Date.now() - was.at < (was.ok ? 4000 : 1200)) return was
    const now: ProbeCacheEntry = { ...(await probe(page)), at: Date.now() }
    if (p.probes.size > 200) p.probes.clear()
    p.probes.set(page, now)
    return now
  }

  /** What the runs say of each screen, read again only when a run changed. */
  const reviews = (p: ProjectState, app: LoadedApp): ReviewCacheEntry => {
    const stamp = `${reviewStamp(p.loupe)}#${app.screens.length}`
    if (p.reviews?.stamp !== stamp) {
      p.reviews = { stamp, of: reviewsOf(p.loupe, app as never) as Map<string, unknown> }
    }
    return p.reviews
  }

  const listStamp = (app: LoadedApp, p: ProjectState): string =>
    createHash('sha1')
      .update(
        JSON.stringify([
          app.name,
          app.url,
          app.screens,
          app.errors,
          app.warnings,
          app.pending,
          app.profile?.viewports,
          app.start,
          reviews(p, app).stamp,
        ]),
      )
      .digest('hex')
      .slice(0, 12)

  /** Our own page on our own address, or nobody: a site that points its name here gets nothing. */
  const allowed = (req: IncomingMessage): boolean => {
    const host = String(req.headers.host ?? '')
    const origin = req.headers.origin
    const ours = (h: string): boolean =>
      sidecar
        ? isLocalHost(h.replace(/:\d+$/, ''))
        : [`127.0.0.1:${port()}`, `localhost:${port()}`].includes(h)
    if (!ours(host)) return false
    if (origin && /^https?:/i.test(origin) && !ours(origin.replace(/^https?:\/\//i, ''))) {
      return false
    }
    if (origin && !sidecar && !/^http:/i.test(origin)) return false
    // Opening the page from a link elsewhere is fine; reading from another page is not.
    return (
      req.headers['sec-fetch-site'] !== 'cross-site' || req.headers['sec-fetch-mode'] === 'navigate'
    )
  }

  async function handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (path !== '/app' && !path.startsWith('/app/')) return false
    if (!allowed(req)) {
      send(res, 403, 'text/plain', 'only the gallery itself can read the app board')
      return true
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'text/plain', 'read-only')
      return true
    }
    const p = here()
    const listed = async () => {
      const app = p ? await current(p) : null
      const fallback: Pick<LoadedApp, 'url' | 'watch' | 'screens' | 'errors' | 'warnings'> & {
        profile?: LoupeProfile
        screensFrom?: unknown
      } = {
        url: null,
        watch: [],
        screens: [],
        errors: [
          {
            code: 'no-project',
            message: 'No project is open here yet. Run Loupe in one and it shows up.',
          },
        ],
        warnings: [],
      }
      const { profile = {}, screensFrom: _screensFrom, ...rest } = app ?? fallback
      return {
        ...rest,
        screens: rest.screens.map((s) => ({
          ...s,
          review: p && app ? (reviews(p, app).of.get(s.id) ?? null) : null,
        })),
        sizes: profileSizes(profile),
        list: app && p ? listStamp(app, p) : 'none',
      }
    }

    // The list comes with the page, unless reading it takes long: then the page asks for it.
    if (path === '/app' || path === '/app/') {
      const data = await Promise.race([
        listed(),
        new Promise<null>((r) => setTimeout(r, 300, null)),
      ]).catch(() => null)
      send(res, 200, HTML, boardPage({ nav: nav(), sidecar, data }))
      return true
    }
    if (path === '/app/data.json') {
      send(res, 200, JSON_TYPE, JSON.stringify(await listed()))
      return true
    }
    if (path === '/app/now.json') {
      if (!p) {
        send(
          res,
          200,
          JSON_TYPE,
          JSON.stringify({ stamp: '', list: 'none', last: null, problem: null }),
        )
        return true
      }
      const app = await current(p)
      const { stamp, last } = watching(p, app).now()
      const id = new URL(req.url ?? '/', 'http://x').searchParams.get('screen')
      const page = app.screens.find((s) => s.id === id)?.url
      const found = page ? await check(p, page) : null
      send(
        res,
        200,
        JSON_TYPE,
        JSON.stringify({
          stamp,
          last,
          list: listStamp(app, p),
          problem: found && !found.ok ? { code: found.code, message: found.message } : null,
        }),
      )
      return true
    }
    if (p && /^\/app\/pictures(\/|$)/.test(path)) {
      const doc = readPictures(p.loupe)
      const file = decodeURIComponent(path.slice('/app/pictures/'.length))
      if (!file) {
        const { screens } = await current(p)
        send(
          res,
          200,
          HTML,
          picturesPage(doc, {
            base: '/app/pictures/',
            nav: nav(),
            sidecar,
            board: (s) =>
              s.id && screens.some((x) => x.id === s.id)
                ? `/app#screen=${encodeURIComponent(s.id)}`
                : null,
          }),
        )
        return true
      }
      // Only what the list names: never a path from the address.
      if (doc && pictureFiles(doc).has(file) && /^[\w-]+\/[\w-]+\.png$/.test(file)) {
        try {
          send(res, 200, 'image/png', readFileSync(join(p.loupe, 'screens', file)))
          return true
        } catch {}
      }
    }
    const m = /^\/app\/playbook(?:\/(\w+))?\/?$/.exec(path)
    if (m && p) {
      const app = await current(p)
      const look = { nav: nav(), sidecar }
      const page = m[1]
        ? documentPage(app as never, p.project, m[1], look)
        : { code: 200, html: playbookPage(app as never, p.project, look) }
      if (page) {
        send(res, page.code, HTML, page.html)
        return true
      }
    }
    send(res, 404, 'text/plain', 'not found')
    return true
  }

  /** Where a run's screen is on the board, or null when the app's list doesn't have it. */
  const handler = handle as BoardHandler
  handler.linkTo = (screen: { id?: string; route?: string } | null | undefined): string | null => {
    const p = here()
    const [s] = p ? listedAs(screen as never, (p.guess ?? readApp(p.project)) as never) : []
    return s ? `/app#screen=${encodeURIComponent(s.id)}` : null
  }
  return handler
}
