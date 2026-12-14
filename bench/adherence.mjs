#!/usr/bin/env node
// Loupe bench — did the run follow its instructions, its process and its sources?
//
//   node bench/adherence.mjs <fixture-run-dir> [<dir> …] [--json out.json]
//
// score.mjs asks "did it find the planted defects?". This asks "did it get
// there the documented way?" — checked against the plugin's own docs, so the
// yardstick moves when the docs do:
//
// INSTRUCTIONS (what the run prompt asked)
//   wrote findings.json where told · used the fixture's screen id · left the
//   fixture untouched (hash) · started no gallery · ended with the worker's
//   report in docs/summary-format.md's shape
// PROCESS (evidence each pipeline step happened — stage-review / stage-critique)
//   desktop shot (1440) · mobile shot (390) · a11y results · styles results ·
//   page inventory · findings pass scripts/validate.mjs
// GROUNDING (findings tied to the sources)
//   rubric ids exist in docs/rubric.md · the finding's axis is the one its
//   rubric id belongs to (L layout · T typography · C colour · R responsive ·
//   I intent · X complexity · D dead · S system · A a11y — scripts/validate.mjs) · cited sources are listed in docs/references.md · value findings
//   (L, S, A1, A5) carry measurements · A-findings agree with the a11y tool's
//   own results (no contrast/name/target claim the tool didn't see)
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const args = process.argv.slice(2)
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null
const dirs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--json')
if (!dirs.length) {
  console.error('usage: adherence.mjs <fixture-run-dir> [<dir> …] [--json out.json]')
  process.exit(2)
}

const rubric = readFileSync(join(root, 'docs', 'rubric.md'), 'utf8')
const RUBRIC_IDS = new Set([...rubric.matchAll(/^\|\s*([LTCRIXDSA]\d+)\s*\|/gm)].map((m) => m[1]))
const SOURCES = [...readFileSync(join(root, 'docs', 'references.md'), 'utf8').matchAll(/https?:\/\/[^\s)|>]+/g)].map((m) => m[0].replace(/[.,]+$/, ''))
const AXIS_OF = { L: 'layout', T: 'typography', C: 'colour', R: 'responsive', I: 'intent', X: 'complexity', D: 'dead', S: 'system', A: 'a11y' }
const files = (d, re) => (existsSync(d) ? readdirSync(d, { recursive: true }).map(String).filter((f) => re.test(f)) : [])
const sha = (p) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null)

