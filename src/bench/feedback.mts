#!/usr/bin/env node
// Loupe bench — the gallery's feedback flow, end to end, deterministic.
//
//   node bench/feedback.mjs [--port 9446] [--serve 4592] [--gallery <a free one>] [--keep] [--agent [--model <id>]]
//
// Builds a sample run from the settings fixture (real shots, a real `cdp mark`),
// serves it with scripts/gallery.mjs on its own port, and drives the gallery in
// a headless browser on its own DevTools port with real input
// (Input.dispatchMouseEvent / Input.insertText):
//   · Annotate → drag a box on the marked image → type a note → kind "issue" → Save (U1)
//   · Approve F1 · Deny F2 with a note · bulk "Deny all low" (F3)
// Then asserts feedback.json against docs/pipeline.md §User feedback, reloads
// and asserts U1 and the verdicts re-render, and that the feedback endpoint
// refuses a cross-origin POST (403), an unknown run (404) and an oversized body (413).
//
// --agent (costs model tokens, ~$1–3): then runs a real `claude -p` session in
// the sample project — "continue this run from Elicit, autonomously" — and
// asserts Loupe acted on the feedback: F1 approved, F2/F3 declined, U1 became
// an approved finding (source "user", userMark "U1"), validate.mjs passes, the
// session asked nothing the feedback had answered and said it used it.
//
// --keep leaves the sample project (printed) instead of deleting it.
// Exit 1 if any check fails.
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { serveFixtures } from './serve.mjs'
import { connect, loaded, wait } from '../scripts/lib/cdp-connect.mjs'
import type { CdpConnection } from '../scripts/lib/cdp-connect.mjs'
import { freePort } from '../scripts/lib/quiet-tab.mjs'

interface CheckResult {
  name: string
  pass: boolean
  note: string
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const scripts = join(root, 'scripts')
const args = process.argv.slice(2)
const opt = <T extends string | number,>(n: string, d: T): string | T => (args.includes(`--${n}`) ? (args[args.indexOf(`--${n}`) + 1] ?? d) : d)
const port = Number(opt('port', 9446))
const serve = Number(opt('serve', 4592))
const galleryPort = Number(opt('gallery', await freePort()))
const keep = args.includes('--keep') || args.includes('--agent')
const agent = args.includes('--agent')
const model = String(opt('model', ''))
const exec = promisify(execFile)

const results: CheckResult[] = []
const check = (name: string, pass: unknown, note = ''): void => {
  results.push({ name, pass: !!pass, note })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note && !pass ? `  — ${note}` : ''}`)
}
const cdp = (...a: string[]) => exec('node', [join(scripts, 'cdp.mjs'), '--port', String(port), ...a], { cwd: here, encoding: 'utf8' })

// ------------------------------------------------------------------ the sample run
const project = mkdtempSync(join(tmpdir(), 'loupe-feedback-'))
process.env.LOUPE_ORCA_STATE = join(project, 'orca.json') // never point Orca's panel at the sample
const id = '20261214-0900-feedback'
const runDir = join(project, '.loupe', 'runs', id)
for (const d of ['shots', 'marked']) mkdirSync(join(runDir, d), { recursive: true })

const server = await serveFixtures(serve)
let gallery: ChildProcess | null = null
let conn: CdpConnection | null = null
try {
  await cdp('launch', 'about:blank', '--headless')
  await cdp('nav', `http://127.0.0.1:${serve}/settings.html`)
  await cdp('shot', join(runDir, 'shots', 'settings-1440.png'), '1440x900')
  await cdp('shot', join(runDir, 'shots', 'settings-390.png'), '390x844')

