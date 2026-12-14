#!/usr/bin/env node
// Loupe — a live gallery of the current run, in the user's browser.
//
//   node scripts/gallery.mjs [.loupe] [--port 4477] [--no-open]
//
// Why it exists: the agent can read its screenshots, but in a terminal the
// user cannot see them — Claude Code draws text, not images. So Loupe shows
// its work where images do render: a browser tab, opened once per session,
// that follows the run — and where the user can answer it: approve or deny
// findings, and draw their own marks on the screenshots.
//
//   /                        the newest run's report (marked shots + findings), live
//   /runs                    every run, newest first, with its per-size line (fit, controls, tooltips)
//   /run/<id>/               a specific run's report
//   /run/<id>/<file>         any file in the run (shots/, marked/, references…)
//   GET  /run/<id>/feedback  the user's feedback for the run (feedback.json)
//   POST /run/<id>/feedback  save it — same-origin JSON only, ≤ 256 kB, written atomically
//   /refs                    references (images, borrow / avoid)
//   /refs/<slug>/...         reference files
//   /__version               changes whenever anything in .loupe changes (pages poll it)
//
// Run it in the background; it prints its URL and stays up. If a gallery is
// already running on the port it says so, opens it again (unless --no-open)
// and exits 0, so calling it again is safe. Serves only .loupe, only on
// 127.0.0.1. LOUPE_GALLERY_PORT sets the default port.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import { esc, fitsOf, openInBrowser, pngSize, progress, renderReport, shell, stepper } from './report.mjs'

const args = process.argv.slice(2)
const usage = 'usage: gallery.mjs [.loupe] [--port 4477] [--no-open]'
if (args.includes('--help')) {
  console.log(usage)
  process.exit(0)
}
const unknown = args.filter((a) => a.startsWith('--') && !['--port', '--no-open'].includes(a))
if (unknown.length) {
  console.error(`unknown option ${unknown[0]}\n${usage}`)
  process.exit(2)
}
const flag = (n, d) => {
  const i = args.indexOf(`--${n}`)
  return i >= 0 ? args[i + 1] : d
}
const root = resolve(args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--port') ?? '.loupe')
const port = Number(flag('port', process.env.LOUPE_GALLERY_PORT ?? 4477))
const shouldOpen = !args.includes('--no-open')
const url = `http://127.0.0.1:${port}/`

const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/plain; charset=utf-8', '.css': 'text/css' }
const MAX_BODY = 256 * 1024

const runsDir = join(root, 'runs')
const runs = () =>
  existsSync(runsDir)
    ? readdirSync(runsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse()
    : []
const readJson = (p) => {
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null }
}

/** Newest modification time anywhere under .loupe — cheap enough at this size. The user's own feedback doesn't count: saving it must not reload the page they are working in. */
const version = () => {
  let newest = 0
  const walk = (dir, depth) => {
    if (depth > 4 || !existsSync(dir)) return
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p, depth + 1)
      else if (!/^feedback\.json(\.\d+\.tmp)?$/.test(e.name)) newest = Math.max(newest, statSync(p).mtimeMs)
    }
  }
  walk(root, 0)
  return String(Math.round(newest))
}

const NAV = '<a href="/">Latest</a><a href="/runs">Runs</a><a href="/refs">References</a>'
const page = (title, body, crumb = '') => shell(title, body, { live: true, crumb, nav: NAV })

