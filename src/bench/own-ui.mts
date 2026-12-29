#!/usr/bin/env node
// Loupe's own UI, in every state worth seeing, each at an address: what .loupe/app.json lists,
// for the app board and for running Loupe on Loupe.
//
//   node --watch bench/own-ui.mjs [port]         (default 4720; anew at each change to a script)
//
//   /panel?state=<name>[&theme=light]   the side panel in a stand-in Orca, answered by the real
//                                       worker, on a made-up project per state
//   anything else                       the real gallery on the first of those projects
//
// The projects are written anew in <temp>/loupe/own-ui-<port> at each start; nothing of a real
// project is shown or changed. Pages are read from disk on every load, so an edit needs a reload.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

interface StateEntry {
  root: string
  then?: string
  down?: boolean
  handlers?: Record<string, (input?: any) => Promise<unknown>>
}

interface ProjectOptions {
  findings?: any[]
  stage?: string
  request?: string
  mode?: string
  feedback?: Record<string, unknown>
  marked?: boolean
  screens?: any[] | null
  plan?: { name: string; status: string; note: string }[]
  after?: boolean
  id?: string
}

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.argv[2] ?? 4720)
if (!Number.isInteger(port) || port < 1) {
  console.error('usage: own-ui.mjs [port]')
  process.exit(2)
}
const home = join(tmpdir(), 'loupe', `own-ui-${port}`)
rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
mkdirSync(home, { recursive: true })
process.env.LOUPE_ORCA_STATE = join(home, 'orca.json')
const lib = await import('../scripts/lib/orca.mjs')
const { createHandlers } = await import('../orca/worker.mjs')
const { createGalleryServer } = await import('../scripts/gallery.mjs')
const book = await import('../scripts/lib/book.mjs')
const { approve, noteMatch, takeBuild } = await import('../scripts/lib/book-plan.mjs')

