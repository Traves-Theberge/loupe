#!/usr/bin/env node
// Loupe — a project is done: keep what the next change needs, remove the rest.
//
//   node scripts/finish.mjs [.loupe] [--yes] [--anyway] [--keep-gallery]
//
// Without --yes it only says what would stay and what would go. With it:
//   1. folds every run into one, .loupe/runs/<stamp>-finished/ — the newest picture of each
//      screen at each size, its component sheets, how to reach it, every finding with its
//      state (open, approved, fixed, declined and why), the answers, the files changed, a
//      report and finished.md. It is a run like any other: the side panel, the gallery, the
//      app board and Verify read it as they are;
//   2. checks that copy, and only then removes the runs it came from;
//   3. closes the browsers and the gallery this project opened (clean.mjs).
// The brief, profile, design system, references, decisions and the app's list always stay.
// It stops (exit 1) while a run is being worked on, or has answers of the user's that weren't
// applied; --anyway goes on. Finishing again later folds the last finished run in.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { args, helpOrUsage, main, requireNode22, usageError, writeFile, writeJson } from './lib/cdp-connect.mjs'
import { foldRuns } from './lib/finished.mjs'
import type { FoldResult, FoldedRun } from './lib/finished.mjs'

interface MarkBoxEntry {
  id: string
  [key: string]: unknown
}

interface ChangeFileEntry {
  path: string
  why: string[]
  findings: string[]
}

const usage = 'usage: finish.mjs [.loupe] [--yes] [--anyway] [--keep-gallery]'
const here = dirname(fileURLToPath(import.meta.url))
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

function readJson<T = unknown>(p: string): T | null {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T
  } catch {
    return null
  }
}

const sizeOf = (p: string): number => {
  try {
    const st = statSync(p)
    return st.isDirectory() ? readdirSync(p).reduce((n, f) => n + sizeOf(join(p, f)), 0) : st.size
  } catch {
    return 0
  }
}

const mb = (n: number): string => `${(n / 1048576).toFixed(1)} MB`

const copy = (from: string, to: string): void => {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}

