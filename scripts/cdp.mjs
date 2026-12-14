#!/usr/bin/env node
// Loupe — drive a live web UI over the Chrome DevTools Protocol for visual QA.
//
// Works with anything that exposes a DevTools port: Chrome, Edge, Electron,
// or a browser this script launches for you. No dependencies (Node 22+).
//
// Target selection (flags, then env, then the project profile):
//   --port <n>        DevTools port            (LOUPE_PORT, profile cdp.port, default 9222)
//   --viewport WxH    run the command at an emulated viewport (LOUPE_VIEWPORT)
//   --page <text>     page whose title or URL contains <text> (LOUPE_PAGE,
//                     profile cdp.page; default: the first ordinary page)
// The profile is .claude/loupe.json in the working folder, when it exists;
// its safety.never labels are added to the click guard.
//
// Commands:
//   launch <url> [--headless] [--width W --height H]
//       Start Chrome/Edge with a temporary profile and DevTools on --port,
//       open <url>. Prints the browser's PID. Refuses (exit 2) if something
//       already answers on --port. Skip if your app already exposes a port
//       (e.g. Electron started with --remote-debugging-port).
//   close                       Close the whole browser on --port (Browser.close).
//   pages                       List debuggable pages.
//   nav <url | #hash>           Navigate (a "#..." value only changes the hash).
//   wait "<js condition>" [ms]  Poll until the expression is truthy (default 10 s).
//   shot <file.png> [WxH] [--full] [--clip <sel>]
//       Screenshot; with WxH the viewport is emulated for the capture and
//       restored after. Waits for fonts and lets transitions settle (600 ms).
//       --full captures the whole scrollable document; --clip crops to one
//       element (+16px).
//   eval "<js>"                 Evaluate in the page (awaits promises), print JSON.
//                               A thrown exception is printed and exits 1.
//   inventory [out.json]        Map of the page: headings, landmarks, every control (role,
//                               name, size, state), forms, dialogs, tabs, and suspicious
//                               things (dead links, unnamed or duplicated controls).
//   measure <sel> [<sel> …]     Box, padding, margin, gap, font, colours, radius per element,
//                               and the gaps / left-edge deltas between consecutive ones.
//   click <sel | text=…>        Guarded click: refuses consequential labels (save, delete,
//                               send, pay, reset… — LOUPE_NEVER replaces the default list,
//                               the profile's safety.never adds to it) and submit buttons;
//                               reports the URL and dialogs after. Exit 3 when refused.
//   errors [seconds] [--reload] Console errors/warnings and uncaught exceptions
//                               over a window; exit 1 if any error.
//   overflow                    Elements past the viewport, or clipped sideways.
//   reload                      Reload and wait for the load to complete.
//   a11y [out.json] [tabs=40]
//       Measured accessibility: text contrast against the composited
//       background (WCAG 1.4.3), controls without accessible names (4.1.2),
//       images without alt (1.1.1), targets under 24px (2.5.8), headings,
//       landmarks, lang, duplicate ids — then Tab through the page recording
//       focus order and stops with no visible focus indicator (2.4.7): a stop
//       counts as visible only when its outline or box-shadow differs from
//       the unfocused element. Tab only moves focus; nothing is activated.
//       Exit 1 if anything fails.
//   styles [out.json] [--tokens system.json]
//       Sample the computed styles in use on screen — colours, type sizes,
//       weights, line heights, radii, spacing, shadows — with counts and an
//       example selector each. With --tokens, list values off the design
//       system's scales (spacing, radii, fontSizes in px; colors as hex).
//   mark <findings.json> <screen-id> <out.png> [WxH]
//       Draw each finding of that screen on the live page — an outline round
//       its `selector` element and a numbered badge, coloured by severity —
//       capture, then remove the overlay. Findings without a selector (or
//       whose selector matches nothing) go in a legend in the corner.
//       `selector` may be CSS or `text=<exact text>` (smallest element with it).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync as writeRaw } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

if (Number(process.versions.node.split('.')[0]) < 22) {
  console.error(`Loupe needs Node 22+ (this is ${process.version}).`)
  process.exit(2)
}

// Every file this tool writes gets its folder created first (shots/, marked/…).
const writeFileSync = (file, data) => {
  mkdirSync(dirname(file), { recursive: true })
  writeRaw(file, data)
}
// Launched browsers are recorded so `scripts/clean.mjs` can close them and remove their profiles.
const registry = join(tmpdir(), 'loupe', 'launched.json')
const remember = (entry) => {
  let list = []
  try { list = JSON.parse(readFileSync(registry, 'utf8')) } catch {}
  list.push(entry)
  writeFileSync(registry, JSON.stringify(list, null, 2))
}

// The project profile, when the working folder has one: default port and page, and never-click labels.
let profile = {}
const profileFile = join(process.cwd(), '.claude', 'loupe.json')
if (existsSync(profileFile)) {
  try { profile = JSON.parse(readFileSync(profileFile, 'utf8')) } catch (e) { console.error(`ignoring ${profileFile}: ${e.message}`) }
}

const argv = process.argv.slice(2)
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

