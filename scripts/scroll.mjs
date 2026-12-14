#!/usr/bin/env node
// Loupe — see everything, not just what fits on the first screen.
//
//   node scripts/scroll.mjs list [--port 9222] [--page TEXT] [--viewport WxH]
//       Every scrollable area on screen — the document and each inner panel,
//       vertical and horizontal — with its visible size, total size and how
//       much is hidden. Apps often scroll inside panels (chat logs, settings,
//       tables), which a plain screenshot never shows.
//   node scripts/scroll.mjs capture <out-prefix> [--max 12] [--port] [--page] [--viewport WxH]
//       For the document and each scrollable area: scroll from the top in
//       steps of one visible height (with a little overlap), wait for lazy
//       content to load, capture each step as <out-prefix>-<area>-<n>.png,
//       then put every scroll position back where it was. Horizontal
//       scrollers are captured left → right. --max caps steps per area.
// Read-only apart from scrolling.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const argv = process.argv.slice(2)
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v }
let profile = {}
try { profile = JSON.parse(readFileSync(join(process.cwd(), '.claude', 'loupe.json'), 'utf8')) } catch {}
const port = Number(flag('port', process.env.LOUPE_PORT ?? profile.cdp?.port ?? 9222))
const pageMatch = flag('page', process.env.LOUPE_PAGE ?? profile.cdp?.page ?? '')
const viewport = flag('viewport', '')
const max = Number(flag('max', 12))
const [cmd, prefix] = argv
const usage = 'usage: scroll.mjs list | capture <out-prefix> [--max 12]   [--port N] [--page TEXT] [--viewport WxH]'
if (!['list', 'capture'].includes(cmd) || (cmd === 'capture' && !prefix)) { console.error(usage); process.exit(2) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

let pages
try { pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json() } catch { console.error(`Nothing on DevTools port ${port}.`); process.exit(2) }
const ordinary = pages.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://'))
const page = pageMatch ? ordinary.find((p) => p.title.includes(pageMatch) || p.url.includes(pageMatch)) : ordinary[0]
if (!page) { console.error(`No page matching "${pageMatch}"`); process.exit(2) }
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j) })
let id = 0
const call = (method, params = {}) => new Promise((resolve) => { const me = ++id; const on = (ev) => { const m = JSON.parse(ev.data); if (m.id === me) { ws.removeEventListener('message', on); resolve(m.result ?? { error: m.error }) } }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id: me, method, params })) })
const evaluate = async (expression) => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result?.value }

try {
  if (viewport && /^\d+x\d+$/.test(viewport)) {
    const [w, h] = viewport.split('x').map(Number)
    await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 })
    await wait(350)
  }
  const areas = await evaluate(`(${findScrollables.toString()})()`)
  if (cmd === 'list') {
    console.log(JSON.stringify({ url: await evaluate('location.href'), areas: areas.map(({ key, ...a }) => a) }, null, 1))
  } else {
    const saved = await evaluate(`(${savePositions.toString()})(${JSON.stringify(areas.map((a) => a.key))})`)
    const shots = []
    for (const a of areas) {
      const vertical = a.hiddenY > 0
      const steps = Math.min(max, Math.ceil((vertical ? a.totalH : a.totalW) / Math.max(1, (vertical ? a.visibleH : a.visibleW) * 0.9)))
      for (let i = 0; i < steps; i++) {
        const pos = await evaluate(`(${scrollStep.toString()})(${JSON.stringify(a.key)}, ${i}, ${vertical})`)
        await wait(350) // lazy content, sticky headers, transitions
        const clip = a.key === 'document' ? undefined : { x: a.box.x, y: a.box.y, width: a.box.w, height: a.box.h, scale: 1 }
        const r = await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) })
        const file = `${prefix}-${a.name}-${String(i + 1).padStart(2, '0')}.png`
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, Buffer.from(r.data, 'base64'))
        shots.push({ area: a.name, step: i + 1, of: steps, at: pos, file })
        if (pos.end) break
      }
    }
    await evaluate(`(${restorePositions.toString()})(${JSON.stringify(saved)})`)
    console.log(JSON.stringify({ areas: areas.map((a) => `${a.name}: ${a.selector} — ${a.hiddenY ? Math.round(a.hiddenY) + 'px hidden below' : Math.round(a.hiddenX) + 'px hidden to the side'}`), shots: shots.map((s) => `${s.file}  (${s.area} ${s.step}/${s.of})`) }, null, 1))
  }
} finally {
  if (viewport) await call('Emulation.clearDeviceMetricsOverride').catch(() => {})
  ws.close()
}

