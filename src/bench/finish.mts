#!/usr/bin/env node
// Loupe bench — finishing a project: what finish.mjs keeps, what it removes, when it refuses,
// and that clean.mjs leaves other projects and open findings alone. Files, plus one headless
// browser per project for the last part; a temp folder of its own, so nothing real is touched.
//
//   node bench/finish.mjs [--port 9720]      Exit 1 if any check fails.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getRunPayload } from '../scripts/lib/app-data.mjs'
import { reviewsOf } from '../scripts/lib/app-findings.mjs'

interface ToolResult {
  code: number | string | null | undefined
  out: string
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const base = Number(argv.includes('--port') ? argv[argv.indexOf('--port') + 1] : 9720)
const box = mkdtempSync(join(tmpdir(), 'loupe-finish-'))
const temp = join(box, 'temp')
mkdirSync(temp)
const env: NodeJS.ProcessEnv = { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp }
let n = 0
let failed = 0
const check = (name: string, ok: unknown, detail: unknown = ''): void => {
  n++
  if (!ok) failed++
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `  — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}
const tool = (project: string, name: string, ...a: string[]): Promise<ToolResult> =>
  new Promise((done) => execFile(process.execPath, [join(root, 'scripts', name), ...a], { cwd: project, env, encoding: 'utf8' }, (e, out, err) => done({ code: e ? e.code : 0, out: out + err })))
const json = <T = any,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T
const put = (p: string, v: unknown): void => {
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, Buffer.isBuffer(v) || typeof v === 'string' ? v : JSON.stringify(v))
}
// Any bytes do for a picture: what matters is which one was kept.
const pic = (text: string): Buffer => Buffer.from(`png:${text}`)
const finding = (id: string, screen: string, status: string, more: Record<string, unknown> = {}) => ({ id, screen, axis: 'layout', severity: 'medium', title: `${id} on ${screen}`, fix: 'Do it.', evidence: { rubric: 'L1' }, status, ...more })

const A = '20260101-0900-home'
const B = '20260201-0900-home-list'
const C = '20260301-0900-fix'
function sample(name: string) {
  const project = join(box, name)
  const loupe = join(project, '.loupe')
  const run = (id: string, f: string): string => join(loupe, 'runs', id, f)
  put(join(loupe, 'brief.json'), { task: ['polish'] })
  put(join(loupe, 'references', 'ref', 'ref.json'), { name: 'Ref' })
  // The oldest: home (seen again later) and a screen only it saw, with drawings.
  put(run(A, 'run.json'), { run: A, mode: 'audit', request: 'home', stage: 'done', url: 'http://me:pw@localhost:5173/?token=SECRET#/x', viewports: { desktop: '1440x900', mobile: '390x844' } })
  put(run(A, 'scope.md'), `# Scope\n- [ ] home · Home · cdp nav "/?session_key=SECRET"\n- [x] about · About · cdp nav "/about"\n`)
  put(run(A, 'findings.json'), {
    run: A,
    screens: [
      { id: 'home', name: 'Home', shots: {} },
      { id: 'about', name: 'About', route: '/about', shots: {} },
    ],
    findings: [finding('F1', 'home', 'open'), finding('F2', 'about', 'open', { shot: 'states/x.png' }), finding('F3', 'about', 'fixed'), finding('F4', 'home', 'open')],
  })
  put(run(A, 'feedback.json'), { updated: '2026-01-02T00:00:00Z', marks: [], verdicts: { F4: { decision: 'deny', note: 'brand style', at: '2026-01-02T00:00:00Z' } } })
  put(run(A, 'states/x.png'), pic('evidence'))
  put(run(A, 'states/about-sheet-1440.png'), pic('sheet'))
  for (const f of ['home-1440', 'home-390', 'about-1440', 'about-scroll-1440-page-01']) put(run(A, `shots/${f}.png`), pic(`A ${f}`))
  put(run(A, 'marked/about-1440.png'), pic('drawn'))
  put(run(A, 'marked/clean/about-1440.png'), pic('bare'))
  // An older run has no bare copy: the plain picture stands in, when it is the same view.
  put(run(A, 'marked/about-390.png'), pic('drawn'))
  put(run(A, 'marked/about-390.json'), [{ id: 'F2', x: 1, y: 2, w: 3, h: 4 }])
  put(run(A, 'shots/about-390.png'), pic('A about-390'))
  put(run(A, 'marked/about-1440.json'), [{ id: 'F2', x: 1, y: 2, w: 3, h: 4 }, { id: 'F3', x: 9, y: 9, w: 9, h: 9 }])
  // Newer: home again, with the same ids for other things, fixed in two cycles at one size.
  put(run(B, 'run.json'), { run: B, mode: 'polish', request: 'home and list', stage: 'done', updated: '2026-02-01T10:00:00Z', viewports: { sizes: ['1440x900', '390x844'] } })
  put(run(B, 'findings.json'), {
    run: B,
    screens: [
      { id: 'home', name: 'Home page', shots: {} },
      { id: 'home-list', name: 'List', shots: {} },
    ],
    findings: [finding('F1', 'home', 'fixed'), finding('F2', 'home', 'approved'), finding('F3', 'home-list', 'open')],
  })
  put(run(B, 'changes.json'), { files: [{ path: 'src/home.css', why: 'spacing', findings: ['F1'] }] })
  put(run(B, 'decisions.json'), { approved: ['F1'], declined: [], direction: { id: 'A', summary: 'quiet' }, answers: [{ question: 'F2 (gallery)', answer: 'approve: soon' }] })
  for (const f of ['home-1440', 'home-c1-1440', 'home-c10-1440', 'home-c2-1440', 'home-list-1440']) put(run(B, `shots/${f}.png`), pic(`B ${f}`))
  // The newest: one quick fix. It says nothing about the rest of home.
  put(run(C, 'run.json'), { run: C, mode: 'fix', request: 'one thing', stage: 'done' })
  put(run(C, 'findings.json'), { run: C, screens: [{ id: 'home', name: 'Home', shots: {} }], findings: [finding('F1', 'home', 'fixed')] })
  return { project, loupe, run }
}

try {
  // ---- 1 · it only looks, until told
  const one = sample('one')
  const before = (): string => readdirSync(join(one.loupe, 'runs')).sort().join()
  let r = await tool(one.project, 'finish.mjs')
  check('without --yes nothing changes', r.code === 0 && before() === [A, B, C].join() && r.out.includes('add --yes'), r)
  check('it says what goes, and names what a newer review replaced', r.out.includes('3 run folders') && r.out.includes(`drop    ${A} F1, reviewed again in ${B}`), r.out)
  check('and which pictures are older than the last change', /capture again first:.*home at 390/.test(r.out) && !/first:.*home at 1440/.test(r.out), r.out)

  // ---- 2 · finished
  r = await tool(one.project, 'finish.mjs', '--yes')
  const ids = readdirSync(join(one.loupe, 'runs'))
  const id = ids[0]
  const out = join(one.loupe, 'runs', id ?? '')
  check('one run is left, called finished', r.code === 0 && ids.length === 1 && /^\d{8}-\d{4}-finished$/.test(id), r)
  const doc = json<any>(join(out, 'findings.json'))
  const of = (run: string, was: string) => doc.findings.find((f: any) => f.was.run === run && f.was.id === was)
  const shot = (f: string): string | null => {
    try {
      return readFileSync(join(out, 'shots', f), 'utf8')
    } catch {
      return null
    }
  }
  check(
    'the newest picture at each size: cycle 10 over 2, and an older run where there is no newer',
    shot('home-1440.png') === 'png:B home-c10-1440' && shot('home-390.png') === 'png:A home-390' && shot('about-1440.png') === 'png:A about-1440',
    readdirSync(join(out, 'shots')),
  )
  check('a screen whose id starts like another keeps its own', shot('home-list-1440.png') === 'png:B home-list-1440' && Object.keys(doc.screens.find((s: any) => s.id === 'home').shots).join() === '390,1440')
  check('every finding has one id', new Set(doc.findings.map((f: any) => f.id)).size === doc.findings.length && doc.findings.length === 7, doc.findings.map((f: any) => [f.id, f.was]))
  check('open, approved, fixed and declined keep their state', of(A, 'F2').status === 'open' && of(B, 'F2').status === 'approved' && of(B, 'F1').status === 'fixed' && of(A, 'F4').status === 'declined')
  check('a no keeps its reason', of(A, 'F4').declinedWhy === 'brand style')
  check('what a newer review replaced is gone', !of(A, 'F1'))
  const drawn = json<any[]>(join(out, 'marked', 'about-1440.json'))
  check('open findings stay drawn, under their new id, on a picture without the old numbers', drawn.length === 1 && drawn[0].id === of(A, 'F2').id && readFileSync(join(out, 'marked', 'about-1440.png'), 'utf8') === 'png:bare', drawn)
  check('also where only the plain picture is left', readFileSync(join(out, 'marked', 'about-390.png'), 'utf8') === 'png:A about-390')
  check('evidence and component sheets come along', readFileSync(join(out, of(A, 'F2').shot), 'utf8') === 'png:evidence' && existsSync(join(out, 'states', 'about-sheet-1440.png')))
  const dec = json<any>(join(out, 'decisions.json'))
  check('direction, answers and changed files too, with the new ids', dec.direction.id === 'A' && dec.answers[0].question === `${of(B, 'F2').id} (gallery)` && json<any>(join(out, 'changes.json')).files[0].findings[0] === of(B, 'F1').id, dec)
  const everything = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => readFileSync(join(e.parentPath, e.name), 'utf8'))
    .join('')
  check('how to reach each screen, without tokens or passwords', readFileSync(join(out, 'scope.md'), 'utf8').includes('cdp nav "/about"') && !everything.includes('SECRET') && !everything.includes('me:pw'))
  check('finished.md says what is open and what was turned down', /Still open[\s\S]*Turned down[\s\S]*brand style/.test(readFileSync(join(out, 'finished.md'), 'utf8')))
  check('the report is built, and the findings are valid', existsSync(join(out, 'report.html')) && (await tool(one.project, 'validate.mjs', join(out, 'findings.json'))).out.includes('0 errors, 0 warnings'), (await tool(one.project, 'validate.mjs', join(out, 'findings.json'))).out)
  check('brief and references stay', existsSync(join(one.loupe, 'brief.json')) && existsSync(join(one.loupe, 'references', 'ref', 'ref.json')))