// ---- the made-up project: the repo's example review of bench/fixtures/settings.html
const example = JSON.parse(readFileSync(join(repo, 'assets', 'examples', 'findings.json'), 'utf8')) as { findings: any[]; screens: any[] }
const BOXES: Record<string, [number, number, number, number]> = { F1: [820, 676, 136, 42], F2: [986, 608, 76, 27], F3: [1040, 551, 22, 22], F4: [776, 250, 286, 42], F5: [378, 386, 128, 25], F6: [378, 183, 127, 22], F7: [378, 300, 684, 76] }
const at = '2026-12-20T10:00:00.000Z'
const RUN = '20261220-1000-settings'
const picture = (name: string): string => join(repo, 'assets', 'examples', name)
const put = (file: string, value: unknown): void => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2))
}
const copy = (from: string, to: string): void => {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
const resets = new Map<string, (() => void)[]>()
const steps = (now: string, notes: Record<string, string> = {}) => {
  const all = ['discover', 'review', 'critique', 'summary', 'elicit', 'fix']
  const i = all.indexOf(now)
  return all.map((name, n) => ({ name, status: i < 0 || n < i ? 'done' : n === i ? 'running' : 'pending', note: notes[name] ?? '' }))
}

function project(name: string, { findings = example.findings, stage = 'elicit', request = 'Review the settings page', mode = 'audit', feedback, marked = true, screens = example.screens, plan, after = false, id = RUN }: ProjectOptions = {}): string {
  const loupe = join(home, name, 'acme-workspace', '.loupe')
  const run = join(loupe, 'runs', id)
  put(join(run, 'run.json'), { run: id, created: at, mode, request, stage, steps: plan ?? steps(stage), viewports: { desktop: '1440x900', mobile: '390x844' }, updated: at })
  if (screens) put(join(run, 'findings.json'), { run: id, mode, request, screens, findings })
  if (feedback) put(join(run, 'feedback.json'), { updated: at, marks: [], ...feedback })
  for (const w of [1440, 390]) copy(picture(`1-review-${w}.png`), join(run, 'shots', `settings-${w}.png`))
  if (after) copy(picture('1-review-1440.png'), join(run, 'shots', 'settings-c1-1440.png'))
  if (marked && screens) {
    copy(picture('2-marked-1440.png'), join(run, 'marked', 'settings-1440.png'))
    copy(picture('1-review-1440.png'), join(run, 'marked', 'clean', 'settings-1440.png'))
    put(
      join(run, 'marked', 'settings-1440.json'),
      findings
        .filter((f) => BOXES[f.id])
        .map((f) => {
          const [x, y, w, h] = BOXES[f.id]
          return { id: f.id, x, y, w, h }
        }),
    )
  }
  // A press in one view must not show in the next.
  const answers = join(run, 'feedback.json')
  resets.set(loupe, [...(resets.get(loupe) ?? []), () => (feedback ? put(answers, { updated: at, marks: [], ...feedback }) : rmSync(answers, { force: true }))])
  return loupe
}
const say = (decision: string, note = '') => ({ decision, note, at })
const some = { verdicts: { F1: say('approve'), F2: say('approve'), F6: say('deny', 'It is our brand style') } }
const every = { verdicts: Object.fromEntries(example.findings.map((f) => [f.id, say(f.id === 'F6' ? 'deny' : 'approve')])), marks: [{ id: 'U1', screen: 'settings', viewport: '1440', image: 'marked/settings-1440.png', box: { x: 378, y: 420, w: 684, h: 120 }, kind: 'idea', note: 'More room between these rows', at }] }
const fixed = example.findings.map((f) => ({ ...f, status: f.id === 'F6' ? 'declined' : 'fixed' }))
const long = Array.from({ length: 40 }, (_, i) => {
  const f = example.findings[i % 7]
  return { ...f, id: `F${i + 1}`, title: i % 5 ? f.title : `${f.title}, and it says so again in a much longer sentence than there is room for, with Benachrichtigungseinstellungen in it` }
})

// `then` runs in the page once the review is there: what only a press opens.
const press = (sel: string): string => `document.querySelector(${JSON.stringify(sel)})?.click()`
const key = (k: string): string => `document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`
const OPEN = project('open')
const STATES: Record<string, StateEntry> = {
  open: { root: OPEN },
  answered: { root: project('answered', { feedback: some }) },
  grouped: { root: project('grouped', { feedback: { verdicts: Object.fromEntries(example.findings.filter((f) => f.severity === 'high').map((f) => [f.id, say('approve')])) } }) },
  sent: { root: project('sent', { feedback: { ...every, submittedAt: at } }) },
  applied: { root: project('applied', { findings: fixed, stage: 'done', after: true, feedback: { ...every, submittedAt: at, appliedAt: at } }) },
  many: { root: project('many', { findings: long, request: 'Review every page of the workspace, its dialogs, its empty states and all it does on a phone' }) },
  clean: { root: project('clean', { findings: [], stage: 'done', marked: false, plan: steps('').slice(0, 4) }) },
  capturing: { root: project('capturing', { screens: null, stage: 'review', plan: steps('review', { discover: '1 screen', review: '1 of 2 sizes' }) }) },
  fixing: { root: project('fixing', { screens: null, stage: 'fix', mode: 'fix', request: 'The reset button is as loud as Save', plan: [{ name: 'review', status: 'done', note: 'seen at 1440' }, { name: 'fix', status: 'running', note: 'cycle 1' }], after: true }) },
  empty: { root: join(home, 'empty', 'acme-workspace', '.loupe') },
  reviews: { root: OPEN, then: press('#runBtn') },
  keys: { root: OPEN, then: key('?') },
  denying: { root: project('denying'), then: key('n') },
  drawing: { root: project('drawing'), then: key('a') },
  down: { root: OPEN, down: true },
}
mkdirSync(dirname(STATES.empty.root), { recursive: true })
// The first one also has older reviews, a reference, and an app with a list, so its other pages have something to show.
project('open', { id: '20261212-0900-first-look', request: 'A first look at the settings page', findings: fixed, stage: 'done', feedback: { ...every, submittedAt: at, appliedAt: at } })
const first = STATES.open.root
const web = `http://127.0.0.1:${port}/`
put(join(first, 'references', 'calm-settings', 'ref.json'), { name: 'Calm settings', source: 'https://example.com/settings', borrow: ['One column, one job per row', 'The dangerous action is quiet and last'], avoid: ['Labels in capitals'] })
copy(picture('1-review-1440.png'), join(first, 'references', 'calm-settings', 'desktop.png'))
put(join(first, 'app.json'), {
  name: 'Acme workspace',
  url: web,
  watch: [],
  screens: [
    ['Settings', 'Everyday', 'settings.html', 'settings'],
    ['Projects', 'A few', 'clean-list.html'],
    ['Projects', 'Add one', 'clean-form.html'],
  ].map(([group, name, path, id]) => ({ group, name, path: `sample/${path}`, ...(id ? { id } : {}) })),
  journeys: [{ name: 'Change where notifications go', steps: ['Open Settings', 'Type another email', 'Press Save changes'], start: 'sample/settings.html' }],
  checks: [{ name: 'Every screen fits', command: 'npm run check' }],
})

// Its booklet: one page a review found things on, one that is being built.
// These two draw themselves with a script; a copied page has what they drew.
const FILLED: Record<string, string> = {
  'clean-list.html': `<main><div class="top"><h1>Projects</h1><button class="main">New project</button></div><div class="find"><label for="q">Search projects</label><input id="q" type="search"></div><div id="rows"><ul>${['Atlas website', 'Billing move', 'Field app', 'Onboarding'].map((n, i) => `<li><a href="#"><span>${n}</span>${i === 1 ? '<span class="failed">Failed</span>' : ''}</a></li>`).join('')}</ul></div></main>`,
}
const numbered = (name: string): string => {
  let n = 0
  return readFileSync(join(repo, 'bench', 'fixtures', name), 'utf8')
    .replace('<main></main>', () => FILLED[name] ?? '<main></main>')
    .replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, '')
    .replace(/<(?!(?:html|head|meta|title|style|link)\b)([a-z][\w-]*)(?=[\s>/])/gi, (m) => `${m} data-lp="${++n}"`)
    .replace('</head>', '<link rel="stylesheet" href="/book/theme.css"></head>')
}
const leaves: readonly [string, string, string, string][] = [
  ['settings', 'Settings', 'Everyday', 'settings.html'],
  ['projects', 'Projects', 'A few', 'clean-list.html'],
  ['add', 'Projects', 'Add one', 'clean-form.html'],
]
const screenMap: Record<string, string> = { settings: 'settings', projects: 'projects-a-few', add: 'projects-add-one' }
put(join(first, 'book', 'book.json'), {
  name: 'Acme workspace',
  at,
  size: '1440x900',
  pages: leaves.map(([id, group, name, file]) => ({ id, screen: screenMap[id], name, title: name, group, url: `${web}sample/${file}`, files: [file] })),
})
for (const [id, , , file] of leaves) book.savePage(first, id, numbered(file), 'copy')
book.savePage(first, 'projects', numbered('clean-list.html').replace(/<h1/, '<h1 style="font-size:34px !important"'), 'you')
book.addMark(first, {
  page: 'settings',
  size: '1440x900',
  note: 'More room above this',
  element: { lp: Number(/<h1 data-lp="(\d+)"/.exec(numbered('settings.html'))?.[1] ?? 2), what: 'Heading', text: 'Settings', selector: 'h1', source: { file: 'settings.html', line: 31 } },
  area: null,
})
approve(first, 'projects')
takeBuild(first, ['projects'])
noteMatch(first, 'projects', { same: false, progress: 0.62, copy: 'x', areas: [{ at: '1440x900', box: [0, 0, 400, 80], lp: 3, say: 'h1 "Projects" should have font-size 34px, is 22px' }] })

