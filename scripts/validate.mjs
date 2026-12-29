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
// aren't true/false, `:contains` selectors (`mark` can't resolve them), a
// `component` that isn't { name, file }, a finding's `shot` that doesn't exist
// (relative to the run folder), `source` other than loupe / user, a
// `userMark` that isn't U<n>, and `screens[].shots` / `screens[].scroll`
// files that don't exist (warnings). A `feedback.json` beside the findings
// (written by the gallery) is optional; when present it must parse, and
// verdicts for unknown findings are warned about. A `run.json` beside it is
// checked too (warnings): `steps` entries are { name, status, note } with a
// stage name and a known status — `id` in place of `name` is called out.
// A finding's `viewport` is a width ("390") or a size ("390x844"); a size
// outside run.json's viewports is a warning, and a finding on a per-size check
// (R6–R10, I6–I10, L9–L13) without one is a warning — those hold at one size.
// `alsoAt` lists the other sizes the same finding shows at, so `mark` draws it there
// too; `screens[].judged` is a sentence per size.
// `confidence` is measured, observed or judgement; a high that rests on judgement
// alone, and a `measured` with no number behind it, are warnings. `impact` (who it
// hurts, doing what) and `accept` (how to tell it is fixed) are sentences; coverage.mjs
// asks for all three.
// Exit 1 on errors; warnings don't fail.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorMessage } from './lib/types.mjs';
const usage = 'usage: validate.mjs <findings.json>';
const file = process.argv[2];
if (file === '--help') {
    console.log(usage);
    process.exit(0);
}
if (!file) {
    console.error(usage);
    process.exit(2);
}
// The one axis list, in rubric order, with the rubric prefix each axis owns.
const AXES = {
    layout: 'L',
    typography: 'T',
    colour: 'C',
    responsive: 'R',
    intent: 'I',
    complexity: 'X',
    dead: 'D',
    system: 'S',
    a11y: 'A',
};
const here = dirname(fileURLToPath(import.meta.url));
const rubric = readFileSync(join(here, '..', 'docs', 'rubric.md'), 'utf8');
const RUBRIC_IDS = new Set([...rubric.matchAll(/^\|\s*([LTCRIXDSA]\d+)\s*\|/gm)].map((m) => m[1]));
const errors = [];
const warnings = [];
// Checks judged one size at a time: their findings say which size.
const PER_SIZE = new Set([
    'R6', 'R7', 'R8', 'R9', 'R10',
    'I6', 'I7', 'I8', 'I9', 'I10',
    'L9', 'L10', 'L11', 'L12', 'L13',
]);
let data;
try {
    data = JSON.parse(readFileSync(file, 'utf8'));
}
catch (e) {
    const code = e?.code;
    console.error(code === 'ENOENT' ? `no such file: ${file}` : `not valid JSON: ${errorMessage(e)}`);
    process.exit(1);
}
const dir = dirname(file);
if (!Array.isArray(data.screens))
    errors.push('`screens` must be an array');
if (!Array.isArray(data.findings))
    errors.push('`findings` must be an array');
