#!/usr/bin/env node
// Loupe — one page all the way: found → marked → redrawn → approved → built, in the booklet's own
// window, with the app's file changed wrongly first and then rightly.   node bench/path.mjs
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BookMark } from '../scripts/lib/book.mjs'
import { connect } from '../scripts/lib/cdp-connect.mjs'
import type { CdpConnection } from '../scripts/lib/cdp-connect.mjs'
import { cdp, freePort } from '../scripts/lib/quiet-tab.mjs'

let failed = 0
const SLOW = Number(process.env.LOUPE_SLOW ?? 1) // a busy computer: wait longer, check the same
const check = (what: string, ok: unknown, more: unknown = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`)
  if (!ok) failed++
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const until = async <T,>(fn: () => T | Promise<T>, ms = 10000): Promise<T | null> => {
  for (const end = Date.now() + ms * SLOW; Date.now() < end; await wait(80)) {
    const v = await Promise.resolve().then(fn).catch(() => null)
    if (v) return v
  }
  return null
}

const APP = '<!doctype html><title>Home</title><style>body{margin:0;font:16px sans-serif;background:#fafafa}main{padding:32px}.go{background:#06c;color:#fff;padding:10px 20px;border:0;font-size:16px}</style><main><h1>Welcome back</h1><p>Three things need you.</p><button class="go">Start now</button><p>And one more.</p></main>'
const dir = mkdtempSync(join(tmpdir(), 'loupe-path-'))
const src = join(dir, 'web')
const root = join(dir, '.loupe')
const book = join(root, 'book')
const run = join(root, 'runs', '20260101-1000-home')
mkdirSync(src)
mkdirSync(run, { recursive: true })
const page = join(src, 'home.html')
writeFileSync(page, APP)
writeFileSync(join(src, 'other.html'), '<!doctype html><title>People</title><h1>People</h1>')
let up = true
const app = createServer((q, s) => {
  if (!up) return void q.socket.destroy()
  s.setHeader('content-type', 'text/html')
  s.end(readFileSync(q.url === '/other' ? join(src, 'other.html') : page))
})
await new Promise<void>((r) => app.listen(0, '127.0.0.1', r))
const json = <T = any,>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T
const put = (f: string, v: unknown): void => writeFileSync(f, JSON.stringify(v, null, 2))
put(join(root, 'app.json'), {
  name: 'Sample',
  url: `http://127.0.0.1:${(app.address() as AddressInfo).port}/`,
  watch: ['web'],
  screens: [
    { id: 'home', group: 'Main', name: 'Home', path: '', files: ['web/home.html'] },
    { id: 'people', group: 'Main', name: 'People', path: 'other', files: ['web/other.html'] },
  ],
})
put(join(run, 'run.json'), { run: '20260101-1000-home', created: '2026-01-01T10:00:00Z', mode: 'audit' })
const finding = (id: string, title: string, selector: string, severity: string) => ({ id, screen: 'home', viewport: '1440x900', axis: 'colour', severity, title, detail: 'It is hard to see.', selector, fix: 'Make it green.', status: 'open' })
put(join(run, 'findings.json'), { screens: [{ id: 'home', route: '/' }], findings: [finding('F1', 'The button is faint', '.go', 'high'), finding('F2', 'The heading is dull', 'text=Welcome back', 'low')] })
put(join(run, 'feedback.json'), { marks: [{ id: 'U1' }], note: 'kept', verdicts: {} })
const env: NodeJS.ProcessEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/.test(k))), LOUPE_ORCA_STATE: join(dir, 'orca.json') }
const cli = (...a: string[]): Promise<{ code: number | null; out: string }> =>
  new Promise((r) => {
    let out = ''
    const p = spawn(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'book.mjs'), ...a], { cwd: dir, env })
    for (const s of [p.stdout, p.stderr]) s.on('data', (c) => (out += c))
    p.on('close', (code) => r({ code, out }))
  })