const port = Number(flag('port', process.env.LOUPE_PORT ?? profile.cdp?.port ?? 9222))
const pageMatch = flag('page', process.env.LOUPE_PAGE ?? profile.cdp?.page ?? '')
const headless = has('headless')
const full = has('full')
const reloadFirst = has('reload')
const clipSel = flag('clip', '')
const viewportFlag = flag('viewport', process.env.LOUPE_VIEWPORT ?? '')
const tokensFile = flag('tokens', '')
const width = Number(flag('width', 1440))
const height = Number(flag('height', 900))
const [mode, ...rest] = argv
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const usage = `usage: cdp.mjs [--port N] [--page TEXT] [--viewport WxH] <command>
  launch <url> [--headless] [--width W --height H]
  close | pages | nav <url|#hash> | reload | wait "<js>" [ms]
  shot <file> [WxH] [--full] [--clip <sel>] | eval "<js>" | errors [s] [--reload] | overflow
  mark <findings.json> <screen-id> <out.png> [WxH]
  styles [out.json] [--tokens system.json] | a11y [out.json] [tabs]
  inventory [out.json] | measure <sel>… | click <sel|text=…>`

const COMMANDS = ['launch', 'close', 'pages', 'nav', 'reload', 'wait', 'shot', 'eval', 'errors', 'overflow', 'mark', 'styles', 'a11y', 'inventory', 'measure', 'click']
if (mode === 'help' || mode === '--help') {
  console.log(usage)
  process.exit(0)
}
if (!mode || !COMMANDS.includes(mode)) {
  console.error(`${mode ? `unknown command "${mode}"\n` : ''}${usage}`)
  process.exit(2)
}
// Commands that need an argument say so before anything connects.
const needs = { nav: 'nav needs a URL or a #hash', eval: 'eval needs a JavaScript expression', wait: 'wait needs a JavaScript condition, e.g. wait "document.querySelector(\'main\')"', shot: 'shot needs a file name', click: 'click needs a selector or text=…', measure: 'measure needs one or more selectors (CSS or text=…)', mark: 'mark needs <findings.json> <screen-id> <out.png>' }
if (needs[mode] && !rest[0]) {
  console.error(needs[mode])
  process.exit(2)
}

if (mode === 'launch') {
  const url = rest[0] ?? 'about:blank'
  const candidates =
    process.platform === 'win32'
      ? [
          `${process.env['PROGRAMFILES']}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env['LOCALAPPDATA']}\\Google\\Chrome\\Application\\chrome.exe`,
          `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
          `${process.env['PROGRAMFILES']}\\Microsoft\\Edge\\Application\\msedge.exe`,
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge']
  const bin = process.env.LOUPE_BROWSER ?? candidates.find((c) => c && existsSync(c))
  if (!bin) {
    console.error('No Chrome/Chromium/Edge found. Set LOUPE_BROWSER to the browser executable.')
    process.exit(2)
  }
  // Something already on the port would answer the readiness probe below and look like success.
  const taken = await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)
  if (taken) {
    console.error(`port ${port} already has a browser — use it or pick --port`)
    process.exit(2)
  }
  const userDir = mkdtempSync(join(tmpdir(), 'loupe-'))
  const child = spawn(
    bin,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDir}`,
      `--window-size=${width},${height}`,
      '--no-first-run',
      '--no-default-browser-check',
      ...(headless ? ['--headless=new'] : []),
      url,
    ],
    { detached: true, stdio: 'ignore' },
  )
  child.unref()
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`)
      remember({ pid: child.pid, port, profile: userDir, url, at: new Date().toISOString() })
      console.log(`launched ${bin} (pid ${child.pid}) on port ${port} → ${url}`)
      process.exit(0)
    } catch {
      await wait(200)
    }
  }
  console.error(`launched pid ${child.pid} but port ${port} never answered`)
  process.exit(2)
}

// close: shut down the whole browser on --port through DevTools (Browser.close).
// Killing the launch pid isn't enough — on Windows Chrome hands off to a new process.
if (mode === 'close') {
  // Only ever close a browser Loupe launched itself. A port is just a number:
  // the browser on it may be the user's app (an Electron window, their own
  // Chrome) — closing that is never Loupe's call. Proven the hard way: a
  // defaulted port once closed a live app.
  let mine = []
  try { mine = JSON.parse(readFileSync(registry, 'utf8')) } catch {}
  if (!mine.some((b) => Number(b.port) === port)) {
    console.error(`refused: the browser on port ${port} was not launched by Loupe (cdp.mjs launch) — not closing it`)
    process.exit(3)
  }
  try {
    const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()
    const bws = new WebSocket(v.webSocketDebuggerUrl)
    await new Promise((r, j) => { bws.addEventListener('open', r); bws.addEventListener('error', j) })
    bws.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
    await wait(500)
    console.log(`closed the browser on port ${port}`)
    try { writeFileSync(registry, JSON.stringify(mine.filter((b) => Number(b.port) !== port), null, 2)) } catch {}
  } catch {
    console.log(`nothing on port ${port}`)
  }
  process.exit(0)
}

let pages
try {
  pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
} catch {
  console.error(`Nothing on DevTools port ${port}. Start your app/browser with --remote-debugging-port=${port}, or run: cdp.mjs launch <url>`)
  process.exit(2)
}
const ordinary = pages.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://'))
if (mode === 'pages') {
  for (const p of ordinary) console.log(`${p.title || '(untitled)'}  —  ${p.url}`)
  process.exit(0)
}
const page = pageMatch ? ordinary.find((p) => p.title.includes(pageMatch) || p.url.includes(pageMatch)) : ordinary[0]
if (!page) {
  console.error(`No page matching "${pageMatch}". Pages:\n${ordinary.map((p) => `  ${p.title} — ${p.url}`).join('\n')}`)
  process.exit(2)
}

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => {
  ws.addEventListener('open', r)
  ws.addEventListener('error', j)
})
let id = 0
const listeners = new Set()
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  for (const l of listeners) l(m)
})
const call = (method, params = {}) =>
  new Promise((resolve) => {
    const me = ++id
    const on = (m) => {
      if (m.id === me) {
        listeners.delete(on)
        resolve(m.result ?? { error: m.error })
      }
    }
    listeners.add(on)
    ws.send(JSON.stringify({ id: me, method, params }))
  })
// Evaluate in the page; a thrown exception becomes an error carrying the page's own message.
const evaluate = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(`page exception: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
  if (r.error) throw new Error(`DevTools: ${r.error.message ?? JSON.stringify(r.error)}`)
  return r.result?.value
}
const loaded = async (ms = 15000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    if ((await evaluate('document.readyState')) === 'complete') return true
    await wait(200)
  }
  return false
}

