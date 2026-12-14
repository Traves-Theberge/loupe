// Loupe — what every DevTools script shares: arguments, the project profile,
// the connection to a page, emulation, the guarded click, and the registries
// of browsers and viewport holders Loupe started. No dependencies (Node 22+).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

export function requireNode22() {
  if (Number(process.versions.node.split('.')[0]) < 22) {
    console.error(`Loupe needs Node 22+ (this is ${process.version}).`)
    process.exit(2)
  }
}

// An error that ends the command with a given exit code (2 = usage / nothing to talk to).
export class LoupeError extends Error {
  constructor(message, code = 1) { super(message); this.code = code }
}

// Every file a tool writes: folder created first, text as UTF-8.
export function writeFile(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  if (typeof data === 'string') writeFileSync(file, data, 'utf8')
  else writeFileSync(file, data)
}
export const writeJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n')

// ------------------------------------------------------------------ arguments
// Flags are removed from the list as they are read; what remains is positional.
export function args(list = process.argv.slice(2)) {
  const argv = [...list]
  const flag = (name, fallback) => {
    const i = argv.indexOf(`--${name}`)
    if (i < 0) return fallback
    const v = argv[i + 1]
    argv.splice(i, 2)
    return v
  }
  const has = (name) => {
    const i = argv.indexOf(`--${name}`)
    if (i < 0) return false
    argv.splice(i, 1)
    return true
  }
  return { argv, flag, has }
}

// The usage conventions every script follows: --help prints usage on stdout
// and exits 0; a usage error prints it on stderr and exits 2.
export function helpOrUsage(a, usage) {
  if (a.argv.includes('--help') || a.argv.includes('-h') || a.argv[0] === 'help') {
    console.log(usage)
    process.exit(0)
  }
}
export function usageError(usage, message = '') {
  console.error(`${message ? message + '\n' : ''}${usage}`)
  process.exit(2)
}

// The output file: `--json <file>`, or a positional argument ending in .json.
export function jsonOut(a) {
  const f = a.flag('json', '')
  if (f) return f
  const i = a.argv.findIndex((x) => x.endsWith('.json'))
  if (i < 0) return ''
  return a.argv.splice(i, 1)[0]
}

// ------------------------------------------------------------------ profile and target
export function loadProfile(cwd = process.cwd()) {
  const file = join(cwd, '.claude', 'loupe.json')
  if (!existsSync(file)) return {}
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { console.error(`ignoring ${file}: ${e.message}`); return {} }
}

// --port and --page from flags, then env, then the profile.
export function target(a, profile = loadProfile()) {
  const port = Number(a.flag('port', process.env.LOUPE_PORT ?? profile.cdp?.port ?? 9222))
  const pageMatch = a.flag('page', process.env.LOUPE_PAGE ?? profile.cdp?.page ?? '')
  if (!Number.isInteger(port) || port <= 0) throw new LoupeError(`--port must be a number`, 2)
  return { port, pageMatch }
}

export const parseSize = (s) => (s && /^\d+x\d+$/.test(s) ? s.split('x').map(Number) : null)

