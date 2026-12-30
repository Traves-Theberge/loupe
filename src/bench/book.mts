#!/usr/bin/env node
// Loupe — the booklet on a small made-up app: pages are copied as they look, without scripts;
// marks reach the agent and come back; a change shows at once; nothing is lost.   node bench/book.mjs
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from '../scripts/lib/cdp-connect.mjs'
import type { CdpConnection } from '../scripts/lib/cdp-connect.mjs'
import { change } from '../scripts/lib/book.mjs'
import type { BookMark, BookPageEntry } from '../scripts/lib/book.mjs'
import { changed, cdp, freePort } from '../scripts/lib/quiet-tab.mjs'

let failed = 0
const check = (what: string, ok: unknown, more: unknown = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`)
  if (!ok) failed++
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const until = async <T,>(fn: () => T | Promise<T>, ms = 6000): Promise<T | null> => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(60)) {
    const v = await Promise.resolve().then(fn).catch(() => null)
    if (v) return v
  }
  return null
}

// ---- one element changed, the rest as it was
const H = '<div data-lp="1" title="a>b"><div data-lp="2" style="color:red;background:url(data:x;y)">Hi</div><!-- <div> --><img data-lp="3"><p data-lp="4">x</p></div>'
check('a style is changed and an odd one beside it kept', change(H, { op: 'style', lp: 2, props: { color: '#fff' } }).includes('style="background:url(data:x;y);color:#fff !important"'))
check('text is put in as text', change(H, { op: 'text', lp: 4, text: '<img onerror=x>' }).includes('>&lt;img onerror=x&gt;</p>'))
check('a copy gets numbers of its own', /data-lp="5" data-lp-of="2"/.test(change(H, { op: 'copy', lp: 2 })))
check('moving there and back gives the same page', change(change(H, { op: 'move', lp: 4, to: 2 }), { op: 'move', lp: 4, to: 3, after: true }) === H)
const pic = '/book/assets/mine-0a1b.png'
const L = '<main data-lp="1"><h2 class="big" id="t" data-lp="2">Old</h2><picture><source srcset="/a.webp"><img class="p" data-lp="3" src="/b.png" srcset="/b.png 2x" alt="A dog"></picture></main>'
const more = change(L, { op: 'add', kind: 'heading', lp: 2, like: 2, props: { 'margin-top': '16px' } })
check(
  "a new heading looks like the app's own, without its id",
  more.includes('</h2><h2 style="margin-top:16px !important" data-lp="4" class="big">Add a heading</h2>') ||
    /<\/h2><h2(?=[^>]*data-lp="4")(?=[^>]*class="big")(?=[^>]*margin-top:16px)(?![^>]*id=)[^>]*>Add a heading<\/h2>/.test(more),
  more,
)
const swapped = change(L, { op: 'picture', lp: 3, src: pic, props: { 'object-fit': 'cover' } })
check('a swapped picture is the only one left to show, and is not called what the old one was', swapped.includes(`src="${pic}"`) && !/source|srcset|dog/.test(swapped) && swapped.includes('object-fit:cover'), swapped)
check(
  'a picture from elsewhere, or no such thing, is refused',
  [{ op: 'picture', lp: 3, src: 'http://x/y.png' }, { op: 'add', kind: 'picture', lp: 2, src: '/book/assets/../x.png' }, { op: 'add', kind: 'constructor', lp: 2 }].every((o) => {
    try {
      change(L, o as Parameters<typeof change>[1])
      return false
    } catch {
      return true
    }
  }),
)
let no = ''
try {
  change(H, { op: 'style', lp: 2, props: { color: 'url(http://x)' } })
} catch (e) {
  no = e instanceof Error ? e.message : String(e)
}
check('a value that would load something is refused', /can't be used/.test(no))

// ---- the app
const APP = `<!doctype html><title>Home</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><header id="bar"><b>Sample</b> <a href="/other">People</a></header><main><h1>Welcome back</h1><p class="lead">Three things need you.</p><div class="row"><button class="go">Start now</button><button aria-haspopup="menu" onclick="m.hidden=!m.hidden">Options</button><div id="m" role="menu" hidden>Rename, Archive</div></div><input value="typed"><input type="password" value="secret"><img src="/dot.svg" width="40" height="40"><div style="height:900px"></div><footer>The end</footer></main><script>document.querySelector('h1').style.color='rgb(0, 90, 60)';document.querySelector('input').value='typed by hand'</script>`
const CSS = ':root{--f:Georgia,serif}.lead{font:400 30px/1.2 var(--f);font-variant-numeric:tabular-nums}body{margin:0;font:16px sans-serif;background:#fafafa}#bar{padding:16px 32px;background:#123;color:#fff}#bar a{color:#fff}main{padding:32px}.go{background:url(/dot.svg) #06c;color:#fff;padding:10px 20px;border:0}[role=menu]{padding:20px;background:#dfd}[hidden]{display:none}@media(max-width:500px){.row{display:grid;gap:9px}}'
const dir = mkdtempSync(join(tmpdir(), 'loupe-book-'))
const live = join(dir, 'zlive')
mkdirSync(live)
writeFileSync(join(live, 'app.html'), APP)
writeFileSync(join(live, 'other.html'), '<!doctype html><title>People</title><h1>People</h1><p id="n">Loading</p><script>fetch("/slow").then((r) => r.text()).then((t) => { n.textContent = t })</script>')
const app = createServer((q, s) => {
  if (q.url === '/slow') return void setTimeout(() => s.end('Twelve of them'), 1800)
  const [type, body] =
    q.url === '/app.css'
      ? ['text/css', CSS]
      : q.url === '/dot.svg'
        ? ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4" cy="4" r="4" fill="red"/></svg>']
        : ['text/html', readFileSync(join(live, q.url === '/other' ? 'other.html' : 'app.html'), 'utf8')]
  s.setHeader('content-type', type)
  s.end(body)
})
await new Promise<void>((r) => app.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${(app.address() as AddressInfo).port}/`
const root = join(dir, '.loupe')
const book = join(root, 'book')
mkdirSync(root)
mkdirSync(join(dir, 'src'))
writeFileSync(join(dir, 'src', 'Home.html'), '<main>\n<button class="go">Start now</button>\n</main>')
writeFileSync(
  join(root, 'app.json'),
  JSON.stringify({
    name: 'Sample',
    url,
    watch: ['zlive'],
    screens: [
      { group: 'Main', name: 'Home', path: '', files: ['zlive/app.html'] },
      { group: 'Main', name: 'People', path: 'other', files: ['zlive/other.html'] },
    ],
  }),
)
const env: NodeJS.ProcessEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/.test(k))), LOUPE_ORCA_STATE: join(dir, 'orca.json') }
const node = (script: string, list: string[], { input = '', more = {} }: { input?: string; more?: NodeJS.ProcessEnv } = {}): Promise<{ code: number | null; out: string }> =>
  new Promise((r) => {
    let out = ''
    const p = spawn(process.execPath, [join(import.meta.dirname, '..', 'scripts', script), ...list], { cwd: dir, env: { ...env, ...more } })
    p.stdout.on('data', (c) => (out += c))
    p.stderr.on('data', (c) => (out += c))
    p.on('close', (code) => r({ code, out }))
    p.stdin.end(input)
  })