// The kept run is meant to be committed: a sign-in token in an address has no place there.
const safe = (text: unknown): string =>
  String(text)
    .replace(/([?&#;](?:[\w-]*(?:token|key|secret|auth|session|password|code|sig(?:nature)?))=)[^&\s"'`)]+/gi, '$1…')
    .replace(/(\/\/)[^/\s@:]+:[^/\s@]+@/g, '$1')

const git = (project: string, ...a: string[]): string => {
  try {
    return execFileSync('git', a, { cwd: project, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

// The boxes only fit a picture of the same width and height.
const shape = (file: string): [number, number] => {
  const b = readFileSync(file)
  return b.length > 24 && b.toString('latin1', 12, 16) === 'IHDR' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [0, 0]
}

const boxesOf = (file: string): MarkBoxEntry[] => {
  const j = readJson<MarkBoxEntry[] | { marks?: MarkBoxEntry[] }>(file)
  return Array.isArray(j) ? j : Array.isArray(j?.marks) ? j.marks : []
}

function write(out: string, id: string, fold: FoldResult, project: string): void {
  const { runs, screens, findings } = fold
  const old: string[] = []
  const kept: Record<string, unknown>[] = []

  for (const s of screens) {
    // Where open findings are drawn, from the newest run that drew them.
    const drawn = new Set<string>()
    for (const { run } of findings.filter((f) => f.open && f.finding.screen === s.id)) {
      const mine = new Map<string, string>(
        findings
          .filter((f) => f.open && f.run === run && f.finding.screen === s.id)
          .map((f) => [f.was, String(f.finding.id)]),
      )
      const dir = join(run.dir, 'marked')
      for (const file of existsSync(dir) ? readdirSync(dir) : []) {
        if (!file.startsWith(`${s.id}-`) || !/^\d+(x\d+)?(-s\d+)?\.png$/.test(file.slice(s.id.length + 1)) || drawn.has(file)) {
          continue
        }
        const all = boxesOf(join(dir, file.replace(/\.png$/, '.json')))
        const boxes = all.filter((b) => mine.has(b.id)).map((b) => ({ ...b, id: mine.get(b.id)! }))
        const same = boxes.length === all.length && boxes.every((b, i) => b.id === all[i].id)
        const bare = [join(dir, 'clean', file), join(run.dir, 'shots', file)].find(
          (p) => existsSync(p) && String(shape(p)) === String(shape(join(dir, file))),
        )
        // Numbers are painted into the marked picture: with others now, only a bare one is right.
        if (!boxes.length || (!same && !bare)) continue
        drawn.add(file)
        copy(same ? join(dir, file) : bare!, join(out, 'marked', file))
        if (bare) copy(bare, join(out, 'marked', 'clean', file))
        writeJson(join(out, 'marked', file.replace(/\.png$/, '.json')), boxes)
      }
    }

    const shots: Record<string, string> = {}
    for (const [size, p] of [...s.pictures].sort(([a], [b]) => parseInt(b) - parseInt(a))) {
      // Beside a drawing of what was open, a later picture keeps its cycle, so both are shown.
      const name = drawn.size && p.cycle ? p.name : `${s.id}-${size}.png`
      copy(p.file, join(out, 'shots', name))
      shots[size] = `shots/${name}`
      if (p.old) old.push(`${s.id}-${size}`)
    }
    for (const [size, file] of s.sheets) {
      copy(file, join(out, 'states', `${s.id}-sheet-${size}.png`))
    }
    const { pictures: _pictures, sheets: _sheets, scroll: _scroll, from, ...rest } = s
    kept.push({ ...rest, ...(rest.route ? { route: safe(rest.route) } : {}), shots, from })
  }

  const all = findings.map(({ run, open, finding }) => {
    const { shot, ...f } = finding
    if (!open || typeof shot !== 'string' || !existsSync(join(run.dir, shot))) return f
    const to = `evidence/${f.id}${extname(shot)}`
    copy(join(run.dir, shot), join(out, to))
    return { ...f, shot: to }
  })

  // What is still a question comes first.
  type KeptFinding = (typeof all)[number]
  const later = (f: KeptFinding): number => (f.status === 'open' ? 0 : f.status === 'approved' ? 1 : 2)
  all.sort((a, b) => later(a) - later(b))

  const newest = runs[0]
  const sizes = [
    ...new Set(
      runs
        .flatMap((r) => [r.run.viewports?.desktop, r.run.viewports?.mobile, ...(r.run.viewports?.sizes ?? [])])
        .filter(Boolean),
    ),
  ]
  const now = new Date().toISOString()
  const commit = git(project, 'rev-parse', '--short', 'HEAD')
  const name = basename(project)
  const sources = [...new Set(runs.flatMap((r) => (r.run.finished ? (r.run.finished.from ?? []) : [r.id])))]
  const renamed = (r: FoldedRun) => (x: string): string => r.ids.get(x) ?? x

  writeJson(join(out, 'run.json'), {
    run: id,
    created: now,
    mode: 'audit',
    request: `${name}, finished`,
    stage: 'done',
    ...(newest.run.url ? { url: safe(newest.run.url) } : {}),
    viewports: { ...(newest.run.viewports ?? {}), ...(sizes.length ? { sizes } : {}) },
    steps: [{ name: 'summary', status: 'done', note: `${plural(sources.length, 'review')} in one` }],
    finished: { at: now, commit: commit || null, from: sources, old },
    updated: [newest.run.updated, newest.run.created].find((v) => !Number.isNaN(Date.parse(v ?? ''))) ?? now,
  })

  writeJson(join(out, 'findings.json'), {
    run: id,
    mode: 'audit',
    request: `${name}, finished`,
    screens: kept,
    findings: all,
  })

  // What is settled counts as answered, so the side panel asks only about the rest.
  writeJson(join(out, 'feedback.json'), {
    updated: now,
    marks: [],
    verdicts: Object.fromEntries(
      all
        .filter((f) => f.status !== 'open')
        .map((f) => [
          f.id,
          { decision: ['declined', 'wontfix'].includes(f.status) ? 'deny' : 'approve', note: f.declinedWhy ?? '', at: now },
        ]),
    ),
    submittedAt: now,
    appliedAt: now,
  })

  writeJson(join(out, 'decisions.json'), {
    approved: all.filter((f) => f.status === 'approved').map((f) => f.id),
    declined: all.filter((f) => f.status === 'declined').map((f) => f.id),
    direction: runs.find((r) => r.decisions?.direction)?.decisions?.direction ?? null,
    answers: runs.flatMap((r) =>
      (Array.isArray(r.decisions?.answers) ? r.decisions.answers : []).map((a: Record<string, unknown>) => ({
        ...a,
        question: String(a?.question ?? '').replace(/^F\d+/, renamed(r)),
        run: a?.run ?? r.id,
      })),
    ),
  })

  const files = new Map<string, ChangeFileEntry>()
  for (const r of runs) {
    for (const c of (r.changes?.files ?? []) as Array<{ path?: string; why?: string; findings?: string[] }>) {
      if (!c?.path) continue
      const f = files.get(c.path) ?? { path: c.path, why: [], findings: [] }
      if (c.why && !f.why.includes(c.why)) f.why.push(c.why)
      f.findings.push(...(c.findings ?? []).map(renamed(r)).filter((x) => !f.findings.includes(x)))
      files.set(c.path, f)
    }
  }
  if (files.size) {
    writeJson(join(out, 'changes.json'), {
      files: [...files.values()].map((f) => ({ ...f, why: f.why.join('; ') })),
    })
  }

  // How to reach each screen, as the newest run that listed it says.
  const reach = screens.flatMap((s) => {
    for (const r of runs) {
      let text = ''
      try {
        text = readFileSync(join(r.dir, 'scope.md'), 'utf8')
      } catch {}
      const l = text.split('\n').find((x) => /^\s*[-*]\s*\[[ xX]\]\s*`?([a-z0-9][\w-]*)/.exec(x)?.[1] === s.id)
      if (l) return [safe(l.trim().replace(/\[ \]/, '[x]'))]
    }
    return []
  })
  if (reach.length) {
    writeFile(join(out, 'scope.md'), `# Scope — how to reach each screen\n\n${reach.join('\n')}\n`)
  }

  const handoff = runs.map((r) => join(r.dir, 'handoff.md')).find(existsSync)
  if (handoff) copy(handoff, join(out, 'handoff.md'))

  const by = (st: string) => all.filter((f) => f.status === st)
  const line = (f: KeptFinding): string =>
    `- ${f.id} (${f.severity}, ${f.screen}): ${f.title}${f.declinedWhy ? ` Why: ${f.declinedWhy}` : ''}`
  const part = (title: string, xs: KeptFinding[]): string =>
    xs.length ? `\n## ${title}\n\n${xs.map(line).join('\n')}\n` : ''

  writeFile(
    join(out, 'finished.md'),
    `# ${name}, finished

Finished ${now.slice(0, 10)}${commit ? ` at commit ${commit}` : ''}, from ${plural(sources.length, 'review')}. The pictures in \`shots/\` are how each screen looked then.

## Changing something later

- Ask Loupe for the change as usual. It starts from the brief, design system, references and decisions in \`.loupe/\`, and doesn't propose again what was turned down here.
- Then ask Loupe to verify. It takes the same screens at the same sizes and compares them with these.
${old.length ? `\nTaken before the last change, so they may show an older screen: ${old.join(', ')}.\n` : ''}${part('Still open', [...by('approved'), ...by('open')])}${part('Turned down', [...by('declined'), ...by('wontfix')])}${part('Fixed', by('fixed'))}`,
  )
}

/** The copy is whole: it validates, and every picture the runs had is there. */
function wrong(out: string, fold: FoldResult): string {
  try {
    execFileSync(process.execPath, [join(here, 'validate.mjs'), join(out, 'findings.json')], { encoding: 'utf8' })
  } catch (e) {
    const err = e as { stdout?: unknown; message?: unknown }
    return String(err.stdout || err.message).trim()
  }
  const doc = readJson(join(out, 'findings.json')) as {
    findings: unknown[]
    screens: Array<{ shots: Record<string, string> }>
  }
  if (doc.findings.length !== fold.findings.length) return 'some findings are missing from the copy'
  const missing = doc.screens.flatMap((s) => Object.values(s.shots)).filter((p) => !sizeOf(join(out, p)))
  return missing.length ? `pictures are missing from the copy: ${missing.join(', ')}` : ''
}

await main(async () => {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const yes = a.has('yes')
  const anyway = a.has('anyway')
  const keepGallery = a.has('keep-gallery')
  a.has('dry-run') // what it does without --yes
  const odd = a.argv.find((x) => x.startsWith('--'))
  if (odd || a.argv.length > 1) usageError(usage, `unknown option ${odd ?? a.argv[1]}`)
  const loupe = resolve(a.argv[0] ?? '.loupe')
  const project = dirname(loupe)
  if (basename(loupe) !== '.loupe' || !existsSync(loupe)) usageError(usage, `no .loupe folder at ${loupe}`)

  const fold = foldRuns(loupe)
  const { runs, screens, findings, replaced, waiting, empty } = fold
  if (!runs.length) {
    console.log('nothing to finish: this project has no reviews')
    return
  }
  if (runs.length === 1 && runs[0].run.finished) {
    console.log(`already finished: ${join(loupe, 'runs', runs[0].id)}`)
    return
  }
  if (!screens.length) {
    usageError(usage, 'no review here has any screens, so there is nothing to keep. To remove them: clean.mjs .loupe --all')
  }

  const n = (st: string): number => findings.filter((f) => f.finding.status === st).length
  const pictures = screens.reduce((t, s) => t + s.pictures.size, 0)
  const old = screens.flatMap((s) =>
    [...s.pictures].filter(([, p]) => p.old).map(([size]) => `${s.id} at ${size}`),
  )
  const bare = screens.filter((s) => !s.pictures.size).map((s) => s.id)

  console.log(`keep    ${plural(screens.length, 'screen')}, ${plural(pictures, 'picture')} (the newest at each size)`)
  console.log(
    `keep    ${plural(findings.length, 'finding')}: ${n('open')} open, ${n('approved')} approved but not fixed, ${n('fixed')} fixed, ${n('declined') + n('wontfix')} turned down`,
  )
  console.log(
    `keep    ${['brief.json', 'system.json', 'system.md', 'system', 'decisions.json', 'app.json', 'references'].filter((f) => existsSync(join(loupe, f))).join(', ') || 'no brief, design system or references here'}`,
  )
  console.log(
    `remove  ${plural(runs.length, 'run folder')}, ${mb(runs.reduce((t, r) => t + sizeOf(r.dir), 0))}: ${runs.map((r) => r.id).join(', ')}`,
  )
  for (const r of replaced) console.log(`drop    ${r.run} ${r.id}, reviewed again in ${r.by}: ${r.title}`)
  if (empty.length) {
    console.log(`note    no findings were written in ${empty.join(', ')}; nothing of it is kept unless its pictures are of a screen above`)
  }
  if (old.length) console.log(`note    taken before the last change, so capture again first: ${old.join(', ')}`)
  if (bare.length) console.log(`note    no picture of ${bare.join(', ')}`)
  for (const w of waiting) console.log(`stop    ${w.message}`)
  if (waiting.length && !anyway) {
    console.log('\nNothing was changed. Deal with these first, or add --anyway.')
    process.exitCode = 1
    return
  }
  if (!yes) {
    console.log('\nNothing was changed. To do it, add --yes.')
    return
  }

  const d = new Date()
  const two = (x: number): string => String(x).padStart(2, '0')
  const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`
  let id = `${stamp}-finished`
  for (let i = 2; existsSync(join(loupe, 'runs', id)); i++) id = `${stamp}-finished-${i}`
  const draft = join(loupe, `finishing-${process.pid}`)
  const out = join(loupe, 'runs', id)

  try {
    write(draft, id, fold, project)
    const problem = wrong(draft, fold)
    if (problem) throw new Error(`the copy isn't right, so nothing was removed:\n${problem}`)
    renameSync(draft, out)
  } catch (e) {
    rmSync(draft, { recursive: true, force: true })
    throw e
  }

  try {
    execFileSync(process.execPath, [join(here, 'report.mjs'), join(out, 'findings.json')], { stdio: 'ignore' })
  } catch {
    console.log('note    the report could not be built; run report.mjs on it')
  }

  const stuck: string[] = []
  for (const r of runs) {
    try {
      rmSync(r.dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    } catch (e) {
      stuck.push(`${r.id} (${(e as NodeJS.ErrnoException).code})`)
    }
  }

  console.log(`\nfinished: ${out}  (${mb(sizeOf(out))})`)
  if (stuck.length) {
    console.log(`still there, in use: ${stuck.join(', ')}. Close what has it open and finish again.`)
    process.exitCode = 1
  }

  try {
    console.log(
      execFileSync(
        process.execPath,
        [join(here, 'clean.mjs'), loupe, '--processes', ...(keepGallery ? ['--keep-gallery'] : [])],
        { cwd: project, encoding: 'utf8' },
      ).trim(),
    )
  } catch (e) {
    const err = e as { stderr?: unknown; message?: unknown }
    console.log(`note    clean.mjs: ${String(err.stderr || err.message).trim()}`)
  }

  const path = `.loupe/runs/${id}`
  if (git(project, 'rev-parse', '--show-toplevel')) {
    console.log(
      `\nTo keep it with the project, look through the pictures for private data, then: git add ${git(project, 'check-ignore', path) ? '-f ' : ''}"${path}"`,
    )
  }
})