const screenList = Array.isArray(data.screens) ? data.screens : [];
const findingList = Array.isArray(data.findings) ? data.findings : [];
const screens = new Set(screenList.map((s) => s.id));
for (const s of screenList) {
    if (!s.id)
        errors.push('a screen has no id');
    for (const [w, p] of Object.entries(s.shots ?? {})) {
        if (!existsSync(join(dir, p)))
            warnings.push(`screen ${s.id}: shot ${w} not found at ${p}`);
    }
    if (s.judged != null &&
        (typeof s.judged !== 'object' ||
            Array.isArray(s.judged) ||
            Object.entries(s.judged).some(([k, v]) => !/^\d+x\d+$/.test(k) || typeof v !== 'string'))) {
        errors.push(`screen ${s.id}: judged must be { "390x844": "one sentence", … }`);
    }
    if (s.scroll != null) {
        if (!Array.isArray(s.scroll)) {
            errors.push(`screen ${s.id}: scroll must be an array of shot paths`);
        }
        else {
            for (const p of s.scroll) {
                const path = typeof p === 'string' ? p : p?.file ?? p?.shot;
                if (typeof path !== 'string')
                    errors.push(`screen ${s.id}: each scroll entry is a shot path (or { file })`);
                else if (!existsSync(join(dir, path)))
                    warnings.push(`screen ${s.id}: scroll shot not found at ${path}`);
            }
        }
    }
}
// The run's sizes, when run.json lists them — capture sizes and every checked size.
const runSizes = (() => {
    try {
        const v = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')).viewports ?? {};
        return [v.desktop, v.mobile, ...(Array.isArray(v.sizes) ? v.sizes : [])].filter((x) => typeof x === 'string' && /^\d+x\d+$/.test(x));
    }
    catch {
        return [];
    }
})();
const ids = new Set();
for (const [i, f] of findingList.entries()) {
    const at = f.id ? String(f.id) : `finding #${i + 1}`;
    for (const k of ['id', 'screen', 'axis', 'severity', 'title', 'fix']) {
        if (!f[k])
            errors.push(`${at}: missing ${k}`);
    }
    if (f.id && !/^F\d+$/.test(f.id))
        errors.push(`${at}: id must look like F1, F2…`);
    if (f.id && ids.has(f.id))
        errors.push(`${at}: duplicate id`);
    ids.add(f.id);
    if (f.severity && !['high', 'medium', 'low'].includes(f.severity)) {
        errors.push(`${at}: severity must be high, medium or low`);
    }
    if (f.screen && screens.size && !screens.has(f.screen)) {
        errors.push(`${at}: screen "${f.screen}" is not in screens`);
    }
    if (f.axis && !Object.hasOwn(AXES, f.axis)) {
        errors.push(`${at}: axis "${f.axis}" must be one of ${Object.keys(AXES).join(', ')}`);
    }
    const rub = f.evidence?.rubric;
    if (!rub) {
        errors.push(`${at}: no evidence.rubric — every finding cites a rubric check`);
    }
    else if (!RUBRIC_IDS.has(rub)) {
        errors.push(`${at}: evidence.rubric "${rub}" is not a check in docs/rubric.md`);
    }
    else if (Object.hasOwn(AXES, f.axis) && rub[0] !== AXES[f.axis]) {
        warnings.push(`${at}: axis "${f.axis}" cites ${rub} — ${f.axis} checks start with ${AXES[f.axis]}`);
    }
    const src = f.evidence?.source;
    if (src != null && src !== '' && !(typeof src === 'string' && /^https?:\/\/\S+$/.test(src))) {
        warnings.push(`${at}: evidence.source should be a URL from docs/references.md (or null) — put files and numbers in evidence.measured`);
    }
    for (const k of ['impact', 'accept']) {
        if (f[k] != null && typeof f[k] !== 'string')
            errors.push(`${at}: ${k} must be a sentence`);
    }
    if (f.confidence != null && !['measured', 'observed', 'judgement'].includes(f.confidence)) {
        errors.push(`${at}: confidence must be measured, observed or judgement`);
    }
    if (f.confidence === 'judgement' && f.severity === 'high') {
        warnings.push(`${at}: high on judgement alone — measure or reproduce it, lower it, or set needsDecision`);
    }
    if (f.confidence === 'measured' && !/\d/.test(JSON.stringify(f.evidence?.measured ?? ''))) {
        warnings.push(`${at}: confidence "measured" needs the number in evidence.measured`);
    }
    for (const k of ['needsDecision', 'regression']) {
        if (k in f && typeof f[k] !== 'boolean')
            errors.push(`${at}: ${k} must be true or false`);
    }
    if (f.selector != null && typeof f.selector !== 'string')
        errors.push(`${at}: selector must be a string`);
    if (typeof f.selector === 'string' && /:contains\(/.test(f.selector)) {
        errors.push(`${at}: selector uses :contains — use text=<exact text> instead`);
    }
    if (f.component != null &&
        (typeof f.component !== 'object' ||
            Array.isArray(f.component) ||
            typeof f.component.name !== 'string' ||
            typeof f.component.file !== 'string')) {
        errors.push(`${at}: component must be { "name": "...", "file": "..." } (both strings)`);
    }
    if (f.shot != null && (typeof f.shot !== 'string' || !existsSync(join(dir, f.shot)))) {
        errors.push(`${at}: shot ${JSON.stringify(f.shot)} does not exist in the run folder`);
    }
    if (f.source != null && !['loupe', 'user'].includes(f.source)) {
        errors.push(`${at}: source must be "loupe" or "user"`);
    }
    if (f.userMark != null && !(typeof f.userMark === 'string' && /^U\d+$/.test(f.userMark))) {
        errors.push(`${at}: userMark must look like U1, U2…`);
    }
    if (f.userMark != null && f.source !== 'user') {
        warnings.push(`${at}: has userMark ${f.userMark} but source is not "user"`);
    }
    if (f.viewport != null) {
        const v = String(f.viewport);
        if (!(typeof f.viewport === 'string' || typeof f.viewport === 'number') || !/^\d+(x\d+)?$/.test(v)) {
            errors.push(`${at}: viewport ${JSON.stringify(f.viewport)} must be a width ("390") or WxH ("390x844")`);
        }
        else if (runSizes.length && !runSizes.some((s) => s === v || s.split('x')[0] === v)) {
            warnings.push(`${at}: viewport ${v} is not one of run.json's sizes (${runSizes.join(', ')})`);
        }
    }
    else if (rub && PER_SIZE.has(rub)) {
        warnings.push(`${at}: ${rub} is judged per size — give the finding a viewport ("390x844")`);
    }
    if (f.alsoAt != null) {
        if (!Array.isArray(f.alsoAt) || f.alsoAt.some((v) => !/^\d+(x\d+)?$/.test(String(v)))) {
            errors.push(`${at}: alsoAt must be a list of sizes, e.g. ["390x844"]`);
        }
        else {
            if (f.viewport == null) {
                warnings.push(`${at}: alsoAt without a viewport — leave both out for a finding that holds at every size`);
            }
            for (const v of f.alsoAt.map(String)) {
                if (runSizes.length && !runSizes.some((s) => s === v || s.split('x')[0] === v)) {
                    warnings.push(`${at}: alsoAt ${v} is not one of run.json's sizes (${runSizes.join(', ')})`);
                }
            }
        }
    }
    if (f.status && !['open', 'approved', 'declined', 'fixed', 'wontfix'].includes(f.status)) {
        errors.push(`${at}: unknown status "${f.status}"`);
    }
}
// feedback.json — optional; the gallery writes it.
const feedbackFile = join(dir, 'feedback.json');
if (existsSync(feedbackFile)) {
    try {
        const fb = JSON.parse(readFileSync(feedbackFile, 'utf8'));
        for (const id of Object.keys(fb.verdicts ?? {})) {
            if (!ids.has(id))
                warnings.push(`feedback.json: verdict for ${id}, which is not a finding`);
        }
        for (const m of (fb.marks ?? [])) {
            if (!/^U\d+$/.test(m.id ?? '')) {
                warnings.push(`feedback.json: mark id ${JSON.stringify(m.id)} should look like U1`);
            }
        }
    }
    catch (e) {
        errors.push(`feedback.json is not valid JSON: ${errorMessage(e)}`);
    }
}
// run.json — optional here; the gallery's stepper reads its steps.
const runFile = join(dir, 'run.json');
if (existsSync(runFile)) {
    const STAGES = ['onboard', 'discover', 'review', 'critique', 'summary', 'elicit', 'fix', 'handoff'];
    try {
        const run = JSON.parse(readFileSync(runFile, 'utf8'));
        if (run.steps != null && !Array.isArray(run.steps)) {
            warnings.push('run.json: steps must be a list of { name, status, note }');
        }
        const steps = Array.isArray(run.steps) ? run.steps : [];
        for (const [i, st] of steps.entries()) {
            const name = st?.name ?? st?.id;
            if (st?.name == null && st?.id != null) {
                warnings.push(`run.json: steps[${i}] uses "id" — the field is "name" (docs/pipeline.md §run.json)`);
            }
            if (!STAGES.includes(String(name ?? '').replace(/^(loupe:)?stage-/, ''))) {
                warnings.push(`run.json: steps[${i}] name ${JSON.stringify(name ?? null)} is not a stage (${STAGES.join(', ')})`);
            }
            if (st?.status != null && !['pending', 'running', 'done', 'skipped'].includes(st.status)) {
                warnings.push(`run.json: steps[${i}] status "${st.status}" — use pending, running, done or skipped`);
            }
        }
        if (run.stage != null && ![...STAGES, 'done'].includes(String(run.stage).replace(/^(loupe:)?stage-/, ''))) {
            warnings.push(`run.json: stage "${run.stage}" is not a stage name`);
        }
    }
    catch (e) {
        warnings.push(`run.json is not valid JSON: ${errorMessage(e)}`);
    }
}
for (const w of warnings)
    console.log(`warning  ${w}`);
for (const e of errors)
    console.log(`error    ${e}`);
console.log(`${errors.length ? 'INVALID' : 'valid'} — ${findingList.length} findings, ${errors.length} errors, ${warnings.length} warnings`);
if (errors.length)
    process.exitCode = 1;