const cli = (...a: string[]): Promise<{ code: number | null; out: string }> => node('book.mjs', a)
const read = (f: string): string => readFileSync(join(book, f), 'utf8')
const marks = (): BookMark[] => (JSON.parse(read('marks.json')) as { marks: BookMark[] }).marks

const port = await freePort()
const web = await freePort()
const at = `http://127.0.0.1:${web}`
let gallery: ChildProcess | undefined
let c: CdpConnection | undefined
try {
  const [made] = await Promise.all([cli('copy', dir), cdp(port, 'launch', 'about:blank', '--headless')])
  const pages = (JSON.parse(read('book.json')) as { pages: BookPageEntry[] }).pages
  const home = pages[0]
  const file = `pages/${home.id}.html`
  check('every screen is a page, and what opens in it', made.code === 0 && pages.map((p) => p.name).join() === 'Home,Home, Options,People', made.out)
  check('a slow page is copied once it has what it asked for', /Twelve of them/.test(read(`pages/${pages.at(-1)!.id}.html`)))
  const html = read(file)
  check('the page has no scripts, no password, and what was typed', !/<script|onclick|secret/.test(html) && html.includes('typed by hand'), html.slice(0, 600))
  check('its picture and styles come along', readdirSync(join(book, 'assets')).length === 1 && html.includes('/book/assets/') && read(`styles/${readdirSync(join(book, 'styles'))[0]}`).includes('/book/assets/'))

  gallery = spawn(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'gallery.mjs'), root, '--port', String(web), '--standalone', '--no-open'], { env, stdio: 'ignore' })
  await until(() => fetch(`${at}/book/data.json`).then((r) => r.ok))
  c = await connect({ port })
  const conn = c
  const go = async (u: string, w = 1440, h = 900): Promise<Buffer> => {
    await conn.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    await conn.call('Page.navigate', { url: u })
    await wait(500)
    const shot = await until(async () => (await conn.call('Page.captureScreenshot', { format: 'png' })).data as string)
    return Buffer.from(shot ?? '', 'base64')
  }
  const ev = <T = any,>(e: string): Promise<T> => conn.evaluate<T>(e)
  const click = async (x: number, y: number, n = 1): Promise<void> => {
    await conn.call('Page.bringToFront')
    await wait(150)
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await conn.call('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: n })
  }
  const key = async (k: string): Promise<void> => {
    for (const type of ['keyDown', 'keyUp']) await conn.call('Input.dispatchKeyEvent', { type, key: k, code: k, ...(k === 'Enter' ? { text: '\r', windowsVirtualKeyCode: 13 } : {}) })
  }
  const real = await go(url)
  const copy = await go(`${at}/book/page/${home.id}`)
  check('the copy looks like the app', changed(real, copy, [0, 0, 0, 0]) < 200, changed(real, copy, [0, 0, 0, 0]))
  check('it can not reach the gallery', (await ev<string>(`fetch('/book/data.json').then(()=>'read',()=>'stopped')`)) === 'stopped')

  // ---- marking, through the page itself
  await go(`${at}/book`)
  check('the booklet opens on its cover', await until(() => ev<boolean>(`document.getElementById('title').textContent === 'Sample' && !document.querySelector('.cover').hidden`)))
  await ev(`document.getElementById('begin').click()`)
  await until(() => ev<boolean>(`frame && frame.shown && drawn && $('m-edit').click() === undefined`))
  await wait(500)
  const pageWidth = await ev<number>(`frame.getBoundingClientRect().width`)
  const viewportWidth = await ev<string>(`frame.style.width`)
  for (let i = 0; i < 7; i++) await ev(`$('zoom-in').click()`)
  check('zooming a booklet page keeps its viewport but enlarges the paper', (await ev<number>(`frame.getBoundingClientRect().width`)) > pageWidth && (await ev<string>(`frame.style.width`)) === viewportWidth)
  check('a zoomed page pans inside the desk', await ev<boolean>(`$('view').scrollWidth > $('view').clientWidth || $('view').scrollHeight > $('view').clientHeight`))
  check('booklet zoom is visible and remembered in the address', await ev<boolean>(`$('zoom-value').textContent === '400%' && /zoom=400/.test(location.hash)`))
  const zoomPlace = await ev<string>('location.href')
  await go(zoomPlace)
  check('opening the address again restores the booklet zoom', await until(() => ev<boolean>(`frame?.shown && $('zoom-value').textContent === '400%'`)))
  await ev(`$('view').dispatchEvent(new WheelEvent('wheel', { deltaY: 80, ctrlKey: true, bubbles: true, cancelable: true }))`)
  check('Ctrl+wheel changes booklet zoom and Fit resets it', await ev<boolean>(`parseInt($('zoom-value').textContent) < 400 && ($('zoom-fit').click(), $('zoom-value').textContent === '100%')`))
  await wait(200)
  /** Where something of the page is on the screen. */
  const spot = async (find: string): Promise<[number, number]> => {
    const [s, k] = await ev<[[number, number], number]>(`(() => { const r = frame.getBoundingClientRect(); return [[r.left, r.top], k] })()`)
    const p = await inner(find)
    return [s[0] + p[0] / k, s[1] + p[1] / k]
  }
  const probe = (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json())) as { id: string }
  const side = await connect({ port, pageMatch: 'about:blank', warnHidden: false })
  const inner = async (find: string): Promise<[number, number]> => {
    await side.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await side.call('Page.navigate', { url: `${at}/book/page/${home.id}` })
    await until(() => side.evaluate<boolean>(`document.readyState === 'complete' && !!document.querySelector('${find}')`))
    return side.evaluate<[number, number]>(`(() => { const r = document.querySelector('${find}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  }
  await click(...(await spot('.go')))
  check('picking names the element and its file', await until(() => ev<boolean>(`document.querySelector('#write h2')?.textContent.includes('Button “Start now”')`)), await ev(`document.getElementById('write').textContent`))
  check('a toolbar opens beside what is chosen', await until(() => ev<boolean>(`!$('bar').hidden && !!$('bar').querySelector('[title^=Delete]')`)))
  await ev(`$('bar').querySelector('.ask').click()`)
  await until(() => ev<boolean>(`document.activeElement.tagName === 'TEXTAREA'`))
  await conn.call('Input.insertText', { text: 'Make it green' })
  await key('Enter')
  const one = await until(() => marks()[0])
  check('the mark is on disk, with where it is written', one?.note === 'Make it green' && one.element?.source?.file === 'zlive/app.html', one)
  check('nothing is given before it is sent', /Nothing new was sent/.test((await cli('read')).out))
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${at}/book/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  check('another site can not add a mark', (await post('marks', { add: { page: home.id, note: 'x' } }, { origin: 'http://evil.example' })).status === 403)

  // ---- to the agent, three ways, and back
  const waiting = cli('wait', '--timeout', '15')
  await until(() => ev<boolean>(`data.waiting`))
  await ev(`document.getElementById('send').click()`)
  const given = await waiting
  check('an agent that waits gets it', given.code === 0 && /U1 on "Home".*Make it green[\s\S]*zlive\/app\.html:/.test(given.out), given.out)
  check('and the booklet says it is being done', await until(() => ev<boolean>(`document.getElementById('notes').textContent.includes('Being done')`)))
  await post('marks', { add: { page: home.id, note: 'More room', area: [10, 10, 200, 90] } })
  await post('send', {})
  const hook = await node('book.mjs', ['hook'], { input: JSON.stringify({ cwd: join(dir, 'src') }) })
  const twice = await node('book.mjs', ['hook'], { input: JSON.stringify({ cwd: dir }) })
  check('without one it goes with the next message, once', hook.code === 0 && /U2 .*More room/.test(hook.out) && !hook.out.includes('U1 ') && twice.out === '', hook.out + twice.out)
  check('the hook is silent on anything odd', (await node('book.mjs', ['hook'], { input: 'not json' })).out === '')

  // ---- the agent changes the page
  writeFileSync(join(book, file), read(file).replace('Welcome back', 'Hello again').replace('</head>', '<script>parent.postMessage("bad","*")</script></head>'))
  const done = await cli('done', 'U1', 'The button is green')
  check('the answer shows by the mark', done.code === 0 && (await until(() => ev<boolean>(`document.getElementById('notes').textContent.includes('The button is green')`))), done.out)
  check('the changed page can be undone', await until(() => ev<boolean>(`!document.getElementById('undo').disabled`)))
  await ev(`document.getElementById('undo').click()`)
  check('undo brings back what was', await until(() => read(file).includes('Welcome back')))
  await until(() => ev<boolean>(`!document.getElementById('redo').disabled`))
  await ev(`document.getElementById('redo').click()`)
  check('redo brings back the change', await until(() => read(file).includes('Hello again')))

  // ---- by hand
  await ev(`setMode('edit')`)
  await wait(500)
  await click(...(await spot('h1')))
  check('editing shows what can be changed', await until(() => ev<boolean>(`document.querySelectorAll('.knobs label').length >= 7`)))
  await ev(`(() => { const i = document.querySelector('.knobs input'); i.value = 60; i.oninput(); i.onchange() })()`)
  check('a size set by hand is saved', await until(() => /<h1[^>]*font-size:60px !important/.test(read(file))), read(file).match(/<h1[^>]*>/)?.[0])
  await click(...(await spot('h1')))
  await click(...(await spot('h1')), 2)
  await wait(200)
  await conn.call('Input.insertText', { text: 'Good morning' })
  await key('Enter')
  check('words typed on the page are saved', await until(() => />Good morning<\/h1>/.test(read(file))), read(file).match(/<h1.*?<\/h1>/)?.[0])
  // The toolbar beside it, and the keys people know.
  await click(...(await spot('h1')))
  await until(() => ev<boolean>(`!$('bar').hidden`))
  await ev(`$('write').querySelector('textarea').value = 'half a thought'`)
  const bold = await ev<boolean>(`$('bar').querySelector('.bold').getAttribute('aria-pressed') === 'true'`)
  await ev(`$('bar').querySelector('.bold').click()`)
  check(
    'bold is one press, and what was being written stays',
    (await until(() => new RegExp('<h1[^>]*font-weight:' + (bold ? 400 : 700)).test(read(file)))) &&
      (await until(() => ev<boolean>(`$('bar').querySelector('.bold').getAttribute('aria-pressed') === '${!bold}'`))) &&
      (await ev<string>(`$('write').querySelector('textarea').value`)) === 'half a thought',
    read(file).match(/<h1[^>]*>/)?.[0],
  )
  await click(...(await spot('h1')))
  await wait(200)
  await key('Delete')
  check('Delete takes it away', await until(() => !/<h1/.test(read(file))))
  await until(() => ev<boolean>(`!$('undo').disabled && frame.shown`))
  await ev(`$('undo').click()`)
  check('and undo brings it back', await until(() => />Good morning<\/h1>/.test(read(file))))
  await wait(500)

  // ---- adding words, shapes and pictures
  const newest = (): number => Math.max(...[...read(file).matchAll(/data-lp="(\d+)"/g)].map((m) => +m[1]))
  const settled = (n: number) => until(() => ev<boolean>(`picked?.lp === ${n} && frame.shown`))
  await click(...(await spot('h1')))
  await until(() => ev<boolean>(`picked?.what === 'Heading'`))
  const top = newest()
  await ev(`$('add').click()`)
  check('Add offers words, pictures and shapes', (await ev<string>(`[...$('adds').querySelectorAll('.things button')].map((b) => b.textContent).join()`)) === 'Heading,Text,Button,Picture,Box,Circle,Line')
  await ev(`$('adds').querySelectorAll('.things button')[1].click()`)
  check(
    "new text goes after what is chosen, dressed as the app's own, and is ready to be typed in",
    (await settled(top + 1)) && (await until(() => ev<boolean>('typed'))) && new RegExp(`</h1><p(?=[^>]*data-lp="${top + 1}")(?=[^>]*class="lead")`).test(read(file)),
    read(file).match(/<\/h1>.{0,200}/s)?.[0],
  )
  await conn.call('Input.insertText', { text: 'Fresh words' })
  await key('Enter')
  check('what is typed in it is kept', await until(() => />Fresh words<\/p>/.test(read(file))))
  await wait(500)
  await ev(`tell({ loupe: 'add', kind: 'box' })`)
  await until(() => newest() === top + 2)
  check('a box can be added', /data-lp-shape="Box"/.test(read(file)) && (await settled(top + 2)))
  await ev(`tell({ loupe: 'add', kind: 'text' })`)
  check('and words put into it', await until(() => new RegExp(`data-lp-shape="Box"[^>]*><p[^>]*data-lp="${top + 3}"`).test(read(file))), read(file).match(/data-lp-shape.{0,200}/s)?.[0])
  await settled(top + 3)
  await until(() => ev<boolean>('typed'))
  await key('Escape')
  await until(() => ev<boolean>('!typed'))
  await ev('drop()')
  await until(() => newest() === top + 2)
  await wait(400)
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  check('what is no picture is refused', (await post('picture', { data: Buffer.from('<script>alert(1)</script>').toString('base64') })).status === 400)
  await ev(`bring(new File([Uint8Array.from(atob('${PNG}'), (x) => x.charCodeAt(0))], 'beach.png', { type: 'image/png' }), (src, name) => put({ loupe: 'add', kind: 'picture', src, name }))`)
  check("a picture of one's own is put on the page", (await until(() => /<img[^>]*src="\/book\/assets\/mine-\w+\.png"/.test(read(file)))) && (await settled(newest())))
  check(
    'its description can be written',
    (await ev<boolean>(`(() => { const i = [...document.querySelectorAll('.knobs label')].find((l) => /Description/.test(l.textContent))?.querySelector('input'); if (!i) return false; i.value = 'The beach'; i.onchange(); return true })()`)) &&
      (await until(() => /<img[^>]*alt="The beach"/.test(read(file)))),
  )
  const list = await ev<{ src: string; mine?: boolean }[]>(`get('/book/pictures.json')`)
  const appPic = list.find((x) => !x.mine)!
  await ev(`tell({ loupe: 'swap', lp: picked.lp, src: '${appPic.src}' })`)
  check('and it can be swapped for one the app has', await until(() => read(file).includes(`src="${appPic.src}"`) && !read(file).includes('The beach')))
  const told = (await cli('edits')).out
  check(
    'whoever builds it is told what was added, and not what is gone again',
    /a text was added after it/.test(told) && /a box was added/.test(told) && /beach\.png/.test(told) && (told.match(/a text was added/g) ?? []).length === 1,
    told,
  )
  check('the list has a small picture of the page', await until(() => ev<boolean>(`!!$('list').querySelector('.shot')?.naturalWidth`), 25000))
  const edits = await cli('edits')
  check('what was changed by hand can be read, to build it', /font-size 60px/.test(edits.out) && /"Good morning"/.test(edits.out), edits.out)

  // ---- nothing is lost
  await cli('copy', dir, '--flat')
  check('copying the app again leaves a redrawn page', read(file).includes('Good morning'))
  check('and what opened inside, and the marks', (JSON.parse(read('book.json')) as { pages: BookPageEntry[] }).pages.length === 3 && marks().length === 2)
  await go(`${at}/book#page=${home.id}`)
  check('opened again, the booklet has the marks', await until(() => ev<boolean>(`document.querySelectorAll('.note').length === 2`)))
  await ev(`setMode('use')`)
  await ev(`tell({ loupe: 'show', area: [0, 0, 1, 1] })`)
  await wait(400)
  await click(...(await spot('#bar a')))
  check(
    'the list shows places, screens, and what opens from the one shown',
    await ev<string>(
      `(() => { const l = document.getElementById('list'), t = (q) => [...l.querySelectorAll(q)].map((e) => e.querySelector('.t')?.textContent ?? e.textContent).join(); return [t('h2'), t('.screen'), t('.here h3'), t('.here .state')].join('|') })()`,
    ).then((v) => /^Main\|Home,People\|/.test(v)),
    await ev(`document.getElementById('list').innerText`),
  )
  check('a link leads to that page of the booklet', await until(() => ev<boolean>(`document.querySelector('#titles h1').textContent === 'People'`)))

  // ---- through the pages, one after another
  const place = (): Promise<string> => ev<string>(`document.querySelector('#titles').innerText`)
  const last = await ev<boolean>(`$('on').disabled`)
  await ev(`$('back').click()`)
  const before = await place()
  await key('ArrowRight')
  check(
    'arrows go back and forth through the pages, and stop at the ends',
    last && before.includes('Options') && (await until(async () => (await place()) === 'People')) && (await ev<string>(`$('on').disabled && $('back').title`)) === 'Previous: Home, Options (←)',
    [last, before, await place(), await ev(`$('back').title`)],
  )

  // ---- the arrows stay where they are, whatever the window, the size or the page
  const row = async (): Promise<string> => {
    await wait(120)
    return ev<string>(
      `(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r('#back'), b = r('.rail>div'), c = r('#on'); return [a.width, a.height, c.width, c.height, b.x - a.right, c.x - b.right, r('.desk').bottom - a.bottom].map(Math.round).join() })()`,
    )
  }
  const rows = new Set<string>()
  const rails = new Set<boolean>()
  for (const w of [1600, 1280, 1000, 700, 390]) {
    await conn.call('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 1, mobile: false })
    rows.add(await row())
    rails.add(await ev<boolean>(`(() => { const r = document.querySelector('.rail>div'); return r.scrollWidth <= r.clientWidth + 1 })()`))
  }
  const compact = await ev<Array<{ id: string; icon: number; label: string; shown: boolean }>>(`[...document.querySelectorAll('.rail .tool-button')].map((b) => { const l = b.querySelector('.tool-label'); return { id: b.id, icon: b.querySelector('.tool-icon')?.getBoundingClientRect().width ?? 0, label: l ? getComputedStyle(l).display : 'missing', shown: !!b.offsetParent } })`)
  check('on small screens the editor keeps zoom on the dock and moves secondary tools into More', compact.filter((b) => b.shown).every((b) => b.icon > 0 && b.label === 'none') && await ev<boolean>(`!!$('more').offsetParent && !!$('zoom-out').offsetParent && !!$('zoom-in').offsetParent && !$('undo').offsetParent && document.documentElement.scrollWidth <= innerWidth`) && rails.size === 1 && rails.has(true), { compact, rails: [...rails] })
  await ev(`$('more').click()`)
  check('the ellipsis opens a smooth secondary-tools popover without zoom', await until(() => ev<boolean>(`$('more-tools').classList.contains('open') && $('more').getAttribute('aria-expanded') === 'true' && $('more-tools').querySelectorAll('button').length === 7 && !!$('close-more').offsetParent && !!$('more-size').offsetParent && !$('m-draw').offsetParent && !$('more-zoom-out')`)))
  check('the compact tools popover stays in the viewport and can reach every action', await ev<boolean>(`(() => { const m = $('more-tools'), r = m.getBoundingClientRect(); m.scrollTop = m.scrollHeight; return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && $('more-size').getBoundingClientRect().bottom <= r.bottom + 1 })()`))
  await ev(`$('more-tools').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  check('Escape closes the tools popover and returns to More', await ev<boolean>(`!$('more-tools').classList.contains('open') && document.activeElement === $('more')`))
  await conn.call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false })
  await ev(`$('more').click()`)
  check('the tablet tools popover clears the marks pane and stays reachable', await ev<boolean>(`(() => { const m = $('more-tools'), r = m.getBoundingClientRect(); m.scrollTop = m.scrollHeight; return r.left >= 0 && r.right <= innerWidth - 300 && r.top >= 0 && r.bottom <= innerHeight && $('more-size').getBoundingClientRect().bottom <= r.bottom + 1 })()`))
  await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('more-m-use').click()`)
  check('the tools panel stays open for outside clicks and repeated actions', await ev<boolean>(`$('more-tools').classList.contains('open') && $('more').getAttribute('aria-expanded') === 'true'`))
  await ev(`$('zoom-in').click(); $('zoom-fit').click()`)
  await ev(`$('more-tools').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await conn.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false })
  await ev(`$('to-pages').click()`)
  check('small screens put the screen-picker close button beside the search', await ev<boolean>(`(() => { const q = $('q').getBoundingClientRect(), x = $('close-pages').getBoundingClientRect(); return document.querySelector('.open').classList.contains('pages') && !!$('close-pages').offsetParent && Math.abs((q.top + q.height / 2) - (x.top + x.height / 2)) < 1 && x.left >= q.right + 5 })()`))
  await ev(`$('close-pages').click()`)
  await ev(`$('to-pages').click()`)
  await ev(`document.querySelector('.open').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`)
  check('the screen picker closes by button or click away', await ev<boolean>(`!document.querySelector('.open').classList.contains('pages') && document.activeElement === $('to-pages')`))
  await ev(`$('to-marks').click()`)
  check('small screens have an explicit redraw close button', await ev<boolean>(`document.querySelector('.open').classList.contains('marks') && !!$('close-marks').offsetParent`))
  await ev(`$('close-marks').click()`)
  await ev(`$('to-marks').click()`)
  await ev(`document.querySelector('.open').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`)
  check('the redraw sheet closes by button or click away', await ev<boolean>(`!document.querySelector('.open').classList.contains('marks') && document.activeElement === $('to-marks')`))
  await ev(`$('to-marks').click(); $('write').hidden = false; $('write').replaceChildren(document.createElement('textarea'))`)
  check('the redraw editor owns its close control', await ev<boolean>(`!$('close-marks').offsetParent`))
  await ev(`$('write').hidden = true; closeMarks(true)`)
  await conn.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 800, deviceScaleFactor: 1, mobile: false })
  check('wider screens keep the editor labels', await ev<boolean>(`[...document.querySelectorAll('.rail .tool-button')].filter((b) => b.offsetParent && b.id !== 'more').every((b) => b.querySelector('.tool-label') && getComputedStyle(b.querySelector('.tool-label')).display !== 'none') && !$('more').offsetParent`))
  const where = (): Promise<string> => ev<string>(`Math.round($('back').getBoundingClientRect().x) + ',' + Math.round($('on').getBoundingClientRect().x)`)
  const spots = new Set<string>()
  for (const s of ['390x844', '1440x900']) {
    await ev(`(() => { $('size').value = '${s}'; $('size').onchange({ target: $('size') }) })()`)
    await wait(120)
    spots.add(await where())
  }
  check('the arrows keep their size and distance at every window and page size', rows.size === 1 && spots.size === 1 && [...rows][0] === '48,48,48,48,10,10,16', [[...rows], [...spots]])
  await conn.call('Emulation.clearDeviceMetricsOverride')

  // ---- refresh
  await ev(`$('refresh').click()`)
  check(
    'refresh turns, ends, and stays at the page',
    (await until(() => ev<boolean>(`$('refresh').hasAttribute('aria-busy')`))) &&
      (await until(() => ev<boolean>(`!$('refresh').hasAttribute('aria-busy') && $('say').textContent === 'Up to date' && $('titles').querySelector('h1').textContent === 'People'`), 25000)),
    await ev(`$('say').textContent`),
  )

  // ---- the app changes while the booklet is open
  const other = 'pages/' + pages[2].id + '.html'
  const t0 = Date.now()
  writeFileSync(join(live, 'other.html'), '<!doctype html><title>People</title><h1>Everyone here</h1>')
  check('a saved file shows in the booklet by itself', await until(() => read(other).includes('Everyone here'), 12000))
  console.log(`     after ${((Date.now() - t0) / 1000).toFixed(1)} s, with its browser to start`)
  const t1 = Date.now()
  writeFileSync(join(live, 'other.html'), '<!doctype html><title>People</title><h1>Everyone</h1>')
  check('and again', await until(() => read(other).includes('>Everyone<'), 8000))
  console.log(`     after ${((Date.now() - t1) / 1000).toFixed(1)} s`)
  check('a page that only followed the app does not count as redrawn', await until(() => ev<boolean>(`page().changed === false && document.getElementById('live').hidden`)), await ev(`JSON.stringify([page(), document.getElementById('live-t').textContent])`))
  writeFileSync(join(live, 'app.html'), APP.replace('Three things need you.', 'Nothing needs you.').replace('<h1>', '<p>New on top</p><h1>'))
  await ev(`go('${home.id}')`)
  check('a redrawn page is kept, and says the app has changed', (await until(() => ev<boolean>(`!!document.querySelector('.behind button')`), 12000)) && read(file).includes('Good morning'))
  await ev(`document.querySelector('.behind button').click()`)
  check('its new version is one press away', await until(() => read(file).includes('Nothing needs you') && !read(file).includes('Good morning')))
  await until(() => ev<boolean>(`!document.querySelector('.behind') && !document.getElementById('undo').disabled`))
  await ev(`document.getElementById('undo').click()`)
  check('and undo brings the drawing back', await until(() => read(file).includes('Good morning')))

  // ---- drawing and dragging, with the pointer
  const mouse = (type: string, x: number, y: number, buttons = 0) =>
    conn.call('Input.dispatchMouseEvent', { type, x, y, buttons, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', clickCount: 1 })
  /** From one place on the page to another, in the page's own pixels. */
  const pull = async (from: [number, number], to: [number, number], esc?: boolean): Promise<void> => {
    const [l, t, k] = await ev<[number, number, number]>('(() => { const r = frame.getBoundingClientRect(); return [r.left, r.top, k] })()')
    const p = ([x, y]: [number, number]): [number, number] => [l + x / k, t + y / k]
    const [a, b] = p(from)
    const [x, y] = p(to)
    await mouse('mouseMoved', a, b)
    await mouse('mousePressed', a, b, 1)
    for (let i = 1; i <= 6; i++) {
      await mouse('mouseMoved', a + ((x - a) * i) / 6, b + ((y - b) * i) / 6, 1)
      await wait(25)
    }
    if (esc) await key('Escape')
    await mouse('mouseReleased', x, y)
    await wait(200)
  }
  const box = (): Promise<number[] | null> => ev<number[] | null>('area')
  const near = (a: number[] | null | undefined, b: number[], by = 9): boolean => a?.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= by)
  await conn.call('Page.bringToFront')
  await until(() => ev<boolean>('frame.shown'))
  await wait(500)
  await ev('setMode("draw")')
  await wait(150)
  await pull([700, 420], [1000, 600])
  const drew = await box()
  check('a drawn box stays, with the words about it asked for', near(drew, [700, 420, 300, 180]) && (await until(() => ev<boolean>('document.activeElement.tagName === "TEXTAREA"'))), drew)
  await conn.call('Input.insertText', { text: 'Calmer' })
  await pull([850, 510], [950, 560])
  const moved = (await box())!
  check('it can be dragged, and what was typed is kept', near(moved, [800, 470, 300, 180], 14) && (await ev<string>('document.querySelector("#write textarea").value')) === 'Calmer', moved)
  await pull([moved[0] + moved[2], moved[1] + moved[3]], [1200, 720])
  const larger = await box()
  check('a corner sizes it', near(larger, [moved[0], moved[1], 1200 - moved[0], 720 - moved[1]]), larger)
  await pull([1000, 600], [600, 500], true)
  check('Escape takes a drag back', JSON.stringify(await box()) === JSON.stringify(larger), await box())
  await pull([1000, 600], [1900, 600])
  const edge = (await box())!
  check('let go of outside the page, it ends at the edge', edge[0] + edge[2] <= 1440 && edge[0] + edge[2] >= 1420, edge)
  await pull([edge[0] + 100, edge[1] + 100], [edge[0] - 100, edge[1] + 100])
  await ev('document.querySelector("#write .main").click()')
  const kept = (await until(() => marks().find((m) => m.note === 'Calmer')))!
  await until(() => ev<boolean>('data.marks.some((m) => m.note === "Calmer")'))
  await wait(300)
  const keptArea = kept.area!
  await pull([keptArea[0] + keptArea[2], keptArea[1] + keptArea[3]], [keptArea[0] + keptArea[2] - 80, keptArea[1] + keptArea[3] + 40])
  check('a saved box can still be sized', await until(() => near(marks().find((m) => m.id === kept.id)?.area, [keptArea[0], keptArea[1], keptArea[2] - 80, keptArea[3] + 40])), marks().at(-1))
  await ev('setMode("edit")')
  await click(...(await spot('.go')))
  await until(() => ev<boolean>('picked?.text?.length'))
  const mine = await ev<number>('picked.lp')
  const sized = (): boolean => new RegExp(`<[^>]*width:\\d+px !important[^>]*data-lp="${mine}"|<[^>]*data-lp="${mine}"[^>]*width:\\d+px !important`).test(read(file))
  const was = await ev<{ x: number; y: number; w: number; h: number }>('picked.box')
  await pull([was.x + was.w + 2, was.y + was.h + 2], [was.x + was.w + 62, was.y + was.h + 32])
  check('an element is sized by its corner, and that is written on its page', await until(sized), [was, await ev('picked?.box')])
  await until(() => ev<boolean>('!$("undo").disabled'))
  await ev('$("undo").click()')
  check('and undone', await until(() => !sized()))

  // ---- the button is about the page that is shown
  await post('send', { page: home.id })
  await ev('load()')
  const here = await until(() => ev<string | false>('$("send").textContent === "Send again" && $("send").textContent'))
  await ev(`go('${pages[2].id}')`)
  check('marks sent on one page do not hold up the review of another', here && (await until(() => ev<boolean>('/^Review/.test($("send").textContent)'))), await ev('$("send").textContent'))
  await fetch(`http://127.0.0.1:${port}/json/close/${probe.id}`).catch(() => {})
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
