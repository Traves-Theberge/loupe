#!/usr/bin/env node
// Loupe — a page is checked by itself: once its last mark is done, after a change by hand, and
// again when it is built. Only what got worse is told.   node bench/check.mjs
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { worse } from '../scripts/lib/book-check.mjs'
import type { MeasuredItem } from '../scripts/lib/book-check.mjs'
import type { BookMark } from '../scripts/lib/book.mjs'
import { connect } from '../scripts/lib/cdp-connect.mjs'
import type { CdpConnection } from '../scripts/lib/cdp-connect.mjs'
import { cdp, freePort } from '../scripts/lib/quiet-tab.mjs'

let failed = 0
const SLOW = Number(process.env.LOUPE_SLOW ?? 1)
const check = (what: string, ok: unknown, more: unknown = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`)
  if (!ok) failed++
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const until = async <T,>(fn: () => T | Promise<T>, ms = 15000): Promise<T | null> => {
  for (const end = Date.now() + ms * SLOW; Date.now() < end; await wait(100)) {
    const v = await Promise.resolve().then(fn).catch(() => null)
    if (v) return v
  }
  return null
}

const p = (more?: Partial<MeasuredItem>): MeasuredItem => ({ kind: 'contrast', text: 'Save', path: 'a', lp: 3, n: -3, ...more } as MeasuredItem)
check('what was wrong before is not new', !worse([p()], [p({ path: 'b' })]).length)
check('clearly worse than before is', worse([p()], [p({ n: -1.5 })]).length === 1)
check('numbers say nothing once built', worse([p({ text: 'Old', path: 'x' })], [p()], { numbers: false }).length === 1)

// "Faint already" fails before anything is drawn.
const APP =
  '<!doctype html><html lang="en"><title>Home</title><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px sans-serif;background:#fff;color:#222}main{padding:32px}.old{color:#bbb}.go{background:#06c;color:#fff;padding:12px 20px;border:0;font-size:16px}</style><main><h1>Welcome back</h1><p class="old">Faint already</p><p class="lead">Three things need you.</p><button class="go">Start now</button></main></html>'
const dir = mkdtempSync(join(tmpdir(), 'loupe-check-'))
const src = join(dir, 'web')
const root = join(dir, '.loupe')
const book = join(root, 'book')
mkdirSync(src)
mkdirSync(root)
const live = join(src, 'home.html')
const file = join(book, 'pages', 'home.html')
writeFileSync(live, APP)
const app = createServer((_q, s) => {
  s.setHeader('content-type', 'text/html')
  s.end(readFileSync(live))
})
await new Promise<void>((r) => app.listen(0, '127.0.0.1', r))
writeFileSync(
  join(root, 'app.json'),
  JSON.stringify({ name: 'Sample', url: `http://127.0.0.1:${(app.address() as AddressInfo).port}/`, watch: ['web'], screens: [{ id: 'home', group: 'Main', name: 'Home', path: '', files: ['web/home.html'] }] }),
)
const env: NodeJS.ProcessEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/.test(k))), LOUPE_ORCA_STATE: join(dir, 'orca.json') }
const cli = (...a: string[]): Promise<{ code: number | null; out: string }> =>
  new Promise((r) => {
    let out = ''
    const child = spawn(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'book.mjs'), ...a], { cwd: dir, env })
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (out += d))
    child.on('close', (code) => r({ code, out }))
  })