for (const s of Object.values(STATES)) {
  const folder = dirname(s.root)
  s.handlers = createHandlers(
    { host: { call: async (m) => (m === 'workspace.readContext' ? { workspaceId: 'w' } : m === 'workspace.list' ? { workspaces: [{ id: 'w', path: folder, hostId: 'local' }] } : { agents: [] }) } },
    { ...lib, orcaCli: (async (a: string[]) => (a[1] === 'list' ? { agents: [] } : {})) as typeof lib.orcaCli, openBoard: async () => ({ url: `${web}app` }) },
  ) as unknown as Record<string, (input?: any) => Promise<unknown>>
}

const DARK: Record<string, string> = { background: '#0a0a0a', foreground: '#fafafa', card: '#171717', muted: '#262626', 'muted-foreground': '#a1a1a1', border: 'rgba(255,255,255,.07)', input: 'rgba(255,255,255,.15)', accent: '#404040', primary: '#e5e5e5', 'primary-foreground': '#171717' }
const LIGHT: Record<string, string> = { background: '#ffffff', foreground: '#0a0a0a', card: '#fff', muted: '#f5f5f5', 'muted-foreground': '#737373', border: '#e5e5e5', input: '#e5e5e5', accent: '#f5f5f5', primary: '#171717', 'primary-foreground': '#fafafa' }
function panel(name: string, light: boolean): string {
  const vars = Object.entries(light ? LIGHT : DARK)
    .map(([k, v]) => `--orca-${k}:${v}`)
    .join(';')
  const boot = `<script>document.documentElement.classList.add('${light ? 'light' : 'dark'}');window.orca={on(){},plugin:{request:async(name,args)=>{const r=await fetch('/panel/rpc?state=${name}',{method:'POST',body:JSON.stringify({name,args})});const d=await r.json();if(!r.ok)throw new Error(d.error);return d}}};
${STATES[name].then ? `addEventListener('load',()=>{const t=setInterval(()=>{const b=document.getElementById('runBtn');if(!b||b.disabled||!document.querySelector('.row'))return;clearInterval(t);setTimeout(()=>{${STATES[name].then}},250)},50)})` : ''}</script><style>:root{${vars};--orca-font-sans:system-ui;--orca-font-mono:Consolas,monospace}</style>`
  return readFileSync(join(repo, 'assets', 'mcp-app.html'), 'utf8').replace('<head>', () => '<head>' + boot)
}

