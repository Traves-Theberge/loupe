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
//   recall      planted defects found            (a finding matches a defect when its
//   precision   findings that match a defect      rubric id shares the defect's axis
//   F1                                            letter and its text or selector mentions
//                                                 one of the defect's target words)
//   severity    matched findings with the right severity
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

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null
const history = !args.includes('--no-history')
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--json').flatMap((a) => (existsSync(a) && statSync(a).isDirectory() ? readdirSync(a, { recursive: true }).map(String).filter((f) => /(^|[\\/])findings\.json$/.test(f) && !/node_modules/.test(f)).map((f) => join(a, f)) : [a]))
if (!files.length && args.some((a) => !a.startsWith('--'))) {
  console.error('no findings.json found in: ' + args.filter((a) => !a.startsWith('--')).join(' '))
  process.exit(1)
}
if (!files.length) {
  console.error('usage: score.mjs <findings.json | run-dir> [...] [--json out.json] [--no-history]')
  process.exit(2)
}

const truths = Object.fromEntries(
  readdirSync(join(here, 'fixtures'))
    .filter((f) => f.endsWith('.truth.json'))
    .map((f) => JSON.parse(readFileSync(join(here, 'fixtures', f), 'utf8')))
    .map((t) => [t.screen, t]),
)

const REQUIRED = ['id', 'screen', 'axis', 'severity', 'title', 'fix']
const SEV = ['high', 'medium', 'low']
const AXES = ['layout', 'typography', 'colour', 'responsive', 'intent', 'complexity', 'dead', 'system', 'a11y']
const letter = (r) => String(r ?? '').trim().charAt(0).toUpperCase()

const all = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).findings ?? [])
const perScreen = {}
let tp = 0, fp = 0, fn = 0, sevOk = 0, cited = 0, formatted = 0, controlNoise = 0

for (const [screen, truth] of Object.entries(truths)) {
  const mine = all.filter((f) => f.screen === screen)
  if (!mine.length && !files.some((f) => readFileSync(f, 'utf8').includes(`"${screen}"`))) continue
  const open = [...truth.defects]
  const matched = []
  const extra = []
  for (const f of mine) {
    const hay = [f.title, f.detail, f.selector, f.fix, JSON.stringify(f.evidence ?? {})].join(' ').toLowerCase()
    const rub = f.evidence?.rubric ?? f.rubric
    const i = open.findIndex((d) => letter(d.rubric) === letter(rub) && d.targets.some((t) => hay.includes(t.toLowerCase())))
    if (i >= 0) {
      const d = open.splice(i, 1)[0]
      matched.push({ defect: d.id, finding: f.id, severityOk: d.severity === f.severity })
      if (d.severity === f.severity) sevOk++
    } else extra.push(f)
    if (rub) cited++
    if (REQUIRED.every((k) => f[k]) && SEV.includes(f.severity) && /^F\d+$/.test(f.id) && AXES.includes(f.axis)) formatted++
  }
  if (truth.control) controlNoise += extra.filter((f) => f.severity !== 'low').length
  tp += matched.length
  fn += open.length
  fp += truth.control ? extra.filter((f) => f.severity !== 'low').length : extra.length
  perScreen[screen] = {
    found: matched.length,
    planted: truth.defects.length,
    missed: open.map((d) => `${d.id} (${d.rubric})`),
    extra: extra.map((f) => `${f.id} ${f.severity} ${f.evidence?.rubric ?? '?'} ${f.title}`),
  }
}

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null)
const recall = pct(tp, tp + fn)
const precision = pct(tp, tp + fp)
const f1 = recall != null && precision != null && recall + precision ? Math.round(((2 * recall * precision) / (recall + precision)) * 10) / 10 : null
const card = {
  at: new Date().toISOString().slice(0, 19),
  level: 'agent',
  recall, precision, f1,
  severity: pct(sevOk, tp),
  cited: pct(cited, all.length),
  format: pct(formatted, all.length),
  controlNoise,
  findings: all.length,
  perScreen,
}

console.log(`recall ${recall}% · precision ${precision}% · F1 ${f1} · severity ${card.severity}% · cited ${card.cited}% · format ${card.format}% · control noise ${controlNoise}`)
for (const [s, r] of Object.entries(perScreen)) {
  console.log(`\n${s}: ${r.found}/${r.planted} found`)
  if (r.missed.length) console.log('  missed: ' + r.missed.join(', '))
  if (r.extra.length) console.log('  unmatched: ' + r.extra.slice(0, 8).join(' | '))
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(card, null, 2))
if (history) appendFileSync(join(here, 'history.jsonl'), JSON.stringify({ at: card.at, level: 'agent', recall, precision, f1, severity: card.severity, cited: card.cited, format: card.format, controlNoise }) + '\n')