// --viewport WxH: run any command at an emulated size (restored afterwards).
if (viewportFlag && /^\d+x\d+$/.test(viewportFlag) && mode !== 'shot' && mode !== 'mark') {
  const [w, h] = viewportFlag.split('x').map(Number)
  await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 })
  await wait(350)
}

try {
  if (mode === 'inventory') {
    // A map of the page: what a reviewer would otherwise piece together with eval.
    const r = await evaluate(`(${inventoryPage.toString()})()`)
    const outFile = rest.find((a) => a.endsWith('.json'))
    if (outFile) writeFileSync(outFile, JSON.stringify(r, null, 2))
    console.log(JSON.stringify(outFile ? { url: r.url, headings: r.headings, landmarks: r.landmarks, counts: r.counts, suspicious: r.suspicious, dialogs: r.dialogs, tabs: r.tabs } : r, null, 1).slice(0, 12000))
  } else if (mode === 'measure') {
    // Box, spacing, type and colour for each selector, and the gaps between them in order.
    const sels = rest.filter((a) => !a.endsWith('.json'))
    const r = await evaluate(`(${measureElements.toString()})(${JSON.stringify(sels)})`)
    console.log(JSON.stringify(r, null, 1))
  } else if (mode === 'click') {
    // A guarded click: refuses anything that sounds consequential, reports what changed.
    const target = rest[0]
    // LOUPE_NEVER replaces the default list; the profile's safety.never labels are always added.
    const base = process.env.LOUPE_NEVER || 'save|submit|delete|remove|send|pay|buy|purchase|publish|confirm|sign ?(in|out|up)|log ?(in|out)|reset|clear|forget|discard|deploy|apply|connect|subscribe|invite|transfer|archive'
    const extra = (Array.isArray(profile.safety?.never) ? profile.safety.never : []).map((l) => String(l).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter(Boolean)
    const never = [base, ...extra].join('|')
    const r = await evaluate(`(${guardedClick.toString()})(${JSON.stringify(target)}, ${JSON.stringify(never)})`)
    await wait(400)
    const after = await evaluate(`({ url: location.href, dialogs: [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(d => d.getBoundingClientRect().width).map(d => (d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role=heading]')?.textContent || 'dialog').trim().slice(0,60)) })`)
    console.log(JSON.stringify({ ...r, after }, null, 1))
    if (r.refused) process.exitCode = 3
  } else if (mode === 'a11y') {
    // Measured accessibility: contrast, names, alt text, target size,
    // headings and landmarks, language, duplicate ids — then keyboard focus
    // order and visibility by pressing Tab (moves focus only; activates nothing).
    const tabs = Number(rest.find((a) => /^\d+$/.test(a)) ?? 40)
    const report = await evaluate(`(${auditPage.toString()})()`)
    await evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()')
    const focus = []
    for (let i = 0; i < tabs; i++) {
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      await wait(60)
      const f = await evaluate(`(${focusInfo.toString()})()`)
      if (!f) break
      if (focus.length && f.path === focus[0].path) { focus.push({ ...f, wrapped: true }); break }
      focus.push(f)
    }
    await evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()')
    report.focus = {
      stops: focus.length,
      order: focus.map((f) => `${f.name || '(no name)'} — ${f.path}${f.visible ? '' : '  [NO VISIBLE FOCUS]'}${f.offscreen ? '  [OFF-SCREEN]' : ''}`),
      invisible: focus.filter((f) => !f.visible && !f.wrapped).map((f) => f.path),
      offscreen: focus.filter((f) => f.offscreen).map((f) => f.path),
    }
    report.summary = {
      contrastFailures: report.contrast.length,
      unnamedControls: report.names.length,
      imagesWithoutAlt: report.alt.length,
      smallTargets: report.targets.length,
      focusWithoutIndicator: report.focus.invisible.length,
      structure: report.structure.length,
    }
    const outFile = rest.find((a) => a.endsWith('.json'))
    if (outFile) writeFileSync(outFile, JSON.stringify(report, null, 2))
    console.log(JSON.stringify(outFile ? { summary: report.summary, contrast: report.contrast.slice(0, 8), names: report.names.slice(0, 8), focusInvisible: report.focus.invisible.slice(0, 8), structure: report.structure } : report, null, 1).slice(0, 12000))
    if (Object.values(report.summary).some((n) => n > 0)) process.exitCode = 1
  } else if (mode === 'styles') {
    // Sample the computed styles actually in use on screen; with --tokens,
    // flag the values that are not on the design system's scales.
    const sample = await evaluate(`(${sampleStyles.toString()})()`)
    const result = { url: await evaluate('location.href'), ...sample }
    if (tokensFile) result.offScale = offScale(sample, JSON.parse(readFileSync(tokensFile, 'utf8')))
    const outFile = rest.find((a) => a.endsWith('.json'))
    if (outFile) writeFileSync(outFile, JSON.stringify(result, null, 2))
    console.log(JSON.stringify(outFile ? summariseStyles(result) : result, null, 1).slice(0, 12000))
  } else if (mode === 'mark') {
    const [file, screen, out] = rest
    if (!screen || !out) throw new Error('mark needs <findings.json> <screen-id> <out.png>')
    const data = JSON.parse(readFileSync(file, 'utf8'))
    const size = rest.find((a) => /^\d+x\d+$/.test(a))
    const vw = size ? size.split('x')[0] : null
    const items = (data.findings ?? [])
      .filter((f) => f.screen === screen && (!vw || !f.viewport || String(f.viewport) === vw))
      .map((f) => ({ id: f.id, severity: f.severity, title: f.title, selector: f.selector ?? '' }))
    if (size) {
      const [w, h] = size.split('x').map(Number)
      await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 })
      await wait(400)
    }
    await loaded()
    await evaluate('document.fonts ? document.fonts.ready.then(() => true) : true')
    const placed = await evaluate(`(${overlay.toString()})(${JSON.stringify(items)})`)
    await wait(150)
    const r = await call('Page.captureScreenshot', { format: 'png' })
    await evaluate("document.getElementById('loupe-overlay')?.remove()")
    if (size) await call('Emulation.clearDeviceMetricsOverride')
    writeFileSync(out, Buffer.from(r.data, 'base64'))
    console.log('saved', out, '—', (placed ?? []).join(', ') || 'no findings for this screen')
  } else if (mode === 'eval') {
    const r = await call('Runtime.evaluate', { expression: rest[0], awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) {
      console.error(`page exception: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
      process.exitCode = 1
    } else console.log(JSON.stringify(r.result?.value ?? null, null, 1).slice(0, 8000))
  } else if (mode === 'nav') {
    const to = rest[0]
    if (to.startsWith('#')) await evaluate(`location.hash = ${JSON.stringify(to)}`)
    else {
      await call('Page.navigate', { url: to })
      await wait(300)
      await loaded()
    }
    console.log('at', await evaluate('location.href'))
  } else if (mode === 'reload') {
    await call('Page.reload')
    await wait(300)
    console.log((await loaded()) ? 'reloaded' : 'reload did not finish in 15 s')
  } else if (mode === 'wait') {
    const ms = Number(rest[1] ?? 10000)
    const until = Date.now() + ms
    let ok = false
    let lastError = ''
    // A condition that throws (the element isn't there yet) counts as not ready.
    const check = async () => { try { return Boolean(await evaluate(rest[0])) } catch (e) { lastError = e.message; return false } }
    while (Date.now() < until && !(ok = await check())) await wait(250)
    console.log(ok ? 'ready' : `timed out after ${ms} ms${lastError ? ` — last error: ${lastError}` : ''}`)
    if (!ok) process.exitCode = 1
  } else if (mode === 'shot') {
    const file = rest[0]
    const size = rest.find((a) => /^\d+x\d+$/.test(a))
    if (size) {
      const [w, h] = size.split('x').map(Number)
      await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 })
    }
    await loaded()
    await evaluate('document.fonts ? document.fonts.ready.then(() => true) : true')
    await wait(600)
    let clip
    if (clipSel) {
      // Crop to one element (plus 16px), so a detail check reads a small image instead of the whole screen.
      const b = await evaluate(`(() => { const s = ${JSON.stringify(clipSel)}; let el = null; if (s.startsWith('text=')) { const w = s.slice(5).trim(); for (const e of document.querySelectorAll('body *')) if ((e.textContent||'').trim() === w && (!el || el.contains(e))) el = e } else el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 16), w: r.width + 32, h: r.height + 32 } })()`)
      if (!b) throw new Error(`--clip: nothing matches ${clipSel}`)
      clip = { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1 }
    } else if (full) {
      const d = await evaluate('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })')
      clip = { x: 0, y: 0, width: d.w, height: d.h, scale: 1 }
    }
    const r = await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) })
    if (size) await call('Emulation.clearDeviceMetricsOverride')
    if (!r.data) throw new Error(`capture failed: ${JSON.stringify(r.error ?? r)}`)
    writeFileSync(file, Buffer.from(r.data, 'base64'))
    console.log('saved', file, size ?? '', '—', await evaluate('location.href'))
  } else if (mode === 'errors') {
    const seconds = Number(rest.find((a) => /^\d+$/.test(a)) ?? 4)
    const found = []
    listeners.add((m) => {
      if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(m.params.type)) {
        found.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`)
      }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails
        found.push(`exception: ${(d.exception?.description ?? d.text).slice(0, 300)}`)
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') found.push(`log: ${m.params.entry.text.slice(0, 300)}`)
    })
    await call('Runtime.enable')
    await call('Log.enable')
    if (reloadFirst) await call('Page.reload')
    await wait(seconds * 1000)
    console.log(found.length ? found.join('\n') : 'no console errors or warnings')
    if (found.some((f) => !f.startsWith('warning'))) process.exitCode = 1
  } else if (mode === 'overflow') {
    const r = await evaluate(`(() => {
      const vw = document.documentElement.clientWidth, out = []
      for (const el of document.querySelectorAll('body *')) {
        const b = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        if (!b.width || cs.position === 'fixed') continue
        const clipped = el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX) && el.clientWidth > 40 && cs.textOverflow !== 'ellipsis'
        if (b.right > vw + 1 || clipped) out.push((b.right > vw + 1 ? 'past viewport ' : 'clipped ') + el.tagName.toLowerCase() + '.' + String(el.className?.baseVal ?? el.className).split(' ').slice(0, 4).join('.') + ' ' + Math.round(b.width) + 'px')
      }
      return { viewport: vw, pageScrollsSideways: document.documentElement.scrollWidth > vw, offenders: out.slice(0, 30) }
    })()`)
    console.log(JSON.stringify(r, null, 1))
  }
} catch (err) {
  console.error(String(err?.message ?? err))
  process.exitCode = 1
} finally {
  if (viewportFlag && mode !== 'shot' && mode !== 'mark') await call('Emulation.clearDeviceMetricsOverride')
  ws.close()
}

