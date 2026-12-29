#!/usr/bin/env node
// Loupe — Lighthouse and IBM Equal Access, as two more pairs of eyes on a screen.
//
//   node scripts/checkers.mjs status
//       Are they installed, and which versions.
//   node scripts/checkers.mjs install
//       Fetches both from npm (about 120 MB), at the versions named below, into ~/.loupe/tools
//       (LOUPE_TOOLS for another place). Loupe never does this by itself: ask the user first.
//   node scripts/checkers.mjs <run-dir> <screen-id> [--only ibm,lighthouse] [--sizes 1440x900,390x844]
//                             [--port N] [--page TEXT]
//       IBM Equal Access looks at the page as it is now, at each size (WCAG 2.2 A and AA).
//       Lighthouse opens the page's address anew in a tab of its own, as a phone and as a
//       desktop: speed, accessibility (axe), good practice and search. It keeps the
//       browser's storage and sends nothing anywhere.
//       Writes <run>/checkers-<screen-id>.json:
//         found[]     what failed: { tools, rule, title, sc, standard, rubric, severity,
//                     selector, snippet, sizes }; the same thing from both is one entry
//         look[]      what a tool only asks a person to look at: { tool, title, sc, count }
//         lighthouse  { mobile, desktop } → { scores, metrics, improve[] }
// Exit 0 whatever it finds; 1 on errors, 2 on usage, 3 when they aren't installed.
import { spawn } from 'node:child_process'
import type { SpawnOptions } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PAGE_HELPERS,
  args,
  captureSizes,
  connect,
  emulate,
  helpOrUsage,
  loadProfile,
  main,
  parseSize,
  requireNode22,
  settle,
  target,
  usageError,
  writeJson,
} from './lib/cdp-connect.mjs'
import { checkFor, wcag } from './lib/standards.mjs'
import type { StandardInfo } from './lib/standards.mjs'
import type { RunMeta, Severity } from './lib/types.mjs'

// Ambient browser globals available when `askIbm` is serialized and run in the page.
declare const ace: {
  Checker: new () => {
    rulesets: Array<{
      id: string
      checkpoints: Array<{
        num: string
        wcagLevel: string
        rules?: Array<{ id: string }>
      }>
    }>
    check: (
      doc: Document,
      rulesets: string[],
    ) => Promise<{
      results: Array<{
        ruleId: string
        message: string
        value: [string, string]
        path: { dom: string }
        snippet?: string
      }>
    }>
  }
}
declare function elementPath(el: Node): string

const usage =
  'usage: checkers.mjs status | install | <run-dir> <screen-id> [--only ibm,lighthouse] [--sizes WxH,…] [--port N] [--page TEXT]'

const WANT: Record<string, string> = {
  lighthouse: '13.9.1',
  'accessibility-checker-engine': '4.0.36',
}

const NAMES: Record<string, string> = {
  lighthouse: 'Lighthouse',
  'accessibility-checker-engine': 'IBM Equal Access',
}

export const toolsDir = (): string => resolve(process.env.LOUPE_TOOLS || join(homedir(), '.loupe', 'tools'))
const inTools = (...p: string[]): string => join(toolsDir(), 'node_modules', ...p)

const versionOf = (name: string): string | null => {
  try {
    return (JSON.parse(readFileSync(inTools(name, 'package.json'), 'utf8')) as { version?: string }).version ?? null
  } catch {
    return null
  }
}

export const installed = (): boolean => Object.keys(WANT).every((name) => Boolean(versionOf(name)))

interface RunOptions extends SpawnOptions {
  ms?: number
}

function run(cmd: string, argv: string[], more: RunOptions = {}): Promise<string> {
  return new Promise((ok, no) => {
    const { ms = 120000, ...spawnOpts } = more
    const p = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...spawnOpts })
    let said = ''
    const end = setTimeout(() => p.kill(), ms)
    for (const s of [p.stdout, p.stderr]) {
      s?.on('data', (d: Buffer | string) => {
        said += String(d)
      })
    }
    p.on('error', no)
    p.on('close', (code) => {
      clearTimeout(end)
      if (code) {
        no(new Error(said.trim().slice(-600) || `it ended with ${code}`))
      } else {
        ok(said)
      }
    })
  })
}

