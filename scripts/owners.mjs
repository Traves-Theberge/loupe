#!/usr/bin/env node
// loupe — who knows this code: the prime developers for a set of paths.
//
//   node scripts/owners.mjs <path> [<path> …] [--since "12 months ago"] [--repo .]
//
// For the files Loupe touched or reviewed: CODEOWNERS entries that match, then
// git history — authors ranked by commits and by lines changed in those paths
// over the window, with their most recent commit. These are the people a
// handoff is addressed to and whose conventions win. Prints names and GitHub
// handles only (from CODEOWNERS or a users.noreply address) — never emails.
// Read-only; needs git.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const since = opt('since', '12 months ago')
const repo = resolve(opt('repo', '.'))
const paths = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'))
if (!paths.length) {
  console.error('usage: owners.mjs <path> [...] [--since "12 months ago"] [--repo .]')
  process.exit(2)
}
const git = (...a) => {
  try { return execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 }) } catch { return '' }
}

// CODEOWNERS — last matching rule wins, like GitHub
const coFile = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'].map((p) => join(repo, p)).find(existsSync)
const rules = coFile
  ? readFileSync(coFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => { const [pat, ...owners] = l.split(/\s+/); return { pat, owners } })
  : []
const glob = (pat) => new RegExp('^' + (pat.startsWith('/') ? '' : '(.*/)?') + pat.replace(/^\//, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + (pat.endsWith('/') ? '.*' : '(/.*)?') + '$')
const codeowners = {}
for (const p of paths) {
  const relp = p.replaceAll('\\', '/').replace(/^\.\//, '')
  const hit = [...rules].reverse().find((r) => glob(r.pat).test(relp))
  if (hit) codeowners[relp] = hit.owners
}

// git history over the window
const authors = new Map()
const log = git('log', `--since=${since}`, '--no-merges', '--numstat', '--format=@@%an|%ae|%ad', '--date=short', '--', ...paths)
let cur = null
for (const line of log.split(/\r?\n/)) {
  if (line.startsWith('@@')) {
    const [name, email, date] = line.slice(2).split('|')
    const handle = /^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i.exec(email)?.[1] ?? null
    cur = authors.get(name) ?? { name, handle, commits: 0, lines: 0, last: date }
    cur.commits++
    if (date > cur.last) cur.last = date
    authors.set(name, cur)
  } else if (cur && /^\d+\t\d+\t/.test(line)) {
    const [a, d] = line.split('\t')
    cur.lines += Number(a) + Number(d)
  }
}
const ranked = [...authors.values()].sort((a, b) => b.lines + b.commits * 50 - (a.lines + a.commits * 50))
const out = {
  paths,
  window: since,
  codeowners,
  prime: ranked.slice(0, 3).map(({ name, handle, commits, lines, last }) => ({ name, handle, commits, lines, last })),
  others: ranked.slice(3, 8).map(({ name, handle, commits, last }) => ({ name, handle, commits, last })),
  note: ranked.length ? undefined : 'no history in this window — widen --since, or the paths are new',
}
console.log(JSON.stringify(out, null, 2))
