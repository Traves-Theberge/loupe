// Loupe — the pages of an app that its list doesn't name: found by following the app's own links
// from every page that is copied, and from every menu that opens there. Only links are followed,
// never one that signs out or changes something. Pages alike (/orders/1, /orders/2) are one.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJson } from './cdp-connect.mjs'
import { DEFAULT_FILE, checkApp, placesOf } from './app-list.mjs'

export const MOST = 200
const FILE = /\.(pdf|zip|csv|xlsx?|docx?|png|jpe?g|gif|svg|webp|mp4|mp3|json|xml|txt|ics|dmg|exe)$/i
// These only sort, page or remember: the page is the same one.
const PASSING = /^(page|p|sort|order|dir|q|query|search|filter|cursor|offset|limit|per_page|ref|from|next|redirect|return(_?to|url)?|utm_.*|_.*)$/i
const VALUE = /^(\d+|[0-9a-f]{8,}|[0-9a-f-]{32,}|.*\d{3,}.*|[A-Za-z0-9_-]{20,})$/

/** In the page: what it calls itself, its links, and its build, so that pages alike are known. */
export function about() {
  const words = (e) => (e?.getAttribute?.('aria-label') || e?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  const seen = new Map()
  for (const a of document.querySelectorAll('a[href]')) if (a.origin === location.origin && !a.hasAttribute('download')) { const nav = !!a.closest('nav,[role=navigation],aside,header,[role=menu],[role=menubar],[role=tablist]'), was = seen.get(a.href); seen.set(a.href, { href: a.href, label: was?.label || words(a), nav: nav || !!was?.nav }) }
  const shape = new Set()
  const walk = (e, path, n) => { if (n > 7) return; for (const c of e.children) { if (/^(SCRIPT|STYLE|LINK|TEMPLATE|svg)$/.test(c.tagName)) continue; const p = `${path}>${c.tagName}.${[...c.classList].filter((x) => !/\d|active|current|selected/.test(x)).sort().join('.')}`; shape.add(p); walk(c, p, n + 1) } }
  walk(document.querySelector('main,[role=main]') ?? document.body, '', 0)
  return { url: location.href, title: words(document.querySelector('h1')) || document.title.split(/\s[|–—-]\s/)[0].trim(), links: [...seen.values()], shape: [...shape].sort().join('\n') }
}

// What a menu calls a page is what people call it; its headline is often a slogan. Without the count beside it.
const menuName = (label) => { const n = label.replace(/\s*\(?\d+\+?\)?$/, '').trim(); return n.length > 1 && n.length <= 30 ? n : '' }

/** Keeps what is known of an app's pages while they are visited. */
export function finder(app, never) {
  const base = new URL(app.url), hashes = app.screens.some((s) => s.path.includes('#')), risky = new RegExp(`\\b(${never})\\b`, 'i')
  const plain = (href) => { const u = new URL(href, base); if (!hashes && !/^#[/!]/.test(u.hash)) u.hash = ''; for (const k of [...u.searchParams.keys()]) if (PASSING.test(k)) u.searchParams.delete(k); if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/$/, ''); return u.href }
  const kindOf = (href) => { const u = new URL(href); return u.pathname.split('/').map((p) => (VALUE.test(decodeURIComponent(p)) ? ':one' : p)).join('/') + [...u.searchParams].map(([k, v]) => `?${k}=${VALUE.test(v) ? ':one' : v}`).join('') + u.hash }
  const parentOf = (href) => kindOf(href).replace(/\/[^/]*$/, '')
  const kinds = new Map(app.screens.filter((s) => s.url).map((s) => [kindOf(plain(s.url)), { like: 0 }])), shapes = new Map(), found = []
  let left = 0
  return {
    found, get left() { return left },
    /** Links seen on a page or in a menu; answers the pages to go to next, as screens. */
    next(links) {
      const out = []
      for (const { href, label, nav } of links) {
        const url = plain(href), u = new URL(url)
        if (u.origin !== base.origin || FILE.test(u.pathname) || /^\/(api|_next|static|assets)\//.test(u.pathname) || risky.test(label) || risky.test(decodeURIComponent(u.pathname).replace(/[-_/]/g, ' '))) continue
        const kind = kindOf(url), was = kinds.get(kind)
        if (was) { was.like++; continue }
        const alike = shapes.get(parentOf(url))
        if (!nav && alike?.sure) { alike.like++; continue }
        if (found.length >= MOST) { left++; continue }
        const path = u.pathname + u.search + u.hash, s = { id: `found:${kind}`, group: '', name: label, title: label, path, url, files: [], found: true, nav }
        kinds.set(kind, { like: 0 }); found.push(s); out.push(s)
      }
      return out
    },
    /** A found page was opened: name it, or drop it when it is one of many alike. */
    know(s, page) {
      if (!s.found || !page) return true
      if (plain(page.url) !== s.url && kinds.has(kindOf(plain(page.url)))) { s.dropped = true; return false } // it leads to one that is known
      const where = parentOf(s.url), at = shapes.get(where) ?? { by: new Map(), like: 0, sure: false }; shapes.set(where, at)
      const n = (at.by.get(page.shape) ?? 0) + 1; at.by.set(page.shape, n)
      // Three built alike under one address, and not from a menu: a list of things, not pages of their own.
      if (!s.nav && n > 1 && page.shape) { if (n > 2) at.sure = true; s.dropped = true; return false }
      s.title = s.name = kindOf(s.url).includes(':one') ? (page.title.replace(/[#\s]*\d[\w-]*/g, '').trim() || page.title || s.name) : (s.nav && menuName(s.title)) || page.title || s.name
      return true
    },
  }
}

/** Puts the found pages on the app's list. Answers how many, or 0 when the list isn't a file of Loupe's kind. */
export function addFound(project, app, found) {
  const mine = found.filter((s) => !s.dropped)
  if (!mine.length || app.screensFrom) return []
  const file = join(project, app.file ?? DEFAULT_FILE), doc = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { name: app.name, url: app.url, screens: app.screens.map(({ group, title: name, path }) => ({ group, name, path, files: [] })), playbook: [], journeys: [], checks: [] }
  const paths = placesOf(mine.map((s) => s.path)), groups = doc.screens.map((s) => s.group).filter(Boolean), used = new Set(doc.screens.map((s) => `${s.group}/${s.name}`))
  for (const s of mine) {
    const first = new URL(s.url).pathname.split('/').filter(Boolean)[0]?.toLowerCase() ?? '', near = doc.screens.find((x) => first && String(x.path).replace(/^\//, '').split(/[/?#]/)[0].toLowerCase() === first)
    const group = near?.group || groups.find((g) => g.toLowerCase() === first) || paths.find((p) => p.path === s.path)?.group || 'Main'
    let name = s.name.split(',').join('').trim() || s.path
    for (let n = 2, was = name; used.has(`${group}/${name}`); n++) name = `${was} ${n}`
    used.add(`${group}/${name}`); s.at = doc.screens.push({ group, name, path: s.path, files: [] }) - 1
  }
  const { app: now, errors } = checkApp(doc, { project, remote: app.profile?.safety?.remoteApp === true })
  if (errors.length) return []
  writeJson(file, doc)
  return mine.map((s) => ({ from: s.id, screen: now.screens[s.at] }))
}
