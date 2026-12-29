#!/usr/bin/env node
// Loupe — copying a whole app: pages only links lead to, menus inside menus, and the design system
// measured from all of it, kept up to date by the app, by what the user wants and by research.   node bench/system.mjs [--part copy|aims]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freePort } from '../scripts/lib/quiet-tab.mjs'
import { approve, takeBack } from '../scripts/lib/book-plan.mjs'
import { addMark, sendMarks } from '../scripts/lib/book.mjs'
import { aimsOf, settleAims } from '../scripts/lib/system-aims.mjs'

const part = process.argv[process.argv.indexOf('--part') + 1]
if (!process.argv.includes('--part')) {
  // both at once, each with an app of its own
  const codes = await Promise.all(
    ['copy', 'aims'].map(
      (p) =>
        new Promise<number | null>((r) => {
          let out = ''
          const c = spawn(process.execPath, [import.meta.filename, '--part', p])
          for (const s of [c.stdout, c.stderr]) s.on('data', (d: Buffer | string) => (out += String(d)))
          c.on('close', (code) => {
            console.log(out.trim())
            r(code)
          })
        }),
    ),
  )
  process.exit(codes.some(Boolean) ? 1 : 0)
}
const book = join(import.meta.dirname, '..', 'scripts', 'book.mjs')
const posts: string[] = []
let accent = '#2255cc',
  extra = '',
  solid = 'var(--accent)'
const css = (): string => `:root{--accent:${accent};--gap:12px}body{margin:0;font:16px/1.5 sans-serif;color:#222}nav{display:flex;gap:12px;padding:16px;background:#f4f4f4}main{padding:24px}
.btn{font:600 15px/1.2 sans-serif;padding:10px 16px;border:0;border-radius:8px;background:${solid};color:#fff}.btn.quiet{background:none;color:#222;box-shadow:inset 0 0 0 1px #bbb}
.card{padding:20px;border:1px solid #ddd;border-radius:14px;margin:0 0 12px;width:320px}[role=menu],dialog{padding:16px;background:#fff;border:1px solid #ccc;width:240px}[role=menu]{position:absolute;box-shadow:0 8px 24px #0003}[hidden]{display:none}
.fly{list-style:none;padding:0;margin:16px 0;width:160px}.fly ul{display:none;position:absolute;left:180px;list-style:none;padding:20px;width:220px;height:90px;background:#ffe9b8}.fly li:hover>ul{display:block}`
const page = (title: string, body: string): string =>
  `<!doctype html><title>${title}</title><link rel="stylesheet" href="/app.css"><nav><a href="/">Home</a><a href="/orders">Orders</a><a href="/settings">Settings</a><a href="/logout">Log out</a></nav><main><h1>${title}</h1>${body}</main><script>const t=(id)=>{const e=document.getElementById(id);e.hidden=!e.hidden}</script>`