  // ---- 3 · what comes after reads it
  const panel = getRunPayload({ root: one.loupe })
  check('the side panel opens it, with a picture of every screen', panel.run?.id === id && panel.run.screens.length === 3 && panel.run.screens.every((s) => s.images.length), panel.run?.screens.map((s) => [s.id, s.images.length]))
  const unanswered = panel.run!.findings.filter((f) => !panel.run!.feedback.verdicts[f.id])
  check('which asks only about what is open, first', unanswered.length === 2 && unanswered.every((f, i) => f.status === 'open' && panel.run!.findings[i] === f), panel.run!.findings.map((f) => [f.id, f.status]))
  const seen = reviewsOf(one.loupe, { url: 'http://x/', screens: doc.screens.map((s: any) => ({ id: s.id })) } as Parameters<typeof reviewsOf>[1])
  check('the app board shows the open ones', seen.get('about')?.open.length === 1 && seen.get('home')?.open.length === 1)
  check('finishing twice changes nothing', (await tool(one.project, 'finish.mjs', '--yes')).out.includes('already finished') && readdirSync(join(one.loupe, 'runs')).join() === id)
  const later = '29990101-0900-later'
  put(join(one.loupe, 'runs', later, 'run.json'), { run: later, mode: 'audit', stage: 'done' })
  put(join(one.loupe, 'runs', later, 'findings.json'), { run: later, screens: [{ id: 'about', name: 'About', shots: {} }], findings: [finding('F1', 'about', 'open')] })
  put(join(one.loupe, 'runs', later, 'shots', 'about-1440.png'), pic('later'))
  await tool(one.project, 'finish.mjs', '--yes')
  const again = json<any>(join(one.loupe, 'runs', readdirSync(join(one.loupe, 'runs'))[0], 'findings.json'))
  check(
    'finishing after more work folds the last one in',
    readdirSync(join(one.loupe, 'runs')).length === 1 &&
      again.screens.length === 3 &&
      again.findings.some((f: any) => f.declinedWhy === 'brand style' && f.was.run === A) &&
      again.findings.filter((f: any) => f.screen === 'about' && f.status === 'open').length === 1,
    again.findings.map((f: any) => [f.id, f.screen, f.status]),
  )