/** References as cards — what onboarding shows before any run exists. */
const refsHtml = () => {
  const dir = join(root, 'references')
  if (!existsSync(dir)) return ''
  const cards = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const base = join(dir, d.name)
      const ref = readJson(join(base, 'ref.json')) ?? {}
      const img = readdirSync(base).find((f) => /^desktop\.(png|jpe?g|webp)$/.test(f)) ?? readdirSync(base).find((f) => /\.(png|jpe?g|webp)$/.test(f))
      const size = img ? pngSize(join(base, img)) : null
      const list = (xs, label) => (Array.isArray(xs) && xs.length ? `<p>${label}</p><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
      const src = img ? `/refs/${encodeURIComponent(d.name)}/${encodeURIComponent(img)}` : ''
      return `<section><header style="margin-bottom:16px"><h2>${esc(ref.name ?? d.name)}</h2>${ref.source ? `<p class="lede" style="font-size:13px">${esc(ref.source)}</p>` : ''}</header>
<div class="ref" data-set><div class="row">${img ? `<figure${size ? ` style="max-width:${size.w}px"` : ''}><a class="shot" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${esc(ref.name ?? d.name)}" loading="lazy"${size ? ` width="${size.w}" height="${size.h}"` : ''}></a></figure>` : '<p class="empty">No image.</p>'}</div><div>${list(ref.borrow, 'Borrow')}${list(ref.avoid, 'Avoid')}</div></div></section>`
    })
  return cards.length ? `<div class="refs">${cards.join('')}</div>` : ''
}

const waiting = () =>
  page('Loupe', `<header><h1>Waiting for the first run</h1><p class="lede">This page fills in on its own as screenshots and findings arrive — leave it open.</p></header>${stepper({}, null)}${refsHtml() ? `<section class="block"><h3>References</h3>${refsHtml()}</section>` : ''}`)

const send = (res, code, type, body) => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(body)
}

/** A run id from a URL segment, only if it names an existing run folder. */
const runId = (seg) => {
  let id
  try { id = decodeURIComponent(seg) } catch { return null }
  return /^[\w.-]+$/.test(id) && !/^\.+$/.test(id) && existsSync(join(runsDir, id)) && statSync(join(runsDir, id)).isDirectory() ? id : null
}

const reportFor = (id) => {
  const runDir = join(runsDir, id)
  const file = join(runDir, 'findings.json')
  if (!existsSync(file)) {
    const run = readJson(join(runDir, 'run.json')) ?? {}
    const shots = existsSync(join(runDir, 'shots')) ? readdirSync(join(runDir, 'shots')).filter((f) => /\.(png|jpe?g|webp)$/.test(f)).sort() : []
    return page(`Loupe — ${id}`, `<header><h1>${esc(run.request ?? id)}</h1><p class="lede">${esc(run.mode ?? 'run')} · ${shots.length} screenshot${shots.length === 1 ? '' : 's'} so far — findings appear here once the critique is written.</p></header>
${stepper(run, null)}
${shots.length ? `<section class="block" data-set><h3>Captured</h3><div class="thumbs">${shots
      .map((f) => {
        const src = `/run/${encodeURIComponent(id)}/shots/${encodeURIComponent(f)}`
        const size = pngSize(join(runDir, 'shots', f))
        return `<figure><a class="shot" href="${src}" target="_blank" rel="noopener" data-cap="${esc(f)}"><img src="${src}" alt="${esc(f)}" loading="lazy"${size ? ` width="${size.w}" height="${size.h}"` : ''}></a><figcaption>${esc(f.replace(/\.png$/, ''))}</figcaption></figure>`
      })
      .join('')}</div></section>` : ''}`, `<span class="run">${esc(id)}</span>`)
  }
  // Rendered fresh on every request; files map to the URLs this server serves them on.
  const refsDir = join(root, 'references')
  const under = (base, abs) => { const r = relative(base, abs); return r && !r.startsWith('..') && !isAbsolute(r) ? r : null }
  const url = (abs) => {
    const inRun = under(runDir, abs)
    if (inRun) return `/run/${encodeURIComponent(id)}/${inRun.split(sep).map(encodeURIComponent).join('/')}`
    const inRefs = under(refsDir, abs)
    return inRefs ? `/refs/${inRefs.split(sep).map(encodeURIComponent).join('/')}` : null
  }
  return renderReport(file, { out: join(runDir, 'report.html'), live: true, url, nav: NAV, feedback: `/run/${encodeURIComponent(id)}/feedback` })
}

const runsHtml = () => {
  const list = runs()
  if (!list.length) return '<p class="empty">No runs yet.</p>'
  return `<ul class="runs">${list
    .map((r) => {
      const run = readJson(join(runsDir, r, 'run.json')) ?? {}
      const data = readJson(join(runsDir, r, 'findings.json'))
      const p = progress(run, data)
      const sev = ['high', 'medium', 'low'].map((s) => [s, (data?.findings ?? []).filter((f) => f.severity === s).length])
      const fits = fitsOf(join(runsDir, r), (data?.screens ?? []).map((s) => s.id))
      return `<li><a href="/run/${encodeURIComponent(r)}/"><span class="t">${esc(run.request ?? data?.request ?? r)}</span><span class="m"><span class="mono">${esc(r)}</span> · ${esc(run.mode ?? data?.mode ?? 'run')} · ${esc(p.finished ? 'done' : p.now.label)}${fits.line ? ` · ${esc(fits.line)}` : ''}</span><span class="c">${data ? sev.map(([s, c]) => `${c} ${s}`).join(' · ') : 'capturing'}</span></a></li>`
    })
    .join('')}</ul>`
}

const safeJoin = (base, rel) => {
  let p
  try { p = normalize(join(base, decodeURIComponent(rel))) } catch { return null }
  return p.startsWith(base + sep) || p === base ? p : null
}

// ---------------------------------------------------------------- the user's feedback

const KINDS = ['issue', 'idea', 'keep']
const DECISIONS = ['approve', 'deny']
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString())

/** Validate and normalise a posted feedback document; throws a sentence on anything malformed. */
function cleanFeedback(body, runDir) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('expected a JSON object')
  const marks = body.marks ?? []
  const verdicts = body.verdicts ?? {}
  if (!Array.isArray(marks) || marks.length > 500) throw new Error('marks must be a list of at most 500')
  if (!verdicts || typeof verdicts !== 'object' || Array.isArray(verdicts) || Object.keys(verdicts).length > 2000) throw new Error('verdicts must be an object')
  const seen = new Set()
  const outMarks = marks.map((m, i) => {
    if (!m || typeof m !== 'object') throw new Error(`mark ${i + 1} is not an object`)
    const id = text(m.id, 12)
    if (!/^U\d{1,5}$/.test(id) || seen.has(id)) throw new Error(`mark ${i + 1} needs a unique id like U1`)
    seen.add(id)
    const note = text(m.note, 2000).trim()
    if (!note) throw new Error(`${id} needs a note`)
    if (!KINDS.includes(m.kind)) throw new Error(`${id}: kind is one of ${KINDS.join(', ')}`)
    const image = text(m.image, 300).replaceAll('\\', '/')
    if (!image || image.startsWith('/') || image.split('/').includes('..') || !safeJoin(runDir, image)) throw new Error(`${id}: image must be a path inside the run`)
    const b = m.box ?? {}
    const box = Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, Math.round(Number(b[k]))]))
    if (!Object.values(box).every((v) => Number.isFinite(v) && v >= 0 && v <= 100000)) throw new Error(`${id}: box needs x, y, w, h in image pixels`)
    return { id, screen: text(m.screen, 200), viewport: text(String(m.viewport ?? ''), 12), image, box, kind: m.kind, note, at: iso(m.at) }
  })
  const outVerdicts = {}
  for (const [id, v] of Object.entries(verdicts)) {
    if (!/^[\w.-]{1,40}$/.test(id)) throw new Error(`verdict key ${JSON.stringify(id.slice(0, 40))} is not a finding id`)
    if (!v || !DECISIONS.includes(v.decision)) throw new Error(`${id}: decision is approve or deny`)
    outVerdicts[id] = { decision: v.decision, note: text(v.note, 2000), at: iso(v.at) }
  }
  return { updated: new Date().toISOString(), marks: outMarks, verdicts: outVerdicts }
}

/** Only the gallery's own pages may write: Host must be this server, and Origin (when sent) too. */
const sameOrigin = (req) => {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
  if (!hosts.includes(String(req.headers.host ?? ''))) return false
  const origin = req.headers.origin
  if (origin && !hosts.some((h) => origin === `http://${h}`)) return false
  const site = req.headers['sec-fetch-site']
  return !site || site === 'same-origin'
}

const readBody = (req) =>
  new Promise((done, fail) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) { fail(Object.assign(new Error('feedback is larger than 256 kB'), { status: 413 })); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')))
    req.on('error', fail)
  })

