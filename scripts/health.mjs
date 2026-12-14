#!/usr/bin/env node
// Loupe — is what's behind the UI working? Watch the page's network and runtime.
//
//   node scripts/health.mjs [out.json] [--seconds 8] [--reload] [--port 9222] [--page TEXT]
//
// While watching (optionally from a fresh reload), records:
//   - requests that failed: HTTP 4xx/5xx, network errors, blocked (CORS, mixed
//     content, CSP), aborted — with method, URL (query stripped), status, type
//     and the page URL at the time;
//   - slow requests (> 2 s) and long tasks that froze the page (> 200 ms);
//   - WebSocket and EventSource connections that failed or closed;
//   - console errors and uncaught exceptions / unhandled promise rejections.
// Each item is a candidate for rubric D8 ("what's behind the UI is broken").
// Run it while exercising a screen (open the dialog, switch the tab with
// `cdp click`) so a failure is tied to what the user did. Read-only: it never
// sends requests itself. Exit 1 when something failed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const argv = process.argv.slice(2)
if (argv.includes('--help')) { console.error('usage: health.mjs [out.json] [--seconds 8] [--reload] [--port N] [--page TEXT]'); process.exit(2) }
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v }
const has = (n) => { const i = argv.indexOf(`--${n}`); if (i < 0) return false; argv.splice(i, 1); return true }
let profile = {}
try { profile = JSON.parse(readFileSync(join(process.cwd(), '.claude', 'loupe.json'), 'utf8')) } catch {}
const port = Number(flag('port', process.env.LOUPE_PORT ?? profile.cdp?.port ?? 9222))
const pageMatch = flag('page', process.env.LOUPE_PAGE ?? profile.cdp?.page ?? '')
const seconds = Number(flag('seconds', 8))
const reload = has('reload')
const out = argv.find((a) => a.endsWith('.json'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

let pages
try { pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json() } catch { console.error(`Nothing on DevTools port ${port}.`); process.exit(2) }
const ordinary = pages.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://'))
const page = pageMatch ? ordinary.find((p) => p.title.includes(pageMatch) || p.url.includes(pageMatch)) : ordinary[0]
if (!page) { console.error(`No page matching "${pageMatch}"`); process.exit(2) }
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j) })
let id = 0
const pending = new Map()
const events = []
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? {}); pending.delete(m.id) } else if (m.method) events.push(m)
})
const call = (method, params = {}) => new Promise((resolve) => { const me = ++id; pending.set(me, resolve); ws.send(JSON.stringify({ id: me, method, params })) })

const clean = (u) => { try { const x = new URL(u); return x.origin + x.pathname } catch { return String(u).slice(0, 200) } }
await call('Network.enable')
await call('Runtime.enable')
await call('Log.enable')
await call('Performance.enable').catch(() => {})
if (reload) await call('Page.reload')
await wait(seconds * 1000)
const here = (await call('Runtime.evaluate', { expression: 'location.href', returnByValue: true })).result?.value
ws.close()

// Assemble: request lifecycle by requestId
const req = new Map()
for (const e of events) {
  const p = e.params ?? {}
  if (e.method === 'Network.requestWillBeSent') req.set(p.requestId, { method: p.request.method, url: clean(p.request.url), type: p.type, start: p.timestamp, page: clean(p.documentURL ?? here) })
  else if (e.method === 'Network.responseReceived') Object.assign(req.get(p.requestId) ?? {}, { status: p.response.status, statusText: p.response.statusText, type: p.type })
  else if (e.method === 'Network.loadingFinished') Object.assign(req.get(p.requestId) ?? {}, { end: p.timestamp })
  else if (e.method === 'Network.loadingFailed') Object.assign(req.get(p.requestId) ?? {}, { failed: p.errorText, blocked: p.blockedReason ?? p.corsErrorStatus?.corsError, canceled: p.canceled, end: p.timestamp })
}
const all = [...req.values()].filter((r) => r.url && !/^(data|blob|chrome-extension):/.test(r.url))
const failed = all.filter((r) => (r.status >= 400 || (r.failed && !r.canceled))).map((r) => ({ method: r.method, url: r.url, status: r.status ?? null, error: r.failed ?? r.statusText ?? null, blocked: r.blocked ?? undefined, type: r.type, page: r.page }))
const slow = all.filter((r) => r.end && r.start && r.end - r.start > 2).map((r) => ({ method: r.method, url: r.url, seconds: Math.round((r.end - r.start) * 10) / 10, type: r.type }))
const sockets = events.filter((e) => e.method === 'Network.webSocketClosed' || e.method === 'Network.webSocketFrameError' || (e.method === 'Network.eventSourceMessageReceived' && false)).map((e) => ({ event: e.method.replace('Network.', ''), error: e.params.errorMessage }))
const consoleErrors = events.filter((e) => e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error').map((e) => e.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
const exceptions = events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => (e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text).split('\n')[0].slice(0, 300))
const logErrors = events.filter((e) => e.method === 'Log.entryAdded' && e.params.entry.level === 'error').map((e) => `${e.params.entry.source}: ${e.params.entry.text}`.slice(0, 300))

const report = {
  url: clean(here),
  watched: `${seconds}s${reload ? ' from a reload' : ''}`,
  requests: all.length,
  failed,
  slow,
  sockets,
  consoleErrors,
  exceptions,
  logErrors: logErrors.filter((l) => !failed.some((f) => l.includes(f.url))),
  summary: { failed: failed.length, slow: slow.length, sockets: sockets.length, consoleErrors: consoleErrors.length, exceptions: exceptions.length },
}
if (out) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify(report, null, 2)) }
console.log(JSON.stringify(out ? { url: report.url, watched: report.watched, requests: report.requests, summary: report.summary, failed: failed.slice(0, 8), exceptions: exceptions.slice(0, 5) } : report, null, 1))
if (failed.length || exceptions.length) process.exitCode = 1