async function install(): Promise<void> {
  mkdirSync(toolsDir(), { recursive: true })
  const file = join(toolsDir(), 'package.json')
  if (!existsSync(file)) writeFileSync(file, '{ "private": true }\n')
  // Nothing they bring is run while installing. The words are fixed, so a shell (npm.cmd needs one) is safe.
  const words = [
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--save-exact',
    ...Object.entries(WANT).map(([n, v]) => `${n}@${v}`),
  ]
  if (process.platform === 'win32') {
    await run(`npm ${words.join(' ')}`, [], { cwd: toolsDir(), shell: true, ms: 600000 })
  } else {
    await run('npm', words, { cwd: toolsDir(), ms: 600000 })
  }
  status()
}

function status(): void {
  for (const [n, v] of Object.entries(WANT)) {
    const has = versionOf(n)
    const detail = has ? `${has}${has === v ? '' : ` (Loupe is tried with ${v})`}` : 'not installed'
    console.log(`${NAMES[n]}: ${detail}`)
  }
}

interface RawCheckerFinding {
  rule: string
  title: string
  sc: string | null
  severity?: Severity
  selector: string
  snippet: string
}

interface TaggedCheckerFinding extends RawCheckerFinding {
  tool: string
  size: string
}

interface LookEntry {
  tool?: string
  title: string
  sc: string
  count: number
}

/** In the page: IBM's engine is there already. Only failures it is sure of are failures. */
async function askIbm(): Promise<string> {
  const checker = new ace.Checker()
  const ruleset = checker.rulesets.find((r) => r.id === 'WCAG_2_2')
  const scByRule: Record<string, string> = {}
  if (ruleset) {
    for (const checkpoint of ruleset.checkpoints) {
      if (!/^A{1,2}$/.test(checkpoint.wcagLevel)) continue
      for (const rule of checkpoint.rules ?? []) {
        scByRule[rule.id] ??= checkpoint.num
      }
    }
  }
  const report = await checker.check(document, ['WCAG_2_2'])
  const found: Array<{ rule: string; title: string; sc: string; selector: string; snippet: string }> = []
  const look: Record<string, { title: string; sc: string; count: number }> = {}
  for (const item of report.results) {
    if (item.value[1] === 'PASS' || !scByRule[item.ruleId] || /loupe-/.test(item.snippet ?? '')) continue
    if (item.value[0] === 'VIOLATION' && item.value[1] === 'FAIL') {
      let node: Node | null = null
      try {
        node = document.evaluate(item.path.dom, document, null, 9).singleNodeValue
      } catch {}
      found.push({
        rule: item.ruleId,
        title: item.message,
        sc: scByRule[item.ruleId],
        selector: node ? elementPath(node) : item.path.dom,
        snippet: (item.snippet ?? '').slice(0, 160),
      })
    } else {
      const entry = (look[item.ruleId] ??= {
        title: item.message,
        sc: scByRule[item.ruleId],
        count: 0,
      })
      entry.count++
    }
  }
  return JSON.stringify({ found, look: Object.values(look) })
}

const axeSc = (tags: string[] = []): string | null => {
  for (const t of tags) {
    const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(t)
    if (m) {
      const sc = m.slice(1).join('.')
      if (wcag(sc)) return sc
    }
  }
  return null
}

export interface LighthouseAudit {
  id: string
  title: string
  score: number | null
  scoreDisplayMode?: string
  displayValue?: string
  details?: {
    debugData?: { tags?: string[]; impact?: string }
    items?: Array<{ node?: { selector?: string; snippet?: string } }>
  }
}

export interface LighthouseCategory {
  score: number | null
  auditRefs?: Array<{ id: string }>
}

export interface LighthouseReport {
  categories: Record<string, LighthouseCategory>
  audits: Record<string, LighthouseAudit>
}

export interface LighthouseSummary {
  scores: Record<string, number | null>
  metrics: {
    largestContent: string | null
    layoutShift: string | null
    blocking: string | null
  }
  improve: Array<{ area: string; title: string; value?: string }>
}

export interface ParsedLighthouse extends LighthouseSummary {
  found: Array<RawCheckerFinding & { severity: Severity }>
}

