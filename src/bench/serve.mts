// Loupe bench — the fixture server both levels use (tools.mjs, run.mjs).
//
// Serves bench/fixtures/<name> (flat names only), plus a tiny API the
// fixtures call so health has something real to catch:
//   /api/ok        200 {"ok":true}
//   /api/report    500 {"error":"report service unavailable"} — the planted D8 failure
//   /api/fail…     500 as well
// Comments never leave the server: they say what is planted, and a reviewer reads the
// page's source. `blind` is what a reviewer gets.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
}

export const blind = (text: string, type: string): string => {
  const css = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '')
  const js = (s: string): string => s.replace(/(^|\s)\/\/ .*$/gm, '$1')
  if (type === 'css') return css(text)
  if (type === 'js') return js(text)
  if (type !== 'html') return text
  return text
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (_, a: string, s: string, b: string) => a + css(s) + b)
    .replace(/(<script[^>]*>)([\s\S]*?)(<\/script>)/g, (_, a: string, s: string, b: string) => a + js(s) + b)
}

// `dir`: a project the fixing test works on (fix.mjs), served as it is on disk.
export async function serveFixtures(port: number, dir = fixtures): Promise<Server> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path === '/api/ok') return res.writeHead(200, { 'content-type': TYPES.json }).end('{"ok":true}')
    if (path === '/api/report' || path.startsWith('/api/fail')) {
      return res.writeHead(500, { 'content-type': TYPES.json }).end('{"error":"report service unavailable"}')
    }
    const name = decodeURIComponent(path.slice(1)).replace(/[\\/]/g, '') || 'index.html'
    const kind = name.split('.').pop() ?? ''
    if (!(kind in TYPES) || name.endsWith('.truth.json')) return res.writeHead(404).end()
    let body: Buffer
    try {
      body = readFileSync(join(dir, name))
    } catch {
      return res.writeHead(404).end()
    }
    res.writeHead(200, { 'content-type': TYPES[kind] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(dir === fixtures && ['html', 'css', 'js'].includes(kind) ? blind(body.toString('utf8'), kind) : body)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  return server
}