// Runs in the page: outline each finding's element with a numbered badge;
// findings with no visible element go into a legend. Returns what it placed.
function overlay(items) {
  const colour = { high: '#ef4444', medium: '#f59e0b', low: '#3b82f6' }
  const find = (sel) => {
    if (!sel) return null
    try {
      if (sel.startsWith('text=')) {
        const want = sel.slice(5).trim()
        let best = null
        for (const el of document.querySelectorAll('body *')) {
          if (el.closest('#loupe-overlay')) continue
          if ((el.textContent || '').trim() === want && (!best || best.contains(el))) best = el
        }
        return best
      }
      return document.querySelector(sel)
    } catch {
      return null
    }
  }
  document.getElementById('loupe-overlay')?.remove()
  const layer = document.createElement('div')
  layer.id = 'loupe-overlay'
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font:600 12px/1 system-ui,sans-serif'
  const legend = []
  const report = []
  items.forEach((it, i) => {
    const c = colour[it.severity] || '#a855f7'
    const n = it.id || String(i + 1)
    const el = find(it.selector)
    const r = el && el.getBoundingClientRect()
    if (!r || !r.width || !r.height || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) {
      legend.push({ n, c, t: it.title })
      report.push(`${n}: legend`)
      return
    }
    const box = document.createElement('div')
    box.style.cssText = `position:fixed;left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px;border:2px solid ${c};border-radius:6px;box-shadow:0 0 0 2px rgba(0,0,0,.35)`
    const tag = document.createElement('div')
    tag.textContent = n
    // The badge sits outside the box, above-left, so it never covers the element; near an edge it tucks inside.
    const shiftX = r.left > 32 ? '-100%' : '0', shiftY = r.top > 30 ? '-100%' : '0'
    tag.style.cssText = `position:fixed;left:${Math.max(2, r.left - 3)}px;top:${Math.max(2, r.top - 3)}px;transform:translate(${shiftX},${shiftY});min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:${c};color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.5)`
    layer.append(box, tag)
    report.push(`${n}: marked`)
  })
  if (legend.length) {
    const l = document.createElement('div')
    l.style.cssText = 'position:fixed;right:12px;bottom:12px;max-width:340px;background:rgba(10,10,12,.92);color:#fff;border-radius:10px;padding:10px 12px;display:grid;gap:6px;font-weight:500'
    for (const x of legend) {
      const row = document.createElement('div')
      row.style.cssText = 'display:flex;gap:8px;align-items:flex-start'
      const badge = document.createElement('span')
      badge.textContent = x.n
      badge.style.cssText = `flex:none;min-width:22px;height:18px;border-radius:9px;background:${x.c};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px`
      const t = document.createElement('span')
      t.textContent = x.t
      row.append(badge, t)
      l.append(row)
    }
    layer.append(l)
  }
  document.body.append(layer)
  return report
}

