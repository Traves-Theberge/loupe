#!/usr/bin/env node
// Loupe — research.mjs on a made-up site: the whole page and the pages behind it are studied,
// menus are opened, nothing is agreed to or sent, and a half-done study is refused.
//   node bench/research.mjs
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodePng } from '../scripts/lib/cdp-connect.mjs'
import { choosePages, readRobots } from '../scripts/lib/study.mjs'

interface StudyInsideItem {
  kind: string
  name: string
  pictures: Record<string, string>
}

interface StudyScreenDoc {
  url: string
  pictures: Record<string, string>
  inside: StudyInsideItem[]
}

interface StudyDoc {
  screens: StudyScreenDoc[]
  controls: Array<{ radius?: string }>
}

interface RefDoc {
  measured: {
    type: { h1: { size: number } }
    background: unknown[]
  }
  [key: string]: unknown
}

const script = join(import.meta.dirname, '..', 'scripts', 'research.mjs')
const posts: string[] = []
const got: string[] = []
const CSS = `body{margin:0;font:16px/1.5 Arial;color:#222;background:#fffdf8}header{display:flex;gap:20px;padding:20px;background:#fff;position:sticky;top:0;z-index:5}nav{display:flex;gap:16px}nav div{position:relative}
.drop{display:none;position:absolute;top:24px;left:0;width:320px;padding:30px;background:#dfe8d8;border:1px solid #567}nav div:hover .drop{display:block}[hidden]{display:none!important}section{min-height:600px;padding:60px}h1{font-size:56px}h2{font-size:32px}footer{padding:80px;background:#243;color:#fff}
.cookie-bar{position:fixed;bottom:0;left:0;right:0;padding:30px;background:#f0c;z-index:9}.late{opacity:0}.late.in{opacity:1}.btn{background:#243;color:#fff;border:0;border-radius:9px;padding:12px 20px}.btn:hover{background:#c40}.burger{display:none}
@media(max-width:600px){nav{display:none}.burger{display:block}}`
const page = (h1: string, body = ''): string => `<!doctype html><title>Fernwood</title><meta name="viewport" content="width=device-width"><style>${CSS}</style>
<header><b>Fernwood</b><nav><div><a href="/features">Product</a><div class="drop"><a href="/features">All of it, in a wide menu</a></div></div><div><button id="more" aria-expanded="false" onclick="m.hidden=!m.hidden">Resources</button><div id="m" hidden style="position:absolute;top:24px;width:300px;padding:40px;background:#fc8">Guides and help</div></div><a href="/pricing">Pricing</a></nav><button class="burger" aria-label="Menu" onclick="p.hidden=!p.hidden">=</button><div id="p" hidden style="position:fixed;inset:70px 0 0;background:#8cf">Everything</div></header>
<main><section><h1>${h1}</h1><button class="btn" onclick="fetch('/buy',{method:'POST'})">Borrow a book</button></section>${body}</main>
<footer><a href="/docs">Docs</a> <a href="/about">About</a> <a href="/signup">Sign up</a> <a href="/privacy">Privacy</a> <a href="/changelog">Changelog</a> <a href="https://elsewhere.example/">Elsewhere</a></footer>
<div class="cookie-bar">We use cookies. <button onclick="fetch('/agreed',{method:'POST'})">Accept all</button></div>
<script>const o=new IntersectionObserver((s)=>s.forEach((e)=>e.isIntersecting&&e.target.classList.add('in')));document.querySelectorAll('.late').forEach((e)=>o.observe(e))</script>`
const HOME =
  page(
    'Every book, near you',
    ['How it works', 'What readers say', 'Opening hours']
      .map(
        (t) =>
          `<section class="late" style="background:#e8e0c8"><h2>${t}</h2><p>Words that say something about it, at some length.</p></section>`,
      )
      .join('') +
      '<section style="height:900px;background:#000;padding:0"><h2 style="margin:0;color:#000">Drawn on scroll</h2><div id="dr" style="height:300px"></div></section><script>addEventListener("scroll",()=>{dr.style.background=scrollY>2500?"repeating-linear-gradient(45deg,#fc0 0 20px,#06c 20px 40px)":""})</script>',
  )