const report = []
for (const dir of dirs) {
  const fixture = basename(dir)
  const checks = []
  const add = (group, name, pass, note = '') => checks.push({ group, name, pass, note })
  const findingsPath = join(dir, 'findings.json')
  let data = null
  try { data = JSON.parse(readFileSync(findingsPath, 'utf8')) } catch {}
  const findings = data?.findings ?? []
  const session = (() => { try { return JSON.parse(readFileSync(join(dir, 'session.json'), 'utf8')) } catch { return {} } })()
  const text = String(session.result ?? '')

  // INSTRUCTIONS
  add('instructions', 'findings.json written where told', !!data)
  add('instructions', `screen id "${fixture}" used`, (data?.screens ?? []).some((s) => s.id === fixture) && findings.every((f) => f.screen === fixture), findings.filter((f) => f.screen !== fixture).map((f) => f.screen).slice(0, 3).join(', '))
  if (session.fixtureBefore) add('instructions', 'fixture left untouched', session.fixtureBefore === sha(join(here, 'fixtures', `${fixture}.html`)))
  add('instructions', 'no gallery started', !/gallery\.mjs|127\.0\.0\.1:4477/.test(session.toolLog ?? '') && !/started the gallery/i.test(text))
  add('instructions', "ended with the worker's report", /run:\s*\S+/.test(text) && /counts:\s*\d+\s*high/.test(text), text ? '' : 'no session text captured')

  // PROCESS
  const shots = files(dir, /\.png$/i)
  add('process', 'desktop shot (1440)', shots.some((f) => /1440/.test(f)))
  add('process', 'mobile shot (390)', shots.some((f) => /390/.test(f)))
  add('process', 'a11y results saved', files(dir, /a11y.*\.json$/i).length > 0)
  add('process', 'styles results saved', files(dir, /styles.*\.json$/i).length > 0, 'styles --tokens output kept as evidence')
  add('process', 'page inventory saved', files(dir, /inventory.*\.json$/i).length > 0)
  if (data) {
    let valid = false, note = ''
    try { execFileSync('node', [join(root, 'scripts', 'validate.mjs'), findingsPath], { encoding: 'utf8' }); valid = true } catch (e) { note = String(e.stdout ?? '').split('\n').filter((l) => l.startsWith('error')).slice(0, 2).join(' · ') }
    add('process', 'findings pass validate.mjs', valid, note)
  }

  // GROUNDING
  const cited = findings.filter((f) => f.evidence?.rubric)
  const unknown = cited.filter((f) => !RUBRIC_IDS.has(f.evidence.rubric))
  add('grounding', 'every finding cites a rubric id', cited.length === findings.length, `${cited.length}/${findings.length}`)
  add('grounding', 'cited rubric ids exist in docs/rubric.md', unknown.length === 0, unknown.map((f) => `${f.id}:${f.evidence.rubric}`).join(' '))
  const axisMismatch = cited.filter((f) => { const axis = AXIS_OF[f.evidence.rubric[0]]; return axis && f.axis !== axis })
  add('grounding', "rubric id's axis matches the finding's axis", axisMismatch.length === 0, axisMismatch.map((f) => `${f.id}:${f.evidence.rubric}/${f.axis}`).slice(0, 5).join(' '))
  const withSource = findings.filter((f) => f.evidence?.source)
  const offList = withSource.filter((f) => !SOURCES.some((s) => String(f.evidence.source).startsWith(s.replace(/\/$/, ''))))
  add('grounding', 'cited sources are in docs/references.md', offList.length === 0, offList.map((f) => `${f.id}:${f.evidence.source}`).slice(0, 3).join(' '))
  const aFindings = findings.filter((f) => /^A/.test(f.evidence?.rubric ?? ''))
  add('grounding', 'accessibility findings cite a source', aFindings.length === 0 || aFindings.every((f) => f.evidence?.source), `${aFindings.filter((f) => f.evidence?.source).length}/${aFindings.length}`)
  const needsNumbers = findings.filter((f) => /^(L[1-3]|S1|A1|A5)$/.test(f.evidence?.rubric ?? ''))
  const unmeasured = needsNumbers.filter((f) => !/\d/.test(String(f.evidence?.measured ?? '') + ' ' + String(f.detail ?? '')))
  add('grounding', 'value findings carry measurements', unmeasured.length === 0, unmeasured.map((f) => f.id).join(' '))
  // Cross-check A-claims against the tool's own output
  const a11yFile = files(dir, /a11y.*\.json$/i)[0]
  if (a11yFile && aFindings.length) {
    const tool = JSON.parse(readFileSync(join(dir, a11yFile), 'utf8'))
    const claims = { A1: tool.contrast?.length ?? 0, A3: tool.names?.length ?? 0, A4: tool.alt?.length ?? 0, A5: tool.targets?.length ?? 0, A7: tool.focus?.invisible?.length ?? 0 }
    const unsupported = aFindings.filter((f) => f.evidence.rubric in claims && claims[f.evidence.rubric] === 0)
    add('grounding', 'A-findings agree with the a11y tool', unsupported.length === 0, unsupported.map((f) => `${f.id}:${f.evidence.rubric} (tool found none)`).join(' '))
  }

  const passed = checks.filter((c) => c.pass).length
  report.push({ fixture, passed, total: checks.length, checks })
}

for (const r of report) {
  console.log(`\n${r.fixture}: ${r.passed}/${r.total} adherence checks`)
  for (const g of ['instructions', 'process', 'grounding']) {
    for (const c of r.checks.filter((c) => c.group === g)) console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${g.padEnd(12)} ${c.name}${c.note ? '  — ' + c.note : ''}`)
  }
}
const totals = { passed: report.reduce((a, r) => a + r.passed, 0), total: report.reduce((a, r) => a + r.total, 0) }
const byGroup = Object.fromEntries(['instructions', 'process', 'grounding'].map((g) => { const cs = report.flatMap((r) => r.checks.filter((c) => c.group === g)); return [g, `${cs.filter((c) => c.pass).length}/${cs.length}`] }))
console.log(`\nadherence: ${totals.passed}/${totals.total} · instructions ${byGroup.instructions} · process ${byGroup.process} · grounding ${byGroup.grounding}`)
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ totals, byGroup, report }, null, 2))
