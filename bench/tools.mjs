#!/usr/bin/env node
// Loupe bench — level 1: do the tools catch what they must?
//
//   node bench/tools.mjs [--port 9444] [--serve 4590] [--keep] [--only <screen>]
//
// Deterministic, no model involved. Serves bench/fixtures over HTTP (bench/serve.mjs,
// which also answers /api/report with a 500), opens a headless browser on its
// own DevTools port (never the user's app), runs the commands each fixture's
// truth file lists under `toolChecks`, and checks the planted defects were
// detected — and that the clean control page reports nothing. Exit 1 if any
// check fails. Writes the results to bench/results/tools-<timestamp>.json and
// appends a line to bench/history.jsonl (not with --only).
//
// A toolCheck:
//   command   cdp command (a11y, styles, inventory, overflow, click, mark, nav, wait, eval, shot)
//             or a script: scroll · components · health · validate (findings: inline) — or `sequence`
//   args      extra arguments (scripts: the subcommand and its flags; `{tmp}` is a temp folder)
//   target    click's selector · findings: mark's findings (written to a temp file)
//   viewport  run at WxH (--viewport)
//   steps     sequence: a list of cdp argument lists; the last one's stdout is checked
//   expect    a path into the JSON output (a11y: focusInvisible), `stdout`,
//             `clean` / `offScale.clean` (nothing reported for the keys in match)
//   match     regex tested against each array item (or the value) as JSON text
//   min       the array at `expect` has at least this many items
//   negate    pass when nothing matches
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serveFixtures } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixtures = join(here, 'fixtures')
const scripts = join(here, '..', 'scripts')
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const port = Number(opt('port', 9444))
const serve = Number(opt('serve', 4590))
const only = opt('only', '')
const keep = args.includes('--keep')
const SCRIPTS = { scroll: 'scroll.mjs', components: 'components.mjs', health: 'health.mjs' }

const server = await serveFixtures(serve)

// Async on purpose: the fixture server lives in this process, and a
// synchronous child call would freeze it so the browser could never load a page.
const exec = promisify(execFile)
const runScript = async (script, a) => {
  try {
    // cwd is the bench folder, so a project profile (.claude/loupe.json) in the caller's folder can't change the result.
    const { stdout } = await exec('node', [join(scripts, script), ...(script === 'validate.mjs' ? [] : ['--port', String(port)]), ...a], { cwd: here, encoding: 'utf8', maxBuffer: 1 << 24 })
    return { ok: true, out: stdout, stdout, code: 0 }
  } catch (e) {
    return { ok: false, out: String(e.stdout ?? '') + String(e.stderr ?? ''), stdout: String(e.stdout ?? ''), code: e.code }
  }
}
const run = (...a) => runScript('cdp.mjs', a)
const json = (r) => { try { return JSON.parse(r.stdout) } catch { return null } }
const fill = (list) => (list ?? []).map((x) => String(x).replaceAll('{tmp}', tmp))

const launched = await run('launch', `http://127.0.0.1:${serve}/clean-form.html`, '--headless')
const pid = Number(launched.out.match(/pid (\d+)/)?.[1])
if (!pid) {
  console.error('could not start a headless browser:\n' + launched.out)
  server.close()
  process.exit(2)
}

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj)
const text = (v) => JSON.stringify(v ?? '')
const results = []
const tmp = join(tmpdir(), `loupe-bench-${Date.now()}`)
mkdirSync(tmp, { recursive: true })

