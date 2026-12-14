// Loupe bench — the fixture server both levels use (tools.mjs, run.mjs).
//
// Serves bench/fixtures/<name> (flat names only), plus a tiny API the
// fixtures call so health has something real to catch:
//   /api/ok        200 {"ok":true}
//   /api/report    500 {"error":"report service unavailable"} — the planted D8 failure
//   /api/fail…     500 as well
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png' }

export async function serveFixtures(port) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    if (path === '/api/ok') return res.writeHead(200, { 'content-type': TYPES.json }).end('{"ok":true}')
    if (path === '/api/report' || path.startsWith('/api/fail')) return res.writeHead(500, { 'content-type': TYPES.json }).end('{"error":"report service unavailable"}')
    const name = decodeURIComponent(path.slice(1)).replace(/[\\/]/g, '') || 'index.html'
    let body
    try { body = readFileSync(join(fixtures, name)) } catch { return res.writeHead(404).end() }
    res.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(body)
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  return server
}
