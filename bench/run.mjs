#!/usr/bin/env node
// Loupe bench — level 2 runner: let Loupe audit the fixtures, then score it.
//
//   node bench/run.mjs [--fixtures settings,dashboard,clean-form] [--model <id>] [--plugin <dir>]
//
// For each fixture: serves it, opens a headless browser on a private port, and
// runs a real, non-interactive Claude Code session (`claude -p`) with this
// plugin loaded, asking for an autonomous audit of that one page into
// bench/results/<stamp>/<fixture>/. Then scores every findings.json with
// score.mjs. Costs model tokens — a few dollars per full run; use
// --fixtures to run one page while iterating.
//
// The session is allowed only what an audit needs (Read, Glob, Grep, Write,
// Skill, Bash for node/cdp) and works on the synthetic fixtures alone.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const exec = promisify(execFile)
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const fixtures = opt('fixtures', 'settings,dashboard,clean-form').split(',')
const model = opt('model', '')
const plugin = resolve(opt('plugin', root))
const serve = 4591
const port = 9445
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outRoot = join(here, 'results', stamp)
mkdirSync(outRoot, { recursive: true })

const server = createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1)).replace(/[\\/]/g, '')
  const file = join(here, 'fixtures', name)
  if (!name || !existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(readFileSync(file))
}).listen(serve, '127.0.0.1')
await new Promise((r) => server.on('listening', r))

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

const cdp = join(root, 'scripts', 'cdp.mjs')
const { stdout } = await exec('node', [cdp, '--port', String(port), 'launch', `http://127.0.0.1:${serve}/clean-form.html`, '--headless'])
const pid = Number(stdout.match(/pid (\d+)/)?.[1])

const prompt = (fixture, dir) => `/loupe:audit the page at http://127.0.0.1:${serve}/${fixture}.html — benchmark run, autonomous: do not ask questions, do not start a gallery, do not open a browser, change no code.
The page is already open in a headless browser on DevTools port ${port}; pass --port ${port} to every cdp.mjs call. There is no project profile or brief: skip onboarding.
Use screen id "${fixture}" for this page. Capture desktop 1440x900 and mobile 390x844, run styles and a11y, walk the rubric, and write findings.json (standard schema, evidence.rubric on every finding) to ${dir.replace(/\\/g, '/')}/findings.json. End with the worker's report.`

const results = []
try {
  for (const fixture of fixtures) {
    const dir = join(outRoot, fixture)
    mkdirSync(dir, { recursive: true })
    await exec('node', [cdp, '--port', String(port), 'nav', `http://127.0.0.1:${serve}/${fixture}.html`])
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