  // ---- 4 · it refuses to lose something
  const two = sample('two')
  put(two.run(B, 'feedback.json'), { updated: '2026-02-02T00:00:00Z', submittedAt: '2026-02-02T00:00:00Z', marks: [{ id: 'U1', at: '2026-02-02T00:00:00Z' }], verdicts: {} })
  r = await tool(two.project, 'finish.mjs', '--yes')
  check('answers that were not applied stop it', r.code === 1 && r.out.includes("hasn't applied") && readdirSync(join(two.loupe, 'runs')).length === 3, r)
  await tool(two.project, 'feedback.mjs', 'ack', join(two.loupe, 'runs', B))
  put(two.run(C, 'run.json'), { run: C, mode: 'fix', stage: 'fix', steps: [{ name: 'fix', status: 'running' }], updated: new Date().toISOString() })
  r = await tool(two.project, 'finish.mjs', '--yes')
  check('so does a run being worked on', r.code === 1 && r.out.includes('still being worked on'), r)
  put(two.run(C, 'run.json'), { run: C, mode: 'fix', stage: 'done' })
  put(two.run(C, 'findings.json'), '{ broken')
  r = await tool(two.project, 'finish.mjs', '--yes')
  check('and findings that cannot be read', r.code === 1 && r.out.includes("can't be read"), r)
  put(two.run(C, 'findings.json'), { run: C, screens: [{ id: 'home' }], findings: [{ id: 'F1', screen: 'home', title: 'no axis', status: 'open' }] })
  r = await tool(two.project, 'finish.mjs', '--yes')
  check('a copy that is not right removes nothing, and leaves no half', r.code === 1 && readdirSync(join(two.loupe, 'runs')).length === 3 && !readdirSync(two.loupe).some((f) => f.startsWith('finishing')), r)
  check('a folder that is no .loupe is refused', (await tool(two.project, 'finish.mjs', two.project, '--yes')).code === 2)

