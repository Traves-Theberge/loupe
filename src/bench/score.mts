#!/usr/bin/env node
// Loupe bench — level 2: how good was a run's critique?
//
//   node bench/score.mjs <findings.json | run-dir> [… ] [--json out.json] [--no-history]
//
// A folder is searched for findings.json files (a bench run folder from
// run.mjs, usually <temp>/loupe-bench/<stamp>, or one fixture's folder).
//
// Scores Loupe's findings for the benchmark fixtures against their answer keys
// (bench/fixtures/*.truth.json, matched by `screen`):
//   recall      planted defects found            (a finding matches a defect when its text or
//   precision   findings that match a defect      selector mentions one of the defect's target
//               or a known fault
//   F1                                            words and it cites the defect's rubric id —
//                                                 — or one in its `also`, the checks that fit
//                                                 as well — or, in a second pass, one on the
//                                                 same axis). One finding that names two
//                                                 defects of its check finds both.
//   known       a truth's `known` lists real faults nobody planted: not counted as missed
//               when absent, nor as wrong when reported
//   unexplained findings that match neither: read them, they are wrong, repeated or new
//   severity    matched findings with the right severity
//   size        matched findings on a defect with a `viewport` that name its width
//               in their own `viewport` (the per-size layout checks, L9–L13)
//   cited       findings with a rubric id in evidence.rubric
//   format      findings with every required field, a valid severity, the
//               standard id shape and one of the nine axes (the same list as
//               scripts/validate.mjs)
//   control     high/medium findings on the clean page (should be 0)
// Prints a scorecard per fixture and overall, and appends it to
// bench/history.jsonl unless --no-history (for re-scoring old runs).
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

interface TruthDefect {
  id: string
  rubric: string
  also?: string[]
  severity: string
  viewport?: string | number
  targets: string[]
}

interface TruthKnown {
  rubric: string[]
  targets: string[]
}

interface TruthDoc {
  screen: string
  toolsOnly?: boolean
  screens?: Record<string, unknown>
  defects: TruthDefect[]
  known?: TruthKnown[]
  control?: boolean
}

interface ScoreFinding {
  id: string
  screen: string
  axis: string
  severity: string
  title: string
  detail?: string
  selector?: string
  fix: string
  viewport?: string | number
  rubric?: string
  evidence?: { rubric?: string; [key: string]: unknown }
  [key: string]: unknown
}

interface ScoreFile {
  findings?: ScoreFinding[]
  screens?: Array<{ id: string }>
}

interface ScreenScore {
  found: number
  planted: number
  known: number
  missed: string[]
  findings: number
  extra: string[]
}

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null
const history = !args.includes('--no-history')
const files = args
  .filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--json')
  .flatMap((a) =>
    existsSync(a) && statSync(a).isDirectory()
      ? readdirSync(a, { recursive: true })
          .map(String)
          .filter((f) => /(^|[\\/])findings\.json$/.test(f) && !/node_modules/.test(f))
          .map((f) => join(a, f))
      : [a],
  )
if (!files.length && args.some((a) => !a.startsWith('--'))) {
  console.error('no findings.json found in: ' + args.filter((a) => !a.startsWith('--')).join(' '))
  process.exit(1)
}
if (!files.length) {
  console.error('usage: score.mjs <findings.json | run-dir> [...] [--json out.json] [--no-history]')
  process.exit(2)
}

const truths: Record<string, TruthDoc> = Object.fromEntries(
  readdirSync(join(here, 'fixtures'))
    .filter((f) => f.endsWith('.truth.json'))
    .map((f) => JSON.parse(readFileSync(join(here, 'fixtures', f), 'utf8')) as TruthDoc)
    .filter((t) => !t.toolsOnly)
    .map((t) => [t.screen, t]),
)

const REQUIRED = ['id', 'screen', 'axis', 'severity', 'title', 'fix'] as const
const SEV = ['high', 'medium', 'low']
const AXES = ['layout', 'typography', 'colour', 'responsive', 'intent', 'complexity', 'dead', 'system', 'a11y']
const letter = (r: string | undefined): string => String(r ?? '').trim().charAt(0).toUpperCase()

const all: ScoreFinding[] = files.flatMap((f) => (JSON.parse(readFileSync(f, 'utf8')) as ScoreFile).findings ?? [])
const reviewed = new Set(
  files.flatMap((f) => ((JSON.parse(readFileSync(f, 'utf8')) as ScoreFile).screens ?? []).map((s) => s.id)),
)
const perScreen: Record<string, ScreenScore> = {}
let sevSeen = 0,
  known = 0,
  tp = 0,
  fp = 0,
  fn = 0,
  sevOk = 0,
  cited = 0,
  formatted = 0,
  controlNoise = 0,
  sized = 0,
  sizeOk = 0