// Git Bash (MSYS) rewrites arguments that look like POSIX paths: `#/settings`
// arrives as `#C:/Program Files/Git/settings`, `/settings` as `C:/Program Files/Git/settings`.
// Undo it when the value carries the Git install prefix.
export function unmangleMsys(value) {
  const v = String(value)
  const roots = [process.env.EXEPATH && dirname(process.env.EXEPATH), process.env.MSYSTEM_PREFIX && dirname(process.env.MSYSTEM_PREFIX), process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Git'), process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Git'), process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Git')]
    .filter(Boolean).map((r) => r.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase())
  const m = /^(#?)([A-Za-z]:[\\/].*)$/.exec(v)
  if (!m) return { value: v, mangled: false }
  const path = m[2].replaceAll('\\', '/')
  const lower = path.toLowerCase()
  const root = roots.find((r) => lower === r || lower.startsWith(r + '/')) ?? (/^[a-z]:\/(?:[^/]+\/)*?git(?:\/(?:usr|mingw64))?(?=\/|$)/i.exec(path)?.[0].toLowerCase())
  if (!root) return { value: v, mangled: false }
  const tail = path.slice(root.length) || '/'
  return { value: (m[1] ? '#' : '') + (tail.startsWith('/') ? tail : '/' + tail), mangled: true }
}

// ------------------------------------------------------------------ registries (temp folder)
const stateDir = join(tmpdir(), 'loupe')
export const launchedFile = join(stateDir, 'launched.json')
export const holdersFile = join(stateDir, 'viewports.json')
const readList = (f) => { try { const l = JSON.parse(readFileSync(f, 'utf8')); return Array.isArray(l) ? l : [] } catch { return [] } }
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

export const readLaunched = () => readList(launchedFile)
export const rememberLaunched = (entry) => writeJson(launchedFile, [...readLaunched(), entry])
export const forgetLaunched = (port) => writeJson(launchedFile, readLaunched().filter((b) => Number(b.port) !== Number(port)))
export const launchedOn = (port) => readLaunched().some((b) => Number(b.port) === Number(port))

// Viewport holders: background processes keeping one page at an emulated size.
export const readHolders = () => readList(holdersFile).filter((h) => alive(h.pid))
export const writeHolders = (list) => writeJson(holdersFile, list)
export const holderFor = (port, pageId) => readHolders().find((h) => Number(h.port) === Number(port) && (!pageId || h.pageId === pageId))

// ------------------------------------------------------------------ connection
export async function listPages(port) {
  let pages
  try { pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json() } catch {
    throw new LoupeError(`Nothing on DevTools port ${port}. Start your app/browser with --remote-debugging-port=${port}, or run: cdp.mjs launch <url> --port ${port}`, 2)
  }
  return pages.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://'))
}

export async function connect({ port, pageMatch = '' }) {
  const ordinary = await listPages(port)
  const page = pageMatch ? ordinary.find((p) => p.title.includes(pageMatch) || p.url.includes(pageMatch)) : ordinary[0]
  if (!page) throw new LoupeError(`No page matching "${pageMatch}" on port ${port}. Pages:\n${ordinary.map((p) => `  ${p.title} — ${p.url}`).join('\n') || '  (none)'}`, 2)
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', () => j(new LoupeError(`could not attach to the page on port ${port}`, 2))) })
  let id = 0
  const pending = new Map()
  const listeners = new Set()
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? { error: m.error }); pending.delete(m.id) }
    for (const l of listeners) l(m)
  })
  ws.addEventListener('close', () => { for (const [, done] of pending) done({ error: { message: 'connection closed' } }); pending.clear() })
  // Every call resolves: with its result, or with { error } (including a 60 s timeout).
  const call = (method, params = {}, ms = 60000) => new Promise((resolve) => {
    const me = ++id
    const timer = setTimeout(() => { if (pending.delete(me)) resolve({ error: { message: `${method} timed out` } }) }, ms)
    pending.set(me, (r) => { clearTimeout(timer); resolve(r) })
    ws.send(JSON.stringify({ id: me, method, params }))
  })
  // Evaluate in the page (awaits promises); a thrown exception carries the page's own message.
  const evaluate = async (expression) => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(`page exception: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
    if (r.error) throw new Error(`DevTools: ${r.error.message ?? JSON.stringify(r.error)}`)
    return r.result?.value
  }
  // Truthiness the way JavaScript sees it — a DOM node, an array, anything non-null is true.
  const truthy = async (expression) => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: false, objectGroup: 'loupe-wait' })
    call('Runtime.releaseObjectGroup', { objectGroup: 'loupe-wait' }).catch?.(() => {})
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text)
    const v = r.result
    if (!v) return false
    if (v.type === 'object') return v.subtype !== 'null'
    if (v.type === 'undefined') return false
    if (v.unserializableValue) return !['NaN', '-0', '0n'].includes(v.unserializableValue)
    return Boolean(v.value)
  }
  const listen = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
  const close = () => { try { ws.close() } catch {} }
  return { port, page, ordinary, call, evaluate, truthy, listen, close }
}

export async function loaded(conn, ms = 15000) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try { if ((await conn.evaluate('document.readyState')) === 'complete') return true } catch {}
    await wait(200)
  }
  return false
}
export const fontsReady = (conn) => conn.evaluate('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => true)

// A frame, or 150 ms — whichever comes first. A hidden or minimised window
// paints no frames, so requestAnimationFrame alone would wait forever there.
export const NEXT_FRAME = 'new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(true) } }; requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 150) })'

// Page.captureScreenshot that fails in seconds, with a reason, instead of
// hanging: a hidden or minimised window (an Electron app in the tray, a
// minimised browser) paints nothing, so Chromium never answers. Loupe never
// raises or restores someone's window itself.
//
// A window that is hidden but still allowed to paint (Electron with background
// throttling off, Chrome with --disable-backgrounding-occluded-windows) never
// answers the first request, however long you wait, yet answers the next one
// within a second or two: so a short first try, then retries.
export async function capture(conn, params = {}) {
  let r
  for (const ms of [4000, 8000, 8000]) {
    r = await conn.call('Page.captureScreenshot', { format: 'png', ...params }, ms)
    if (r.data) return Buffer.from(r.data, 'base64')
    if (!/timed out/.test(r.error?.message ?? '')) break
  }
  const hidden = await conn.evaluate('document.visibilityState').then((v) => v === 'hidden', () => false)
  if (hidden || /timed out/.test(r.error?.message ?? '')) {
    throw new LoupeError(`screenshot failed: the page's window is ${hidden ? 'hidden or minimised' : 'not painting'} (document.visibilityState: ${hidden ? 'hidden' : 'visible'}), so Chromium draws no frames to capture. Restore the app's window on screen (it may sit behind others) and run the command again — Loupe doesn't raise someone else's window.`, 4)
  }
  throw new Error(`capture failed: ${JSON.stringify(r.error ?? r)}`)
}

// ------------------------------------------------------------------ emulation
// Emulate WxH for one command. When `cdp viewport` holds the page at that
// size, nothing changes; a different size while held is refused, because a
// second session's override would drop the hold. Scroll positions are carried
// from one emulated command to the next at the same size, so a scroll set by
// `--viewport 390x844 eval` survives into `shot … 390x844`.
export async function emulate(conn, size) {
  const wh = parseSize(size)
  if (!wh) throw new LoupeError(`viewport must be WxH, e.g. 390x844 (got "${size}")`, 2)
  const held = holderFor(conn.port, conn.page.id)
  if (held) {
    if (held.size === size) {
      // Trust, but check: a holder whose override was dropped (its session closed,
      // the window resized) would leave this command at the window's own size.
      const w = await conn.evaluate('innerWidth').catch(() => null)
      if (w === wh[0]) return { held: true, release: async () => {} }
      console.error(`note: the viewport hold at ${size} was not in effect (page is ${w}px wide) — applying ${size} for this command; run "cdp.mjs viewport ${size}" again to re-hold it`)
      await conn.call('Emulation.setDeviceMetricsOverride', { width: wh[0], height: wh[1], deviceScaleFactor: 1, mobile: wh[0] < 600 })
      await conn.call('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
      await wait(300)
      return { held: false, release: async () => { await conn.call('Emulation.clearDeviceMetricsOverride') } }
    }
    throw new LoupeError(`the viewport is held at ${held.size} by cdp viewport (pid ${held.pid}) — run "cdp.mjs viewport ${size}" to change it, or "cdp.mjs viewport off" first`, 2)
  }
  const [width, height] = wh
  await conn.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
  // A mobile override can inherit a zoomed-in page scale from the real window (seen in Electron) — reset it.
  await conn.call('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
  await wait(300)
  await conn.evaluate(`(${restoreScroll.toString()})(${JSON.stringify(size)})`).catch(() => 0)
  return {
    held: false,
    release: async () => {
      await conn.evaluate(`(${saveScroll.toString()})(${JSON.stringify(size)})`).catch(() => 0)
      await conn.call('Emulation.clearDeviceMetricsOverride')
    },
  }
}
// The size the page is at right now, if a holder keeps it.
export const heldSize = (conn) => holderFor(conn.port, conn.page.id)?.size ?? ''

function saveScroll(size) {
  const list = []
  const doc = document.scrollingElement || document.documentElement
  for (const el of [doc, ...document.querySelectorAll('body *')]) if (el.scrollTop || el.scrollLeft) list.push([el, el.scrollTop, el.scrollLeft])
  window.__loupeScroll = { size, list, at: Date.now() }
  return list.length
}
function restoreScroll(size) {
  const s = window.__loupeScroll
  if (!s || s.size !== size || Date.now() - s.at > 30 * 60 * 1000) return 0
  for (const [el, top, left] of s.list) if (el.isConnected) { el.scrollTop = top; el.scrollLeft = left }
  delete window.__loupeScroll
  return s.list.length
}

// Start a background process that holds the page at WxH until `viewport off`,
// the page closes, or `minutes` pass.
export async function holdViewport({ port, page }, size, minutes, script) {
  const child = spawn(process.execPath, [script, '__hold', page.webSocketDebuggerUrl, size, String(minutes)], { detached: true, stdio: 'ignore', windowsHide: true })
  child.unref()
  const entry = { pid: child.pid, port, pageId: page.id, url: page.url, size, until: new Date(Date.now() + minutes * 60000).toISOString() }
  writeHolders([...readHolders().filter((h) => !(Number(h.port) === Number(port) && h.pageId === page.id)), entry])
  return entry
}
export function releaseHolders(port, pageId) {
  const mine = readHolders().filter((h) => Number(h.port) === Number(port) && (!pageId || h.pageId === pageId))
  for (const h of mine) { try { process.kill(h.pid) } catch {} }
  writeHolders(readHolders().filter((h) => !mine.some((m) => m.pid === h.pid)))
  return mine
}

// ------------------------------------------------------------------ the guarded click
export const DEFAULT_NEVER = 'save|submit|delete|remove|send|pay|buy|purchase|publish|confirm|sign ?(in|out|up)|log ?(in|out)|reset|clear|forget|discard|deploy|apply|connect|subscribe|invite|transfer|archive'
// LOUPE_NEVER replaces the default list; the profile's safety.never labels are always added.
export function neverPattern(profile = {}) {
  const base = process.env.LOUPE_NEVER || DEFAULT_NEVER
  const extra = (Array.isArray(profile.safety?.never) ? profile.safety.never : []).map((l) => String(l).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean)
  return [base, ...extra].join('|')
}

// Runs in the page: find the target, refuse anything consequential, scroll it
// into view and say where to press. Nothing is clicked here.
function clickTarget(target, never) {
  const visible = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
  let el = null
  if (target.startsWith('text=')) {
    const want = target.slice(5).trim().toLowerCase()
    const all = [...document.querySelectorAll('a,button,[role=button],[role=tab],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=link],[role=option],[role=radio],[role=switch],[role=checkbox],summary,label')]
    const named = (c) => [(c.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase(), (c.getAttribute('aria-label') || '').trim().toLowerCase()].includes(want)
    el = all.find((c) => named(c) && visible(c)) ?? all.find(named) ?? null
    // A control whose label is split across children ("Advanced" + "Capture width…"):
    // find the text the way measure and mark do, then press the control around it.
    if (!el) {
      const t = findElement(target)
      const ctl = t?.closest('a,button,[role=button],[role=tab],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=link],[role=option],[role=radio],[role=switch],[role=checkbox],summary,label')
      el = ctl ?? null
    }
  } else {
    try { const all = [...document.querySelectorAll(target)]; el = all.find(visible) ?? all[0] ?? null } catch (e) { return { clicked: false, reason: `bad selector: ${e.message}`, target } }
  }
  if (!el) return { clicked: false, reason: 'not found', target }
  const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.value || '').replace(/\s+/g, ' ').trim()
  const risky = new RegExp(`\\b(${never})\\b`, 'i')
  // Every <button> reports type 'submit' by default — it only submits when it belongs to a form.
  const submits = !!el.form && (el.type === 'submit' || (el.tagName === 'INPUT' && el.type === 'image'))
  if (risky.test(label) || submits) return { clicked: false, refused: true, label, reason: submits ? 'submits a form' : 'label sounds consequential — never clicked' }
  el.scrollIntoView({ block: 'center', inline: 'nearest' })
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2, y = r.top + r.height / 2
  // Is the middle of the element really it (not an overlay on top)? Then a real mouse press is safe.
  const hit = document.elementFromPoint(x, y)
  const reachable = !!hit && (hit === el || el.contains(hit))
  window.__loupeClick = el
  return { found: true, label: label.slice(0, 60), x, y, reachable, hitInstead: reachable ? undefined : hit && (hit.tagName.toLowerCase() + (hit.id ? '#' + hit.id : '')) }
}

// A guarded click with real input: the mouse moves, presses and releases on
// the element, so libraries that act on pointerdown / mousedown (Radix, Headless UI)
// respond as they do to a person. Then waits for the page to settle and reports.
export async function guardedClick(conn, targetSel, never) {
  const t = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${clickTarget.toString()})(${JSON.stringify(targetSel)}, ${JSON.stringify(never)}) })()`)
  if (!t.found) return { ...t, clicked: false }
  const before = await conn.evaluate('location.href')
  let via = 'mouse'
  if (t.reachable) {
    await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: t.x, y: t.y })
    await conn.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: t.x, y: t.y, button: 'left', buttons: 1, clickCount: 1 })
    await wait(30)
    await conn.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: t.x, y: t.y, button: 'left', buttons: 0, clickCount: 1 })
  } else {
    // Something covers it: a DOM click still reaches the element itself.
    via = 'dom'
    await conn.evaluate('window.__loupeClick && window.__loupeClick.click()')
  }
  await conn.evaluate('delete window.__loupeClick').catch(() => {})
  await settle(conn)
  const after = await conn.evaluate(`({ url: location.href, dialogs: [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(d => d.getBoundingClientRect().width).map(d => (d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role=heading]')?.textContent || 'dialog').trim().slice(0,60)), selectedTabs: [...document.querySelectorAll('[role=tab][aria-selected=true]')].map(t => t.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40)).slice(0, 6) })`)
  return { clicked: true, via, label: t.label, ...(t.hitInstead ? { coveredBy: t.hitInstead } : {}), after: { ...after, urlChanged: after.url !== before } }
}

