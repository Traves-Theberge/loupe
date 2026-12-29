#!/usr/bin/env node
// Loupe bench — does the coverage gate notice what was skipped? Files only, no browser.
//
//   node bench/coverage.mjs
//
// Builds a complete run in a temp folder, then takes one thing away at a time:
// each must be reported, with its command, and nothing else.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
process.env.LOUPE_TOOLS = 'none'; // the same on every computer, whatever is installed
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coverage } from '../scripts/coverage.mjs';
import { KINDS } from '../scripts/lib/component-kinds.mjs';
import { renderReport } from '../scripts/report.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'loupe-coverage-'));
let failed = 0;
let n = 0;
const check = (name, ok, detail = '') => {
    n++;
    if (!ok)
        failed++;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};
const SIZES = ['390x844', '768x1024', '1440x900'];
const finding = {
    id: 'F1',
    screen: 'home',
    viewport: '390x844',
    alsoAt: ['1440x900'],
    selector: 'h1',
    axis: 'layout',
    severity: 'low',
    title: 't',
    fix: 'f',
    evidence: { rubric: 'L2' },
    impact: 'New members lose their place.',
    confidence: 'observed',
    accept: 'Both gaps are 28px.',
};
const good = () => {
    const files = {
        'scope.md': '# Scope\n- [x] home · Home · / · — · primary\n- [ ] home-menu · Home › menu · / · cdp click "text=Menu"\n\n## Tasks\n- task: sign-in · Sign in · returning member · starts home\n',
        'walkthrough.json': { tasks: [{ id: 'sign-in', task: 'Sign in', who: 'returning member', verdict: 'They get in, but hunt for the button.', steps: [{ screen: 'home', action: 'open the menu', tries: true, notices: false, connects: true, progress: true, why: 'the menu is an unlabelled icon', finding: 'F1' }] }] },
        'run.json': { run: 'r', mode: 'audit', stage: 'critique', viewports: { desktop: '1440x900', mobile: '390x844', sizes: SIZES } },
        'components.json': { button: { kind: 'button', screens: ['home'], states: {} } },
        'standards.json': { kinds: [{ kind: 'button', sources: ['https://example.org/button'], read: [{ url: 'https://example.org/button', learned: 'Enter and Space' }], verdict: 'Meets it, but pressed looks like hover.', findings: ['F1'] }] },
        'findings.json': { screens: ['home', 'home-menu'].map((id) => ({ id, judged: Object.fromEntries(SIZES.map((s) => [s, 'Reads well; the title wraps once.'])) })), findings: [structuredClone(finding)] },
        'a11y-home.json': {},
        'stress-home.json': {},
        'marked/home-390.png': 'x',
        'marked/home-1440.png': 'x',
    };
    for (const id of ['home', 'home-menu']) {
        for (const f of ['inventory', 'components', 'styles', 'health', 'tells'])
            files[`${f}-${id}.json`] = {};
        for (const w of [390, 1440]) {
            files[`shots/${id}-${w}.png`] = 'x';
            files[`scroll-${id}-${w}.json`] = {};
            files[`sweep-${id}-${w}.json`] = {};
        }
        files[`shots/${id}-768.png`] = 'x';
        for (const w of [390, 768, 1440])
            for (const f of ['fit', 'tooltips', 'controls'])
                files[`${f}-${id}-${w}.json`] = {};
    }
    return files;
};
let k = 0;
const build = (change = () => { }) => {
    const files = good();
    change(files);
    const dir = join(tmp, String(++k));
    for (const [name, v] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), typeof v === 'string' ? v : JSON.stringify(v));
    }
    return dir;
};
const only = (name, change, items, stage = 'critique') => {
    const got = coverage(build(change), { stage }).missing;
    check(name, JSON.stringify(got.map((m) => m.item)) === JSON.stringify(items) && got.every((m) => m.how), JSON.stringify(got));
};
try {
    only('a complete run passes', () => { }, []);
    only('no phone screenshot', (f) => { delete f['shots/home-390.png']; }, ['home:shot:390']);
    only('components skipped on the phone', (f) => { delete f['sweep-home-390.json']; }, ['home:states:390']);
    only('components of an opened menu skipped', (f) => { delete f['sweep-home-menu-1440.json']; }, ['home-menu:states:1440']);
    only('one size never swept', (f) => { delete f['controls-home-768.json']; }, ['home:fit:768']);
    only('accessibility of a primary screen', (f) => { delete f['a11y-home.json']; }, ['home:a11y']);
    only('real content never tried on a primary screen', (f) => { delete f['stress-home.json']; }, ['home:stress']);
    only('never checked for clutter', (f) => { delete f['tells-home.json']; }, ['home:tells']);
    only('no user task in scope', (f) => { f['scope.md'] = f['scope.md'].replace(/## Tasks[\s\S]*/, ''); }, ['tasks']);
    only('a task never walked', (f) => { delete f['walkthrough.json']; }, ['task:sign-in']);
    only('a step with a question left open', (f) => { delete f['walkthrough.json'].tasks[0].steps[0].connects; }, ['task:sign-in']);
    only('a failed step without its finding', (f) => { f['walkthrough.json'].tasks[0].steps[0].finding = 'F9'; }, ['task:sign-in']);
    only('a walk without a verdict', (f) => { f['walkthrough.json'].tasks[0].verdict = ''; }, ['task:sign-in']);
    only('a finding that never says who it hurts', (f) => { delete f['findings.json'].findings[0].impact; }, ['argued']);
    only("the user's own mark needs no argument", (f) => {
        const x = f['findings.json'].findings[0];
        x.source = 'user';
        delete x.impact;
        delete x.accept;
        delete x.confidence;
    }, []);
    only('verify without tasks', (f) => {
        f['run.json'].mode = 'verify';
        f['scope.md'] = f['scope.md'].replace(/## Tasks[\s\S]*/, '');
    }, []);
    only('standard never opened', (f) => { f['standards.json'].kinds[0].read = []; }, ['standard:button']);
    only('standard opened, not judged', (f) => { f['standards.json'].kinds[0].verdict = ''; }, ['standard:button']);
    only('verdict names a finding that is not there', (f) => { f['standards.json'].kinds[0].findings = ['F9']; }, ['standard:button']);
    only('no standards at all', (f) => { delete f['standards.json']; }, ['standard:button']);
    only('phone never judged', (f) => { delete f['findings.json'].screens[0].judged['390x844']; }, ['home:judged:390x844']);
    only('a screen left out of the findings', (f) => { f['findings.json'].screens.pop(); }, ['home-menu:listed', ...SIZES.map((s) => `home-menu:judged:${s}`)]);
    only('phone mark missing', (f) => { delete f['marked/home-390.png']; }, ['home:marked:390x844']);
    only('alsoAt mark missing', (f) => { delete f['marked/home-1440.png']; }, ['home:marked:1440x900']);
    only('a finding at every size needs both marks', (f) => {
        delete f['findings.json'].findings[0].viewport;
        delete f['findings.json'].findings[0].alsoAt;
        delete f['marked/home-390.png'];
    }, ['home:marked:390x844']);
    only('review does not ask for the critique', (f) => {
        delete f['standards.json'];
        delete f['findings.json'];
        delete f['walkthrough.json'];
    }, [], 'review');
    only('an empty scope is not complete', (f) => { f['scope.md'] = '# Scope\n'; }, ['scope', 'tasks']);
    only('a one-defect fix needs no component sweep', (f) => {
        f['run.json'].mode = 'fix';
        delete f['sweep-home-390.json'];
    }, [], 'review');
    only('phone-only project', (f) => {
        f['run.json'].viewports = { desktop: '390x844', mobile: '390x844', sizes: ['390x844'] };
        f['findings.json'].findings[0].alsoAt = [];
        for (const x of Object.keys(f))
            if (/-(1440|768)\./.test(x))
                delete f[x];
    }, []);
    const cli = (...a) => spawnSync('node', [join(root, 'scripts', 'coverage.mjs'), ...a], { cwd: tmp, encoding: 'utf8' });
    const dir = build((f) => {
        delete f['sweep-home-390.json'];
        delete f['sweep-home-1440.json'];
    });
    let r = cli(dir);
    check('the command exits 1 and prints one command for both', r.status === 1 && /home:states:1440 home:states:390\n\s+→ components sweep \S+ home\n/.test(r.stdout) && /INCOMPLETE/.test(r.stdout), r.stdout + r.stderr);
    check('a skip needs a reason', cli('skip', dir, 'home:states:390').status === 2);
    check('"*" alone is refused', cli('skip', dir, '*', 'busy').status === 2);
    cli('skip', dir, 'home:states:*', 'canvas app, no DOM controls');
    r = cli(dir);
    check('a recorded skip passes, and is shown', r.status === 0 && /skipped {2}home:states:390 — canvas app/.test(r.stdout), r.stdout + r.stderr);
    const html = renderReport(join(build(), 'findings.json'));
    const wants = ['Components against their standard', 'example.org/button', 'At each size', 'at 390x844, 1440x900'].filter((x) => !html.includes(x));
    check('the report shows the standards and the verdict per size', !wants.length, 'missing: ' + wants.join(', '));
    const argued = ['Tasks, step by step', '1 of 1 steps fail', 'Why it matters', 'Done when', 'Both gaps are 28px.'].filter((x) => !html.includes(x));
    check('the report shows the tasks, why each finding matters and when it is done', !argued.length, 'missing: ' + argued.join(', '));
    const validate = (change) => {
        const d = build((f) => change(f['findings.json'].findings[0]));
        return spawnSync('node', [join(root, 'scripts', 'validate.mjs'), join(d, 'findings.json')], { encoding: 'utf8' });
    };
    r = validate((f) => { f.confidence = 'sure'; });
    check('an unknown confidence is an error', r.status === 1 && /confidence must be/.test(r.stdout), r.stdout);
    r = validate((f) => {
        f.confidence = 'judgement';
        f.severity = 'high';
    });
    check('high on judgement alone is called out', r.status === 0 && /high on judgement alone/.test(r.stdout), r.stdout);
    r = validate((f) => { f.confidence = 'measured'; });
    check('measured without a number is called out', r.status === 0 && /needs the number/.test(r.stdout), r.stdout);
    // Every rubric id a craft skill cites exists.
    const ids = new Set([...readFileSync(join(root, 'docs', 'rubric.md'), 'utf8').matchAll(/^\|\s*([LTCRIXDSA]\d+)\s*\|/gm)].map((m) => m[1]));
    const crafts = readdirSync(join(root, 'skills')).filter((s) => s.startsWith('craft-'));
    const bad = crafts.flatMap((s) => [...readFileSync(join(root, 'skills', s, 'SKILL.md'), 'utf8').matchAll(/\b([LTCRIXDSA]\d{1,2})\b/g)]
        .map((m) => m[1])
        .filter((id) => !ids.has(id))
        .map((id) => `${s}:${id}`));
    check(`the ${crafts.length} craft skills cite checks that exist`, crafts.length === 16 && !bad.length, bad.join(' '));
    const listed = readFileSync(join(root, 'docs', 'references.md'), 'utf8');
    const unlisted = crafts.flatMap((s) => [...readFileSync(join(root, 'skills', s, 'SKILL.md'), 'utf8').matchAll(/https?:\/\/[^\s|)`<>]+/g)]
        .map((m) => m[0])
        .filter((u) => !listed.includes(u))
        .map((u) => `${s}:${u}`));
    check('every source a craft skill cites is in references.md', !unlisted.length, unlisted.join(' '));
    const worker = readFileSync(join(root, 'agents', 'worker.md'), 'utf8');
    check('the worker loads every craft skill and can open pages', crafts.every((s) => worker.includes(`loupe:${s}`)) && /tools:.*WebFetch/.test(worker));
    check('every kind has a source, keys and states', KINDS.every((x) => x.sources.length && x.keys && (x.whole || x.states.length > 4) && x.rules.length));
}
finally {
    rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${n - failed} of ${n} checks passed`);
process.exit(failed ? 1 : 0);
