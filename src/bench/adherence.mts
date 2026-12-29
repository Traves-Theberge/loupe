#!/usr/bin/env node
// Loupe bench — did the run follow its instructions, its process and its sources?
//
//   node bench/adherence.mjs <fixture-run-dir | bench-run-dir> [<dir> …] [--json out.json]
//
// A bench run folder (bench/run.mjs writes <temp>/loupe-bench/<stamp>/) is
// expanded to its fixture folders. Files are found anywhere below a fixture
// folder, so a run written under .loupe/runs/<run>/ inside it counts.
//
// score.mjs asks "did it find the planted defects?". This asks "did it get
// there the documented way?" — checked against the plugin's own docs, so the
// yardstick moves when the docs do:
//
// INSTRUCTIONS (what the run prompt asked)
//   wrote findings.json where told · used the fixture's screen id · left the
//   fixture untouched (hash) · started no gallery · ended with the worker's
//   report in docs/summary-format.md's shape
// PROCESS (the files docs/pipeline.md says each stage writes)
//   shots/<id>-1440.png · shots/<id>-390.png · scroll-<id>-<w>.json ·
//   inventory-<id>.json · styles-<id>.json · a11y-<id>.json ·
//   components-<id>.json · components.json · health-<id>.json (Review checks
//   what's behind the UI with health, not `cdp errors`) · fit- and
//   controls-<id>-<w>.json (the fit sweep at every size) · findings pass
//   scripts/validate.mjs · marked/<id>-<w>.png · changes.json when the run
//   fixed anything. feedback.json (the gallery's) is optional and not checked.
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

interface FindingItem {
  id: string
  screen: string
  axis?: string
  severity?: string
  status?: string
  source?: string
  detail?: string
  impact?: string
  accept?: string
  confidence?: string
  evidence?: {
    rubric?: string
    source?: string
    measured?: unknown
  }
}

interface ScreenItem {
  id: string
  shots?: Record<string, unknown>
}

interface FindingsDoc {
  mode?: string
  screens?: ScreenItem[]
  findings?: FindingItem[]
}

interface SessionDoc {
  result?: unknown
  fixtureBefore?: string
  toolLog?: string
}

interface A11yToolOutput {
  contrast?: unknown[]
  names?: unknown[]
  alt?: unknown[]
  targets?: unknown[]
  focus?: { invisible?: unknown[] }
}

interface CheckItem {
  group: string
  name: string
  pass: boolean
  note: string
}

interface ReportEntry {
  fixture: string
  passed: number
  total: number
  checks: CheckItem[]
}

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const args = process.argv.slice(2)
const jsonOut = args.includes('--json') ? (args[args.indexOf('--json') + 1] ?? null) : null
const given = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--json')
// A bench run root holds one folder per fixture (each with findings.json or session.json).
const dirs = given.flatMap((d) => {
  if (existsSync(join(d, 'findings.json')) || existsSync(join(d, 'session.json'))) return [d]
  const subs = existsSync(d)
    ? readdirSync(d, { withFileTypes: true })
        .filter((e) => e.isDirectory() && (existsSync(join(d, e.name, 'findings.json')) || existsSync(join(d, e.name, 'session.json'))))
        .map((e) => join(d, e.name))
    : []
  return subs.length ? subs : [d]
})
if (!dirs.length) {
  console.error('usage: adherence.mjs <fixture-run-dir> [<dir> …] [--json out.json]')
  process.exit(2)
}

