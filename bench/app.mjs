#!/usr/bin/env node
// Loupe bench — the app board: a whole app as one list, end to end.
//
//   node bench/app.mjs [--part reader|board|live|playbook|findings|review|hosts] [--shots <dir>]
//
// Builds a made-up app with 300 screens in a temp folder (bench/app-sample.mjs), and drives
// the real scripts and the real gallery against it, in headless browsers of its own with real
// input. Each part has its own ports and its own copy, so the parts run side by side; without
// --part they all do, two at a time. Exit 1 if any check fails.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const opt = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d)
const PARTS = ['reader', 'board', 'live', 'playbook', 'findings', 'review', 'hosts'].filter((p) => existsSync(join(here, 'app', `${p}.mjs`)))
const part = opt('part', '')
if (part && !PARTS.includes(part)) { console.error(`--part is one of ${PARTS.join(', ')}`); process.exit(2) }

if (part) {
  let n = 0, failed = 0
  const check = (name, ok, detail = '') => {
    n++
    if (!ok) failed++
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${ok || !detail ? '' : `  — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
  }
  const at = PARTS.indexOf(part)
  try {
    const { default: run } = await import(`./app/${part}.mjs`)
    await run({ check, shots: opt('shots', ''), ports: { cdp: 9460 + at, app: 4610 + at, gallery: 4630 + at, browser: 9480 + at } })
  } catch (e) { check(`${part} ran to the end`, false, e.stack ?? String(e)) }
  console.log(`${part}: ${n - failed} of ${n} checks passed`)
  process.exit(failed ? 1 : 0)
}

const queue = [...PARTS]
const totals = []
const work = async () => {
  for (let p; (p = queue.shift());) {
    const { code, out } = await new Promise((done) => {
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--part', p, ...(opt('shots', '') ? ['--shots', opt('shots')] : [])])
      let out = ''
      child.stdout.on('data', (d) => (out += d))
      child.stderr.on('data', (d) => (out += d))
      child.on('close', (code) => done({ code, out }))
    })
    process.stdout.write(out)
    totals.push({ p, code, line: out.trim().split('\n').at(-1) })
  }
}
await Promise.all([work(), work()])
console.log(`\napp: ${totals.filter((t) => !t.code).length} of ${totals.length} parts pass\n${totals.map((t) => `  ${t.line}`).join('\n')}`)
process.exit(totals.some((t) => t.code) ? 1 : 0)