const gallery = createGalleryServer({ root: first, port })
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', web)
  const state = url.searchParams.get('state') ?? 'open'
  if (!url.pathname.startsWith('/panel') && !url.pathname.startsWith('/sample/')) return void gallery.emit('request', req, res)
  const html = (body: string): void => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(body)
  }
  if (url.pathname.startsWith('/sample/')) {
    const name = url.pathname.slice(8)
    if (!['settings.html', 'clean-list.html', 'clean-form.html'].includes(name)) return void res.writeHead(404).end('not found')
    return html(readFileSync(join(repo, 'bench', 'fixtures', name), 'utf8'))
  }
  if (!Object.hasOwn(STATES, state)) return void res.writeHead(404).end(`no such state; there is: ${Object.keys(STATES).join(', ')}`)
  if (url.pathname === '/panel') for (const reset of resets.get(STATES[state].root) ?? []) reset()
  if (url.pathname === '/panel') return html(panel(state, url.searchParams.get('theme') === 'light'))
  if (url.pathname !== '/panel/rpc' || req.method !== 'POST') return void res.writeHead(404).end('not found')
  let body = ''
  for await (const c of req) body += c
  try {
    const { name, args } = JSON.parse(body) as { name: string; args: Record<string, unknown> | null | undefined }
    const { handlers, down } = STATES[state]
    if (down || !handlers || !Object.hasOwn(handlers, name)) throw new Error('Loupe did not answer')
    res.end(JSON.stringify(await handlers[name](args)))
  } catch (e) {
    res.statusCode = 500
    res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
  }
})
  .on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `port ${port} is taken; pass another` : e.message)
    process.exit(2)
  })
  .listen(port, '127.0.0.1', () => console.log(`Loupe's own UI: ${web}panel?state=open  (states: ${Object.keys(STATES).join(', ')}) and the gallery at ${web}`))