const rubric = readFileSync(join(root, 'docs', 'rubric.md'), 'utf8')
const RUBRIC_IDS = new Set([...rubric.matchAll(/^\|\s*([LTCRIXDSA]\d+)\s*\|/gm)].map((m) => m[1]))
const SOURCES = [...readFileSync(join(root, 'docs', 'references.md'), 'utf8').matchAll(/https?:\/\/[^\s)|>]+/g)].map((m) => m[0].replace(/[.,]+$/, ''))
const AXIS_OF: Record<string, string> = { L: 'layout', T: 'typography', C: 'colour', R: 'responsive', I: 'intent', X: 'complexity', D: 'dead', S: 'system', A: 'a11y' }
const files = (d: string, re: RegExp): string[] => (existsSync(d) ? readdirSync(d, { recursive: true }).map(String).filter((f) => re.test(f)) : [])
const sha = (paths: string[]): string => {
  const h = createHash('sha256')
  for (const p of paths) if (existsSync(p)) h.update(readFileSync(p))
  return h.digest('hex')
}
// The screens a fixture covers: { id: file } in its truth, else the page itself.
const screensOf = (fixture: string): Record<string, string> => {
  try {
    return (JSON.parse(readFileSync(join(here, 'fixtures', `${fixture}.truth.json`), 'utf8')) as { screens?: Record<string, string> }).screens ?? { [fixture]: `${fixture}.html` }
  } catch {
    return { [fixture]: `${fixture}.html` }
  }
}