for (const [screen, truth] of Object.entries(truths)) {
  const ids = Object.keys(truth.screens ?? { [screen]: 1 })
  const mine = all.filter((f) => ids.includes(f.screen))
  if (!mine.length && !reviewed.has(screen)) continue
  const open = [...truth.defects]
  const matched: Array<{ defect: string; finding: string; severityOk?: boolean; shared?: boolean }> = []
  const extra: ScoreFinding[] = []
  const hayOf = (f: ScoreFinding): string =>
    [f.title, f.detail, f.selector, f.fix, JSON.stringify(f.evidence ?? {})].join(' ').toLowerCase()
  const rubOf = (f: ScoreFinding): string | undefined => f.evidence?.rubric ?? f.rubric
  const hits = (d: TruthDefect, f: ScoreFinding): boolean => d.targets.some((t) => hayOf(f).includes(t.toLowerCase()))
  // Two passes, so a finding that cites a defect's exact check claims it before a
  // same-axis neighbour does: 1) same rubric id, 2) same axis letter.
  const left = [...mine]
  const take = (same: (d: TruthDefect, f: ScoreFinding) => boolean): void => {
    for (const f of [...left]) {
      const i = open.findIndex((d) => same(d, f) && hits(d, f))
      if (i < 0) continue
      const d = open.splice(i, 1)[0]
      left.splice(left.indexOf(f), 1)
      matched.push({ defect: d.id, finding: f.id, severityOk: d.severity === f.severity })
      sevSeen++
      if (d.severity === f.severity) sevOk++
      if (d.viewport) {
        sized++
        if (String(f.viewport ?? '').split('x')[0] === String(d.viewport).split('x')[0]) sizeOk++
      }
    }
  }
  const same = (d: TruthDefect, f: ScoreFinding): boolean =>
    [d.rubric, ...(d.also ?? [])].includes(String(rubOf(f) ?? '').trim().toUpperCase())
  take((d, f) => d.rubric === String(rubOf(f) ?? '').trim().toUpperCase())
  take(same)
  take((d, f) => letter(d.rubric) === letter(rubOf(f)))
  // One finding may cover several defects with one cause.
  for (const d of [...open]) {
    const f = mine.find((x) => same(d, x) && hits(d, x))
    if (f) {
      open.splice(open.indexOf(d), 1)
      matched.push({ defect: d.id, finding: f.id, shared: true })
    }
  }
  const real = [...(truth.known ?? [])]
  const recognised: string[] = []
  for (const f of left) {
    const i = real.findIndex(
      (k) =>
        k.rubric.includes(String(rubOf(f) ?? '').trim().toUpperCase()) &&
        k.targets.some((t) => hayOf(f).includes(t.toLowerCase())),
    )
    if (i < 0) extra.push(f)
    else {
      recognised.push(f.id)
      real.splice(i, 1)
    }
  }
  known += recognised.length
  for (const f of mine) {
    if (rubOf(f)) cited++
    if (REQUIRED.every((k) => Boolean(f[k])) && SEV.includes(f.severity) && /^F\d+$/.test(f.id) && AXES.includes(f.axis)) {
      formatted++
    }
  }
  if (truth.control) controlNoise += extra.filter((f) => f.severity !== 'low').length
  tp += matched.length
  fn += open.length
  fp += extra.length
  perScreen[screen] = {
    found: matched.length,
    planted: truth.defects.length,
    known: recognised.length,
    missed: open.map((d) => `${d.id} (${d.rubric})`),
    findings: mine.length,
    extra: extra.map((f) => `${f.id} ${f.severity} ${f.evidence?.rubric ?? '?'} ${f.title}`),
  }
}

const pct = (n: number, d: number): number | null => (d ? Math.round((n / d) * 1000) / 10 : null)
const recall = pct(tp, tp + fn)
const claimed = Object.values(perScreen).reduce((n, r) => n + r.findings, 0)
const precision = pct(claimed - fp, claimed)
const f1 =
  recall != null && precision != null && recall + precision
    ? Math.round(((2 * recall * precision) / (recall + precision)) * 10) / 10
    : null
const card = {
  at: new Date().toISOString().slice(0, 19),
  level: 'agent',
  recall,
  precision,
  f1,
  known,
  unexplained: fp,
  severity: pct(sevOk, sevSeen),
  size: pct(sizeOk, sized),
  cited: pct(cited, all.length),
  format: pct(formatted, all.length),
  controlNoise,
  findings: all.length,
  perScreen,
}

console.log(
  `recall ${recall}% · precision ${precision}% (${known} known faults, ${fp} unexplained) · F1 ${f1} · severity ${card.severity}%${card.size != null ? ` · size ${card.size}%` : ''} · cited ${card.cited}% · format ${card.format}% · control noise ${controlNoise}`,
)
for (const [s, r] of Object.entries(perScreen)) {
  console.log(`\n${s}: ${r.found}/${r.planted} found${r.known ? `, ${r.known} known` : ''}`)
  if (r.missed.length) console.log('  missed: ' + r.missed.join(', '))
  if (r.extra.length) console.log('  unexplained: ' + r.extra.slice(0, 8).join(' | '))
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(card, null, 2))
if (history) {
  appendFileSync(
    join(here, 'history.jsonl'),
    JSON.stringify({
      at: card.at,
      level: 'agent',
      recall,
      precision,
      f1,
      severity: card.severity,
      size: card.size,
      cited: card.cited,
      format: card.format,
      controlNoise,
    }) + '\n',
  )
}
