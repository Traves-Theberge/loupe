#!/usr/bin/env node
// Loupe — a live gallery of the current run, in the user's browser.
//
//   node scripts/gallery.mjs [.loupe] [--port 4477] [--no-open]
//
// Why it exists: the agent can read its screenshots, but in a terminal the
// user cannot see them — Claude Code draws text, not images. So Loupe shows
// its work where images do render: a browser tab, opened once per session,
// that follows the run.
//
//   /                 the newest run's report (marked shots + findings), live
//   /runs             every run, newest first
//   /run/<id>/        a specific run's report
//   /run/<id>/<file>  any file in the run (shots/, marked/, references…)
//   /refs             references (images, borrow / avoid)
//   /refs/<slug>/...  reference files
//   /__version        changes whenever anything in .loupe changes (pages poll it)
//
// Run it in the background; it prints its URL and stays up. If a gallery is
// already running on the port it says so, opens it again (unless --no-open)
// and exits 0, so calling it again is safe. Serves only .loupe, only on
// 127.0.0.1. LOUPE_GALLERY_PORT sets the default port.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import { esc, LIVE, openInBrowser, renderReport } from './report.mjs'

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

const runsDir = join(root, 'runs')
const runs = () =>
  existsSync(runsDir)
    ? readdirSync(runsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse()
    : []

/** Newest modification time anywhere under .loupe — cheap enough at this size. */
const version = () => {
  let newest = 0
  const walk = (dir, depth) => {
    if (depth > 4 || !existsSync(dir)) return
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p, depth + 1)
      else newest = Math.max(newest, statSync(p).mtimeMs)
    }
  }
  walk(root, 0)
  return String(Math.round(newest))
}

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{margin:0;background:#0b0d12;color:#e8ebf2;font:14px/1.5 system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:48px 24px}
a{color:#67e8f9;text-decoration:none}a:hover{text-decoration:underline}li{margin:8px 0}.m{color:#8b93a7}</style></head><body><main>${body}</main>
${LIVE}</body></html>`

/** References as cards — what onboarding shows before any run exists. */
const refsHtml = () => {
  const dir = join(root, 'references')
  if (!existsSync(dir)) return ''
  const cards = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const base = join(dir, d.name)
      let ref = {}
      try { ref = JSON.parse(readFileSync(join(base, 'ref.json'), 'utf8')) } catch {}
      const img = readdirSync(base).find((f) => /^desktop\.(png|jpe?g|webp)$/.test(f)) ?? readdirSync(base).find((f) => /\.(png|jpe?g|webp)$/.test(f))
      const list = (xs, label) => (Array.isArray(xs) && xs.length ? `<p class="m" style="margin:6px 0 0"><b style="color:#e8ebf2">${label}</b> ${xs.map(esc).join(' · ')}</p>` : '')
      return `<section style="margin:24px 0;padding:16px;border:1px solid #232837;border-radius:14px;background:#12151d"><h3 style="margin:0 0 4px">${esc(ref.name ?? d.name)}</h3>${ref.source ? `<p class="m" style="margin:0">${esc(ref.source)}</p>` : ''}${img ? `<img src="/refs/${encodeURIComponent(d.name)}/${encodeURIComponent(img)}" style="width:100%;margin-top:12px;border-radius:10px;border:1px solid #232837">` : ''}${list(ref.borrow, 'Borrow')}${list(ref.avoid, 'Avoid')}</section>`
    })
  return cards.length ? `<h2>References</h2>${cards.join('')}` : ''
}

const waiting = () => page('Loupe', `<h1>Loupe</h1><p class="m">Waiting for the first run… this page fills in as screenshots and findings arrive.</p>${refsHtml()}`)

const send = (res, code, type, body) => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(body)
}

const reportFor = (id) => {
  const file = join(runsDir, id, 'findings.json')
  if (!existsSync(file)) {
    const shots = existsSync(join(runsDir, id, 'shots')) ? readdirSync(join(runsDir, id, 'shots')).filter((f) => /\.(png|jpe?g|webp)$/.test(f)) : []
    return page(`Loupe — ${id}`, `<h1>${esc(id)}</h1><p class="m">Capturing — ${shots.length} screenshot${shots.length === 1 ? '' : 's'} so far. Findings appear here when the critique is written.</p>${shots
      .map((f) => `<figure style="margin:16px 0"><img src="/run/${encodeURIComponent(id)}/shots/${encodeURIComponent(f)}" style="width:100%;border-radius:12px;border:1px solid #232837"><figcaption class="m">${esc(f)}</figcaption></figure>`)
      .join('')}`)
  }
  // Rendered fresh on every request; files map to the URLs this server serves them on.
  const runDir = join(runsDir, id)
  const refsDir = join(root, 'references')
  const under = (base, abs) => { const r = relative(base, abs); return r && !r.startsWith('..') && !isAbsolute(r) ? r : null }
  const url = (abs) => {
    const inRun = under(runDir, abs)
    if (inRun) return `/run/${encodeURIComponent(id)}/${inRun.split(sep).map(encodeURIComponent).join('/')}`
    const inRefs = under(refsDir, abs)
    return inRefs ? `/refs/${inRefs.split(sep).map(encodeURIComponent).join('/')}` : null
  }
  return renderReport(file, { out: join(runDir, 'report.html'), live: true, url })
}

const safeJoin = (base, rel) => {
  const p = normalize(join(base, decodeURIComponent(rel)))
  return p.startsWith(base + sep) || p === base ? p : null
}

const server = createServer((req, res) => {
  const path = new URL(req.url, url).pathname
  try {
    if (path === '/__version') return send(res, 200, 'text/plain', version())
    if (path === '/') {
      const latest = runs()[0]
      return send(res, 200, TYPES['.html'], latest ? reportFor(latest) : waiting())
    }
    if (path === '/refs' || path === '/refs/') return send(res, 200, TYPES['.html'], page('Loupe references', refsHtml() || '<p class="m">No references yet.</p>'))
    if (path === '/runs') {
      const list = runs()
      return send(res, 200, TYPES['.html'], page('Loupe runs', `<h1>Runs</h1><ul>${list.map((r) => `<li><a href="/run/${encodeURIComponent(r)}/">${esc(r)}</a></li>`).join('') || '<li class="m">None yet.</li>'}</ul>`))
    }
    let m = path.match(/^\/run\/([^/]+)\/?$/)
    if (m) return send(res, 200, TYPES['.html'], reportFor(decodeURIComponent(m[1])))
    m = path.match(/^\/run\/([^/]+)\/(.+)$/) ?? path.match(/^\/(refs)\/(.+)$/)
    if (m) {
      const base = m[1] === 'refs' ? join(root, 'references') : join(runsDir, decodeURIComponent(m[1]))
      const file = safeJoin(base, m[2])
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
  try { mkdirSync(join(tmpdir(), 'loupe'), { recursive: true }); writeFileSync(join(tmpdir(), 'loupe', 'gallery.pid'), String(process.pid)) } catch {}
  console.log(`loupe gallery: ${url}  (serving ${root})`)
  if (shouldOpen) openInBrowser(url)
})
