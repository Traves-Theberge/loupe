// Loupe — copies screens again while the booklet is open and the app's files change. Its own
// process, started by lib/book-live.mjs: it keeps one hidden browser warm, so a page is new about a
// second after a save, and ends with the gallery. Messages in: { root, first, only }: the screen
// being looked at, and the screens the change concerns (null: all), `saved` after a save; { root, check, first }: pages
// were redrawn or built, check them, `first` before the rest; { root, thumbs, first }: take the
// pictures of the list that are missing or old, when nothing else is to do. Out: { at: <page>, left } and
// { changed }, { done }, { problem }.
import { rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadProfile, neverPattern, profileNever, readLaunched } from './cdp-connect.mjs'
import { loadApp, probe, resolveScreens } from './app-list.mjs'
import { SIZE, readBook, readPage } from './book.mjs'
import { checkPage, dueNow } from './book-check.mjs'
import { bringIn } from './book-compare.mjs'
import { staleThumbs, takeThumb } from './book-thumbs.mjs'
import { onItsWay, pathsOf } from './book-plan.mjs'
import { copier, slug, takeIn } from './book-take.mjs'
import { DEEP, cdp, freePort, tab, visit } from './quiet-tab.mjs'

let port = null, t = null, job = null, toCheck = null, toTake = null, busy = false, ending = false, seen = new Map()
const say = (m) => { try { process.send?.(m) } catch {} }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function browser() {
  if (t) return t
  if (port) { const old = port; port = null; await cdp(old, 'close').catch(() => {}) } // it stopped answering
  port = await freePort()
  const b = await cdp(port, 'launch', 'about:blank', '--headless')
  if (b.code) throw new Error("Loupe couldn't start its browser")
  return (t = await tab(port, 0, { own: true }))
}
async function end() {
  if (ending) return
  ending = true
  const p = port; port = t = null
  if (p) { const mine = readLaunched().find((b) => Number(b.port) === p); await cdp(p, 'close').catch(() => {}); if (mine?.profile) try { rmSync(mine.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {} }
  process.exit(0)
}
async function work() {
  if (busy) return
  busy = true
  while (job || toCheck || toTake) {
    if (!job && !toCheck) {
      const { root, first, tried = new Set(), bad = 0 } = toTake, id = staleThumbs(root, first).find((x) => !tried.has(x))
      if (!id) { toTake = null; continue }
      toTake.tried = tried.add(id)
      try { await takeThumb(await browser(), root, id); toTake.bad = 0 } catch { t = null; toTake.bad = bad + 1; if (bad) toTake = null } // the list does without it
      continue
    }
    if (!job) {
      const { root, first } = toCheck
      try {
        const ids = dueNow(root), id = ids.includes(first) ? first : ids[0]
        if (id) await checkPage(await browser(), root, id)
        else toCheck = null
      } catch { t = null; toCheck = null } // tried again when something changes, or the booklet opens
      continue
    }
    const me = job, { root, first, only } = me, project = dirname(root)
    try {
      let app = await loadApp(project)
      if (app.screensFrom && app.pending && !app.errors.length) app = await resolveScreens(project)
      let up = await probe(app.url, 8000)
      // A development server starts itself anew after a save: give it a moment.
      for (const end = Date.now() + (me.saved ? 10000 : 0); !up.ok && !app.errors.length && job === me && Date.now() < end;) { await wait(500); up = await probe(app.url, 3000) }
      if (job !== me) continue
      if (app.errors.length || !up.ok) { say({ problem: app.errors[0]?.message ?? up.message }); if (job === me) job = null; continue }
      const profile = loadProfile(project), rules = { never: neverPattern(profile), own: profileNever(profile), max: DEEP.max }
      // Only what the booklet holds: a screen left out of it stays out.
      const pages = readBook(root).pages, paths = pathsOf(root, pages), way = new Set(pages.filter((p) => /approved|asked|building/.test(paths[p.id].state)).map((p) => p.screen)), held = new Set(pages.map((p) => p.screen)), list = app.screens.filter((s) => held.has(s.id) && (!only || only.includes(s.id) || s.id === first)).sort((a, b) => (b.id === first) - (a.id === first) || way.has(b.id) - way.has(a.id))
      const inner = new Set(pages.filter((p) => p.of).map((p) => p.screen))
      // Every screen itself first (the ones being built before the rest), then what opens inside them.
      const steps = [...list.slice(0, 1).flatMap((s) => (inner.has(s.id) ? [[s, 0], [s, DEEP.depth]] : [[s, 0]])), ...list.slice(1).map((s) => [s, 0]), ...list.slice(1).filter((s) => inner.has(s.id)).map((s) => [s, DEEP.depth])]
      for (const [i, [s, depth]] of steps.entries()) {
        if (job !== me) break // the files changed again: what is looked at comes first again
        say({ at: s.id, left: steps.length - i })
        const once = async () => { const c = copier(root, seen), v = await visit(await browser(), s, SIZE, { ...rules, depth, copy: c }); return takeIn(root, app, [s], new Map([[s.id, v]]), { flat: !depth }) }
        const was = readPage(root, slug(s.id))
        try {
          let r = await once()
          // Nothing new right after a save: a build may still be running.
          if (me.saved && !i && !depth && readPage(root, slug(s.id)) === was && !r.stayed.length && job === me) { await wait(1200); r = await once() }
          say({ changed: r.changed })
          const mine = r.pages.filter((p) => p.screen === s.id && !!p.of === !!depth).map((p) => p.id).filter((id) => onItsWay(root, id))
          if (mine.length && job === me) { await bringIn(await browser(), root, mine); toCheck = { root, first: mine[0] } }
        } catch (e) { if (!t || /closed|CONNECTION|socket/i.test(e.message)) t = null; say({ failed: s.id, why: String(e.message).split('\n')[0] }) }
      }
      if (job === me) { job = null; say({ done: true }) }
    } catch (e) { say({ problem: String(e.message).split('\n')[0] }); if (job === me) job = null }
  }
  busy = false
}
process.on('message', (m) => { if (m.end) return end(); if (m.check) toCheck = m; else if (m.thumbs) toTake = m; else { seen = new Map(); job = m } work() })
process.on('disconnect', end)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, end)