// Runs in the page: the document plus every visible element that scrolls.
function findScrollables() {
  const path = (el) => { const b = []; for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) { let s = e.tagName.toLowerCase(); if (e.id) { b.unshift(s + '#' + e.id); break } const c = String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).split(/\s+/).filter((x) => x && !/[:[\]/]/.test(x)).slice(0, 2); if (c.length) s += '.' + c.join('.'); b.unshift(s) } return b.join(' > ') }
  const out = []
  const doc = document.scrollingElement || document.documentElement
  if (doc.scrollHeight > innerHeight + 4 || doc.scrollWidth > innerWidth + 4) out.push({ key: 'document', name: 'page', selector: 'document', visibleH: innerHeight, totalH: doc.scrollHeight, visibleW: innerWidth, totalW: doc.scrollWidth, hiddenY: Math.max(0, doc.scrollHeight - innerHeight), hiddenX: Math.max(0, doc.scrollWidth - innerWidth), box: { x: 0, y: 0, w: innerWidth, h: innerHeight } })
  let n = 0
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el)
    const sy = /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4
    const sx = /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 4
    if (!sy && !sx) continue
    const r = el.getBoundingClientRect()
    if (r.width < 40 || r.height < 40 || r.bottom < 0 || r.top > innerHeight) continue
    const key = `loupe-scroll-${n++}`
    el.setAttribute('data-loupe-scroll', key)
    const label = el.getAttribute('aria-label') || el.querySelector('h1,h2,h3,[role=heading]')?.textContent?.trim().slice(0, 24) || `area${n}`
    out.push({ key, name: label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `area${n}`, selector: path(el), visibleH: el.clientHeight, totalH: el.scrollHeight, visibleW: el.clientWidth, totalW: el.scrollWidth, hiddenY: sy ? el.scrollHeight - el.clientHeight : 0, hiddenX: sx ? el.scrollWidth - el.clientWidth : 0, box: { x: Math.max(0, r.left), y: Math.max(0, r.top), w: Math.min(r.width, innerWidth - Math.max(0, r.left)), h: Math.min(r.height, innerHeight - Math.max(0, r.top)) } })
  }
  return out
}
function savePositions(keys) {
  return keys.map((k) => { const el = k === 'document' ? (document.scrollingElement || document.documentElement) : document.querySelector(`[data-loupe-scroll="${k}"]`); return { k, top: el?.scrollTop ?? 0, left: el?.scrollLeft ?? 0 } })
}
function scrollStep(key, i, vertical) {
  const el = key === 'document' ? (document.scrollingElement || document.documentElement) : document.querySelector(`[data-loupe-scroll="${key}"]`)
  if (!el) return { end: true }
  const view = key === 'document' ? (vertical ? innerHeight : innerWidth) : (vertical ? el.clientHeight : el.clientWidth)
  const step = Math.round(view * 0.9)
  if (vertical) el.scrollTop = i * step; else el.scrollLeft = i * step
  const pos = vertical ? el.scrollTop : el.scrollLeft
  const maxPos = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth
  return { pos: Math.round(pos), max: Math.round(maxPos), end: pos >= maxPos - 2 }
}
function restorePositions(saved) {
  for (const s of saved) { const el = s.k === 'document' ? (document.scrollingElement || document.documentElement) : document.querySelector(`[data-loupe-scroll="${s.k}"]`); if (el) { el.scrollTop = s.top; el.scrollLeft = s.left } }
  for (const el of document.querySelectorAll('[data-loupe-scroll]')) el.removeAttribute('data-loupe-scroll')
}
