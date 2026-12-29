#!/usr/bin/env node
// Loupe — who knows this code: the prime developers for a set of paths.
//
//   node scripts/owners.mjs <path> [<path> …] [--since "12 months ago"] [--repo .] [--json out.json]
//
// For the files Loupe touched or reviewed: CODEOWNERS entries that match, then
// git history — authors ranked by commits and by lines changed in those paths
// over the window, with their most recent commit. These are the people a
// handoff is addressed to and whose conventions win. Prints names and GitHub
// handles only (from CODEOWNERS or a users.noreply address) — never emails;
// email owners in CODEOWNERS are left out. --json also writes the result to a
// file (UTF-8, so no shell redirect is needed). Read-only; needs git.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

interface CodeownerRule {
  pat: string
  owners: string[]
}

interface AuthorStats {
  name: string
  handle: string | null
  commits: number
  lines: number
  last: string
}

const args = process.argv.slice(2)
const usage = 'usage: owners.mjs <path> [...] [--since "12 months ago"] [--repo .] [--json out.json]'

if (args.includes('--help')) {
  console.log(usage)
  process.exit(0)
}

const opt = <T,>(name: string, fallback: T): string | T =>
  args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback

const since = String(opt('since', '12 months ago'))
const repo = resolve(String(opt('repo', '.')))
const jsonOut = opt<string | null>('json', null)
const paths = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'))

if (!paths.length) {
  console.error(usage)
  process.exit(2)
}

let gitMissing = false
const git = (...a: string[]): string => {
  try {
    return execFileSync('git', ['-C', repo, ...a], {
      encoding: 'utf8',
      maxBuffer: 1 << 26,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') gitMissing = true
    return ''
  }
}

// CODEOWNERS — last matching rule wins, like GitHub
const coFile = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'].map((p) => join(repo, p)).find(existsSync)
const rules: CodeownerRule[] = coFile
  ? readFileSync(coFile, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const [pat, ...owners] = l.split(/\s+/)
        return { pat, owners: owners.filter((o) => !o.includes('@') || o.startsWith('@')) }
      })
  : []

const glob = (pat: string): RegExp =>
  new RegExp(
    '^' +
      (pat.startsWith('/') ? '' : '(.*/)?') +
      pat
        .replace(/^\//, '')
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '§')
        .replace(/\*/g, '[^/]*')
        .replace(/§/g, '.*') +
      (pat.endsWith('/') ? '.*' : '(/.*)?') +
      '$',
  )

const codeowners: Record<string, string[]> = {}
for (const p of paths) {
  const relp = p.replaceAll('\\', '/').replace(/^\.\//, '')
  const hit = [...rules].reverse().find((r) => glob(r.pat).test(relp))
  if (hit) codeowners[relp] = hit.owners
}

// git history over the window
const authors = new Map<string, AuthorStats>()
const log = git(
  'log',
  `--since=${since}`,
  '--no-merges',
  '--numstat',
  '--format=@@%an|%ae|%ad',
  '--date=short',
  '--',
  ...paths,
)
let cur: AuthorStats | null = null
for (const line of log.split(/\r?\n/)) {
  if (line.startsWith('@@')) {
    const [name, email, date] = line.slice(2).split('|')
    const handle = /^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i.exec(email)?.[1] ?? null
    cur = authors.get(name) ?? { name, handle, commits: 0, lines: 0, last: date }
    cur.commits++
    if (date > cur.last) cur.last = date
    authors.set(name, cur)
  } else if (cur && /^\d+\t\d+\t/.test(line)) {
    const [added, deleted] = line.split('\t')
    cur.lines += Number(added) + Number(deleted)
  }
}

const ranked = [...authors.values()].sort((a, b) => b.lines + b.commits * 50 - (a.lines + a.commits * 50))
const out = {
  paths,
  window: since,
  codeowners,
  prime: ranked.slice(0, 3).map(({ name, handle, commits, lines, last }) => ({ name, handle, commits, lines, last })),
  others: ranked.slice(3, 8).map(({ name, handle, commits, last }) => ({ name, handle, commits, last })),
  note: gitMissing
    ? 'git not available — install git or put it on PATH; CODEOWNERS only'
    : ranked.length
      ? undefined
      : 'no history in this window — widen --since, or the paths are new',
}

const json = JSON.stringify(out, null, 2)
if (jsonOut) writeFileSync(jsonOut, json)
console.log(json)
