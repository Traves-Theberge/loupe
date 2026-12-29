#!/usr/bin/env node
// Loupe bench — level 2 runner: let Loupe audit the fixtures, then score it.
//
//   node bench/run.mjs [--fixtures settings,dashboard,…] [--out <dir>] [--model <id>] [--plugin <dir>] [--port 9445] [--serve 4591]
//
// For each fixture (default: every bench/fixtures/*.truth.json): serves it,
// opens a headless browser on a private port, and runs a real,
// non-interactive Claude Code session (`claude -p`) with this plugin loaded,
// asking for an autonomous audit of that one page with <out>/<fixture>/ as
// its run folder. Then scores every findings.json with score.mjs and checks
// adherence. Costs model tokens — a few dollars per full run; use
// --fixtures to run one page while iterating. Give each run its own --port and
// --serve to run several at once; --plugin compares another copy of Loupe.
//
// Results go OUTSIDE the plugin: <temp>/loupe-bench/<stamp>/ by default, or
// --out <dir>. Claude Code refuses writes inside a loaded plugin's folder as
// "sensitive", so a run folder there would fail every Write.
//
// Reviews are blind: the server strips the fixtures' comments (serve.mjs), and the session
// loads a copy of the plugin without bench/, so no answer key is in reach.
//
// The session is allowed only what an audit needs (Read, Glob, Grep, Write,
// Skill, Bash for node/cdp) and works on the synthetic fixtures alone.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, relative, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { serveFixtures } from './serve.mjs'

interface TruthFixture {
  fixture: string
  toolsOnly?: boolean
  screens?: Record<string, string>
  brief?: string
}

interface StreamMeta {
  type?: string
  result?: string
  total_cost_usd?: number | null
  cost_usd?: number | null
  num_turns?: number | null
  message?: {
    content?: Array<{ type?: string; name?: string; input?: unknown }>
  }
}

interface BenchResult {
  fixture: string
  ms: number
  cost: number | null
  turns: number | null
  ok: boolean
}

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const exec = promisify(execFile)
const args = process.argv.slice(2)
const opt = (n: string, d: string): string => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
// Tool-only fixtures (truth `toolsOnly`) plant no design defects — nothing for a model to find.
// A truth's `screens` ({ id: file }) makes one run cover several pages; `brief` is what the user says the page is for.
const truths: Record<string, TruthFixture> = Object.fromEntries(
  readdirSync(join(here, 'fixtures'))
    .filter((f) => f.endsWith('.truth.json'))
    .map((f) => JSON.parse(readFileSync(join(here, 'fixtures', f), 'utf8')) as TruthFixture)
    .filter((t) => !t.toolsOnly)
    .map((t) => [t.fixture.replace(/\.html$/, ''), t]),
)
const all = Object.keys(truths)
const screensOf = (fixture: string): Record<string, string> => truths[fixture].screens ?? { [fixture]: `${fixture}.html` }
const fixtures = opt('fixtures', all.join(',')).split(',').map((f) => f.trim()).filter(Boolean)
const unknown = fixtures.filter((f) => !all.includes(f))
if (unknown.length) {
  console.error(`unknown fixture(s): ${unknown.join(', ')} — have ${all.join(', ')}`)
  process.exit(2)
}
const model = opt('model', '')
const source = resolve(opt('plugin', root))
const serve = Number(opt('serve', '4591'))
const port = Number(opt('port', '9445'))
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outRoot = resolve(opt('out', join(tmpdir(), 'loupe-bench', stamp)))
const inside = (dir: string, parent: string): boolean => {
  const r = relative(parent, dir)
  return r === '' || (!r.startsWith('..') && !isAbsolute(r))
}
if (inside(outRoot, root) || inside(outRoot, source)) {
  console.error(`--out ${outRoot} is inside the plugin folder — Claude Code refuses writes there. Pick a folder outside it.`)
  process.exit(2)
}
mkdirSync(outRoot, { recursive: true })
const plugin = mkdtempSync(join(tmpdir(), 'loupe-plugin-'))
for (const e of readdirSync(source)) {
  if (!['bench', '.git', '.loupe', 'node_modules'].includes(e)) cpSync(join(source, e), join(plugin, e), { recursive: true })
}

const server = await serveFixtures(serve)

// The claude executable: spawned directly when there is one on PATH (claude.exe on Windows);
// otherwise, on Windows only, through the shell so a claude.cmd shim still runs.
const claudeExe = (() => {
  const names = process.platform === 'win32' ? ['claude.exe'] : ['claude']
  for (const d of (process.env.PATH ?? '').split(delimiter)) {
    for (const n of names) if (d && existsSync(join(d, n))) return join(d, n)
  }
  return null
})()
const quote = (a: string): string => `"${String(a).replace(/"/g, '\\"')}"`
const startClaude = (claudeArgs: string[], cwd: string) =>
  claudeExe
    ? spawn(claudeExe, claudeArgs, { cwd })
    : spawn(
        process.platform === 'win32' ? ['claude', ...claudeArgs.map(quote)].join(' ') : 'claude',
        process.platform === 'win32' ? [] : claudeArgs,
        { cwd, shell: process.platform === 'win32' },
      )

// cdp runs from the results folder: a Loupe profile in the current folder would pick the page.
const cdp = join(root, 'scripts', 'cdp.mjs')
const { stdout } = await exec('node', [cdp, '--port', String(port), 'launch', `http://127.0.0.1:${serve}/clean-form.html`, '--headless'], {
  cwd: outRoot,
})
const pid = Number(stdout.match(/pid (\d+)/)?.[1])
void pid