// Runs in the page: every visible element's colours, type, radii, spacing and
// shadows, counted, each value with an example selector.
function sampleStyles() {
  const seen = { color: {}, background: {}, border: {}, fontSize: {}, fontWeight: {}, lineHeight: {}, fontFamily: {}, radius: {}, spacing: {}, shadow: {} }
  const path = (el) => {
    const bits = []
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) {
      let s = e.tagName.toLowerCase()
      if (e.id) { bits.unshift(s + '#' + e.id); break }
      const cls = String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).split(/\s+/).filter((c) => c && !c.includes(':') && !c.includes('[')).slice(0, 2)
      if (cls.length) s += '.' + cls.join('.')
      bits.unshift(s)
    }
    return bits.join(' > ')
  }
  const add = (bucket, value, el) => {
    if (value === undefined || value === null || value === '' || value === 'none' || value === 'normal') return
    const b = seen[bucket]
    if (!b[value]) b[value] = { n: 0, example: path(el) }
    b[value].n++
  }
  const px = (v) => (v && v.endsWith('px') ? Math.round(parseFloat(v) * 10) / 10 : null)
  // Any CSS colour (oklch, color-mix, named…) → #rrggbb plus alpha, by painting
  // one pixel and reading it back — the only conversion every browser agrees on.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const memo = {}
  const hex = (c) => {
    if (memo[c]) return memo[c]
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    const h = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')
    const alpha = a / 255
    return (memo[c] = alpha >= 0.995 ? h : h + ' / ' + alpha.toFixed(2))
  }
  const vw = innerWidth, vh = innerHeight
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('#loupe-overlay')) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (hasText) {
      add('color', hex(cs.color), el)
      add('fontSize', px(cs.fontSize), el)
      add('fontWeight', cs.fontWeight, el)
      add('lineHeight', cs.lineHeight === 'normal' ? null : px(cs.lineHeight), el)
      add('fontFamily', cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), el)
    }
    if (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) add('background', hex(cs.backgroundColor), el)
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      if (parseFloat(cs['border' + side + 'Width']) > 0 && !/rgba\(0, 0, 0, 0\)/.test(cs['border' + side + 'Color'])) { add('border', hex(cs['border' + side + 'Color']), el); break }
    }
    const rad = px(cs.borderTopLeftRadius)
    if (rad) add('radius', rad >= Math.min(r.width, r.height) / 2 ? 'pill' : rad, el)
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
      const v = px(cs[p])
      if (v && v > 0) add('spacing', v, el)
    }
    if (cs.boxShadow && cs.boxShadow !== 'none') add('shadow', cs.boxShadow, el)
  }
  const top = (b) => Object.entries(b).sort((a, c) => c[1].n - a[1].n).map(([value, v]) => ({ value, n: v.n, example: v.example }))
  const out = {}
  for (const k of Object.keys(seen)) out[k] = top(seen[k])
  return out
}