const server = createServer((q, s) => {
  const reqUrl = q.url ?? '/'
  if (q.method !== 'GET') {
    posts.push(reqUrl)
    return s.end('{}')
  }
  got.push(reqUrl)
  if (reqUrl === '/robots.txt') return s.end('User-agent: *\nDisallow: /changelog\n')
  if (reqUrl === '/wall') {
    s.writeHead(403)
    return s.end('no')
  }
  s.setHeader('content-type', 'text/html')
  s.end(reqUrl === '/' ? HOME : page(reqUrl.slice(1)))
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
const dir = mkdtempSync(join(tmpdir(), 'loupe-research-'))
const refs = join(dir, 'refs')
const run = (...a: string[]): Promise<{ code: number | null; out: string }> =>
  new Promise((r) => {
    let out = ''
    const p = spawn(process.execPath, [script, ...a, '--dir', refs], { cwd: dir })
    p.stdout.on('data', (c: Buffer | string) => (out += String(c)))
    p.stderr.on('data', (c: Buffer | string) => (out += String(c)))
    p.on('close', (code) => r({ code, out }))
  })
let failed = 0
const check = (what: string, ok: unknown, more: unknown = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`)
  if (!ok) failed++
}
try {
  const first = await run(url, `${url}wall`, '--slugs', 'fern,wall', '--viewports', '390x700,1200x800', '--for', 'pricing')
  const at = join(refs, 'fern')
  const read = <T = any,>(f: string): T => JSON.parse(readFileSync(join(at, f), 'utf8')) as T
  check('the site is studied', first.code === 0 && existsSync(join(at, 'study.json')), first.out)
  const doc = read<StudyDoc>('study.json')
  const home = doc.screens[0]
  const names = (k: string, z?: string): string[] =>
    home.inside.filter((i) => i.kind === k && (!z || i.pictures[z])).map((i) => i.name)
  const im = (f: string) => decodePng(readFileSync(join(at, f)))!
  check('the whole page is taken, not what shows first', im(home.pictures['1200x800']).height > 2400, im(home.pictures['1200x800']).height)
  check(
    'in parts: header, sections, footer',
    names('header').length && names('section').includes('What readers say') && names('footer').length,
    home.inside.map((i) => i.name),
  )
  check(
    'what appears on scrolling is there',
    (() => {
      const s = im(home.inside.find((i) => i.name === 'What readers say')!.pictures['1200x800'])
      const px = [...s.px.subarray((40 * s.width + 40) * s.bpp, (40 * s.width + 40) * s.bpp + 3)]
      return px[2] < 215
    })(),
  )
  check(
    'a section drawn only while on screen is not left black',
    (() => {
      const f = home.inside.find((i) => i.name === 'Drawn on scroll')?.pictures['1200x800']
      const s = f ? im(f) : null
      if (!s) return false
      let n = 0
      for (let i = 0; i < s.px.length; i += s.bpp) if (s.px[i] > 200) n++
      return n > 5000
    })(),
    names('section'),
  )
  check(
    'a menu that opens on pointing, and one on pressing',
    ['Product', 'Resources'].every((n) => names('menu', '1200x800').includes(n)),
    names('menu'),
  )
  check('the phone menu', names('menu', '390x700').length === 1, names('menu', '390x700'))
  check(
    'a button, at rest and pointed at',
    names('control').some((n) => /pointed at/.test(n)) && doc.controls.some((c) => c.radius === '9px'),
    names('control'),
  )
  check(
    'the pages behind it, asked-for first',
    doc.screens.length >= 5 && doc.screens[1].url.endsWith('/pricing'),
    doc.screens.map((s) => s.url),
  )
  check(
    'not the legal page, another site, or what robots.txt keeps',
    !got.includes('/privacy') && !got.includes('/changelog') && !doc.screens.some((s) => /elsewhere/.test(s.url)),
    got,
  )
  check('consent is never given and nothing is sent', !posts.length, posts)
  check(
    'the consent notice is not in the pictures',
    (() => {
      const s = im(home.pictures['1200x800'])
      for (let i = 0; i < s.px.length; i += s.bpp) {
        if (s.px[i] === 255 && s.px[i + 1] === 0 && s.px[i + 2] === 204) return false
      }
      return true
    })(),
  )
  const refDoc = read<RefDoc>('ref.json')
  check(
    'type is measured by its job',
    refDoc.measured.type.h1.size === 56 && refDoc.measured.background.length > 1,
    refDoc.measured,
  )
  check('a site that turns visitors away is said to', /FAILED {3}wall.*403/.test(first.out), first.out)
  const half = await run('--check', 'fern')
  check('taken but not looked at is incomplete', half.code === 1 && /nothing learned from a footer/.test(half.out), half.out)
  const pic = (s: StudyScreenDoc, k: string): string => Object.values(s.inside.find((i) => i.kind === k)!.pictures)[0]
  const note = 'It says one thing and then stops.'
  writeFileSync(
    join(at, 'ref.json'),
    JSON.stringify({
      ...read<RefDoc>('ref.json'),
      borrow: ['a'],
      avoid: ['b'],
      learned: [
        ...['header', 'section', 'footer', 'menu'].map((k) => ({ picture: pic(home, k), note })),
        ...doc.screens.slice(1, 3).map((s) => ({ picture: pic(s, 'section'), note })),
      ],
    }),
  )
  const whole = await run('--check')
  check('looked at in every part is complete', whole.code === 0, whole.out)
  check('--where says where to look', /navbar/i.test((await run('--where', 'navigation')).out))
  const may = readRobots('User-agent: x\nDisallow: /\n\nUser-agent: *\nDisallow: /a\nAllow: /a/b\n')
  check('robots.txt is read as meant', may('/') && !may('/a/c') && may('/a/b'))
  const few = choosePages(
    [
      { url: 'https://docs.x.com/start', label: 'Docs', where: 0 },
      { url: 'https://x.com/careers', label: 'Careers', where: 2 },
      { url: 'https://y.com/', label: 'Pricing', where: 2 },
    ],
    'https://www.x.com/',
  )
  check('pages stay on the site, its help included', few.chosen.length === 1 && few.chosen[0].kind === 'help', few)
} catch (e: unknown) {
  check('ran to the end', false, e instanceof Error ? e.stack : String(e))
} finally {
  server.closeAllConnections()
  server.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(failed ? 1 : 0)