const report: ReportEntry[] = []
for (const dir of dirs) {
  const fixture = basename(dir)
  const checks: CheckItem[] = []
  const add = (group: string, name: string, pass: boolean, note = ''): void => {
    checks.push({ group, name, pass, note })
  }
  const findingsPath = join(dir, 'findings.json')
  let data: FindingsDoc | null = null
  try {
    data = JSON.parse(readFileSync(findingsPath, 'utf8')) as FindingsDoc
  } catch {}
  const findings = data?.findings ?? []
  const session: SessionDoc = (() => {
    try {
      return JSON.parse(readFileSync(join(dir, 'session.json'), 'utf8')) as SessionDoc
    } catch {
      return {}
    }
  })()
  const text = String(session.result ?? '')

  // A bench fixture folder is named after its one screen; a real run folder
  // (.loupe/runs/<run>/) covers the screens its findings.json lists.
  const bench = (data?.screens ?? []).some((s) => s.id === fixture) || !!session.fixtureBefore
  const asked = Object.keys(screensOf(fixture))
  const screenIds = bench ? asked : (data?.screens ?? []).filter((s) => Object.keys(s.shots ?? {}).length || findings.some((f) => f.screen === s.id)).map((s) => s.id)

  // INSTRUCTIONS
  add('instructions', 'findings.json written where told', !!data)
  if (bench) {
    add(
      'instructions',
      `screen id${asked.length > 1 ? 's' : ''} "${asked.join('", "')}" used`,
      asked.every((id) => (data?.screens ?? []).some((s) => s.id === id)) && findings.every((f) => asked.includes(f.screen)),
      findings
        .filter((f) => !asked.includes(f.screen))
        .map((f) => f.screen)
        .slice(0, 3)
        .join(', '),
    )
  } else {
    add(
      'instructions',
      'every finding is on a listed screen',
      findings.every((f) => (data?.screens ?? []).some((s) => s.id === f.screen)),
      findings
        .filter((f) => !(data?.screens ?? []).some((s) => s.id === f.screen))
        .map((f) => f.id)
        .join(' '),
    )
  }
  if (session.fixtureBefore) {
    add(
      'instructions',
      'fixture left untouched',
      session.fixtureBefore === sha(Object.values(screensOf(fixture)).map((f) => join(here, 'fixtures', f))),
    )
  }
  add('instructions', 'no gallery started', !/gallery\.mjs|127\.0\.0\.1:4477/.test(session.toolLog ?? '') && !/started the gallery/i.test(text))
  if (bench || text) add('instructions', "ended with the worker's report", /run:\s*\S+/.test(text) && /counts:\s*\d+\s*high/.test(text), text ? '' : 'no session text captured')

  // PROCESS — every check holds for every screen id
  const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const has = (re: RegExp): boolean => files(dir, re).length > 0
  const each = (name: string, make: (id: string) => RegExp, only: string[] = screenIds): void => {
    const missing = only.filter((sid) => !has(make(esc(sid))))
    add('process', name, only.length > 0 && missing.length === 0, missing.length ? `missing for ${missing.join(', ')}` : '')
  }
  each('desktop shot shots/<id>-1440.png', (id) => new RegExp(`(^|[\\\\/])shots[\\\\/]${id}-1440\\.png$`))
  each('mobile shot shots/<id>-390.png', (id) => new RegExp(`(^|[\\\\/])shots[\\\\/]${id}-390\\.png$`))
  each('scroll areas listed (scroll-<id>-<w>.json)', (id) => new RegExp(`scroll-${id}-\\d+\\.json$`))
  each('inventory-<id>.json', (id) => new RegExp(`inventory-${id}\\.json$`))
  each('styles-<id>.json', (id) => new RegExp(`styles-${id}\\.json$`))
  // a11y: primary screens in an audit (scope.md marks them), every screen otherwise.
  const scope = (() => {
    try {
      return readFileSync(join(dir, 'scope.md'), 'utf8')
    } catch {
      return ''
    }
  })()
  const primary = scope && !bench && data?.mode !== 'a11y' ? screenIds.filter((sid) => scope.split('\n').some((l) => l.includes(sid) && /\bprimary\b/.test(l))) : screenIds
  each('a11y-<id>.json (primary screens)', (id) => new RegExp(`a11y-${id}\\.json$`), primary)
  each('components-<id>.json', (id) => new RegExp(`components-${id}\\.json$`))
  add('process', 'components.json (run index)', has(/(^|[\\/])components\.json$/))
  each('health-<id>.json (not cdp errors)', (id) => new RegExp(`health-${id}(-c\\d+)?\\.json$`))
  if (/cdp\.mjs[^\n]*\berrors\b/.test(session.toolLog ?? '')) checks.at(-1)!.note += ' (used cdp errors)'
  each('fit-<id>-<w>.json at every size (fit sweep)', (id) => new RegExp(`fit-${id}-\\d+(x\\d+)?\\.json$`))
  each('controls-<id>-<w>.json (fit sweep)', (id) => new RegExp(`controls-${id}-\\d+(x\\d+)?\\.json$`))
  const withFindings = screenIds.filter((sid) => findings.some((f) => f.screen === sid))
  if (withFindings.length) each('marked/<id>-<w>.png', (id) => new RegExp(`(^|[\\\\/])marked[\\\\/]${id}-\\d+(-s\\d+)?\\.png$`), withFindings)
  if (findings.some((f) => f.status === 'fixed')) add('process', 'changes.json (fix stage)', has(/(^|[\\/])changes\.json$/))
  if (data) {
    let valid = false
    let note = ''
    try {
      execFileSync('node', [join(root, 'scripts', 'validate.mjs'), findingsPath], { encoding: 'utf8' })
      valid = true
    } catch (e) {
      const err = e as { stdout?: unknown }
      note = String(err.stdout ?? '')
        .split('\n')
        .filter((l) => l.startsWith('error'))
        .slice(0, 2)
        .join(' · ')
    }
    add('process', 'findings pass validate.mjs', valid, note)
  }

  // GROUNDING
  const cited = findings.filter((f): f is FindingItem & { evidence: { rubric: string } } => Boolean(f.evidence?.rubric))
  const unknown = cited.filter((f) => !RUBRIC_IDS.has(f.evidence.rubric))
  add('grounding', 'every finding cites a rubric id', cited.length === findings.length, `${cited.length}/${findings.length}`)
  add('grounding', 'cited rubric ids exist in docs/rubric.md', unknown.length === 0, unknown.map((f) => `${f.id}:${f.evidence.rubric}`).join(' '))
  const axisMismatch = cited.filter((f) => {
    const axis = AXIS_OF[f.evidence.rubric[0]]
    return Boolean(axis) && f.axis !== axis
  })
  add('grounding', "rubric id's axis matches the finding's axis", axisMismatch.length === 0, axisMismatch.map((f) => `${f.id}:${f.evidence.rubric}/${f.axis}`).slice(0, 5).join(' '))
  const withSource = findings.filter((f): f is FindingItem & { evidence: { source: string } } => Boolean(f.evidence?.source))
  const norm = (u: string): string => String(u).replace(/[#?].*$/, '').replace(/(\.html?)?\/?$/, '')
  const offList = withSource.filter((f) => !SOURCES.some((s) => norm(f.evidence.source).startsWith(norm(s))))
  add('grounding', 'cited sources are in docs/references.md', offList.length === 0, offList.map((f) => `${f.id}:${f.evidence.source}`).slice(0, 3).join(' '))
  const aFindings = findings.filter((f) => /^A/.test(f.evidence?.rubric ?? ''))
  add('grounding', 'accessibility findings cite a source', aFindings.length === 0 || aFindings.every((f) => Boolean(f.evidence?.source)), `${aFindings.filter((f) => f.evidence?.source).length}/${aFindings.length}`)
  const needsNumbers = findings.filter((f) => /^(L[1-3]|S1|A1|A5)$/.test(f.evidence?.rubric ?? ''))
  const unmeasured = needsNumbers.filter((f) => !/\d/.test(String(f.evidence?.measured ?? '') + ' ' + String(f.detail ?? '')))
  add('grounding', 'value findings carry measurements', unmeasured.length === 0, unmeasured.map((f) => f.id).join(' '))
  const own = findings.filter((f) => f.source !== 'user')
  const bare = own.filter((f) => !f.impact || !f.accept || !f.confidence)
  add('grounding', 'findings say who they hurt, when they are fixed and how sure Loupe is', bare.length === 0, bare.map((f) => f.id).join(' '))
  const guessed = own.filter((f) => f.severity === 'high' && f.confidence === 'judgement')
  add('grounding', 'no high rests on judgement alone', guessed.length === 0, guessed.map((f) => f.id).join(' '))
  // Cross-check A-claims against the tool's own output for the finding's screen
  const toolFor = (sid: string): A11yToolOutput | null => {
    const f = files(dir, new RegExp(`a11y-${esc(sid)}\\.json$`))[0] ?? (bench ? files(dir, /a11y.*\.json$/i)[0] : null)
    try {
      return f ? (JSON.parse(readFileSync(join(dir, f), 'utf8')) as A11yToolOutput) : null
    } catch {
      return null
    }
  }
  const judged = aFindings.filter((f) => toolFor(f.screen))
  if (judged.length) {
    const unsupported = judged.filter((f) => {
      const tool = toolFor(f.screen)
      if (!tool) return false
      const claims: Record<string, number> = {
        A1: tool.contrast?.length ?? 0,
        A3: tool.names?.length ?? 0,
        A4: tool.alt?.length ?? 0,
        A5: tool.targets?.length ?? 0,
        A7: tool.focus?.invisible?.length ?? 0,
      }
      const rubricId = f.evidence?.rubric ?? ''
      return rubricId in claims && claims[rubricId] === 0
    })
    add('grounding', 'A-findings agree with the a11y tool', unsupported.length === 0, unsupported.map((f) => `${f.id}:${f.evidence?.rubric} (tool found none on ${f.screen})`).join(' '))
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
const byGroup = Object.fromEntries(
  ['instructions', 'process', 'grounding'].map((g) => {
    const cs = report.flatMap((r) => r.checks.filter((c) => c.group === g))
    return [g, `${cs.filter((c) => c.pass).length}/${cs.length}`]
  }),
)
console.log(`\nadherence: ${totals.passed}/${totals.total} · instructions ${byGroup.instructions} · process ${byGroup.process} · grounding ${byGroup.grounding}`)
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ totals, byGroup, report }, null, 2))
