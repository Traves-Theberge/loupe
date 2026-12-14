#!/usr/bin/env node
// loupe — check a findings.json against the schema before anything uses it.
//
//   node scripts/validate.mjs <findings.json>
//
// Catches what would otherwise fail quietly later: missing fields, a severity
// that isn't high/medium/low, ids that aren't F<n> or repeat, findings for a
// screen that isn't listed, no rubric citation, selectors `mark` can't use
// (`:contains`), and shots that don't exist. Exit 1 on errors; warnings don't fail.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const file = process.argv[2]
if (!file) {
  console.error('usage: validate.mjs <findings.json>')
  process.exit(2)
}
const errors = []
const warnings = []
let data
try {
  data = JSON.parse(readFileSync(file, 'utf8'))
} catch (e) {
  console.error(`not valid JSON: ${e.message}`)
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
const AXES = /^(layout|type|typography|hierarchy|colour|color|contrast|polish|responsive|responsiveness|intent|complexity|over-complexity|dead|dead behaviour|system|reference|a11y|accessibility)/i
for (const [i, f] of (data.findings ?? []).entries()) {
  const at = f.id ? f.id : `finding #${i + 1}`
  for (const k of ['id', 'screen', 'axis', 'severity', 'title', 'fix']) if (!f[k]) errors.push(`${at}: missing ${k}`)
  if (f.id && !/^F\d+$/.test(f.id)) errors.push(`${at}: id must look like F1, F2…`)
  if (f.id && ids.has(f.id)) errors.push(`${at}: duplicate id`)
  ids.add(f.id)
  if (f.severity && !['high', 'medium', 'low'].includes(f.severity)) errors.push(`${at}: severity must be high, medium or low`)
  if (f.screen && screens.size && !screens.has(f.screen)) errors.push(`${at}: screen "${f.screen}" is not in screens`)
  if (f.axis && !AXES.test(f.axis)) warnings.push(`${at}: unusual axis "${f.axis}"`)
  if (!f.evidence?.rubric) errors.push(`${at}: no evidence.rubric — every finding cites a rubric check`)
  else if (!/^[LTCRIXDSA]\d+$/.test(f.evidence.rubric)) errors.push(`${at}: evidence.rubric "${f.evidence.rubric}" is not a rubric id (L1, A3…)`)
  if (f.selector && /:contains\(/.test(f.selector)) errors.push(`${at}: selector uses :contains — use text=<exact text> instead`)
  if (f.status && !['open', 'approved', 'declined', 'fixed', 'wontfix'].includes(f.status)) errors.push(`${at}: unknown status "${f.status}"`)
}
for (const w of warnings) console.log(`warning  ${w}`)
for (const e of errors) console.log(`error    ${e}`)
console.log(`${errors.length ? 'INVALID' : 'valid'} — ${(data.findings ?? []).length} findings, ${errors.length} errors, ${warnings.length} warnings`)
if (errors.length) process.exitCode = 1
