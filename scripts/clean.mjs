#!/usr/bin/env node
// Loupe — clean up what Loupe left behind.
//
//   node scripts/clean.mjs [.loupe] [--keep 5] [--all] [--keep-gallery] [--slim] [--dry-run]
//
// Removes, in order:
//   1. browsers Loupe launched (cdp.mjs launch records them) — closed, and
//      their temporary profiles deleted;
//   2. the live gallery, if Loupe started one (gallery.mjs records its pid);
//   3. leftover temporary folders (loupe-*, loupe-bench-*) in the system temp dir;
//   4. old runs in <.loupe>/runs beyond the newest --keep (default 5). Kept
//      runs keep every file: findings.json, the report and Fix point at
//      shots/. With --slim, kept runs other than the newest lose only the raw
//      shots no findings.json entry refers to;
//   5. benchmark runs beyond the newest --keep: <temp>/loupe-bench/<stamp>
//      (where bench/run.mjs writes) and, from the plugin repo, bench/results.
// Viewport holders (`cdp viewport`) are stopped with the browsers.
// --keep-gallery leaves the live gallery running — for the end of a flow,
// while the user may still be looking.
// Never touches the brief, system model, references, decisions or profile.
// --all also removes every run. --dry-run lists without deleting.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launchedFile, readHolders, writeHolders } from './lib/cdp-connect.mjs'

const args = process.argv.slice(2)
if (args.includes('--help')) {
  console.log('usage: clean.mjs [.loupe] [--keep 5] [--all] [--keep-gallery] [--slim] [--dry-run]')
  process.exit(0)
}
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const dry = args.includes('--dry-run')
const all = args.includes('--all')
const keep = all ? 0 : Number(opt('keep', 5))
const keepGallery = args.includes('--keep-gallery')
if (!Number.isInteger(keep) || keep < 0) { console.error('--keep needs a whole number'); process.exit(2) }
const base = resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--keep') ?? '.loupe')
const done = []
const remove = (p, what) => {
  if (!existsSync(p)) return
  if (dry) return done.push(`would remove ${what}: ${p}`)
  try {
    rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    done.push(`removed ${what}: ${p}`)
  } catch (e) {
    // A browser still has it open — report it rather than failing the whole cleanup.
    done.push(`skipped ${what} (in use: ${e.code}): ${p}`)
  }
}
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const stop = (pid, what) => {
  if (!pid || !alive(pid)) return
  done.push(`${dry ? 'would stop' : 'stopped'} ${what} (pid ${pid})`)
  if (!dry) { try { process.kill(pid) } catch {} }
}

// 1. launched browsers, and any viewport holder
for (const h of readHolders()) stop(h.pid, `viewport holder ${h.size} on port ${h.port}`)
if (!dry) { try { writeHolders([]) } catch {} }
const registry = launchedFile
let launched = []
try { launched = JSON.parse(readFileSync(registry, 'utf8')) } catch {}
for (const b of launched) {
  if (b.port && !dry) {
    try { execFileSync('node', [new URL('./cdp.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '--port', String(b.port), 'close'], { stdio: 'ignore' }) } catch {}
  }
  stop(b.pid, `browser on port ${b.port}`)
  remove(b.profile, 'browser profile')
}
if (!dry && launched.length) writeFileSync(registry, '[]')

// 2. galleries — one pid file per port (gallery-<port>.pid)
const pidDir = join(tmpdir(), 'loupe')
const pidFiles = existsSync(pidDir) ? readdirSync(pidDir).filter((f) => /^gallery(-\d+)?\.pid$/.test(f)) : []
if (keepGallery) done.push('gallery left running (--keep-gallery)')
else for (const f of pidFiles) {
  stop(Number(readFileSync(join(pidDir, f), 'utf8')), `gallery (${f.replace(/\.pid$/, '')})`)
  if (!dry) rmSync(join(pidDir, f), { force: true })
}

// 3. stray temp folders
for (const e of readdirSync(tmpdir(), { withFileTypes: true })) {
  if (e.isDirectory() && /^(loupe-|ui-qa-)/.test(e.name) && e.name !== 'loupe-bench') {
    const p = join(tmpdir(), e.name)
    if (Date.now() - statSync(p).mtimeMs > 10 * 60 * 1000) remove(p, 'temp folder') // leave anything in use right now
  }
}

// 4. old runs, and raw shots in kept runs
const prune = (dir, label, slim) => {
  if (!existsSync(dir)) return
  const runs = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse()
  runs.slice(keep).forEach((r) => remove(join(dir, r), label))
  // Opt-in, and never the newest run (it may still be fixed or verified):
  // only shots that findings.json doesn't point at.
  if (slim && args.includes('--slim')) for (const r of runs.slice(1, keep)) {
    const run = join(dir, r)
    const shots = join(run, 'shots')
    if (!existsSync(shots)) continue
    let used = ''
    try { used = readFileSync(join(run, 'findings.json'), 'utf8').replaceAll('\\\\', '/') } catch { continue }
    for (const f of readdirSync(shots)) if (!used.includes(`shots/${f}`)) remove(join(shots, f), 'raw shot no finding uses')
  }
}
prune(join(base, 'runs'), 'old run', true)
prune(join(tmpdir(), 'loupe-bench'), 'old bench run', false)
const benchResults = resolve(new URL('../bench/results', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
if (resolve(process.cwd()).startsWith(resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')))) prune(benchResults, 'old bench result', false)

console.log(done.length ? done.join('\n') : 'nothing to clean')
console.log(`${dry ? 'dry run — nothing deleted' : 'clean'} · kept the newest ${keep} run(s) · brief, system, references and decisions untouched`)
