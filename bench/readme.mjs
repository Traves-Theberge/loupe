// Takes the README's pictures anew: a made-up inn (bench/demo) goes through the real booklet, is
// marked, redrawn and reviewed, and is photographed in light and dark. The web page (site/) shows them too.
//   node bench/readme.mjs [folder]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { connect } from '../scripts/lib/cdp-connect.mjs'
import { cdp, freePort } from '../scripts/lib/quiet-tab.mjs'
import { SCREENS, openInn } from './demo/inn.mjs'

const here = import.meta.dirname, out = resolve(process.argv[2] ?? join(here, '..', 'assets', 'readme'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (what, fn, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(80)) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v } throw new Error(`waited in vain for ${what}`) }
const dir = mkdtempSync(join(tmpdir(), 'loupe-readme-')), project = join(dir, 'marlow-house'), root = join(project, '.loupe'), RUN = '20260514-0900-front-desk', run = join(root, 'runs', RUN)
const put = (f, v) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2)) }
// No chat hears of it: whatever says where this was started from is left out.
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/i.test(k))), LOUPE_ORCA_STATE: join(dir, 'orca.json') }
const running = [], start = (...a) => { const p = spawn(process.execPath, a, { cwd: project, env, stdio: 'ignore' }); running.push(p); return p }
const cli = (...a) => new Promise((ok, no) => { let said = ''; const p = spawn(process.execPath, [join(here, '..', 'scripts', 'book.mjs'), ...a], { cwd: project, env }); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (said += d)); p.on('close', (code) => (code ? no(new Error(said)) : ok(said))) })