try {
  for (const file of readdirSync(fixtures).filter((f) => f.endsWith('.truth.json'))) {
    const truth = JSON.parse(readFileSync(join(fixtures, file), 'utf8'))
    if (only && truth.screen !== only) continue
    await run('nav', `http://127.0.0.1:${serve}/${truth.fixture}`)
    await run('wait', "document.readyState==='complete'", '5000')
    const tokens = join(tmp, `${truth.screen}.tokens.json`)
    writeFileSync(tokens, JSON.stringify(truth.tokens ?? {}))
    const cache = {}
    let n = 0
    const output = async (check) => {
      const key = JSON.stringify([check.command, check.viewport, check.target, check.args, check.steps, check.findings])
      if (key in cache) return cache[key]
      const vp = check.viewport ? ['--viewport', check.viewport] : []
      const out = join(tmp, `${truth.screen}.${check.command}.${++n}.json`)
      let data = null
      let r
      if (SCRIPTS[check.command]) {
        const extra = check.command === 'scroll' && check.args?.[0] === 'capture' ? [join(tmp, `${truth.screen}-scroll`)] : []
        data = json(await runScript(SCRIPTS[check.command], [...vp, ...fill(check.args), ...extra]))
      } else if (check.command === 'sequence') {
        for (const step of check.steps) r = await run(...fill(step))
        data = { stdout: r.out }
      } else if (check.command === 'validate') {
        // validate.mjs on a findings file built from the check (no browser).
        const dir = join(tmp, `${truth.screen}-validate-${n}`)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, 'findings.json'), JSON.stringify({ run: 'bench', mode: 'audit', screens: [{ id: truth.screen }], findings: check.findings }))
        r = await runScript('validate.mjs', [join(dir, 'findings.json')])
        data = { stdout: r.out }
      } else if (check.command === 'mark') {
        const findingsFile = join(tmp, `${truth.screen}.findings.json`)
        writeFileSync(findingsFile, JSON.stringify({ screens: [{ id: truth.screen }], findings: check.findings }))
        r = await run(...vp, 'mark', findingsFile, truth.screen, join(tmp, `${truth.screen}-marked.png`), ...fill(check.args))
        let sidecar = null
        try { sidecar = JSON.parse(readFileSync(join(tmp, `${truth.screen}-marked.json`), 'utf8')) } catch {}
        data = { stdout: r.out, sidecar }
      } else if (['click', 'nav', 'wait', 'eval', 'shot'].includes(check.command)) {
        r = await run(...vp, check.command, ...(check.target ? [check.target] : []), ...fill(check.args))
        data = check.command === 'click' ? json(r) : { stdout: r.out }
      } else if (check.command === 'overflow') {
        data = json(await run(...vp, 'overflow'))
      } else {
        if (check.command === 'inventory') await run(...vp, 'inventory', '--json', out)
        else if (check.command === 'a11y') await run(...vp, 'a11y', '--json', out, '30')
        else if (check.command === 'styles') await run(...vp, 'styles', '--json', out, '--tokens', tokens)
        try { data = JSON.parse(readFileSync(out, 'utf8')) } catch {}
      }
      return (cache[key] = data)
    }
    for (const check of truth.toolChecks ?? []) {
      const data = await output(check)
      let pass = false
      let detail = ''
      if (!data) detail = 'no output'
      else if (check.expect === 'clean') {
        const offenders = check.match.split(',').map((k) => [k, k === 'focusInvisible' ? data.focus?.invisible : data[k]]).filter(([, v]) => v?.length)
        pass = offenders.length === 0
        detail = pass ? 'nothing reported' : offenders.map(([k, v]) => `${k}: ${v.length}`).join(', ')
      } else if (check.expect === 'offScale.clean') {
        const offenders = check.match.split(',').map((k) => [k, data.offScale?.[k]]).filter(([, v]) => v?.length)
        pass = offenders.length === 0
        detail = pass ? 'all on scale' : offenders.map(([k, v]) => `${k}: ${v.map((x) => x.value).join(' ')}`).join(', ')
      } else {
        const value = check.expect === 'focusInvisible' ? data.focus?.invisible : get(data, check.expect)
        const re = new RegExp(check.match ?? '.', 'i')
        const hit = Array.isArray(value) ? value.some((v) => re.test(text(v))) : value != null && re.test(typeof value === 'string' ? value : text(value))
        const enough = check.min == null || (Array.isArray(value) && value.length >= check.min)
        pass = check.negate ? !hit : hit && enough
        detail = pass ? (check.negate ? 'not reported, as expected' : 'detected') : check.negate ? `reported but shouldn't be — ${text(value).slice(0, 200)}` : !hit ? `missed — got ${text(value).slice(0, 200)}` : `only ${value.length} (need ${check.min})`
      }
      const label = `${check.command}${check.args ? ' ' + check.args.join(' ') : ''}${check.target ? ' ' + check.target : ''}${check.viewport ? ' @' + check.viewport : ''} → ${check.expect} ${check.negate ? '!~' : '~'} ${check.match ?? ''}${check.min ? ` (≥${check.min})` : ''}`
      results.push({ fixture: truth.fixture, check: label, pass, detail })
    }
  }
} finally {
  if (!keep) await run('close').catch(() => {})
  server.close()
}

const passed = results.filter((r) => r.pass).length
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.fixture.padEnd(18)} ${r.check}${r.pass ? '' : '  — ' + r.detail}`)
console.log(`\ntools: ${passed}/${results.length} checks pass`)

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
mkdirSync(join(here, 'results'), { recursive: true })
writeFileSync(join(here, 'results', `tools-${stamp}.json`), JSON.stringify({ at: stamp, passed, total: results.length, results }, null, 2) + '\n', 'utf8')
if (!only) appendFileSync(join(here, 'history.jsonl'), JSON.stringify({ at: stamp, level: 'tools', passed, total: results.length }) + '\n')
if (passed < results.length) process.exitCode = 1