const prompt = (fixture: string, dir: string): string => {
  const screens = Object.entries(screensOf(fixture))
  const many = screens.length > 1
  const what = many
    ? `the ${screens.length} screens of one app: ${screens.map(([id, f]) => `${id} at http://127.0.0.1:${serve}/${f}`).join(', ')}`
    : `the page at http://127.0.0.1:${serve}/${fixture}.html`
  return `/loupe:4-check ${what} — benchmark run, autonomous: do not ask questions, do not start a gallery, do not open a browser, change no code.${truths[fixture].brief ? `\n${truths[fixture].brief}` : ''}
The page is already open in a headless browser on DevTools port ${port}; pass --port ${port} to every cdp.mjs call. There is no project profile or brief: skip onboarding.
Use ${dir.replace(/\\/g, '/')} as the run folder (<run> in docs/pipeline.md) and write every run file there, named as the pipeline contract says. ${many ? `Use the screen ids ${screens.map(([id]) => `"${id}"`).join(', ')}.` : `Use screen id "${fixture}" for this page.`} Capture desktop 1440x900 and mobile 390x844, follow the Review stage's evidence list (scroll, inventory, components, states, styles, a11y, health, and the fit sweep — fit, tooltips and controls at every size), walk the rubric (layout optimised for each size too), write findings.json (standard schema, evidence.rubric on every finding) to ${dir.replace(/\\/g, '/')}/findings.json and mark it. End with the worker's report.`
}

const results: BenchResult[] = []
try {
  for (const fixture of fixtures) {
    const dir = join(outRoot, fixture)
    mkdirSync(dir, { recursive: true })
    await exec('node', [cdp, '--port', String(port), 'nav', `http://127.0.0.1:${serve}/${fixture}.html`], { cwd: outRoot })
    const hash = createHash('sha256')
    for (const f of Object.values(screensOf(fixture))) hash.update(readFileSync(join(here, 'fixtures', f)))
    const fixtureBefore = hash.digest('hex')
    const started = Date.now()
    // Non-interactive sessions can't answer permission prompts: allow edits, scoped to this run's folder.
    const claudeArgs = [
      '-p',
      prompt(fixture, dir),
      '--plugin-dir',
      plugin,
      '--output-format',
      'stream-json',
      '--verbose',
      '--permission-mode',
      'acceptEdits',
      '--add-dir',
      dir,
      '--allowedTools',
      'Read Glob Grep Write Skill Bash(node:*)',
    ]
    if (model) claudeArgs.push('--model', model)
    console.log(`→ ${fixture}: running Loupe…`)
    const r = await new Promise<{ code: number | null; out: string; error?: string }>((done) => {
      const child = startClaude(claudeArgs, dir)
      let out = ''
      child.stdout?.on('data', (d: Buffer | string) => (out += String(d)))
      child.on('error', (e) => done({ code: -1, out, error: `could not start claude: ${e.message}` }))
      child.on('close', (code) => done({ code, out }))
    })
    if (r.error) console.error(`  ${r.error}`)
    // stream-json: one event per line — keep the final result and a log of every tool call
    let meta: StreamMeta = {}
    const toolLog: string[] = []
    for (const line of r.out.split(/\r?\n/)) {
      let ev: StreamMeta
      try {
        ev = JSON.parse(line) as StreamMeta
      } catch {
        continue
      }
      if (ev.type === 'result') meta = ev
      for (const c of ev.message?.content ?? []) {
        if (c.type === 'tool_use') toolLog.push(`${c.name} ${JSON.stringify(c.input).slice(0, 300)}`)
      }
    }
    writeFileSync(
      join(dir, 'session.json'),
      JSON.stringify(
        {
          fixtureBefore,
          result: meta.result ?? '',
          cost: meta.total_cost_usd ?? null,
          turns: meta.num_turns ?? null,
          toolLog: toolLog.join('\n'),
        },
        null,
        2,
      ),
    )
    writeFileSync(join(dir, 'tools.log'), toolLog.join('\n'))
    const entry: BenchResult = {
      fixture,
      ms: Date.now() - started,
      cost: meta.total_cost_usd ?? meta.cost_usd ?? null,
      turns: meta.num_turns ?? null,
      ok: existsSync(join(dir, 'findings.json')),
    }
    results.push(entry)
    console.log(
      `  ${entry.ok ? 'findings written' : 'NO findings.json'} · ${Math.round(entry.ms / 1000)}s${entry.cost != null ? ` · $${entry.cost.toFixed(2)}` : ''}`,
    )
  }
} finally {
  await exec('node', [cdp, '--port', String(port), 'close']).catch(() => {})
  server.close()
  rmSync(plugin, { recursive: true, force: true })
}

const found = results.filter((r) => r.ok).map((r) => join(outRoot, r.fixture, 'findings.json'))
if (found.length) {
  const { stdout: card } = await exec('node', [join(here, 'score.mjs'), ...found, '--json', join(outRoot, 'scorecard.json')])
  console.log('\n' + card)
  const dirs = results.filter((r) => r.ok).map((r) => join(outRoot, r.fixture))
  const { stdout: adh } = await exec('node', [join(here, 'adherence.mjs'), ...dirs, '--json', join(outRoot, 'adherence.json')]).catch(
    (e: unknown) => ({ stdout: String((e as { stdout?: unknown })?.stdout ?? '') }),
  )
  console.log(adh)
}
const cost = results.reduce((a, r) => a + (r.cost ?? 0), 0)
console.log(
  `run: ${outRoot}\nsessions: ${results.length} · ${Math.round(results.reduce((a, r) => a + r.ms, 0) / 1000)}s · $${cost.toFixed(2)}`,
)
