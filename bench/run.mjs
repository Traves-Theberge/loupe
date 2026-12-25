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
// The session is allowed only what an audit needs (Read, Glob, Grep, Write,
// Skill, Bash for node/cdp) and works on the synthetic fixtures alone.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, relative, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { serveFixtures } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const exec = promisify(execFile)
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
// Tool-only fixtures (truth `toolsOnly`) plant no design defects — nothing for a model to find.
const all = readdirSync(join(here, 'fixtures')).filter((f) => f.endsWith('.truth.json')).map((f) => JSON.parse(readFileSync(join(here, 'fixtures', f), 'utf8'))).filter((t) => !t.toolsOnly).map((t) => t.fixture.replace(/\.html$/, ''))
const fixtures = opt('fixtures', all.join(',')).split(',').map((f) => f.trim()).filter(Boolean)
const unknown = fixtures.filter((f) => !all.includes(f))
if (unknown.length) { console.error(`unknown fixture(s): ${unknown.join(', ')} — have ${all.join(', ')}`); process.exit(2) }
const model = opt('model', '')
const plugin = resolve(opt('plugin', root))
const serve = Number(opt('serve', 4591))
const port = Number(opt('port', 9445))
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outRoot = resolve(opt('out', join(tmpdir(), 'loupe-bench', stamp)))
const inside = (dir, parent) => { const r = relative(parent, dir); return r === '' || (!r.startsWith('..') && !isAbsolute(r)) }
if (inside(outRoot, root) || inside(outRoot, plugin)) {
  console.error(`--out ${outRoot} is inside the plugin folder — Claude Code refuses writes there. Pick a folder outside it.`)
  process.exit(2)
}
mkdirSync(outRoot, { recursive: true })

const server = await serveFixtures(serve)

// The claude executable: spawned directly when there is one on PATH (claude.exe on Windows);
// otherwise, on Windows only, through the shell so a claude.cmd shim still runs.
const claudeExe = (() => {
  const names = process.platform === 'win32' ? ['claude.exe'] : ['claude']
  for (const d of (process.env.PATH ?? '').split(delimiter)) for (const n of names) if (d && existsSync(join(d, n))) return join(d, n)
  return null
})()
const quote = (a) => `"${String(a).replace(/"/g, '\\"')}"`
const startClaude = (claudeArgs, cwd) =>
  claudeExe
    ? spawn(claudeExe, claudeArgs, { cwd })
    : spawn(process.platform === 'win32' ? ['claude', ...claudeArgs.map(quote)].join(' ') : 'claude', process.platform === 'win32' ? [] : claudeArgs, { cwd, shell: process.platform === 'win32' })

// cdp runs from the results folder: a Loupe profile in the current folder would pick the page.
const cdp = join(root, 'scripts', 'cdp.mjs')
const { stdout } = await exec('node', [cdp, '--port', String(port), 'launch', `http://127.0.0.1:${serve}/clean-form.html`, '--headless'], { cwd: outRoot })
const pid = Number(stdout.match(/pid (\d+)/)?.[1])

const prompt = (fixture, dir) => `/loupe:3-inspect the page at http://127.0.0.1:${serve}/${fixture}.html — benchmark run, autonomous: do not ask questions, do not start a gallery, do not open a browser, change no code.
The page is already open in a headless browser on DevTools port ${port}; pass --port ${port} to every cdp.mjs call. There is no project profile or brief: skip onboarding.
Use ${dir.replace(/\\/g, '/')} as the run folder (<run> in docs/pipeline.md) and write every run file there, named as the pipeline contract says. Use screen id "${fixture}" for this page. Capture desktop 1440x900 and mobile 390x844, follow the Review stage's evidence list (scroll, inventory, components, states, styles, a11y, health, and the fit sweep — fit, tooltips and controls at every size), walk the rubric (layout optimised for each size too), write findings.json (standard schema, evidence.rubric on every finding) to ${dir.replace(/\\/g, '/')}/findings.json and mark it. End with the worker's report.`

const results = []
try {
  for (const fixture of fixtures) {
    const dir = join(outRoot, fixture)
    mkdirSync(dir, { recursive: true })
    await exec('node', [cdp, '--port', String(port), 'nav', `http://127.0.0.1:${serve}/${fixture}.html`], { cwd: outRoot })
    const fixtureBefore = createHash('sha256').update(readFileSync(join(here, 'fixtures', `${fixture}.html`))).digest('hex')
    const started = Date.now()
    // Non-interactive sessions can't answer permission prompts: allow edits, scoped to this run's folder.
    const claudeArgs = ['-p', prompt(fixture, dir), '--plugin-dir', plugin, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--add-dir', dir, '--allowedTools', 'Read Glob Grep Write Skill Bash(node:*)']
    if (model) claudeArgs.push('--model', model)
    console.log(`→ ${fixture}: running Loupe…`)
    const r = await new Promise((done) => {
      const child = startClaude(claudeArgs, dir)
      let out = ''
      child.stdout?.on('data', (d) => (out += d))
      child.on('error', (e) => done({ code: -1, out, error: `could not start claude: ${e.message}` }))
      child.on('close', (code) => done({ code, out }))
    })
    if (r.error) console.error(`  ${r.error}`)
    // stream-json: one event per line — keep the final result and a log of every tool call
    let meta = {}
    const toolLog = []
    for (const line of r.out.split(/\r?\n/)) {
      let ev
      try { ev = JSON.parse(line) } catch { continue }
      if (ev.type === 'result') meta = ev
      for (const c of ev.message?.content ?? []) if (c.type === 'tool_use') toolLog.push(`${c.name} ${JSON.stringify(c.input).slice(0, 300)}`)
    }
    writeFileSync(join(dir, 'session.json'), JSON.stringify({ fixtureBefore, result: meta.result ?? '', cost: meta.total_cost_usd ?? null, turns: meta.num_turns ?? null, toolLog: toolLog.join('\n') }, null, 2))
    writeFileSync(join(dir, 'tools.log'), toolLog.join('\n'))
    results.push({ fixture, ms: Date.now() - started, cost: meta.total_cost_usd ?? meta.cost_usd ?? null, turns: meta.num_turns ?? null, ok: existsSync(join(dir, 'findings.json')) })
    console.log(`  ${results.at(-1).ok ? 'findings written' : 'NO findings.json'} · ${Math.round(results.at(-1).ms / 1000)}s${results.at(-1).cost != null ? ` · $${results.at(-1).cost.toFixed(2)}` : ''}`)
  }
} finally {
  await exec('node', [cdp, '--port', String(port), 'close']).catch(() => {})
  server.close()
}

const found = results.filter((r) => r.ok).map((r) => join(outRoot, r.fixture, 'findings.json'))
if (found.length) {
  const { stdout: card } = await exec('node', [join(here, 'score.mjs'), ...found, '--json', join(outRoot, 'scorecard.json')])
  console.log('\n' + card)
  const dirs = results.filter((r) => r.ok).map((r) => join(outRoot, r.fixture))
  const { stdout: adh } = await exec('node', [join(here, 'adherence.mjs'), ...dirs, '--json', join(outRoot, 'adherence.json')]).catch((e) => ({ stdout: String(e.stdout ?? '') }))
  console.log(adh)
}
const cost = results.reduce((a, r) => a + (r.cost ?? 0), 0)
console.log(`run: ${outRoot}\nsessions: ${results.length} · ${Math.round(results.reduce((a, r) => a + r.ms, 0) / 1000)}s · $${cost.toFixed(2)}`)