// Node side: compare a sample with a tokens file. Scales are numbers (px);
// colours are hex or rgb strings; a colour within ~2% of a token counts as on it.
function offScale(sample, tokens) {
  const rgb = (c) => {
    c = String(c).trim()
    if (c.startsWith('#')) {
      const h = c.length === 4 ? c.slice(1).split('').map((x) => x + x).join('') : c.slice(1, 7)
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
    }
    const m = c.match(/[\d.]+/g)
    return m ? m.slice(0, 3).map(Number) : null
  }
  const near = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 9
  const palette = (tokens.colors ?? []).map(rgb).filter(Boolean)
  const onScale = (list, scale, tol = 0.5) => list.filter((x) => x.value !== 'pill' && !scale.some((s) => Math.abs(Number(x.value) - s) <= tol))
  const colourMiss = (list) => (palette.length ? list.filter((x) => !palette.some((p) => near(rgb(x.value), p))) : [])
  return {
    spacing: tokens.spacing ? onScale(sample.spacing, tokens.spacing) : [],
    radius: tokens.radii ? onScale(sample.radius, tokens.radii) : [],
    fontSize: tokens.fontSizes ? onScale(sample.fontSize, tokens.fontSizes) : [],
    color: colourMiss(sample.color),
    background: colourMiss(sample.background),
    border: colourMiss(sample.border),
  }
}

// A readable digest when the full sample went to a file.
function summariseStyles(r) {
  const head = (l, n = 8) => (l ?? []).slice(0, n).map((x) => `${x.value} x${x.n}`)
  const s = { url: r.url, fontSize: head(r.fontSize), spacing: head(r.spacing, 12), radius: head(r.radius), color: head(r.color), background: head(r.background) }
  if (r.offScale) s.offScale = Object.fromEntries(Object.entries(r.offScale).map(([k, v]) => [k, v.slice(0, 10).map((x) => `${x.value} x${x.n} (${x.example})`)]))
  return s
}

