#!/usr/bin/env node
// loupe — drive a live web UI over the Chrome DevTools Protocol for visual QA.
//
// Works with anything that exposes a DevTools port: Chrome, Edge, Electron,
// or a browser this script launches for you. No dependencies (Node 22+).
//
// Target selection (flags or env):
//   --port <n>        DevTools port            (LOUPE_PORT, default 9222)
//   --page <text>     page whose title or URL contains <text> (LOUPE_PAGE;
//                     default: the first ordinary page)
//
// Commands:
//   launch <url> [--headless] [--width W --height H]
//       Start Chrome/Edge with a temporary profile and DevTools on --port,
//       open <url>. Prints the browser's PID. Skip if your app already
//       exposes a port (e.g. Electron started with --remote-debugging-port).
//   pages                       List debuggable pages.
//   nav <url | #hash>           Navigate (a "#..." value only changes the hash).
//   wait "<js condition>" [ms]  Poll until the expression is truthy (default 10 s).
//   shot <file.png> [WxH] [--full]
//       Screenshot; with WxH the viewport is emulated for the capture and
//       restored after. Waits for fonts and lets transitions settle (600 ms).
//       --full captures the whole scrollable document.
//   eval "<js>"                 Evaluate in the page (awaits promises), print JSON.
//   errors [seconds] [--reload] Console errors/warnings and uncaught exceptions
//                               over a window; exit 1 if any error.
//   overflow                    Elements past the viewport, or clipped sideways.
//   reload                      Reload and wait for the load to complete.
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
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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

const port = Number(flag('port', process.env.LOUPE_PORT ?? 9222))
const pageMatch = flag('page', process.env.LOUPE_PAGE ?? '')
const headless = has('headless')
const full = has('full')
const reloadFirst = has('reload')
const tokensFlag = flag('tokens', '')
const flagValue = (name) => (name === 'tokens' ? tokensFlag : '')
const width = Number(flag('width', 1440))
const height = Number(flag('height', 900))
const [mode, ...rest] = argv
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const usage = `usage: cdp.mjs [--port N] [--page TEXT] <command>
  launch <url> [--headless] [--width W --height H]
  pages | nav <url|#hash> | reload | wait "<js>" [ms]
  shot <file> [WxH] [--full] | eval "<js>" | errors [s] [--reload] | overflow
  mark <findings.json> <screen-id> <out.png> [WxH]
  styles [out.json] [--tokens system.json]`

if (!mode || mode === 'help' || mode === '--help') {
  console.log(usage)
  process.exit(0)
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
  const profile = mkdtempSync(join(tmpdir(), 'loupe-'))
  const child = spawn(
    bin,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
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
      console.log(`launched ${bin} (pid ${child.pid}) on port ${port} → ${url}`)
      process.exit(0)
    } catch {
      await wait(200)
    }
  }
  console.error(`launched pid ${child.pid} but port ${port} never answered`)
  process.exit(2)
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
const evaluate = async (expression) =>
  (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value
const loaded = async (ms = 15000) => {
  const until = Date.now() + ms
  while (Date.now() < until) {
    if ((await evaluate('document.readyState')) === 'complete') return true
    await wait(200)
  }
  return false
}

try {
  if (mode === 'styles') {
    // Sample the computed styles actually in use on screen; with --tokens,
    // flag the values that are not on the design system's scales.
    const tokensFile = flagValue('tokens')
    const sample = await evaluate(`(${sampleStyles.toString()})()`)
    const result = { url: await evaluate('location.href'), ...sample }
    if (tokensFile) result.offScale = offScale(sample, JSON.parse(readFileSync(tokensFile, 'utf8')))
    const outFile = rest.find((a) => a.endsWith('.json'))
    if (outFile) writeFileSync(outFile, JSON.stringify(result, null, 2))
    console.log(JSON.stringify(outFile ? summariseStyles(result) : result, null, 1).slice(0, 12000))
  } else if (mode === 'mark') {
    const [file, screen, out] = rest
    if (!file || !screen || !out) throw new Error('mark needs <findings.json> <screen-id> <out.png>')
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
    console.log(JSON.stringify(r.result?.value ?? r.exceptionDetails ?? r, null, 1).slice(0, 8000))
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
    while (Date.now() < until && !(ok = Boolean(await evaluate(rest[0])))) await wait(250)
    console.log(ok ? 'ready' : `timed out after ${ms} ms`)
    if (!ok) process.exitCode = 1
  } else if (mode === 'shot') {
    const file = rest[0]
    if (!file) throw new Error('shot needs a file name')
    const size = rest.find((a) => /^\d+x\d+$/.test(a))
    if (size) {
      const [w, h] = size.split('x').map(Number)
      await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 })
    }
    await loaded()
    await evaluate('document.fonts ? document.fonts.ready.then(() => true) : true')
    await wait(600)
    let clip
    if (full) {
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
        if (!b.width || getComputedStyle(el).position === 'fixed') continue
        const cs = getComputedStyle(el)
        const clipped = el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX) && el.clientWidth > 40 && cs.textOverflow !== 'ellipsis'
        if (b.right > vw + 1 || clipped) out.push((b.right > vw + 1 ? 'past viewport ' : 'clipped ') + el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 4).join('.') + ' ' + Math.round(b.width) + 'px')
      }
      return { viewport: vw, pageScrollsSideways: document.documentElement.scrollWidth > vw, offenders: out.slice(0, 30) }
    })()`)
    console.log(JSON.stringify(r, null, 1))
  } else {
    console.log(usage)
  }
} catch (err) {
  console.error(String(err?.message ?? err))
  process.exitCode = 1
} finally {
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
    tag.style.cssText = `position:fixed;left:${Math.max(2, r.left - 12)}px;top:${Math.max(2, r.top - 12)}px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:${c};color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.5)`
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
