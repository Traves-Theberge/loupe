#!/usr/bin/env node
// Loupe — check a findings.json against the schema before anything uses it.
//
//   node scripts/validate.mjs <findings.json>
//
// Catches what would otherwise fail quietly later: missing fields, an axis
// outside the nine (layout, typography, colour, responsive, intent,
// complexity, dead, system, a11y), a severity that isn't high/medium/low, ids
// that aren't F<n> or repeat, findings for a screen that isn't listed, a
// rubric id that isn't in docs/rubric.md, `needsDecision` / `regression` that
// aren't true/false, `:contains` selectors (`mark` can't resolve them), and
// shots that don't exist. Exit 1 on errors; warnings don't fail.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const usage = 'usage: validate.mjs <findings.json>'
const file = process.argv[2]
if (file === '--help') {
  console.log(usage)
  process.exit(0)
}
if (!file) {
  console.error(usage)
  process.exit(2)
}

// The one axis list, in rubric order, with the rubric prefix each axis owns.
const AXES = { layout: 'L', typography: 'T', colour: 'C', responsive: 'R', intent: 'I', complexity: 'X', dead: 'D', system: 'S', a11y: 'A' }

const here = dirname(fileURLToPath(import.meta.url))
const rubric = readFileSync(join(here, '..', 'docs', 'rubric.md'), 'utf8')
const RUBRIC_IDS = new Set([...rubric.matchAll(/^\|\s*([LTCRIXDSA]\d+)\s*\|/gm)].map((m) => m[1]))

const errors = []
const warnings = []
let data
try {
  data = JSON.parse(readFileSync(file, 'utf8'))
} catch (e) {
  console.error(e.code === 'ENOENT' ? `no such file: ${file}` : `not valid JSON: ${e.message}`)
  process.exit(1)
}
const dir = dirname(file)
if (!Array.isArray(data.screens)) errors.push('`screens` must be an array')
if (!Array.isArray(data.findings)) errors.push('`findings` must be an array')
const screens = new Set((data.screens ?? []).map((s) => s.id))
for (const s of data.screens ?? []) {
  if (!s.id) errors.push('a screen has no id')
  for (const [w, p] of Object.entries(s.shots ?? {})) if (!existsSync(join(dir, p))) warnings.push(`screen ${s.id}: shot ${w} not found at ${p}`)
}
const ids = new Set()
for (const [i, f] of (data.findings ?? []).entries()) {
  const at = f.id ? f.id : `finding #${i + 1}`
  for (const k of ['id', 'screen', 'axis', 'severity', 'title', 'fix']) if (!f[k]) errors.push(`${at}: missing ${k}`)
  if (f.id && !/^F\d+$/.test(f.id)) errors.push(`${at}: id must look like F1, F2…`)
  if (f.id && ids.has(f.id)) errors.push(`${at}: duplicate id`)
  ids.add(f.id)
  if (f.severity && !['high', 'medium', 'low'].includes(f.severity)) errors.push(`${at}: severity must be high, medium or low`)
  if (f.screen && screens.size && !screens.has(f.screen)) errors.push(`${at}: screen "${f.screen}" is not in screens`)
  if (f.axis && !Object.hasOwn(AXES, f.axis)) errors.push(`${at}: axis "${f.axis}" must be one of ${Object.keys(AXES).join(', ')}`)
  const rub = f.evidence?.rubric
  if (!rub) errors.push(`${at}: no evidence.rubric — every finding cites a rubric check`)
  else if (!RUBRIC_IDS.has(rub)) errors.push(`${at}: evidence.rubric "${rub}" is not a check in docs/rubric.md`)
  else if (Object.hasOwn(AXES, f.axis) && rub[0] !== AXES[f.axis]) warnings.push(`${at}: axis "${f.axis}" cites ${rub} — ${f.axis} checks start with ${AXES[f.axis]}`)
  for (const k of ['needsDecision', 'regression']) if (k in f && typeof f[k] !== 'boolean') errors.push(`${at}: ${k} must be true or false`)
  if (f.selector != null && typeof f.selector !== 'string') errors.push(`${at}: selector must be a string`)
  if (typeof f.selector === 'string' && /:contains\(/.test(f.selector)) errors.push(`${at}: selector uses :contains — use text=<exact text> instead`)
  if (f.status && !['open', 'approved', 'declined', 'fixed', 'wontfix'].includes(f.status)) errors.push(`${at}: unknown status "${f.status}"`)
}
for (const w of warnings) console.log(`warning  ${w}`)
for (const e of errors) console.log(`error    ${e}`)
console.log(`${errors.length ? 'INVALID' : 'valid'} — ${(data.findings ?? []).length} findings, ${errors.length} errors, ${warnings.length} warnings`)
if (errors.length) process.exitCode = 1