// Wait until the DOM has been quiet for `quiet` ms (or `max` passes) — after a click, a nav, a hash change.
export async function settle(conn, quiet = 250, max = 2500) {
  await conn.evaluate(`new Promise((done) => {
    let t = setTimeout(finish, ${quiet}); const stop = setTimeout(finish, ${max})
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(finish, ${quiet}) })
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    function finish() { mo.disconnect(); clearTimeout(t); clearTimeout(stop); let d = false; const f = () => { if (!d) { d = true; done(true) } }; requestAnimationFrame(f); setTimeout(f, 150) }
  })`).catch(() => {})
}

// ------------------------------------------------------------------ in-page helpers
// A short CSS-ish path for an element — tag, id or first classes — for reports.
// Serialised into the page with the functions that use it.
export function elementPath(el) {
  const bits = []
  for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) {
    let s = e.tagName.toLowerCase()
    if (e.id) { bits.unshift(s + '#' + e.id); break }
    const cls = (e.getAttribute('class') || '').split(/\s+/).filter((c) => c && !/[:[\]/]/.test(c)).slice(0, 2)
    if (cls.length) s += '.' + cls.join('.')
    bits.unshift(s)
  }
  return bits.join(' > ')
}

// Find one element by CSS or `text=<exact text>` (the smallest element with it),
// preferring one that is rendered. Serialised into the page.
export function findElement(sel) {
  if (!sel) return null
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
  try {
    if (sel.startsWith('text=')) {
      const want = sel.slice(5).trim()
      let best = null, bestShown = null
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#loupe-overlay')) continue
        if ((el.textContent || '').replace(/\s+/g, ' ').trim() !== want) continue
        if (!best || best.contains(el)) best = el
        if (shown(el) && (!bestShown || bestShown.contains(el))) bestShown = el
      }
      return bestShown ?? best
    }
    const all = [...document.querySelectorAll(sel)].filter((e) => !e.closest('#loupe-overlay'))
    return all.find(shown) ?? all[0] ?? null
  } catch {
    return null
  }
}
// An expression that defines both helpers, for composing page-side code.
export const PAGE_HELPERS = `const elementPath = ${elementPath.toString()}; const findElement = ${findElement.toString()};`

// Run a command body; LoupeError exits with its own code, anything else with 1.
export async function main(fn) {
  try {
    await fn()
  } catch (err) {
    console.error(String(err?.message ?? err))
    process.exitCode = err instanceof LoupeError ? err.code : 1
  }
}
