#!/usr/bin/env node
// Loupe — clean up what Loupe left behind.
//
//   node scripts/clean.mjs [.loupe] [--keep 5] [--all] [--dry-run]
//
// Removes, in order:
//   1. browsers Loupe launched (cdp.mjs launch records them) — closed, and
//      their temporary profiles deleted;
//   2. the live gallery, if Loupe started one (gallery.mjs records its pid);
//   3. leftover temporary folders (loupe-*, loupe-bench-*) in the system temp dir;
//   4. old runs in <.loupe>/runs beyond the newest --keep (default 5) — and in
//      the runs it keeps, the raw shots/ once a marked/ copy and report.html
//      exist (the evidence that matters survives);
//   5. bench/results beyond the newest --keep, when run from the plugin repo.
// Never touches the brief, system model, references, decisions or profile.
// --all also removes every run. --dry-run lists without deleting.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const dry = args.includes('--dry-run')
const all = args.includes('--all')
const keep = all ? 0 : Number(opt('keep', 5))
const base = resolve(args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--keep')) ?? '.loupe')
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

// 1. launched browsers
const registry = join(tmpdir(), 'loupe', 'launched.json')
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

// 2. gallery
const galleryPid = join(tmpdir(), 'loupe', 'gallery.pid')
if (existsSync(galleryPid)) {
  stop(Number(readFileSync(galleryPid, 'utf8')), 'gallery')
  if (!dry) rmSync(galleryPid, { force: true })
}

// 3. stray temp folders
for (const e of readdirSync(tmpdir(), { withFileTypes: true })) {
  if (e.isDirectory() && /^(loupe-|ui-qa-)/.test(e.name)) {
    const p = join(tmpdir(), e.name)
    if (Date.now() - statSync(p).mtimeMs > 10 * 60 * 1000) remove(p, 'temp folder') // leave anything in use right now
  }
}

// 4. old runs, and raw shots in kept runs
const prune = (dir, label, slim) => {
  if (!existsSync(dir)) return
  const runs = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse()
  runs.slice(keep).forEach((r) => remove(join(dir, r), label))
  if (slim) for (const r of runs.slice(0, keep)) {
    const run = join(dir, r)
    if (existsSync(join(run, 'marked')) && existsSync(join(run, 'report.html'))) remove(join(run, 'shots'), 'raw shots (marked copies kept)')
  }
}
prune(join(base, 'runs'), 'old run', true)
const benchResults = resolve(new URL('../bench/results', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
if (resolve(process.cwd()).startsWith(resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')))) prune(benchResults, 'old bench result', false)

console.log(done.length ? done.join('\n') : 'nothing to clean')
console.log(`${dry ? 'dry run — nothing deleted' : 'clean'} · kept the newest ${keep} run(s) · brief, system, references and decisions untouched`)
