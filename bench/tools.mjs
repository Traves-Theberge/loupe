#!/usr/bin/env node
// Loupe bench — level 1: do the tools catch what they must?
//
//   node bench/tools.mjs [--port 9444] [--serve 4590] [--keep] [--only <screen>] [--part 1/3]
//
// Deterministic, no model involved. Serves bench/fixtures over HTTP (bench/serve.mjs,
// which also answers /api/report with a 500), opens a headless browser on its
// own DevTools port (never the user's app), runs the commands each fixture's
// truth file lists under `toolChecks`, and checks the planted defects were
// detected — and that the clean control page reports nothing. Exit 1 if any
// check fails. Writes the results to bench/results/tools-<timestamp>.json and
// appends a line to bench/history.jsonl (not with --only).
// --part 2/3 with --only runs that share of a fixture's checks (checks that read the
// same output stay together), so a long fixture can run in several browsers at once —
// give each part its own --port and --serve. The parts together are the whole fixture.
//
// A truth file's `scale` runs its fixture in a second browser at that device
// pixel ratio (cdp launch --scale, as an app zoomed in Electron); `toolsOnly`
// keeps it out of the model benchmark (run.mjs).
//
// A toolCheck:
//   command   cdp command (a11y, styles, inventory, overflow, click, mark, nav, wait, eval, shot)
//             or a script: scroll · components · health · fit · controls · stress · tells · validate
//             (findings: inline, run: an optional run.json beside them) · progress
//             (report.mjs's stepper on `run`) · fits (report.mjs's per-size grid on
//             `files`, written to a temp run folder: { fitsOf…, html }) — or `sequence`
//   args      extra arguments (scripts: the subcommand and its flags; `{tmp}` is a temp
//             folder, `{base}` the fixture server's URL)
//   target    click's selector · findings: mark's findings (written to a temp file)
//   viewport  run at WxH (--viewport)
//   steps     sequence: a list of argument lists — cdp, or a script when the first is
//             scroll / components / health / fit / controls / stress / tells, or ["__window", "minimized" | "normal"]
//             to hide or show the browser's window (document.visibilityState follows).
//             The last command's stdout is `stdout`; every step's stderr is `stderr`.
//   png       a PNG the command wrote: passes when at least `min` of its pixels
//             are `colour` (±12 per channel) — a crop that holds its element
//   expect    a path into the JSON output (a11y: focusInvisible), `stdout`, `stderr`,
//             `clean` / `offScale.clean` (nothing reported for the keys in match)
//   match     regex tested against each array item (or the value) as JSON text
//   min       the array at `expect` has at least this many items
//   negate    pass when nothing matches
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveFixtures } from './serve.mjs';
import { decodePng } from '../scripts/lib/cdp-connect.mjs';
import { fitsOf, progress, renderReport } from '../scripts/report.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
const scripts = join(here, '..', 'scripts');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const port = Number(opt('port', '9444'));
const serve = Number(opt('serve', '4590'));
const only = opt('only', '');
const [part, parts] = opt('part', '1/1').split('/').map(Number);
if (!(part >= 1 && part <= parts) || (parts > 1 && !only)) {
    console.error('--part is <n>/<of>, e.g. 2/3, and needs --only');
    process.exit(2);
}
const keep = args.includes('--keep');
const SCRIPTS = {
    scroll: 'scroll.mjs',
    components: 'components.mjs',
    health: 'health.mjs',
    fit: 'fit.mjs',
    controls: 'controls.mjs',
    stress: 'stress.mjs',
    tells: 'tells.mjs',
};
const server = await serveFixtures(serve);
// Async on purpose: the fixture server lives in this process, and a
// synchronous child call would freeze it so the browser could never load a page.
const exec = promisify(execFile);
// The DevTools port the current fixture runs on (a `scale` fixture has its own browser).
let cur = port;
const runScript = async (script, a) => {
    try {
        // cwd is the bench folder, so a project profile (.claude/loupe.json) in the caller's folder can't change the result.
        const { stdout, stderr } = await exec('node', [join(scripts, script), ...(script === 'validate.mjs' || a.includes('--port') ? [] : ['--port', String(cur)]), ...a], { cwd: here, encoding: 'utf8', maxBuffer: 1 << 24 });
        return { ok: true, out: stdout, stdout, stderr, code: 0 };
    }
    catch (e) {
        const err = e;
        return {
            ok: false,
            out: String(err.stdout ?? '') + String(err.stderr ?? ''),
            stdout: String(err.stdout ?? ''),
            stderr: String(err.stderr ?? ''),
            code: err.code,
        };
    }
};
const run = (...a) => runScript('cdp.mjs', a);
const json = (r) => {
    try {
        return JSON.parse(r.stdout);
    }
    catch {
        return null;
    }
};
const fill = (list) => (list ?? []).map((x) => String(x)
    .replaceAll('{tmp}', tmp)
    .replaceAll('{base}', `http://127.0.0.1:${serve}`)
    .replaceAll('{spare}', String(port + 1000)));
