// Loupe — copies screens again while the booklet is open and the app's files change. Its own
// process, started by lib/book-live.mjs: it keeps one hidden browser warm, so a page is new about a
// second after a save, and ends with the gallery. Messages in: { root, first, only }: the screen
// being looked at, and the screens the change concerns (null: all). Out: { at: <page>, left } and
// { changed }, { done }, { problem }.
import { rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadProfile, neverPattern, profileNever, readLaunched } from './cdp-connect.mjs'
import { loadApp, probe, resolveScreens } from './app-list.mjs'
import { SIZE, readBook, readPage } from './book.mjs'
import { copier, slug, takeIn } from './book-take.mjs'
import { cdp, freePort, tab, visit } from './quiet-tab.mjs'

let port = null, t = null, job = null, busy = false, seen = new Map()
const say = (m) => { try { process.send?.(m) } catch {} }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function browser() {
  if (t) return t
  port = await freePort()
  const b = await cdp(port, 'launch', 'about:blank', '--headless')
  if (b.code) throw new Error("Loupe couldn't start its browser")
  return (t = await tab(port, 0, { own: true }))
}
async function end() {
  const p = port; port = t = null
  if (p) { const mine = readLaunched().find((b) => Number(b.port) === p); await cdp(p, 'close').catch(() => {}); if (mine?.profile) try { rmSync(mine.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {} }
  process.exit(0)
}
async function work() {
  if (busy) return
  busy = true
  while (job) {
    const me = job, { root, first, only } = me, project = dirname(root)
    try {
      let app = await loadApp(project)
      if (app.screensFrom && app.pending && !app.errors.length) app = await resolveScreens(project)
      const up = await probe(app.url, 8000)
      if (app.errors.length || !up.ok) { say({ problem: app.errors[0]?.message ?? up.message }); if (job === me) job = null; continue }
      const profile = loadProfile(project), rules = { never: neverPattern(profile), own: profileNever(profile), max: 16 }
      // Only what the booklet holds: a screen left out of it stays out.
      const held = new Set(readBook(root).pages.map((p) => p.screen)), list = app.screens.filter((s) => held.has(s.id) && (!only || only.includes(s.id) || s.id === first)).sort((a, b) => (b.id === first) - (a.id === first))
      const inner = new Set(readBook(root).pages.filter((p) => p.of).map((p) => p.screen))
      // Every screen itself first, then what opens inside them.
      const steps = [...list.slice(0, 1).flatMap((s) => (inner.has(s.id) ? [[s, 0], [s, 1]] : [[s, 0]])), ...list.slice(1).map((s) => [s, 0]), ...list.slice(1).filter((s) => inner.has(s.id)).map((s) => [s, 1])]
      for (const [i, [s, depth]] of steps.entries()) {
        if (job !== me) break // the files changed again: what is looked at comes first again
        say({ at: s.id, left: steps.length - i })
        const once = async () => { const c = copier(root, seen), v = await visit(await browser(), s, SIZE, { ...rules, depth, copy: c }); return takeIn(root, app, [s], new Map([[s.id, v]]), { flat: !depth }) }
        const was = readPage(root, slug(s.id))
        try {
          let r = await once()
          // Nothing new right after a save: a build may still be running.
          if (!i && !depth && readPage(root, slug(s.id)) === was && !r.stayed.length && job === me) { await wait(1200); r = await once() }
          say({ changed: r.changed })
        } catch (e) { if (!t || /closed|CONNECTION|socket/i.test(e.message)) t = null; say({ failed: s.id, why: String(e.message).split('\n')[0] }) }
      }
      if (job === me) { job = null; say({ done: true }) }
    } catch (e) { say({ problem: String(e.message).split('\n')[0] }); if (job === me) job = null }
  }
  busy = false
}
process.on('message', (m) => { if (m.end) return end(); seen = new Map(); job = m; work() })
process.on('disconnect', end)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, end)