// Runs in the page: contrast (against the composited background), accessible
// names, alt text, target size, headings, landmarks, lang, duplicate ids.
function auditPage() {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    const d = ctx.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2], d[3] / 255]
  }
  const over = (top, under) => {
    const a = top[3] + under[3] * (1 - top[3])
    if (!a) return [0, 0, 0, 0]
    return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a)
  }
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }
  const path = (el) => {
    const bits = []
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) {
      let s = e.tagName.toLowerCase()
      if (e.id) { bits.unshift(s + '#' + e.id); break }
      const cls = String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).split(/\s+/).filter((c) => c && !/[:[\]/]/.test(c)).slice(0, 2)
      if (cls.length) s += '.' + cls.join('.')
      bits.unshift(s)
    }
    return bits.join(' > ')
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05
  }
  const text = (s) => (s || '').replace(/\s+/g, ' ').trim()
  // Background behind an element: composite ancestors' colours; images/gradients make it unknown.
  const background = (el) => {
    const layers = []
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return { unknown: true, why: cs.backgroundImage.startsWith('url') ? 'image' : 'gradient', on: path(e) }
      const c = rgba(cs.backgroundColor)
      if (c[3] > 0) layers.push(c)
      if (c[3] >= 0.999) break
    }
    let bg = [255, 255, 255, 1]
    const page = rgba(getComputedStyle(document.documentElement).backgroundColor)
    if (page[3] > 0) bg = over(page, bg)
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg)
    return { color: bg }
  }

  const contrast = []
  const unknownBg = []
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('#loupe-overlay')) continue
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent).join(' ')
    if (!own.trim() || !visible(el)) continue
    const cs = getComputedStyle(el)
    let fg = rgba(cs.color)
    let opacity = 1
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity)
    fg = [fg[0], fg[1], fg[2], fg[3] * opacity]
    const bg = background(el)
    if (bg.unknown) { if (unknownBg.length < 15) unknownBg.push({ path: path(el), text: text(own).slice(0, 40), why: bg.why }); continue }
    const shown = over(fg, bg.color)
    const r = ratio(shown, bg.color)
    const size = parseFloat(cs.fontSize)
    const bold = parseInt(cs.fontWeight, 10) >= 700
    const large = size >= 24 || (bold && size >= 18.66)
    const need = large ? 3 : 4.5
    const disabled = el.closest('[disabled],[aria-disabled="true"]')
    if (r < need && !disabled) contrast.push({ path: path(el), text: text(own).slice(0, 50), ratio: Math.round(r * 100) / 100, need, size, sc: '1.4.3' })
  }

  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby')
    if (by) return text(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
    if (el.getAttribute('aria-label')) return text(el.getAttribute('aria-label'))
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return text(l.textContent) }
    const wrap = el.closest('label'); if (wrap) return text(wrap.textContent)
    if (/^(input|textarea|select)$/i.test(el.tagName)) return text(el.getAttribute('title') || '')
    const img = el.querySelector('img[alt]'); if (img && img.alt) return text(img.alt)
    return text(el.textContent || el.getAttribute('title') || '')
  }
  const names = []
  const targets = []
  const controls = document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=checkbox],[role=switch],[role=tab],[role=menuitem],[role=radio],[tabindex]:not([tabindex="-1"])')
  for (const el of controls) {
    if (!visible(el) || el.closest('[aria-hidden="true"]')) continue
    const name = nameOf(el)
    // A glyph is not a name: "✕", "…", "→" or a lone letter is read aloud as
    // "multiplication x", "horizontal ellipsis" — say what the control does instead.
    const symbolOnly = !!name && (/^[\p{P}\p{S}\s]+$/u.test(name) || name.length === 1)
    if (!name || symbolOnly) names.push({ path: path(el), role: el.getAttribute('role') || el.tagName.toLowerCase(), placeholderOnly: !name && !!el.getAttribute('placeholder'), ...(symbolOnly ? { symbolOnly: name } : {}), sc: '4.1.2' })
    const r = el.getBoundingClientRect()
    const inline = getComputedStyle(el).display === 'inline' && el.closest('p,li,td')
    if (!inline && (r.width < 24 || r.height < 24)) targets.push({ path: path(el), name: name.slice(0, 30), size: `${Math.round(r.width)}×${Math.round(r.height)}`, sc: '2.5.8' })
  }
  const alt = [...document.querySelectorAll('img')].filter((i) => visible(i) && !i.hasAttribute('alt') && i.getAttribute('role') !== 'presentation').map((i) => ({ path: path(i), src: (i.currentSrc || i.src).slice(-60), sc: '1.1.1' }))

  const structure = []
  if (!document.documentElement.lang) structure.push({ issue: 'no lang on <html>', sc: '3.1.1' })
  if (!document.querySelector('main,[role=main]')) structure.push({ issue: 'no <main> landmark', sc: '1.3.1' })
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter(visible)
  if (!hs.some((h) => h.tagName === 'H1' || h.getAttribute('aria-level') === '1')) structure.push({ issue: 'no h1 on the page', sc: '1.3.1' })
  let last = 0
  for (const h of hs) {
    const lvl = Number(h.getAttribute('aria-level') || h.tagName.slice(1)) || 2
    if (last && lvl > last + 1) structure.push({ issue: `heading jumps h${last} → h${lvl}`, path: path(h), sc: '1.3.1' })
    last = lvl
  }
  const ids = {}
  for (const el of document.querySelectorAll('[id]')) ids[el.id] = (ids[el.id] || 0) + 1
  const dups = Object.entries(ids).filter(([, n]) => n > 1).map(([id]) => id)
  if (dups.length) structure.push({ issue: `duplicate ids: ${dups.slice(0, 8).join(', ')}`, sc: 'best practice — breaks label for= and aria references' })

  return { url: location.href, contrast, unknownBackground: unknownBg, names, alt, targets: targets.slice(0, 40), structure }
}

// Runs in the page after each Tab: what has focus, whether a focus indicator shows.
function focusInfo() {
  const el = document.activeElement
  if (!el || el === document.body || el === document.documentElement) return null
  const path = (e) => {
    const bits = []
    for (let x = e, i = 0; x && x.nodeType === 1 && i < 3; x = x.parentElement, i++) {
      let s = x.tagName.toLowerCase()
      if (x.id) { bits.unshift(s + '#' + x.id); break }
      const cls = String(x.className && x.className.baseVal !== undefined ? x.className.baseVal : x.className).split(/\s+/).filter((c) => c && !/[:[\]/]/.test(c)).slice(0, 2)
      if (cls.length) s += '.' + cls.join('.')
      bits.unshift(s)
    }
    return bits.join(' > ')
  }
  // A persistent ring is not a focus indicator: compare the element focused
  // (as Tab left it) with the same element blurred, then give focus back.
  // Transitions are paused for the reads so each one sees its end state.
  const look = () => { const cs = getComputedStyle(el); return { key: [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.outlineOffset, cs.boxShadow].join('|'), shows: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (!!cs.boxShadow && cs.boxShadow !== 'none') } }
  const inline = el.style ? el.style.transition : ''
  if (el.style) el.style.transition = 'none'
  const focused = look()
  el.blur()
  const unfocused = look()
  el.focus({ preventScroll: true })
  if (el.style) el.style.transition = inline
  const r = el.getBoundingClientRect()
  return {
    path: path(el),
    name: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    visible: focused.shows && focused.key !== unfocused.key,
    offscreen: r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || !r.width,
  }
}