/** What Lighthouse's report says, in the shape of the file. */
export function readLighthouse(l: LighthouseReport): ParsedLighthouse {
  const refs = (category: string): LighthouseAudit[] =>
    (l.categories[category]?.auditRefs ?? [])
      .map((r) => l.audits[r.id])
      .filter(
        (a): a is LighthouseAudit =>
          Boolean(a) &&
          a.score !== null &&
          a.score < 0.9 &&
          !['informative', 'manual', 'notApplicable', 'error'].includes(a.scoreDisplayMode ?? ''),
      )

  const found = refs('accessibility').flatMap((a) => {
    const debug = a.details?.debugData ?? {}
    const sc = axeSc(debug.tags)
    const impact = debug.impact ?? ''
    const severity: Severity = !sc
      ? 'low'
      : /critical|serious/.test(impact)
        ? 'high'
        : impact === 'minor'
          ? 'low'
          : 'medium'
    const items = a.details?.items?.length ? a.details.items : [{}]
    return items.slice(0, 40).map((item) => ({
      rule: a.id,
      title: a.title,
      sc,
      severity,
      selector: item.node?.selector ?? '',
      snippet: (item.node?.snippet ?? '').slice(0, 160),
    }))
  })

  const metric = (id: string): string | null => l.audits[id]?.displayValue ?? null

  const scores = Object.fromEntries(
    Object.entries(l.categories).map(([k, v]) => [k, v.score === null ? null : Math.round(v.score * 100)]),
  )

  const improve = ['performance', 'best-practices', 'seo'].flatMap((category) =>
    refs(category)
      .filter(
        (a) =>
          !/^(first-contentful|largest-contentful|cumulative|total-blocking|speed-index|interactive)/.test(a.id),
      )
      .map((a) => ({
        area: category,
        title: a.title,
        ...(a.displayValue ? { value: a.displayValue } : {}),
      })),
  )

  return {
    found,
    scores,
    metrics: {
      largestContent: metric('largest-contentful-paint'),
      layoutShift: metric('cumulative-layout-shift'),
      blocking: metric('total-blocking-time'),
    },
    improve,
  }
}

const RANK: Record<Severity, number> = { high: 3, medium: 2, low: 1 }

export interface MergedFinding {
  tools: string[]
  rule: string
  title: string
  sc: string | null
  standard: StandardInfo | null
  rubric: string
  severity: Severity
  selector: string
  snippet: string
  sizes: string[]
}

/** The same element failing the same requirement is one problem, whoever saw it. */
export function merge(list: TaggedCheckerFinding[]): MergedFinding[] {
  const all = new Map<string, MergedFinding>()
  for (const f of list) {
    const key = `${f.sc ?? f.rule}|${f.selector || f.rule}`
    const had = all.get(key)
    const sev: Severity = f.severity ?? 'medium'
    if (!had) {
      all.set(key, {
        tools: [f.tool],
        rule: f.rule,
        title: f.title,
        sc: f.sc,
        standard: f.sc ? wcag(f.sc) : null,
        rubric: (f.sc ? checkFor(f.sc) : null) ?? 'A9',
        severity: sev,
        selector: f.selector,
        snippet: f.snippet,
        sizes: [f.size],
      })
      continue
    }
    if (!had.tools.includes(f.tool)) had.tools.push(f.tool)
    if (!had.sizes.includes(f.size)) had.sizes.push(f.size)
    if ((RANK[sev] ?? 0) > RANK[had.severity]) had.severity = sev
  }
  return [...all.values()].sort((a, b) => RANK[b.severity] - RANK[a.severity])
}

interface CheckersOutput {
  at: string
  url: string
  versions: Record<string, string | null>
  lighthouse?: Record<string, LighthouseSummary>
  found?: MergedFinding[]
  look?: LookEntry[]
}