  // ---- 5 · clean
  const three = sample('three')
  r = await tool(three.project, 'clean.mjs', '.loupe', '--keep', '1')
  check('clean keeps old runs with open findings', readdirSync(join(three.loupe, 'runs')).length === 3 && r.out.includes(`kept ${A}`), r)
  await tool(three.project, 'finish.mjs', '--yes')
  await tool(three.project, 'clean.mjs', '.loupe', '--all')
  check('and a finished project, even with --all', readdirSync(join(three.loupe, 'runs')).length === 1)

  const cdp = (project: string, port: number, ...a: string[]) => tool(project, 'cdp.mjs', '--port', String(port), ...a)
  const there = (port: number): Promise<boolean> => fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false)
  const opened = await Promise.all(([
    [one, base],
    [two, base + 1],
  ] as const).map(([p, port]) => cdp(p.project, port, 'launch', 'about:blank', '--headless')))
  if (opened.some((o) => o.code)) check('two browsers open', false, opened)
  else {
    r = await tool(one.project, 'clean.mjs', '.loupe', '--processes')
    check('clean closes its own browser and leaves the other project’s', !(await there(base)) && (await there(base + 1)) && r.out.includes(`left open: the browser on port ${base + 1}`), r)
    r = await cdp(two.project, base + 1, 'close')
    check('close says closed once it is', r.code === 0 && r.out.includes('closed') && !(await there(base + 1)), r)
  }
} catch (e) {
  check('ran to the end', false, e instanceof Error ? e.stack : String(e))
} finally {
  for (const p of [base, base + 1]) await tool(box, 'cdp.mjs', '--port', String(p), 'close')
  try {
    rmSync(box, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  } catch {}
}
console.log(`\nfinish: ${n - failed} of ${n} checks passed`)
process.exit(failed ? 1 : 0)
