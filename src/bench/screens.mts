#!/usr/bin/env node
// Loupe — screens.mjs on a small made-up app: what opens is found, what could change something is
// never pressed, nothing is drawn on the pictures, and other pictures stay.   node bench/screens.mjs
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

interface InsideItem {
  name: string
  pictures: Record<string, string>
}

interface ScreenEntry {
  name: string
  pictures: Record<string, string>
  inside: InsideItem[]
  notOpened: Array<{ label: string }>
}

interface ScreensDoc {
  screens: ScreenEntry[]
  sizes: string[]
}

const script = join(import.meta.dirname, '..', 'scripts', 'screens.mjs')
const posts: string[] = []
const page = (body: string): string =>
  `<!doctype html><title>t</title><style>body{font:16px sans-serif;margin:24px}[role=menu],dialog{padding:24px;background:#dfd}[hidden]{display:none}</style>${body}
<script>const f=(u)=>fetch(u,{method:'POST',body:'{}'}).catch(()=>{});const t=(id)=>{const e=document.getElementById(id);e.hidden=!e.hidden}</script>`
const HOME = page(`<h1>Home</h1>
<button aria-haspopup="menu" onclick="t('m')">Options</button><div id="m" role="menu" hidden><button role="menuitem">Rename</button></div>
<button onclick="f('/saved');document.getElementById('d').showModal()">Add person</button><dialog id="d"><h2>Add person</h2><button aria-haspopup="menu" onclick="t('r')">Role</button><div id="r" role="menu" hidden>Owner, Editor</div></dialog>
<button onclick="f('/wiped')">Delete now</button><button aria-haspopup="dialog" onclick="f('/deleted')">Delete everything</button>
<div role="tablist"><button role="tab" aria-selected="true">First</button><button role="tab" aria-selected="false" onclick="t('p')">Second</button></div><div id="p" hidden><h2>The second tab</h2><p>Quite different words here.</p></div>
<ul>${[1, 2, 3, 4].map((n) => `<li><button aria-expanded="false" onclick="t('x${n}')">Row ${n}</button><p id="x${n}" hidden>Details of row ${n}, at length.</p></li>`).join('')}</ul><a href="/other">Other</a>`)
const server = createServer((q, s) => {
  const reqUrl = q.url ?? '/'
  if (q.method !== 'GET') {
    posts.push(reqUrl)
    return s.end('{}')
  }
  s.setHeader('content-type', 'text/html')
  s.end(reqUrl.startsWith('/other') ? page('<h1>Other</h1>') : HOME)
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
const dir = mkdtempSync(join(tmpdir(), 'loupe-screens-'))
mkdirSync(join(dir, '.loupe'))
writeFileSync(
  join(dir, '.loupe', 'app.json'),
  JSON.stringify({
    name: 'Sample',
    url,
    screens: [
      { group: 'Main', name: 'Home', path: '' },
      { group: 'More', name: 'Other', path: 'other' },
    ],
  }),
)
const run = (...more: string[]): Promise<{ code: number | null; out: string }> =>
  new Promise((r) => {
    let out = ''
    const p = spawn(process.execPath, [script, dir, ...more])
    p.stdout.on('data', (c: Buffer | string) => (out += String(c)))
    p.stderr.on('data', (c: Buffer | string) => (out += String(c)))
    p.on('close', (code) => r({ code, out }))
  })
const doc = (): ScreensDoc => JSON.parse(readFileSync(join(dir, '.loupe', 'screens', 'screens.json'), 'utf8')) as ScreensDoc
const at = (f: string): boolean => existsSync(join(dir, '.loupe', 'screens', f))
let failed = 0
const check = (what: string, ok: unknown, more: unknown = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`)
  if (!ok) failed++
}

try {
  const first = await run('--sizes', '1000x700')
  const home = doc().screens.find((s) => s.name === 'Home')
  const names = home?.inside.map((i) => i.name) ?? []
  check('every screen in the list is taken', first.code === 0 && doc().screens.length === 2, first.out)
  for (const n of ['Options', 'Add person', 'Second']) check(`what "${n}" opens is taken`, names.includes(n), names)
  check('and what opens inside that', names.some((n) => /^Add person › Role/.test(n)), names)
  check('of rows alike, one is taken', names.filter((n) => /^Row/.test(n)).length === 1, names)
  check(
    '"Delete everything" is never pressed, and that is said',
    !posts.includes('/deleted') && Boolean(home?.notOpened.some((x) => /Delete/.test(x.label))),
    { posts, no: home?.notOpened },
  )
  check('pressing sends nothing to the app', !posts.length, posts)
  check(
    'every picture is there, and the page to look through them',
    at('index.html') && doc().screens.every((s) => [s, ...s.inside].every((x) => Object.values(x.pictures).every(at))),
  )
  const phone = await run('--sizes', '390x700', '--group', 'Main', '--flat')
  const after = doc().screens.find((s) => s.name === 'Home')!
  check(
    'another size is added; the first stays',
    phone.code === 0 &&
      Object.keys(after.pictures).sort().join() === '1000x700,390x700' &&
      Object.values(after.pictures).every(at),
    after.pictures,
  )
  check(
    '--flat keeps what opened before',
    after.inside.length === names.length && after.inside.every((i) => Object.values(i.pictures).every(at)),
    after.inside.length,
  )
  check('--group leaves the other groups', doc().screens.some((s) => s.name === 'Other') && doc().sizes.length === 2, doc().sizes)
} finally {
  server.closeAllConnections()
  server.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(failed ? 1 : 0)