async function check(
  where: { port: number; pageMatch?: string | null },
  dir: string,
  id: string,
  only: string[],
  sizes: string[],
): Promise<void> {
  if (!installed()) {
    console.error(
      'Lighthouse and IBM Equal Access are not installed. Ask the user, then: node checkers.mjs install (about 120 MB, once, into ~/.loupe/tools)',
    )
    process.exitCode = 3
    return
  }
  const conn = await connect({ port: where.port, pageMatch: where.pageMatch ?? undefined })
  const url = await conn.evaluate<string>('location.href')
  const list: TaggedCheckerFinding[] = []
  const look = new Map<string, LookEntry>()
  const out: CheckersOutput = {
    at: new Date().toISOString(),
    url,
    versions: Object.fromEntries(Object.keys(WANT).map((n) => [NAMES[n], versionOf(n)])),
  }

  try {
    if (only.includes('ibm')) {
      const engine = readFileSync(inTools('accessibility-checker-engine', 'ace.js'), 'utf8')
      for (const size of sizes) {
        const held = await emulate(conn, size)
        try {
          await settle(conn, 200, 3000)
          const raw = await conn.evaluate<string>(
            `(async () => { ${PAGE_HELPERS}\n${engine}\n; return (${askIbm.toString()})() })()`,
          )
          const parsed = JSON.parse(raw) as {
            found: Array<RawCheckerFinding & { sc: string }>
            look: Array<{ title: string; sc: string; count: number }>
          }
          list.push(...parsed.found.map((f) => ({ ...f, tool: NAMES['accessibility-checker-engine'], size })))
          for (const l of parsed.look) {
            look.set(l.title, { tool: NAMES['accessibility-checker-engine'], ...l })
          }
        } finally {
          await held.release().catch(() => {})
        }
      }
    }

    if (only.includes('lighthouse')) {
      const tmp = mkdtempSync(join(tmpdir(), 'loupe-lighthouse-'))
      out.lighthouse = {}
      try {
        // One after the other: side by side they would slow each other down, and speed is measured.
        for (const as of ['mobile', 'desktop'] as const) {
          const file = join(tmp, `${as}.json`)
          await run(process.execPath, [
            inTools('lighthouse', 'cli', 'index.js'),
            url,
            `--port=${where.port}`,
            '--output=json',
            `--output-path=${file}`,
            '--quiet',
            '--no-enable-error-reporting',
            '--disable-storage-reset',
            '--disable-full-page-screenshot',
            ...(as === 'desktop' ? ['--preset=desktop'] : []),
          ])
          const { found, ...rest } = readLighthouse(JSON.parse(readFileSync(file, 'utf8')) as LighthouseReport)
          const selectorsJson = JSON.stringify(found.map((f) => f.selector))
          const pathsJson = await conn.evaluate<string>(
            `(() => { ${PAGE_HELPERS} return JSON.stringify(${selectorsJson}.map((s) => { try { const e = document.querySelector(s); return e ? elementPath(e) : s } catch { return s } })) })()`,
          )
          const paths = JSON.parse(pathsJson) as string[]
          list.push(
            ...found.map((f, i) => ({
              ...f,
              selector: paths[i] ?? f.selector,
              tool: 'Lighthouse',
              size: as,
            })),
          )
          out.lighthouse[as] = rest
        }
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    }
  } finally {
    conn.close()
  }

  out.found = merge(list)
  out.look = [...look.values()]
  writeJson(join(dir, `checkers-${id}.json`), out)

  for (const [as, l] of Object.entries(out.lighthouse ?? {})) {
    const scoreText = Object.entries(l.scores)
      .map(([k, v]) => `${k} ${v ?? 'none'}`)
      .join(', ')
    console.log(`Lighthouse, ${as}: ${scoreText}`)
  }
  console.log(`${out.found.length} failed, ${out.look.length} to look at by eye`)
  for (const f of out.found.slice(0, 20)) {
    console.log(`  ${f.severity} ${f.standard?.name ?? 'good practice'} ${f.title}  ${f.selector}  (${f.tools.join(', ')})`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const profile = loadProfile()
  const where = target(a, profile)
  const only = String(a.flag('only', 'ibm,lighthouse')).split(',')
  const sizesFlag = String(a.flag('sizes', ''))
  const [dir, id] = a.argv
  await main(async () => {
    if (dir === 'install' && !id) return install()
    if (dir === 'status' && !id) return status()
    if (!dir || !/^[\w][\w.-]*$/.test(id ?? '')) usageError(usage)
    if (!existsSync(dir)) usageError(usage, `no run folder at ${dir}`)
    if (only.some((o) => !['ibm', 'lighthouse'].includes(o))) {
      usageError(usage, '--only takes ibm, lighthouse or both')
    }
    let runMeta: RunMeta = {}
    try {
      runMeta = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as RunMeta
    } catch {}
    const sizes = sizesFlag
      ? sizesFlag.split(',').map((x) => x.trim())
      : [...new Set(captureSizes(profile, runMeta))]
    if (!sizes.every((s) => Boolean(parseSize(s)))) {
      usageError(usage, '--sizes must be a comma-separated list of WxH')
    }
    await check(where, dir, id, only, sizes)
  })
}