// Runs in the page: headings, landmarks, controls (role, name, size, state),
// forms and their labels, dialogs, tabs, and suspicious things (dead links,
// unnamed controls, the same control twice on screen).
function inventoryPage() {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
  const path = (el) => { const b = []; for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) { let s = e.tagName.toLowerCase(); if (e.id) { b.unshift(s + '#' + e.id); break } const c = String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).split(/\s+/).filter((x) => x && !/[:[\]/]/.test(x)).slice(0, 2); if (c.length) s += '.' + c.join('.'); b.unshift(s) } return b.join(' > ') }
  const name = (el) => (el.getAttribute('aria-label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.closest('label')?.textContent || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter(vis).map((h) => `${h.tagName === 'DIV' ? 'h' + (h.getAttribute('aria-level') || '?') : h.tagName.toLowerCase()} ${h.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)}`)
  const landmarks = [...document.querySelectorAll('header,nav,main,aside,footer,[role=banner],[role=navigation],[role=main],[role=complementary],[role=contentinfo],[role=search]')].filter(vis).map((l) => l.getAttribute('role') || l.tagName.toLowerCase())
  const controls = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=combobox],[contenteditable=true]')]
    .filter(vis)
    .map((el) => { const r = el.getBoundingClientRect(); return { role: el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'INPUT' ? 'input:' + (el.type || 'text') : el.tagName.toLowerCase()), name: name(el), selector: path(el), size: `${Math.round(r.width)}×${Math.round(r.height)}`, at: `${Math.round(r.left)},${Math.round(r.top)}`, disabled: el.disabled || el.getAttribute('aria-disabled') === 'true' || undefined, pressed: el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected') ?? el.getAttribute('aria-checked') ?? undefined, href: el.tagName === 'A' ? el.getAttribute('href') : undefined } })
  const suspicious = []
  for (const c of controls) {
    if (c.role === 'link' && (!c.href || c.href === '#' || c.href.startsWith('javascript:'))) suspicious.push({ issue: 'link goes nowhere', ...c })
    if (!c.name) suspicious.push({ issue: 'no name', ...c })
  }
  const seen = {}
  for (const c of controls) { const k = c.role + '|' + c.name.toLowerCase(); if (c.name) seen[k] = (seen[k] || 0) + 1 }
  for (const [k, n] of Object.entries(seen)) if (n > 1 && !/^(link|tab)\|/.test(k)) suspicious.push({ issue: `same control ${n}× on screen`, control: k.replace('|', ' “') + '”' })
  const forms = [...document.querySelectorAll('form, [role=form]')].filter(vis).map((f) => ({ selector: path(f), fields: [...f.querySelectorAll('input:not([type=hidden]),select,textarea')].map((i) => ({ name: name(i), type: i.type || i.tagName.toLowerCase(), required: i.required || undefined })) }))
  const dialogs = [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(vis).map((d) => (d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role=heading]')?.textContent || 'dialog').trim().slice(0, 60))
  const tabs = [...document.querySelectorAll('[role=tab]')].filter(vis).map((t) => `${t.getAttribute('aria-selected') === 'true' ? '●' : '○'} ${t.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}`)
  return { url: location.href, title: document.title, headings, landmarks: [...new Set(landmarks)], counts: { controls: controls.length, links: controls.filter((c) => c.role === 'link').length, buttons: controls.filter((c) => /button/.test(c.role)).length, inputs: controls.filter((c) => /^(input|select|textarea|combobox)/.test(c.role)).length }, controls, forms, dialogs, tabs, suspicious }
}

// Runs in the page: geometry and style for each selector, plus gaps between consecutive ones.
function measureElements(sels) {
  const find = (sel) => { if (sel.startsWith('text=')) { const want = sel.slice(5).trim(); let best = null; for (const el of document.querySelectorAll('body *')) if ((el.textContent || '').trim() === want && (!best || best.contains(el))) best = el; return best } try { return document.querySelector(sel) } catch { return null } }
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const hex = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return '#' + [d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join('') + (d[3] < 255 ? ` / ${(d[3] / 255).toFixed(2)}` : '') }
  const four = (cs, p) => ['Top', 'Right', 'Bottom', 'Left'].map((s) => parseFloat(cs[p + s]) || 0).join(' ')
  const out = []
  let prev = null
  for (const sel of sels) {
    const el = find(sel)
    if (!el) { out.push({ selector: sel, found: false }); continue }
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    const m = { selector: sel, found: true, box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }, padding: four(cs, 'padding'), margin: four(cs, 'margin'), gap: cs.display.includes('flex') || cs.display.includes('grid') ? cs.gap : undefined, font: `${cs.fontSize}/${cs.lineHeight} ${cs.fontWeight}`, color: hex(cs.color), background: hex(cs.backgroundColor), radius: cs.borderRadius, border: parseFloat(cs.borderTopWidth) ? `${cs.borderTopWidth} ${hex(cs.borderTopColor)}` : undefined }
    if (prev) m.fromPrevious = { vertical: Math.round(r.top - prev.bottom), horizontal: Math.round(r.left - prev.right), leftEdgeDelta: Math.round(r.left - prev.left) }
    out.push(m)
    prev = r
  }
  return out
}

// Runs in the page: click one element unless its label sounds consequential.
function guardedClick(target, never) {
  let el = null
  if (target.startsWith('text=')) { const want = target.slice(5).trim().toLowerCase(); for (const c of document.querySelectorAll('a,button,[role=button],[role=tab],[role=menuitem],[role=link],summary,label,[role=option]')) { if ((c.textContent || c.getAttribute('aria-label') || '').trim().toLowerCase() === want) { el = c; break } } }
  else { try { el = document.querySelector(target) } catch {} }
  if (!el) return { clicked: false, reason: 'not found', target }
  const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.value || '').replace(/\s+/g, ' ').trim()
  const risky = new RegExp(`\\b(${never})\\b`, 'i')
  // Every <button> reports type 'submit' by default — it only submits when it belongs to a form.
  const submits = !!el.form && (el.type === 'submit' || (el.tagName === 'INPUT' && el.type === 'image'))
  if (risky.test(label) || submits) return { clicked: false, refused: true, label, reason: submits ? 'submits a form' : 'label sounds consequential — never clicked' }
  el.scrollIntoView({ block: 'center' })
  el.click()
  return { clicked: true, label: label.slice(0, 60) }
}