async function feedback(req, res, id) {
  const runDir = join(runsDir, id)
  const file = join(runDir, 'feedback.json')
  if (req.method === 'GET') return send(res, 200, TYPES['.json'], existsSync(file) ? readFileSync(file) : JSON.stringify({ updated: null, marks: [], verdicts: {} }))
  if (req.method !== 'POST') return send(res, 405, 'text/plain', 'GET or POST')
  if (!sameOrigin(req)) return send(res, 403, 'text/plain', 'only the gallery page itself can save feedback')
  if (!/^application\/json\b/.test(String(req.headers['content-type'] ?? ''))) return send(res, 415, 'text/plain', 'send application/json')
  if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) return send(res, 413, 'text/plain', 'feedback is larger than 256 kB')
  let doc
  try {
    doc = cleanFeedback(JSON.parse(await readBody(req)), runDir)
  } catch (e) {
    return send(res, e.status ?? 400, 'text/plain', String(e.message ?? e))
  }
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(doc, null, 2))
  renameSync(tmp, file)
  send(res, 200, TYPES['.json'], JSON.stringify({ ok: true, marks: doc.marks.length, verdicts: Object.keys(doc.verdicts).length, updated: doc.updated }))
}

// ---------------------------------------------------------------- routes

const server = createServer(async (req, res) => {
  let path
  try { path = new URL(req.url, url).pathname } catch { return send(res, 400, 'text/plain', 'bad request') }
  try {
    let m = path.match(/^\/run\/([^/]+)\/feedback$/)
    if (m) {
      const id = runId(m[1])
      return id ? await feedback(req, res, id) : send(res, 404, 'text/plain', 'no such run')
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'read-only')
    if (path === '/__version') return send(res, 200, 'text/plain', version())
    if (path === '/') {
      const latest = runs()[0]
      return send(res, 200, TYPES['.html'], latest ? reportFor(latest) : waiting())
    }
    if (path === '/refs' || path === '/refs/') return send(res, 200, TYPES['.html'], page('Loupe — references', `<header><h1>References</h1><p class="lede">What to borrow and what to avoid, from the sites and images you chose.</p></header><section class="block">${refsHtml() || '<p class="empty">No references yet. Add one with /loupe:add-reference &lt;url or image&gt;.</p>'}</section>`, 'references'))
    if (path === '/runs' || path === '/runs/') return send(res, 200, TYPES['.html'], page('Loupe — runs', `<header><h1>Runs</h1><p class="lede">Newest first.</p></header><section class="block">${runsHtml()}</section>`, 'runs'))
    m = path.match(/^\/run\/([^/]+)\/?$/)
    if (m) {
      const id = runId(m[1])
      return id ? send(res, 200, TYPES['.html'], reportFor(id)) : send(res, 404, 'text/plain', 'no such run')
    }
    m = path.match(/^\/run\/([^/]+)\/(.+)$/) ?? path.match(/^\/(refs)\/(.+)$/)
    if (m) {
      const base = m[1] === 'refs' ? join(root, 'references') : runId(m[1]) && join(runsDir, runId(m[1]))
      const file = base && safeJoin(base, m[2])
      if (file && existsSync(file) && statSync(file).isFile()) return send(res, 200, TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', readFileSync(file))
    }
    send(res, 404, 'text/plain', 'not found')
  } catch (err) {
    send(res, 500, 'text/plain', String(err?.message ?? err))
  }
})

server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    try {
      await fetch(url + '__version')
      console.log(`gallery already running: ${url}`)
      if (shouldOpen) openInBrowser(url)
      setTimeout(() => process.exit(0), 300)
      return
    } catch {
      console.error(`port ${port} is taken by something else; pass --port`)
      process.exit(2)
    }
  }
  throw err
})

server.listen(port, '127.0.0.1', () => {
  try { mkdirSync(join(tmpdir(), 'loupe'), { recursive: true }); writeFileSync(join(tmpdir(), 'loupe', `gallery-${port}.pid`), String(process.pid)) /* per port: two galleries never overwrite each other's pid */ } catch {}
  console.log(`loupe gallery: ${url}  (serving ${root})`)
  if (shouldOpen) openInBrowser(url)
})