const inn = await openInn(), port = await freePort(), web = await freePort(), side = await freePort()
try {
  put(join(root, 'app.json'), { name: 'Marlow House', url: inn.url, watch: ['src'], screens: SCREENS })
  for (const s of SCREENS) put(join(project, s.files[0]), await (await fetch(inn.url + s.path)).text())
  await Promise.all([cli('copy', project), cdp(port, 'launch', 'about:blank', '--headless')])
  const c = await connect({ port }), ev = (e) => c.evaluate(e)
  // Enlarged as the picture is taken: a denser screen would draw the page inside the booklet too small.
  let seen = null
  const size = (w, h, scale = 1.5) => { seen = { x: 0, y: 0, width: w, height: h, scale }; return c.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }) }
  const theme = (value) => c.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }, { name: 'prefers-reduced-motion', value: 'reduce' }] })
  const shot = async () => Buffer.from((await c.call('Page.captureScreenshot', { format: 'png', clip: seen })).data, 'base64')
  const go = async (url) => { await c.call('Page.navigate', { url: 'about:blank' }); await wait(100); await c.call('Page.navigate', { url }); await wait(500) }
  const save = async (name) => { for (const t of ['light', 'dark']) { await theme(t); await wait(450); put(join(out, `${name}-${t}.png`), await shot()) } console.log(name) }

  // The review: a picture of the page, and what is wrong on it.
  await theme('light'); await size(1440, 900, 1); await go(inn.url)
  const boxes = JSON.parse(await ev(`JSON.stringify(Object.fromEntries([['F1','.print'],['F2','.side .rooms'],['F3','.guest .state.wait']].map(([k,q])=>{const r=document.querySelector(q).getBoundingClientRect();return [k,[r.x,r.y,r.width,r.height].map(Math.round)]})))`))
  const picture = await shot()
  // For the web page: the same page at the sizes a review goes through.
  await c.call('Emulation.setScrollbarsHidden', { hidden: true })
  for (const [w, h] of [[390, 844], [768, 1024], [1280, 640], [1440, 900]]) { await size(w, h, w < 1000 ? 1 : .75); await wait(200); put(join(out, `size-${w}.png`), await shot()) }
  await c.call('Emulation.setScrollbarsHidden', { hidden: false })
  // And for its opening: the page as it is, and with its three marks redrawn.
  await size(1440, 820, 1.5); put(join(out, 'before.png'), await shot())
  await ev(`(() => { const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)]
    q('.print').classList.add('plain'); q('.more').classList.add('plain')
    const list = q('.rooms ul'), [ready, ...cleaning] = list.children; list.append(ready)
    cleaning.forEach((r, i) => { r.querySelector('small').textContent = 'Being cleaned'; r.lastElementChild.innerHTML = '<b style="font:400 25px var(--serif);color:var(--brick)">' + ['14:30', '15:15'][i] + '</b>' })
    q('.rooms h2').textContent = 'Rooms to chase'; all('.guest .wait').forEach((e, i) => { e.textContent = 'Ready ' + ['14:30', '15:15'][i] })
    for (const g of all('.guest')) { const at = g.querySelector('.at'), when = at.textContent.replace('from ', ''), from = when !== at.textContent
      g.style.height = g.getBoundingClientRect().height + 'px'; g.style.gridTemplateColumns = '138px minmax(0,1fr) 130px'; g.querySelector('.face').remove(); g.prepend(at)
      at.style.cssText = 'font:400 31px/1 var(--serif);display:flex;align-items:baseline;justify-content:flex-end;gap:7px;padding-right:14px'; at.innerHTML = (from ? '<small style="font-size:14px">from</small>' : '') + when
      const s = g.querySelector('.state'); s.style.cssText = 'justify-self:end;padding:5px 12px;border-radius:99px;background:' + (s.classList.contains('wait') ? '#fbe9c4' : '#e3efec') } })()`)
  put(join(out, 'after.png'), await shot()); console.log('lens')
  const finding = (id, severity, axis, title, detail, selector, fix) => ({ id, screen: 'today', viewport: '1440', axis, severity, title, detail, selector, fix, status: 'open' })
  const F = [finding('F1', 'high', 'colour', 'Three buttons shout at once', 'New booking, Print and More are all solid red, so none of them leads.', '.print', 'Keep New booking solid. Give the other two a quiet outline.'), finding('F2', 'medium', 'layout', 'The rooms to clean come last', 'What the front desk has to chase is below a room that is ready.', '.side .rooms', 'List the rooms being cleaned first, with the time they are ready.'), finding('F3', 'low', 'intent', 'Being cleaned doesn’t say until when', 'The time is only in the other column.', '.guest .state.wait', 'Put the time beside it.')]
  const review = () => {
    put(join(run, 'run.json'), { run: RUN, created: '2026-05-14T09:00:00Z', updated: '2026-05-14T09:10:00Z', mode: 'audit', request: 'Review the front desk', stage: 'elicit', steps: ['discover', 'review', 'critique', 'summary'].map((name) => ({ name, status: 'done' })).concat({ name: 'elicit', status: 'running' }), viewports: { desktop: '1440x900', mobile: '390x844' } })
    put(join(run, 'findings.json'), { run: RUN, mode: 'audit', request: 'Review the front desk', screens: [{ id: 'today', name: 'Front desk › Today', route: '/', state: 'default', shots: { 1440: 'shots/today-1440.png' }, works: ['One clear heading', 'Guests are in the order they arrive'] }], findings: F })
    for (const f of ['shots', 'marked', 'marked/clean']) put(join(run, f, 'today-1440.png'), picture)
    put(join(run, 'marked', 'today-1440.json'), F.map(({ id }) => { const [x, y, w, h] = boxes[id]; return { id, x, y, w, h } }))
  }

  start(join(here, '..', 'scripts', 'gallery.mjs'), root, '--port', String(web), '--standalone', '--no-open')
  const at = `http://127.0.0.1:${web}`; await until('the gallery', () => fetch(`${at}/book/data.json`).then((r) => r.ok))
  const post = (path, body) => fetch(`${at}/book/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => { if (!r.ok) throw new Error(await r.text()); return r.json() })
  const today = async () => { await go(`${at}/book#page=today`); await until('the page', () => ev('frame && frame.shown')); await wait(600) }
  const says = (t) => until(t, () => ev(`document.querySelector('.margin').innerText.includes(${JSON.stringify(t)})`), 40000)

  await size(1440, 900); await go(`${at}/book`); await save('cover')

  // Someone marks the page; Loupe redraws it and answers; the next mark is being written.
  const known = `(sel) => { const d = new DOMParser().parseFromString(PAGE, 'text/html'); return Number(d.querySelector(sel).dataset.lp) }`
  const file = join(root, 'book', 'pages', 'today.html'), lp = (sel) => ev(`(${known.replace('PAGE', () => JSON.stringify(readFileSync(file, 'utf8')))})(${JSON.stringify(sel)})`)
  await today()
  await post('marks', { add: { page: 'today', size: '1440x900', note: 'Only New booking should stand out', element: { lp: await lp('.print'), what: 'Button', text: 'Print the list', selector: '.print', chain: [] } } })
  await post('send', {}); await cli('read')
  writeFileSync(file, readFileSync(file, 'utf8').replace('class="print"', 'class="print plain"').replace('class="more"', 'class="more plain"'))
  await cli('done', 'U1', 'Print and More are quiet outlines now, so New booking leads.')
  await today(); await says('Nothing got worse')
  await ev(`(() => { area = ${JSON.stringify(boxes.F2.map((n, i) => n + (i < 2 ? -10 : 20)))}; mode = 'draw'; draw(); tell({ loupe: 'set', mode, marks: marksIn(), area }); margin(); const t = $('write').querySelector('textarea'); t.value = 'Put the rooms that are still being cleaned first'; t.focus() })()`)
  await wait(500); await save('page')
  await ev(`clear(); setMode('use')`); await size(1280, 900); await ev(`(() => { size = '390x844'; fit(); draw() })()`); await wait(600); await save('phone')

  // The same page with what a full review found.
  await post('marks', { remove: 'U1' }); await post('step', { page: 'today', by: -1 }).catch(() => {}); review()
  await size(1440, 900); await today(); await says('Three buttons shout'); await ev(`document.querySelector('.note.found .link').click()`); await wait(700); await save('findings')

  // The same review in the side panel.
  start(join(here, 'panel-host.mjs'), project, String(side)); await until('the panel', () => fetch(`http://127.0.0.1:${side}/`).then((r) => r.ok))
  await size(420, 900, 2)
  for (const t of ['light', 'dark']) { await theme(t); await go(`http://127.0.0.1:${side}/${t === 'light' ? 'light' : ''}`); await until('the findings', () => ev(`!!document.querySelector('.row.open')`)); await wait(900); put(join(out, `panel-${t}.png`), await shot()) }
  console.log('panel')
} finally {
  for (const p of running) p.kill()
  await cdp(port, 'close').catch(() => {}); inn.close(); await wait(400)
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {}
}
process.exit(0)
