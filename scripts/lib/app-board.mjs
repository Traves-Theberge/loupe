// Loupe — the app board's side of the gallery: /app and what it asks for. Shared by the
// browser gallery and the Antigravity sidecar (both are scripts/gallery.mjs).
//
//   /app             the board: every screen in one list, one screen or a whole group
//   /app/data.json   the list, the sizes, what is wrong with app.json
//
// It answers only its own pages, serves nothing of the project but what app.json lists, and
// never runs a command: `checks` and how to start the app are text to copy.
import { dirname } from 'node:path'
import { profileSizes } from './cdp-connect.mjs'
import { isLocalHost, loadApp, readApp, resolveScreens } from './app-list.mjs'
import { boardPage } from './app-page.mjs'

const JSON_TYPE = 'application/json', HTML = 'text/html; charset=utf-8'

export function createBoard({ root, port, sidecar = false, nav = () => '', send }) {
  // One project at a time; the sidecar can switch.
  let at = null
  const here = () => {
    const loupe = root()
    if (!loupe) return null
    const project = dirname(loupe)
    if (at?.project !== project) at = { project, guess: null, asked: null, asking: null }
    return at
  }

  /** The app now. A guess is made once; screensFrom is asked of the page in the background. */
  const current = async (p) => {
    const app = readApp(p.project)
    if (!app.from) return (p.guess ??= await loadApp(p.project))
    p.guess = null
    if (!app.screensFrom || !app.pending) return app
    const key = JSON.stringify([app.url, app.screensFrom])
    if (p.asked?.key === key) return p.asked.app
    ask(p, key)
    return app
  }
  const ask = (p, key) => {
    p.asking ??= resolveScreens(p.project)
      .catch((e) => ({ ...readApp(p.project), pending: false, errors: [{ code: 'no-browser', message: String(e?.message ?? e) }] }))
      .then((app) => { p.asked = { key, app }; p.asking = null })
  }

  /** Our own page on our own address, or nobody: a site that points its name here gets nothing. */
  const allowed = (req) => {
    const host = String(req.headers.host ?? ''), origin = req.headers.origin
    const ours = (h) => (sidecar ? isLocalHost(h.replace(/:\d+$/, '')) : [`127.0.0.1:${port()}`, `localhost:${port()}`].includes(h))
    if (!ours(host)) return false
    if (origin && /^https?:/i.test(origin) && !ours(origin.replace(/^https?:\/\//i, ''))) return false
    if (origin && !sidecar && !/^http:/i.test(origin)) return false
    // Opening the page from a link elsewhere is fine; reading from another page is not.
    return req.headers['sec-fetch-site'] !== 'cross-site' || req.headers['sec-fetch-mode'] === 'navigate'
  }

  return async function handle(req, res, path) {
    if (path !== '/app' && !path.startsWith('/app/')) return false
    if (!allowed(req)) { send(res, 403, 'text/plain', 'only the gallery itself can read the app board'); return true }
    if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, 'text/plain', 'read-only'); return true }
    if (path === '/app' || path === '/app/') { send(res, 200, HTML, boardPage({ nav: nav(), sidecar })); return true }
    const p = here()
    if (path === '/app/data.json') {
      const app = p ? await current(p) : null
      const { profile = {}, screensFrom, ...rest } = app ?? { screens: [], errors: [{ code: 'no-project', message: 'No project is open here yet. Run Loupe in one and it shows up.' }], warnings: [] }
      send(res, 200, JSON_TYPE, JSON.stringify({ ...rest, sizes: profileSizes(profile) }))
      return true
    }
    send(res, 404, 'text/plain', 'not found')
    return true
  }
}