  const now = new Date().toISOString().slice(0, 19)
  writeFileSync(
    join(runDir, 'run.json'),
    JSON.stringify(
      {
        run: id,
        created: now,
        mode: 'audit',
        request: 'have a look at the workspace settings page',
        autonomous: false,
        url: `http://127.0.0.1:${serve}/settings.html`,
        viewports: { desktop: '1440x900', mobile: '390x844' },
        stage: 'summary',
        steps: [
          { name: 'discover', status: 'done', note: '1 screen' },
          { name: 'review', status: 'done', note: '1 screen · 2 widths' },
          { name: 'critique', status: 'done', note: '3 findings' },
          { name: 'summary', status: 'done', note: 'report.html' },
          { name: 'elicit', status: 'pending', note: 'you choose what to fix' },
        ],
        tips: [],
        updated: now,
      },
      null,
      2,
    ),
  )
  writeFileSync(join(runDir, 'scope.md'), `- [x] settings · Settings › Workspace · route: /settings.html · how to reach: cdp nav http://127.0.0.1:${serve}/settings.html · primary\n`)
  const findingsFile = join(runDir, 'findings.json')
  writeFileSync(
    findingsFile,
    JSON.stringify(
      {
        run: id,
        mode: 'audit',
        request: 'have a look at the workspace settings page',
        screens: [{ id: 'settings', name: 'Settings › Workspace', route: '/settings.html', state: 'default', shots: { 1440: 'shots/settings-1440.png', 390: 'shots/settings-390.png' }, scroll: [], works: [] }],
        findings: [
          { id: 'F1', screen: 'settings', viewport: '1440', axis: 'dead', severity: 'high', title: '“Reset everything” clears every field with no confirm or undo', detail: 'One click empties the form.', selector: 'button.danger', shot: 'shots/settings-1440.png', fix: 'Ask to confirm, or offer undo.', evidence: { rubric: 'D7' }, status: 'open' },
          { id: 'F2', screen: 'settings', viewport: '1440', axis: 'a11y', severity: 'medium', title: 'Hint text is below 4.5:1 contrast', detail: 'The grey hint under each label is hard to read.', selector: '.hint', shot: 'shots/settings-1440.png', fix: 'Use the secondary text colour.', evidence: { rubric: 'A1', source: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html', measured: '3.1:1' }, status: 'open' },
          { id: 'F3', screen: 'settings', viewport: '1440', axis: 'typography', severity: 'low', title: '“WORKSPACE NAME” is the only label in capitals', detail: 'Every other label is sentence case.', selector: 'label.caps', shot: 'shots/settings-1440.png', fix: 'Drop text-transform: uppercase.', evidence: { rubric: 'T5' }, status: 'open' },
        ],
      },
      null,
      2,
    ),
  )
  await cdp('mark', findingsFile, 'settings', join(runDir, 'marked', 'settings-1440.png'), '1440x900')
  const v = await exec('node', [join(scripts, 'validate.mjs'), findingsFile], { encoding: 'utf8' }).then((r) => r.stdout, (e: { stdout?: unknown }) => String(e.stdout))
  check('sample run: findings valid and marked', /^valid/m.test(v) && existsSync(join(runDir, 'marked', 'settings-1440.png')), v.trim())

  // ------------------------------------------------------------------ the gallery on its own port
  const gal = spawn(process.execPath, [join(scripts, 'gallery.mjs'), join(project, '.loupe'), '--port', String(galleryPort), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] })
  gallery = gal
  await new Promise<void>((ok, fail) => {
    let out = ''
    const t = setTimeout(() => fail(new Error(`gallery did not start: ${out}`)), 10000)
    gal.stdout.on('data', (d) => {
      out += d
      if (/loupe gallery:/.test(out)) {
        clearTimeout(t)
        ok()
      }
    })
    gal.stderr.on('data', (d) => (out += d))
    gal.on('exit', (c) => fail(new Error(`gallery exited ${c}: ${out}`)))
  })
  const base = `http://127.0.0.1:${galleryPort}`
  const runUrl = `${base}/run/${id}/`

  const c = await connect({ port })
  conn = c
  await c.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  const open = async (url: string): Promise<void> => {
    await c.call('Page.navigate', { url })
    await wait(300)
    await loaded(c)
    await c.evaluate(`new Promise(r => { const i = document.querySelector('.viewer .row a.shot img'); if (!i || i.complete) r(true); else i.onload = () => r(true) })`)
  }
  await open(runUrl)

  const rect = (sel: string): Promise<Box | null> =>
    c.evaluate<Box | null>(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
  const mouse = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    c.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra })
  const click = async (sel: string): Promise<void> => {
    const r = await rect(sel)
    if (!r) throw new Error(`nothing matches ${sel}`)
    await wait(50)
    const x = r.x + r.w / 2
    const y = r.y + r.h / 2
    await c.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 })
    await mouse('mousePressed', x, y)
    await mouse('mouseReleased', x, y)
    await wait(80)
  }
  const type = async (text: string): Promise<void> => {
    await c.call('Input.insertText', { text })
    await wait(50)
  }
  const until = async (expr: string, ms = 4000): Promise<boolean> => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await c.evaluate(expr).catch(() => false)) return true
      await wait(100)
    }
    return false
  }

  // 1 · a mark: Annotate, drag a box on the marked image, a note, "issue", Save
  const fitWidth = (await rect('#screen-settings .viewer .row a.shot img'))!.w
  await c.evaluate(`document.querySelector('#screen-settings .zoom-controls [aria-label="Zoom in"]').click()`)
  const zoomed = await until(`document.querySelector('#screen-settings .viewer').dataset.zoom === '125'`)
  const zoomWidth = (await rect('#screen-settings .viewer .row a.shot img'))!.w
  await c.evaluate(`document.querySelector('#screen-settings .viewer .row a.shot').dispatchEvent(new WheelEvent('wheel',{deltaY:-80,ctrlKey:true,bubbles:true,cancelable:true}))`)
  const wheelZoomed = await until(`Number(document.querySelector('#screen-settings .viewer').dataset.zoom) > 125`)
  await c.evaluate(`document.querySelector('#screen-settings .viewer').dispatchEvent(new KeyboardEvent('keydown',{key:'0',bubbles:true,cancelable:true}))`)
  await click('#screen-settings .ann')
  check('preview zoom matches the other pages and Annotate turns on', zoomed && wheelZoomed && zoomWidth > fitWidth && await c.evaluate(`document.querySelector('#screen-settings .viewer').dataset.zoom === '100' && document.body.classList.contains('annotating')`))
  const img = (await rect('#screen-settings .viewer .row a.shot img'))!
  const nat = await c.evaluate<{ w: number; h: number }>(`(() => { const i = document.querySelector('#screen-settings .viewer .row a.shot img'); return { w: Number(i.getAttribute('width')) || i.naturalWidth, h: Number(i.getAttribute('height')) || i.naturalHeight } })()`)
  const k = nat.w / img.w
  const want: Box = { x: 380, y: 186, w: 680, h: 52 } // image pixels
  const from = { x: img.x + want.x / k, y: img.y + want.y / k }
  const to = { x: img.x + (want.x + want.w) / k, y: img.y + (want.y + want.h) / k }
  await c.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none', buttons: 0 })
  await mouse('mousePressed', from.x, from.y)
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8)
  await mouse('mouseReleased', to.x, to.y)
  check('dragging opens the note popover', await until(`!!document.querySelector('.pop textarea') && document.activeElement === document.querySelector('.pop textarea')`))
  await type('Too much space here')
  await click('.pop .seg button:nth-child(1)')
  check('kind "issue" chosen', await c.evaluate(`document.querySelector('.pop .seg button[aria-checked=true]')?.textContent === 'issue'`))
  await click('.pop button.pri')
  check('U1 drawn on the image', await until(`!!document.querySelector('#screen-settings .viewer .row .um[data-u="U1"]')`))

  // 2 · verdicts: approve F1, deny F2 with a note, bulk "Deny all low"
  await click('#F1 .vd button[data-v=approve]')
  await click('#F2 .vd button[data-v=deny]')
  await click('#F2 .vd input.vn')
  await type('intentional — brand grey')
  const bulk = await c.evaluate<boolean>(`(() => { const b = [...document.querySelectorAll('#screen-settings .bulk button')].find(b => b.textContent === 'Deny all low'); if (!b) return false; b.id = 'bulk-deny-low'; return true })()`)
  check('bulk action "Deny all low" offered', bulk)
  if (bulk) await click('#bulk-deny-low')
  const fbFile = join(runDir, 'feedback.json')
  const saved = await until(`document.querySelector('.yours .st')?.textContent === 'saved'`, 5000)
  await wait(400)
  check('the page says saved', saved, await c.evaluate<string>(`document.querySelector('.yours .st')?.textContent ?? ''`))

  // 3 · feedback.json matches the contract
  let fb: any = null
  try {
    fb = JSON.parse(readFileSync(fbFile, 'utf8'))
  } catch {}
  check('feedback.json written in the run folder', !!fb)
  const isoOk = (s: unknown): boolean => typeof s === 'string' && !Number.isNaN(Date.parse(s)) && /T.*Z$/.test(s)
  check('feedback.json: only updated, marks, verdicts', fb && Object.keys(fb).sort().join() === 'marks,updated,verdicts' && isoOk(fb.updated), JSON.stringify(Object.keys(fb ?? {})))
  const m = fb?.marks?.[0]
  check('mark U1: id, screen, viewport, image', fb?.marks?.length === 1 && m.id === 'U1' && m.screen === 'settings' && m.viewport === '1440' && m.image === 'marked/settings-1440.png', JSON.stringify(m))
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 3
  check('mark U1: box in image pixels of the dragged area', m && (['x', 'y', 'w', 'h'] as const).every((coord) => Number.isInteger(m.box[coord]) && near(m.box[coord], want[coord])), JSON.stringify(m?.box))
  check('mark U1: kind issue, the typed note, a time', m && m.kind === 'issue' && m.note === 'Too much space here' && isoOk(m.at) && Object.keys(m).sort().join() === 'at,box,id,image,kind,note,screen,viewport', JSON.stringify(m))
  const vd: Record<string, any> = fb?.verdicts ?? {}
  check(
    'verdicts: F1 approve, F2 deny with note, F3 deny (bulk)',
    Object.keys(vd).sort().join() === 'F1,F2,F3' &&
      vd.F1.decision === 'approve' &&
      vd.F1.note === '' &&
      vd.F2.decision === 'deny' &&
      vd.F2.note === 'intentional — brand grey' &&
      vd.F3.decision === 'deny' &&
      Object.values(vd).every((x) => isoOk(x.at) && Object.keys(x).sort().join() === 'at,decision,note'),
    JSON.stringify(vd),
  )
  const v2 = await exec('node', [join(scripts, 'validate.mjs'), findingsFile], { encoding: 'utf8' }).then((r) => r.stdout, (e: { stdout?: unknown }) => String(e.stdout))
  check('validate accepts the run with its feedback (no warnings)', /^valid — 3 findings, 0 errors, 0 warnings/m.test(v2), v2.trim())

  // 4 · reload: everything re-renders from feedback.json
  await open(runUrl)
  const after = await c.evaluate<{ u1: boolean; list: string; f1: boolean; f2: boolean; f3: boolean; summary: string }>(`(() => {
    const p = (s) => document.querySelector(s)?.getAttribute('aria-pressed')
    return {
      u1: !!document.querySelector('#screen-settings .viewer .row .um[data-u="U1"]'),
      list: document.querySelector('#screen-settings .yours-list li[data-u="U1"]')?.textContent ?? '',
      f1: document.getElementById('F1').classList.contains('approved') && p('#F1 .vd button[data-v=approve]') === 'true',
      f2: document.getElementById('F2').classList.contains('denied') && p('#F2 .vd button[data-v=deny]') === 'true' && document.querySelector('#F2 .vd input.vn').value === 'intentional — brand grey',
      f3: document.getElementById('F3').classList.contains('denied'),
      summary: document.querySelector('.yours')?.textContent ?? '' } })()`)
  check('after reload: U1 on the image and in "Your marks"', after.u1 && /U1.*issue.*Too much space here/.test(after.list), JSON.stringify(after))
  check('after reload: F1 approved, F2 denied with its note, F3 denied', after.f1 && after.f2 && after.f3, JSON.stringify(after))
  check('after reload: summary counts', /1 approved, 2 denied, 1 mark of yours/.test(after.summary), after.summary)

  // 5 · the endpoint's guards
  const post = (path: string, body: string, headers: Record<string, string> = {}): Promise<number> =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }).then((r) => r.status)
  const before = readFileSync(fbFile, 'utf8')
  check('cross-origin POST → 403', (await post(`/run/${id}/feedback`, JSON.stringify({ marks: [], verdicts: {} }), { origin: 'http://evil.example' })) === 403)
  check('unknown run id → 404', (await post('/run/no-such-run/feedback', JSON.stringify({ marks: [], verdicts: {} }))) === 404)
  check('body over 256 kB → 413', (await post(`/run/${id}/feedback`, JSON.stringify({ marks: [], verdicts: {}, pad: 'x'.repeat(300 * 1024) }))) === 413)
  check('refused POSTs left feedback.json alone', readFileSync(fbFile, 'utf8') === before)
} catch (e) {
  check('feedback flow ran to the end', false, e instanceof Error ? (e.stack ?? e.message) : String(e))
} finally {
  conn?.close()
  await cdp('close').catch(() => {})
  gallery?.kill()
  server.close()
}