const PAGES: Record<string, () => string> = {
  '/': () =>
    page(
      'Home',
      `<button class="btn">New order</button> <button class="btn quiet" aria-haspopup="menu" onclick="t('m1')">Options</button>
<div id="m1" role="menu" hidden><button role="menuitem" aria-haspopup="menu" onclick="t('m2')">Move to</button><div id="m2" role="menu" style="left:300px" hidden><button role="menuitem" aria-haspopup="menu" onclick="t('m3')">Another team</button><div id="m3" role="menu" style="left:600px" hidden><button role="menuitem" aria-haspopup="dialog" onclick="document.getElementById('d').showModal()">Choose a team…</button></div></div></div>
<dialog id="d"><h2>Choose a team</h2><button class="btn quiet" aria-haspopup="listbox" onclick="t('m4')">Team</button><div id="m4" role="listbox" hidden><p class="card">North, South, East</p></div></dialog>
<ul class="fly"><li><a href="/">Products</a><ul><li><a href="/products/chairs">Chairs</a><ul style="left:240px"><li><a href="/products/stools">Stools</a></li></ul></li></ul></li></ul>${extra}`,
    ),
  '/orders': () => page('Orders', [1, 2, 3, 4, 5, 6].map((n) => `<div class="card"><a href="/orders/${n}">Order ${n}</a></div>`).join('')),
  '/settings': () =>
    page('Settings', '<a href="/settings/team">Team</a> <a href="/settings/billing">Billing</a> <a href="/report.pdf">Report</a> <a href="https://example.com/">Elsewhere</a>'),
  '/settings/team': () => page('Team', '<table><tr><td>Ada</td></tr></table>'),
  '/settings/billing': () => page('Billing', '<form><label>Card <input></label></form><a href="/settings/billing/invoices">Invoices</a>'),
  '/settings/billing/invoices': () => page('Invoices', '<p>None yet.</p>'),
  '/products/chairs': () => page('Chairs', '<p>Four of them.</p>'),
  '/products/stools': () => page('Stools', '<section><p>Two.</p></section>'),
}
const server = createServer((q, s) => {
  const reqUrl = q.url ?? '/'
  if (q.method !== 'GET') {
    posts.push(reqUrl)
    return s.end('{}')
  }
  if (reqUrl === '/logout') posts.push(reqUrl)
  if (reqUrl === '/app.css') {
    s.setHeader('content-type', 'text/css')
    return s.end(css())
  }
  const n = /^\/orders\/(\d+)$/.exec(reqUrl)
  const body = n ? page(`Order ${n[1]}`, '<div class="card">Two chairs</div>') : PAGES[reqUrl]?.()
  s.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' })
  s.end(body ?? 'none')
})
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
const dir = mkdtempSync(join(tmpdir(), 'loupe-system-'))
const at = (...p: string[]): string => join(dir, '.loupe', ...p)
const json = <T = any,>(...p: string[]): T => JSON.parse(readFileSync(at(...p), 'utf8')) as T
mkdirSync(at())
writeFileSync(at('app.json'), JSON.stringify({ name: 'Sample', url, screens: [{ group: 'Main', name: 'Home', path: '/' }] }))
writeFileSync(at('system.json'), JSON.stringify({ rules: [{ rule: 'One solid button in a group', source: 'DESIGN.md' }], radii: [8] }))
const run = (...a: string[]): Promise<{ code: number | null; out: string }> =>
  new Promise((r) => {
    let out = ''
    const p = spawn(process.execPath, [book, ...a], { cwd: dir })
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
  if (part === 'copy') {
    const first = await run('copy', dir)
    const pages: Array<{ id: string; name: string; of?: string; screen: string; path: string[] }> = json('book', 'book.json').pages
    const names = pages.filter((p) => !p.of).map((p) => p.name)
    const inside = pages.filter((p) => p.of && p.screen === pages[0].screen).map((p) => p.path.join(' › '))
    check('it copies without a failure', first.code === 0, first.out)
    for (const n of ['Orders', 'Settings', 'Team', 'Billing', 'Invoices', 'Chairs', 'Stools']) {
      check(`the page "${n}" is found by its links`, names.some((x) => x.includes(n)), names)
    }
    check('six orders are one kind of page', names.filter((n) => /^Order\b/.test(n)).length === 1, names)
    check(
      'files, other sites and "Log out" are not followed',
      !posts.length && !names.some((n) => /Report|Elsewhere|Log out/.test(n)),
      { posts, names },
    )
    check("what was found is on the app's list", json('app.json').screens.length === names.length, json('app.json').screens)
    for (const n of [
      'Options',
      'Options › Move to',
      'Options › Move to › Another team',
      'Options › Move to › Another team › Choose a team…',
      'Options › Move to › Another team › Choose a team… › Team',
    ]) {
      check(`opened: ${n}`, inside.includes(n), inside)
    }
    for (const n of ['Products', 'Products › Chairs']) check(`opened by pointing: ${n}`, inside.includes(n), inside)

    const s = json('system', 'found.json')
    const button = s.components.find((c: { name: string }) => c.name === 'Button')
    const card = s.components.find((c: { name: string }) => c.name === 'Card')
    check(
      'the colours, with the name each has in the code',
      s.colors.some((c: { value: string; token?: string }) => c.value === '#2255cc' && c.token === '--accent'),
      s.colors,
    )
    check(
      'type, spacing, corners and shadows',
      s.type.length > 1 &&
        s.spacing.some((x: { value: number }) => x.value === 12) &&
        s.radii.some((x: { value: number }) => x.value === 14) &&
        s.shadows.length > 0,
      s,
    )
    check(
      'Button has its variants, each with a picture',
      button?.variants.length >= 2 && button.variants.every((v: { picture?: string }) => v.picture && existsSync(at('system', 'pictures', v.picture))),
      button,
    )
    check(
      'a component only a deep dialog holds is there',
      card?.on.some((id: string) => /team/.test(id)) && s.components.some((c: { name: string }) => c.name === 'Dialog'),
      s.components.map((c: { name: string; on: string[] }) => [c.name, c.on]),
    )
    const own = json('system.json')
    check(
      'the written system keeps what people wrote, and gets the rest',
      own.rules.length === 1 && own.radii.join() === '8' && own.spacing.includes(12) && own.components.Button,
      own,
    )
    check('nothing has changed yet', !json('system', 'changes.json').length)

    accent = '#0a7f5a'
    extra = '<div class="banner" style="padding:20px;background:#fff3c4;width:400px">New here</div>'
    await run('copy', dir)
    const [c] = json('system', 'changes.json').slice(-1)
    const now = json('system', 'found.json')
    check(
      'a colour changed in the code is changed in the system, and said',
      now.colors.some((x: { value: string }) => x.value === '#0a7f5a') &&
        !now.colors.some((x: { value: string }) => x.value === '#2255cc') &&
        c?.changed.some((x: string) => /--accent/.test(x)),
      c,
    )
    check('a new component is said too', c?.added.some((x: string) => /Banner/.test(x)), c)
    const told = await run('system', at())
    check('book.mjs system tells it in words', told.code === 0 && /Button/.test(told.out) && /--accent/.test(told.out), told.out)
  } else {
    // ---- what research proposes, and what the user says
    const made = await run('copy', dir, '--listed')
    check('the app is copied', made.code === 0, made.out)
    const aim = (t: RegExp) => aimsOf(at()).find((a) => t.test(`${a.what} ${a.to}`))
    await run(
      'system',
      'set',
      'Card corners',
      '--to',
      '20px',
      '--was',
      '14px',
      '--from',
      'research',
      '--why',
      'Softer cards read as one group',
      '--source',
      'https://example.com/',
    )
    const p = aim(/Card corners/)!
    check('research is a proposal, and changes nothing yet', p?.state === 'proposed' && p.to === '20' && json('system.json').radii.join() === '8', p)
    await run('system', 'agree', p.id)
    check(
      'agreed, it is in the written system, with why',
      json('system.json').radii.join() === '8,20' &&
        json('system.json').decided.changes.some((c: { to: string; why?: string }) => c.to === '20' && /one group/.test(c.why ?? '')),
      json('system.json'),
    )
    await run('system', 'drop', p.id)
    check('taken back, nothing of it is left', json('system.json').radii.join() === '8' && !json('system.json').decided, json('system.json'))
    await run('system', 'set', 'Buttons', '--to', 'One solid button on a screen, the rest quiet')
    check(
      'what the user says is a rule at once, beside those written before',
      json('system.json').rules.length === 2 &&
        json('system.json').rules.some((r: { rule: string; source?: string }) => /the rest quiet/.test(r.rule) && /the user/.test(r.source ?? '')),
      json('system.json').rules,
    )

    // ---- decided on the System page, and handed to the agent from there
    const web = await freePort()
    const env: NodeJS.ProcessEnv = {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/.test(k))),
      LOUPE_ORCA_STATE: join(dir, 'orca.json'),
    }
    const gallery = spawn(
      process.execPath,
      [join(import.meta.dirname, '..', 'scripts', 'gallery.mjs'), at(), '--port', String(web), '--standalone', '--no-open'],
      { env, stdio: 'ignore' },
    )
    try {
      const post = (b: unknown) =>
        fetch(`http://127.0.0.1:${web}/book/aim`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(b),
        })
      let html = ''
      for (let i = 0; i < 60 && !html; i++) {
        html = await fetch(`http://127.0.0.1:${web}/system`)
          .then((r) => r.text())
          .catch(() => '')
        if (!html) await new Promise((r) => setTimeout(r, 200))
      }
      check('the System page shows what was decided', /the rest quiet/.test(html) && /Take back/.test(html))
      const made = (await (await post({ add: { what: 'Prices', to: 'Always with the fee' } })).json()) as {
        aim?: { id: string; state: string }
      }
      const sent = (await (await post({ ask: true })).json()) as { ok?: boolean }
      const got = await run('read', at())
      const again = await run('read', at())
      check(
        'Apply hands every decision to the agent, once',
        made.aim?.state === 'decided' &&
          sent.ok &&
          /the rest quiet/.test(got.out) &&
          /Always with the fee/.test(got.out) &&
          /Nothing new/.test(again.out),
        [sent, got.out, again.out],
      )
      await run('system', 'done', made.aim!.id, at())
      check(
        'a rule nobody can measure is done when the agent says so',
        aim(/with the fee/)?.state === 'in the app' &&
          json('system.json').rules.some((r: { rule: string }) => /with the fee/.test(r.rule)),
        aimsOf(at()),
      )
      check(
        "another site can't decide anything",
        (
          await fetch(`http://127.0.0.1:${web}/book/aim`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: 'https://example.com' },
            body: '{"ask":true}',
          })
        ).status === 403,
      )
    } finally {
      gallery.kill()
    }

    // ---- a mark: drawn, approved, built
    const home = (json('book', 'book.json').pages as Array<{ id: string; of?: string; name: string }>).find(
      (x) => !x.of && x.name.includes('Home'),
    )!
    const pageFile = at('book', 'pages', `${home.id}.html`)
    addMark(at(), { page: home.id, size: '1440x900', note: 'Make the main button plum', element: null, area: null })
    sendMarks(at())
    await run('read', at())
    writeFileSync(pageFile, readFileSync(pageFile, 'utf8').replace(/(<button )([^>]*class="btn")/, '$1style="background:#7a2a5c" $2'))
    const done = await run('done', 'U1', 'It is plum now', at())
    const plum = () => aim(/#7a2a5c/)
    check(
      'drawn, the system knows what is different, and for which mark',
      plum()?.state === 'drawn' &&
        /Button background/.test(plum()!.what) &&
        plum()!.was === accent &&
        /U1: Make the main button plum/.test(plum()!.why ?? ''),
      [done.out, aimsOf(at())],
    )
    check("and isn't changed by a drawing alone", !json('system.json').colors.includes('#7a2a5c'))
    approve(at(), home.id)
    settleAims(at())
    check(
      'approved, it is what the app is to follow',
      plum()!.state === 'decided' &&
        json('system.json').colors.includes('#7a2a5c') &&
        json('system.json').decided.changes.some((x: { to: string }) => x.to === '#7a2a5c'),
      json('system.json'),
    )
    takeBack(at(), home.id)
    settleAims(at())
    check('not approved after all, it is not', !json('system.json').colors.includes('#7a2a5c') && plum()!.state === 'drawn')
    approve(at(), home.id)
    settleAims(at())
    const brief = await run('build', at())
    check('whoever builds it is told what to change in the system', /in the design system[^\n]*#7a2a5c/.test(brief.out), brief.out)
    solid = '#7a2a5c'
    const built = await run('compare', at())
    const kept = aimsOf(at()).filter((a) => a.to === '#7a2a5c')
    check(
      'built, it is in the app, once, with its reason',
      /built/.test(built.out) &&
        kept.length === 1 &&
        kept[0].state === 'in the app' &&
        /U1/.test(kept[0].why ?? '') &&
        !json('system.json').decided &&
        json('system', 'found.json').colors.some((c: { value: string }) => c.value === '#7a2a5c'),
      [built.out, kept, json('system.json').decided],
    )
    // ---- decided in words, found in the app by itself
    await run('system', 'set', '--accent', '--to', '#114488', '--why', 'Calmer')
    accent = '#114488'
    await run('copy', dir, '--listed')
    check('a decision is done when the app has it', aim(/#114488/)?.state === 'in the app', aimsOf(at()))
  }
} finally {
  server.closeAllConnections()
  server.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(failed ? 1 : 0)