const port = await freePort()
const web = await freePort()
const at = `http://127.0.0.1:${web}`
const file = join(book, 'pages', 'home.html')
let gallery: ChildProcess | undefined
let c: CdpConnection | undefined
try {
  const [made] = await Promise.all([cli('copy', dir, '--flat'), cdp(port, 'launch', 'about:blank', '--headless')])
  check('the app is copied', made.code === 0, made.out)
  gallery = spawn(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'gallery.mjs'), root, '--port', String(web), '--standalone', '--no-open'], { env, stdio: 'ignore' })
  await until(() => fetch(`${at}/book/data.json`).then((r) => r.ok))
  c = await connect({ port })
  const conn = c
  await conn.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await conn.call('Page.navigate', { url: `${at}/book#page=home` })
  const ev = <T = any,>(e: string): Promise<T> => conn.evaluate<T>(e)
  const says = (t: string, ms?: number) => until(() => ev<boolean>(`document.querySelector('.margin').innerText.includes(${JSON.stringify(t)})`), ms)
  const margin = (): Promise<string> => ev<string>(`document.querySelector('.margin').innerText`)
  const button = (): Promise<string> => ev<string>(`$('send').textContent`)
  const press = (t: string) => ev(`[...document.querySelectorAll('.margin button')].find((b) => b.textContent === ${JSON.stringify(t)}).click()`)

  // ---- found
  check('what a review found is in the margin, worst first', (await says('The button is faint')) && (await ev<string>(`[...document.querySelectorAll('.note.found .link p:first-child')].map((e) => e.textContent).join()`)) === 'The button is faint,The heading is dull', await margin())
  await until(() => ev<boolean>(`frame.shown`))
  await wait(400)
  await press('Fix it')
  const marks = (): BookMark[] => json<{ marks: BookMark[] }>(join(book, 'marks.json')).marks
  const m = await until(() => existsSync(join(book, 'marks.json')) && marks()[0])
  check('taken, it is a mark on its element', m && m.note === 'The button is faint. Make it green.' && m.element?.text === 'Start now' && m.from?.id === 'F1', m)
  await until(() => ev<boolean>(`document.querySelectorAll('.note.found').length === 1`))
  await press('Leave it')
  await until(() => json<any>(join(run, 'feedback.json')).verdicts.F2)
  const fb = json<any>(join(run, 'feedback.json'))
  check('both answers are kept with the review, and the rest of it', fb.verdicts.F1.decision === 'approve' && fb.verdicts.F2.decision === 'deny' && fb.note === 'kept' && fb.marks.length === 1, fb)

  // ---- marked, redrawn, approved
  check('the one button sends it', await until(async () => (await button()) === 'Redraw'), await button())
  await ev(`$('send').click()`)
  await until(() => marks()[0].status === 'sent')
  const read = await cli('read')
  check('the agent reads it', /U1 on "Home".*green/.test(read.out), read.out)
  check('nothing can be built before it is approved', /No page is waiting to be built/.test((await cli('build')).out))
  writeFileSync(file, readFileSync(file, 'utf8').replace('background:#06c', 'background:#06c').replace(/(<button[^>]*class="go")/, '$1 style="background:#175c2d;padding:16px 40px"'))
  await cli('done', 'U1', 'It is green and larger')
  check('redrawn, the button approves it', await until(async () => (await button()) === 'Approve'), await button())
  await ev(`$('send').click()`)
  check('approved, it builds it', (await says('Approved')) && (await until(async () => (await button()) === 'Build 1 page')), await margin())
  const approved = readFileSync(file, 'utf8')
  writeFileSync(file, approved.replace('Three things', 'Four things'))
  check('a page changed after that has to be approved again', await until(async () => (await button()) === 'Approve'), await button())
  writeFileSync(file, approved)
  await until(async () => (await button()) === 'Build 1 page')
  const waiting = cli('wait', '--timeout', '30')
  await until(() => ev<boolean>(`data.waiting`))
  await ev(`$('send').click()`)
  const given = await waiting
  check('the agent that waits gets what to build', given.code === 0 && /pressed Build[\s\S]*## Home[\s\S]*approved\/home\.html[\s\S]*web\/home\.html[\s\S]*U1: The button is faint/.test(given.out), given.out)
  check('and the page says so', await says('Being built'), await margin())
  const none = await cli('compare')
  check('an unchanged app is not taken for built', none.code === 1 && /not yet +Home/.test(none.out), none.out)

  // ---- built: wrongly, then rightly, with the app away for a moment
  writeFileSync(page, APP.replace('background:#06c;color:#fff;padding:10px 20px', 'background:#175c2d;color:#fff;padding:12px 40px'))
  check('a near miss shows how near, and what is off', (await says('% there', 30000)) && (await says('padding-top 16px, is 12px', 4000)), await margin())
  up = false
  app.closeAllConnections()
  const t0 = Date.now()
  writeFileSync(page, APP.replace('background:#06c;color:#fff;padding:10px 20px', 'background:#175c2d;color:#fff;padding:16px 40px'))
  setTimeout(() => { up = true }, 2500)
  check('right, the page turns to Built by itself', await says('Built. This page is the app again.', 30000), await margin())
  console.log(`     after ${((Date.now() - t0) / 1000).toFixed(1)} s, 2.5 of them without the app`)
  check('the finding is fixed in its review', json<any>(join(run, 'findings.json')).findings[0].status === 'fixed')
  check('the mark is in the app', !!marks()[0].built && (await says('1 mark is in the app now')), marks()[0])
  check('the page is a copy of the app again', !readFileSync(file, 'utf8').includes('style="background:#175c2d') && !existsSync(join(book, 'approved', 'home.html')))

  const late = await cli('read')
  check('a message that comes late hears it is built', /Already done: U1[\s\S]*Already built: Home/.test(late.out), late.out)

  // ---- asked for a look
  await ev(`go('people')`)
  check('a page nobody looked at can be reviewed', await until(async () => (await button()) === 'Review this page'), await button())
  await ev(`$('send').click()`)
  await says('not taken up yet')
  const ask = await cli('read')
  check('the agent is asked to', /"People" \(screen people/.test(ask.out), ask.out)
  check('and it shows that it is on it', await until(async () => (await button()) === 'Being reviewed'), await button())
  const next = join(root, 'runs', '20270101-1000-people')
  mkdirSync(next)
  put(join(next, 'run.json'), { created: new Date(Date.now() + 1000).toISOString(), mode: 'audit' })
  put(join(next, 'findings.json'), { screens: [{ id: 'people', route: '/other' }], findings: [{ ...finding('F1', 'No list here', 'h1', 'medium'), screen: 'people' }] })
  check('what it finds shows by itself', (await says('No list here')) && (await until(async () => (await button()) === 'Review it again')), await margin())

  // ---- drawn by hand, content with less
  await conn.call('Page.bringToFront')
  await fetch(`${at}/book/edit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ page: 'people', op: { op: 'text', lp: Number(/<h1[^>]*data-lp="(\d+)"/.exec(readFileSync(join(book, 'pages', 'people.html'), 'utf8'))![1]), text: 'Everyone' }, element: null }),
  })
  await until(async () => (await button()) === 'Approve')
  await ev(`$('send').click()`)
  await until(async () => (await button()) === 'Build 1 page')
  const built = await cli('build')
  check('build says what was changed by hand', /by hand: .*text is now "Everyone"/.test(built.out), built.out)
  writeFileSync(join(src, 'other.html'), '<!doctype html><title>People</title><h1>Every one of us</h1>')
  check('good enough is the user’s to say', await until(() => ev<boolean>(`[...document.querySelectorAll('.margin button')].some((b) => b.textContent === 'Good enough')`), 30000), await margin())
  await press('Good enough')
  check('and settles it', (await says('Built.')) && json<{ edits: { built?: unknown; dropped?: unknown }[] }>(join(book, 'edits.json')).edits.every((e) => e.built && !e.dropped))
} catch (e) {
  check('ran to the end', false, e instanceof Error ? e.stack : String(e))
} finally {
  gallery?.kill()
  await cdp(port, 'close').catch(() => {})
  app.closeAllConnections()
  app.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
}
process.exit(failed ? 1 : 0)