// ------------------------------------------------------------------ Loupe acts on it (real session)
if (agent && results.every((r) => r.pass)) {
  const claudeExe = (() => {
    const names = process.platform === 'win32' ? ['claude.exe'] : ['claude']
    for (const d of (process.env.PATH ?? '').split(delimiter)) for (const n of names) if (d && existsSync(join(d, n))) return join(d, n)
    return 'claude'
  })()
  const runRel = `.loupe/runs/${id}`
  const prompt = `/loupe:look continue run ${id} (${runRel}) from Elicit, autonomously — don't ask me anything. I've already given my feedback in the gallery.`
  const claudeArgs = ['-p', prompt, '--plugin-dir', root, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--add-dir', runDir, '--allowedTools', 'Read Glob Grep Write Edit Skill Bash(node:*)']
  if (model) claudeArgs.push('--model', model)
  console.log(`\n→ claude -p in ${project}: ${prompt}`)
  const out = await new Promise<string>((done) => {
    const child = spawn(claudeExe, claudeArgs, { cwd: project, shell: !claudeExe.endsWith('.exe') && process.platform === 'win32' })
    let s = ''
    child.stdout.on('data', (d) => (s += d))
    child.on('error', (e) => done(s + `\n{"type":"error","message":${JSON.stringify(e.message)}}`))
    child.on('close', () => done(s))
  })
  let meta: { result?: unknown; total_cost_usd?: number; num_turns?: number } = {}
  const tools: string[] = []
  for (const line of out.split(/\r?\n/)) {
    let ev: any
    try {
      ev = JSON.parse(line)
    } catch {
      continue
    }
    if (ev.type === 'result') meta = ev
    for (const c of ev.message?.content ?? []) if (c.type === 'tool_use') tools.push(`${c.name} ${JSON.stringify(c.input).slice(0, 300)}`)
  }
  writeFileSync(join(project, 'session.json'), JSON.stringify({ result: meta.result ?? '', cost: meta.total_cost_usd ?? null, turns: meta.num_turns ?? null, tools }, null, 2))
  const text = String(meta.result ?? '')
  console.log(`  session: ${meta.num_turns ?? '?'} turns · $${(meta.total_cost_usd ?? 0).toFixed(2)}`)
  let data: any = null
  try {
    data = JSON.parse(readFileSync(join(runDir, 'findings.json'), 'utf8'))
  } catch {}
  const by: Record<string, any> = Object.fromEntries((data?.findings ?? []).map((f: any) => [f.id, f]))
  check('agent: F1 approved (verdict approve)', by.F1?.status === 'approved', by.F1?.status)
  check('agent: F2 and F3 declined (verdict deny)', by.F2?.status === 'declined' && by.F3?.status === 'declined', `${by.F2?.status} ${by.F3?.status}`)
  const u = (data?.findings ?? []).find((f: any) => f.userMark === 'U1')
  check('agent: U1 became an approved finding, source "user"', u && u.source === 'user' && u.status === 'approved' && /^F\d+$/.test(u.id) && u.id !== 'F1' && u.id !== 'F2' && u.id !== 'F3' && u.severity === 'medium', JSON.stringify(u))
  const v = await exec('node', [join(scripts, 'validate.mjs'), join(runDir, 'findings.json')], { encoding: 'utf8' }).then((r) => r.stdout, (e: { stdout?: unknown }) => String(e.stdout))
  check('agent: validate passes', /^valid/m.test(v), v.trim())
  let dec: any = null
  try {
    dec = JSON.parse(readFileSync(join(runDir, 'decisions.json'), 'utf8'))
  } catch {}
  check('agent: decisions.json records the verdicts', dec && dec.approved?.includes('F1') && dec.declined?.includes('F2') && dec.declined?.includes('F3'), JSON.stringify(dec))
  const standing = existsSync(join(project, '.loupe', 'decisions.json')) ? readFileSync(join(project, '.loupe', 'decisions.json'), 'utf8') : ''
  check('agent: a deny stays a verdict, not a standing rule', !/brand grey/i.test(standing), standing.slice(0, 200))
  const asked = tools.filter((t) => /^AskUserQuestion/.test(t))
  const reAsk = text.split(/\n/).filter((l) => /\?\s*$/.test(l) && /\b(F[123]|U1)\b/.test(l))
  check('agent: asked nothing it had been told', !asked.length && !reAsk.length, [...asked, ...reAsk].join(' | '))
  check('agent: said it used the gallery feedback', /\bgallery\b/i.test(text) && /feedback|verdict|mark/i.test(text) && /\bU1\b|\b(1|one|your) mark\b/i.test(text), text.slice(0, 400))
  console.log(`  project kept: ${project}`)
}

const passed = results.filter((r) => r.pass).length
console.log(`\nfeedback: ${passed}/${results.length} checks pass${keep ? `\nsample project: ${project}` : ''}`)
if (!keep) rmSync(project, { recursive: true, force: true })
if (passed !== results.length) process.exitCode = 1