const port = await freePort()
const web = await freePort()
const at = `http://127.0.0.1:${web}`
const checks = (): { left?: unknown[]; built?: unknown } => (JSON.parse(readFileSync(join(book, 'checks.json'), 'utf8')) as { pages: { home: { left?: unknown[]; built?: unknown } } }).pages.home
let gallery: ChildProcess | null | undefined
let c: CdpConnection | undefined
try {
  const [made] = await Promise.all([cli('copy', dir, '--flat'), cdp(port, 'launch', 'about:blank', '--headless')])
  check('the app is copied', made.code === 0, made.out)
  const first = readFileSync(file, 'utf8')
  const draw = (f: (t: string) => string): void => writeFileSync(file, f(readFileSync(file, 'utf8')))
  const mark = (id: string, status: string) => ({ id, page: 'home', size: '1440x900', note: 'Change it', status, element: null, area: null })
  writeFileSync(join(book, 'marks.json'), JSON.stringify({ next: 3, marks: [mark('U1', 'sent'), mark('U2', 'sent')] }))
  await cli('read')

  // ---- from the command line, without anyone looking
  draw((t) => t.replace(/<p([^>]*class="lead")/, '<p style="color:#ccc;white-space:nowrap;font-size:40px"$1').replace('Start now</button>', 'Start now</button><button data-lp="900" style="width:40px;height:40px"></button>'))
  const one = await cli('done', 'U1', 'Larger')
  check('with a mark left it is not checked yet', one.code === 0 && /1 mark left/.test(one.out) && !/problem|checked/.test(one.out) && !existsSync(join(book, 'checks.json')), one.out)
  const two = await cli('done', 'U2', 'A new button')
  check('done with the last one, it is', two.code === 0 && /U2 is done/.test(two.out) && /new problem/.test(two.out), two.out)
  check('hard to read, without a name, too wide for a phone', /"Three things need you\." is hard to read/.test(two.out) && /A control has no name/.test(two.out) && /at 390x844/.test(two.out), two.out)
  check('what was faint before is not blamed on it', !/Faint already/.test(two.out), two.out)
  const again = await cli('check')
  check('asked again, it still finds it', again.code === 1 && /new problem/.test(again.out), again.out)

  // ---- in the booklet
  gallery = spawn(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'gallery.mjs'), root, '--port', String(web), '--standalone', '--no-open'], { env, stdio: 'ignore' })
  await until(() => fetch(`${at}/book/data.json`).then((r) => r.ok))
  c = await connect({ port })
  const conn = c
  await conn.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await conn.call('Page.navigate', { url: `${at}/book#page=home` })
  const ev = <T = any,>(e: string): Promise<T> => conn.evaluate<T>(e)
  const margin = (): Promise<string> => ev<string>(`document.querySelector('.margin').innerText`)
  const says = (t: string, ms?: number) => until(async () => (await margin()).includes(t), ms)
  check('the page shows what got worse, as findings', (await says('Something got worse')) && (await says('is hard to read')) && (await says('Fix it first, or approve it')), await margin())
  await until(() => ev<boolean>('frame.shown'))
  await wait(300)
  if (process.env.LOUPE_SHOT) {
    const s = await conn.call('Page.captureScreenshot', {})
    writeFileSync(process.env.LOUPE_SHOT, Buffer.from(s.data as string, 'base64'))
  }
  const note = (t: string, act: string) =>
    ev(`(() => { const n = [...document.querySelectorAll('.note.found')].find((e) => e.innerText.includes(${JSON.stringify(t)})); [...n.querySelectorAll('button')].find((b) => b.textContent === ${JSON.stringify(act)}).click() })()`)
  await note('no name', 'Leave it')
  check('one can be left as it is', await until(async () => !(await margin()).includes('no name') && checks().left?.length === 1), await margin())
  await note('hard to read', 'Fix it')
  const m = await until(() => (JSON.parse(readFileSync(join(book, 'marks.json'), 'utf8')) as { marks: BookMark[] }).marks[2])
  check('or be a mark, on its element', m?.from?.run === 'check' && m.element?.text?.startsWith('Three things'), m)
  await until(async () => (await ev<string>(`$('send').textContent`)) === 'Redraw')
  await ev(`$('send').click()`)
  await until(() => (JSON.parse(readFileSync(join(book, 'marks.json'), 'utf8')) as { marks: BookMark[] }).marks[2].status === 'sent')
  await cli('read')
  const bad = await cli('done', 'U3', 'I say it is darker')
  check('done without being done, it is found again', /hard to read/.test(bad.out) && !/no name/.test(bad.out) && (await says('is hard to read')), bad.out)
  draw(() => first.replace(/<button([^>]*class="go")/, '<button style="padding:18px 40px"$1'))
  check('put right, the open booklet sees it by itself', await says('Nothing got worse'), await margin())

  // ---- built
  await until(async () => (await ev<string>(`$('send').textContent`)) === 'Approve')
  await ev(`$('send').click()`)
  await until(async () => (await ev<string>(`$('send').textContent`)) === 'Build 1 page')
  await cli('build')
  writeFileSync(live, APP.replace('padding:12px 20px', 'padding:18px 40px'))
  check('built, it is checked once more', (await says('Built.', 30000)) && (await says('Nothing got worse')) && (await until(() => checks().built)) && !existsSync(join(book, 'before', 'home.html')), await margin())
  gallery.kill()
  gallery = null
  await wait(500)

  // ---- built by command: the app itself names a control worse than it was
  const lp = Number(/<button[^>]*data-lp="(\d+)"/.exec(readFileSync(file, 'utf8'))![1])
  writeFileSync(file, readFileSync(file, 'utf8').replace(`data-lp="${lp}"`, `data-lp="${lp}" style="padding:24px 60px"`))
  const c1 = await cli('check')
  check('a page nobody marked is checked on request', c1.code === 0 && /nothing got worse/.test(c1.out), c1.out)
  const { approve } = await import('../scripts/lib/book-plan.mjs')
  approve(root, 'home')
  writeFileSync(live, APP.replace('padding:12px 20px', 'padding:24px 60px').replace('<button class="go">Start now', '<button class="go" aria-label="+">Start now'))
  const built = await cli('compare')
  check('compare says what the build made worse', built.code === 1 && /built +Home/.test(built.out) && /no name/.test(built.out) && /in the code too/.test(built.out), built.out)
} catch (e) {
  check('ran to the end', false, e instanceof Error ? e.stack : String(e))
} finally {
  gallery?.kill()
  c?.close()
  await cdp(port, 'close').catch(() => {})
  app.closeAllConnections()
  app.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
}
process.exit(failed ? 1 : 0)
