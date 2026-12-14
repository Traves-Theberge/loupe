#!/usr/bin/env node
// Loupe bench — level 1: do the tools catch what they must?
//
//   node bench/tools.mjs [--port 9444] [--keep]
//
// Deterministic, no model involved. Serves bench/fixtures over HTTP, opens a
// headless browser on its own DevTools port (never the user's app), runs the
// cdp.mjs commands each fixture's truth file lists under `toolChecks`, and
// checks the planted defects were detected — and that the clean control
// page reports nothing. Exit 1 if any check fails. Writes the results to
// bench/results/tools-<timestamp>.json and appends a line to bench/history.jsonl.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const fixtures = join(here, 'fixtures')
const cdp = join(here, '..', 'scripts', 'cdp.mjs')
const args = process.argv.slice(2)
const i = args.indexOf('--port')
const port = i >= 0 ? Number(args[i + 1]) : 9444
const keep = args.includes('--keep')
const serve = 4590

const server = createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1)).replace(/[\\/]/g, '') || 'index.html'
  let body
  try {
    body = readFileSync(join(fixtures, name))
  } catch {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'content-type': name.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' })
  res.end(body)
}).listen(serve, '127.0.0.1')

// Async on purpose: the fixture server lives in this process, and a
// synchronous child call would freeze it so the browser could never load a page.
const exec = promisify(execFile)
const run = async (...a) => {
  try {
    // cwd is the bench folder, so a project profile (.claude/loupe.json) in the caller's folder can't change the result.
    const { stdout } = await exec('node', [cdp, '--port', String(port), ...a], { cwd: here, encoding: 'utf8', maxBuffer: 1 << 24 })
    return { ok: true, out: stdout }
  } catch (e) {
    return { ok: false, out: String(e.stdout ?? '') + String(e.stderr ?? '') }
  }
}
await new Promise((r) => server.on('listening', r))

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
    await run('nav', `http://127.0.0.1:${serve}/${truth.fixture}`)
    await run('wait', "document.readyState==='complete'", '5000')
    const tokens = join(tmp, `${truth.screen}.tokens.json`)
    writeFileSync(tokens, JSON.stringify(truth.tokens))
    const cache = {}
    const output = async (check) => {
      const key = check.command + (check.viewport ?? '') + (check.target ?? '')
      if (key in cache) return cache[key]
      const vp = check.viewport ? ['--viewport', check.viewport] : []
      const out = join(tmp, `${truth.screen}.${check.command}${check.viewport ? '.' + check.viewport : ''}.json`)
      let data = null
      if (check.command === 'click') {
        try { data = JSON.parse((await run(...vp, 'click', check.target)).out) } catch {}
        return (cache[key] = data)
      }
      if (check.command === 'inventory') await run(...vp, 'inventory', out)
      else if (check.command === 'a11y') await run(...vp, 'a11y', out, '30')
      else if (check.command === 'styles') await run(...vp, 'styles', out, '--tokens', tokens)
      if (check.command === 'overflow') {
        try { data = JSON.parse((await run(...vp, 'overflow')).out) } catch {}
      } else {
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
        const re = new RegExp(check.match, 'i')
        pass = Array.isArray(value) ? value.some((v) => re.test(text(v))) : re.test(text(value))
        detail = pass ? 'detected' : `missed — got ${text(value).slice(0, 160)}`
      }
      results.push({ fixture: truth.fixture, check: `${check.command} → ${check.expect} ~ ${check.match}`, pass, detail })
    }
  }
} finally {
  if (!keep) {
    await run('close').catch(() => {})
  }
  server.close()
}

const passed = results.filter((r) => r.pass).length
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.fixture.padEnd(16)} ${r.check}${r.pass ? '' : '  — ' + r.detail}`)
console.log(`\ntools: ${passed}/${results.length} checks pass`)

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
mkdirSync(join(here, 'results'), { recursive: true })
writeFileSync(join(here, 'results', `tools-${stamp}.json`), JSON.stringify({ at: stamp, passed, total: results.length, results }, null, 2))
appendFileSync(join(here, 'history.jsonl'), JSON.stringify({ at: stamp, level: 'tools', passed, total: results.length }) + '\n')
if (passed < results.length) process.exitCode = 1