// Minimise or restore the window of the browser on `cur` — a headless window
// minimised reports document.visibilityState 'hidden', like an app in the tray.
async function setWindow(state) {
    const v = (await (await fetch(`http://127.0.0.1:${cur}/json/version`)).json());
    const pages = (await (await fetch(`http://127.0.0.1:${cur}/json`)).json());
    const page = pages.find((p) => p.type === 'page');
    const ws = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise((r, j) => {
        ws.addEventListener('open', () => r());
        ws.addEventListener('error', (err) => j(err));
    });
    let id = 0;
    const call = (method, params) => new Promise((res) => {
        const me = ++id;
        const h = (ev) => {
            const m = JSON.parse(String(ev.data));
            if (m.id === me) {
                ws.removeEventListener('message', h);
                res(m.result ?? {});
            }
        };
        ws.addEventListener('message', h);
        ws.send(JSON.stringify({ id: me, method, params }));
    });
    const { windowId } = await call('Browser.getWindowForTarget', { targetId: page.id });
    await call('Browser.setWindowBounds', { windowId, bounds: { windowState: state } });
    ws.close();
    await new Promise((r) => setTimeout(r, 400));
}
// The share of a PNG's pixels within ±12 of a #rrggbb colour.
function colourShare(file, hex) {
    const img = decodePng(readFileSync(file));
    if (!img)
        throw new Error('invalid png');
    const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    let n = 0;
    for (let i = 0; i < img.width * img.height; i++) {
        if (want.every((v, c) => Math.abs(img.px[i * img.bpp + c] - v) <= 12))
            n++;
    }
    return { share: n / (img.width * img.height), size: `${img.width}x${img.height}` };
}
const launched = await run('launch', `http://127.0.0.1:${serve}/clean-form.html`, '--headless');
const pid = Number(launched.out.match(/^launched .*\(pid (\d+)\)/m)?.[1]);
if (!pid) {
    console.error('could not start a headless browser:\n' + launched.out);
    server.close();
    process.exit(2);
}
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const text = (v) => JSON.stringify(v ?? '');
const results = [];
const tmp = join(tmpdir(), `loupe-bench-${Date.now()}`);
mkdirSync(tmp, { recursive: true });
try {
    for (const file of readdirSync(fixtures).filter((f) => f.endsWith('.truth.json'))) {
        const truth = JSON.parse(readFileSync(join(fixtures, file), 'utf8'));
        if (only && truth.screen !== only)
            continue;
        cur = port;
        if (truth.scale) {
            // Its own browser at this device pixel ratio, on the next port; closed after its checks.
            cur = port + 1;
            const r = await run('launch', `http://127.0.0.1:${serve}/${truth.fixture}`, '--headless', '--scale', String(truth.scale));
            if (!/^launched /m.test(r.out)) {
                results.push({ fixture: truth.fixture, check: `launch at scale ${truth.scale}`, pass: false, detail: r.out.slice(0, 200) });
                continue;
            }
        }
        try {
            await run('nav', `http://127.0.0.1:${serve}/${truth.fixture}`);
            await run('wait', "document.readyState==='complete'", '5000');
            const tokens = join(tmp, `${truth.screen}.tokens.json`);
            writeFileSync(tokens, JSON.stringify(truth.tokens ?? {}));
            const cache = {};
            const keyOf = (c) => JSON.stringify([c.command, c.viewport, c.target, c.args, c.steps, c.findings, c.files]);
            const keys = [...new Set((truth.toolChecks ?? []).map(keyOf))];
            let n = 0;
            const output = async (check) => {
                const key = keyOf(check);
                if (key in cache)
                    return cache[key];
                const vp = check.viewport ? ['--viewport', check.viewport] : [];
                const out = join(tmp, `${truth.screen}.${check.command}.${++n}.json`);
                let data = null;
                let r;
                if (SCRIPTS[check.command]) {
                    const extra = check.command === 'scroll' && check.args?.[0] === 'capture' ? [join(tmp, `${truth.screen}-scroll`)] : [];
                    data = json(await runScript(SCRIPTS[check.command], [...vp, ...fill(check.args), ...extra]));
                }
                else if (check.command === 'sequence') {
                    const stderr = [];
                    for (const step of check.steps ?? []) {
                        const [head, ...tail] = fill(step);
                        if (head === '__window') {
                            await setWindow(tail[0]);
                            continue;
                        }
                        r = SCRIPTS[head] ? await runScript(SCRIPTS[head], tail) : await run(head, ...tail);
                        stderr.push(r.stderr ?? '');
                    }
                    data = { stdout: r?.out, stderr: stderr.join('\n') };
                }
                else if (check.command === 'fits') {
                    // report.mjs's Fits grid, on per-size files written into a temp run folder.
                    const dir = join(tmp, `${truth.screen}-fits-${n}`);
                    mkdirSync(dir, { recursive: true });
                    for (const [name, value] of Object.entries(check.files ?? {}))
                        writeFileSync(join(dir, name), JSON.stringify(value));
                    const screens = check.screens ?? [{ id: truth.screen, name: truth.screen }];
                    writeFileSync(join(dir, 'findings.json'), JSON.stringify({ run: 'bench', mode: 'audit', screens, findings: check.findings ?? [] }));
                    data = { ...fitsOf(dir, screens.map((x) => x.id)), html: renderReport(join(dir, 'findings.json')) };
                }
                else if (check.command === 'progress') {
                    data = progress(check.run ?? null, null);
                }
                else if (check.command === 'validate') {
                    // validate.mjs on a findings file built from the check (no browser).
                    const dir = join(tmp, `${truth.screen}-validate-${n}`);
                    mkdirSync(dir, { recursive: true });
                    writeFileSync(join(dir, 'findings.json'), JSON.stringify({ run: 'bench', mode: 'audit', screens: [{ id: truth.screen }], findings: check.findings }));
                    if (check.run)
                        writeFileSync(join(dir, 'run.json'), JSON.stringify(check.run));
                    r = await runScript('validate.mjs', [join(dir, 'findings.json')]);
                    data = { stdout: r.out };
                }
                else if (check.command === 'mark') {
                    const findingsFile = join(tmp, `${truth.screen}.findings.json`);
                    writeFileSync(findingsFile, JSON.stringify({ screens: [{ id: truth.screen }], findings: check.findings }));
                    r = await run(...vp, 'mark', findingsFile, truth.screen, join(tmp, `${truth.screen}-marked.png`), ...fill(check.args));
                    let sidecar = null;
                    try {
                        sidecar = JSON.parse(readFileSync(join(tmp, `${truth.screen}-marked.json`), 'utf8'));
                    }
                    catch { }
                    data = { stdout: r.out, sidecar };
                }
                else if (['click', 'nav', 'wait', 'eval', 'shot'].includes(check.command)) {
                    r = await run(...vp, check.command, ...(check.target ? [check.target] : []), ...fill(check.args));
                    data = check.command === 'click' ? json(r) : { stdout: r.out, stderr: r.stderr };
                }
                else if (check.command === 'overflow') {
                    data = json(await run(...vp, 'overflow'));
                }
                else {
                    if (check.command === 'inventory')
                        await run(...vp, 'inventory', '--json', out);
                    else if (check.command === 'a11y')
                        r = await run(...vp, 'a11y', '--json', out, '30');
                    else if (check.command === 'styles')
                        await run(...vp, 'styles', '--json', out, '--tokens', tokens);
                    try {
                        data = JSON.parse(readFileSync(out, 'utf8'));
                    }
                    catch { }
                    if (data && r)
                        data.stderr = r.stderr;
                }
                return (cache[key] = data);
            };
            for (const check of (truth.toolChecks ?? []).filter((c) => keys.indexOf(keyOf(c)) % parts === part - 1)) {
                const data = await output(check);
                let pass = false;
                let detail = '';
                if (!data)
                    detail = 'no output';
                else if (check.png) {
                    try {
                        const { share, size } = colourShare(fill([check.png])[0], check.colour);
                        pass = share >= check.min;
                        detail = `${Math.round(share * 100)}% of the ${size} crop is ${check.colour} (need ${Math.round(check.min * 100)}%)`;
                    }
                    catch (e) {
                        detail = `no image: ${e instanceof Error ? e.message : String(e)}`;
                    }
                }
                else if (check.expect === 'clean') {
                    const offenders = (check.match ?? '')
                        .split(',')
                        .map((k) => [k, k === 'focusInvisible' ? data.focus?.invisible : data[k]])
                        .filter(([, v]) => v?.length);
                    pass = offenders.length === 0;
                    detail = pass ? 'nothing reported' : offenders.map(([k, v]) => `${k}: ${v.length}`).join(', ');
                }
                else if (check.expect === 'offScale.clean') {
                    const offenders = (check.match ?? '')
                        .split(',')
                        .map((k) => [k, data.offScale?.[k]])
                        .filter(([, v]) => v?.length);
                    pass = offenders.length === 0;
                    detail = pass ? 'all on scale' : offenders.map(([k, v]) => `${k}: ${v.map((x) => x.value).join(' ')}`).join(', ');
                }
                else {
                    const value = check.expect === 'focusInvisible' ? data.focus?.invisible : get(data, check.expect ?? '');
                    const re = new RegExp(check.match ?? '.', 'i');
                    const hit = Array.isArray(value)
                        ? value.some((v) => re.test(text(v)))
                        : value != null && re.test(typeof value === 'string' ? value : text(value));
                    const enough = check.min == null || (Array.isArray(value) && value.length >= check.min);
                    pass = check.negate ? !hit : hit && enough;
                    detail = pass
                        ? check.negate
                            ? 'not reported, as expected'
                            : 'detected'
                        : check.negate
                            ? `reported but shouldn't be — ${text(value).slice(0, 200)}`
                            : !hit
                                ? `missed — got ${text(value).slice(0, 200)}`
                                : `only ${value.length} (need ${check.min})`;
                }
                const what = check.command === 'sequence'
                    ? (check.steps ?? []).map((st) => st.join(' ')).join(' ; ')
                    : `${check.command}${check.args ? ' ' + check.args.join(' ') : ''}${check.target ? ' ' + check.target : ''}`;
                const label = `${what}${check.viewport ? ' @' + check.viewport : ''} → ${check.png ? `${check.png} is ≥${Math.round(check.min * 100)}% ${check.colour}` : `${check.expect} ${check.negate ? '!~' : '~'} ${check.match ?? ''}${check.min ? ` (≥${check.min})` : ''}`}`;
                results.push({ fixture: truth.fixture, check: label, pass, detail });
            }
        }
        finally {
            if (cur !== port)
                await run('close').catch(() => { });
            cur = port;
        }
    }
}
finally {
    if (!keep)
        await run('close').catch(() => { });
    server.close();
}
const passed = results.filter((r) => r.pass).length;
for (const r of results)
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.fixture.padEnd(18)} ${r.check}${r.pass ? '' : '  — ' + r.detail}`);
console.log(`\ntools: ${passed}/${results.length} checks pass`);
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
mkdirSync(join(here, 'results'), { recursive: true });
writeFileSync(join(here, 'results', `tools-${stamp}.json`), JSON.stringify({ at: stamp, passed, total: results.length, results }, null, 2) + '\n', 'utf8');
if (!only)
    appendFileSync(join(here, 'history.jsonl'), JSON.stringify({ at: stamp, level: 'tools', passed, total: results.length }) + '\n');
if (passed < results.length)
    process.exitCode = 1;
