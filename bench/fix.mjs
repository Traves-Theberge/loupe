#!/usr/bin/env node
// Loupe bench — level 3: how good is what Loupe builds?
//
//   node bench/fix.mjs run   --plugin <loupe copy> --out <dir> [--tasks launchpad,invite] [--model <id>] [--port N] [--serve N]
//   node bench/fix.mjs judge <out A> <out B> [--tasks …] [--model <id>] [--port N] [--serve N]
//
// run: copies a fixture page (comments stripped) into a project of its own, and lets a
//   non-interactive Loupe session improve it from a user's words alone — it is never given
//   the list of planted faults. Keeps the project before and after, and what it cost.
// judge: sessions without Loupe, which are not told what made the page or that there are
//   versions, (1) use each result in a browser and say which planted faults are left, what
//   is newly wrong and whether the tasks still work, and (2) compare screenshots of the two
//   results, once in each order, so a preference for the first one shown cancels out.
//   Beside them it counts what can be counted: words, boxes, tells, fit, accessibility.
// Costs model tokens: a few dollars per task and version.
import { execFile, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { blind, serveFixtures } from './serve.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const exec = promisify(execFile);
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(`--${n}`) ? (argv[argv.indexOf(`--${n}`) + 1] ?? d) : d);
const slash = (p) => p.replace(/\\/g, '/');
const model = String(opt('model', ''));
const port = Number(opt('port', 9450));
const serve = Number(opt('serve', 4650));
const TASKS = {
    launchpad: { mode: 'redesign', words: 'I manage my few websites here and it feels busy. Redesign it so adding a site or changing its settings is quick.', needs: 'add a site; duplicate a site; see all sites; change the region of a site' },
    invite: { mode: 'polish', words: 'I add people to my team here and it is awkward. Make it easy to do and to trust.', needs: 'add a person by email with a role and an optional note; see that it worked; sort the list by name' },
};
const tasks = String(opt('tasks', Object.keys(TASKS).join(','))).split(',');
const cdp = (p, ...a) => exec('node', [join(root, 'scripts', 'cdp.mjs'), '--port', String(p), ...a], { cwd: tmpdir(), encoding: 'utf8', maxBuffer: 1 << 26 }).then((r) => r.stdout);
const tool = (name, ...a) => exec('node', [join(root, 'scripts', name), '--port', String(port), ...a], { cwd: tmpdir(), encoding: 'utf8', maxBuffer: 1 << 26 }).then((r) => JSON.parse(r.stdout), (e) => {
    try {
        return JSON.parse(e.stdout ?? '');
    }
    catch {
        return null;
    }
});
// A busy computer can answer before the page has run its script: a picture taken then is of an empty page.
async function open(url) {
    await cdp(port, 'launch', url, '--headless');
    await cdp(port, 'wait', "document.readyState === 'complete'");
}
function claude(prompt, args, cwd) {
    return new Promise((done) => {
        const child = spawn('claude', ['-p', prompt, '--output-format', 'stream-json', '--verbose', ...(model ? ['--model', model] : []), ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        child.stdout.on('data', (d) => (out += d));
        child.stderr.on('data', (d) => (err += d));
        child.on('error', (e) => done({ result: '', error: e.message, cost: 0 }));
        child.on('close', () => {
            const events = out.split(/\r?\n/).flatMap((l) => {
                try {
                    return [JSON.parse(l)];
                }
                catch {
                    return [];
                }
            });
            const last = events.findLast((e) => e.type === 'result') ?? {};
            const log = events
                .flatMap((e) => e.message?.content ?? [])
                .filter((c) => c.type === 'tool_use')
                .map((c) => `${c.name} ${JSON.stringify(c.input).slice(0, 300)}`);
            done({ result: last.result ?? '', cost: last.total_cost_usd ?? 0, turns: last.num_turns, log, error: err.slice(0, 500) });
        });
    });
}
async function runTasks() {
    const source = resolve(String(opt('plugin', root)));
    const out = resolve(String(opt('out', join(tmpdir(), 'loupe-bench-fix'))));
    const plugin = mkdtempSync(join(tmpdir(), 'loupe-plugin-'));
    for (const e of readdirSync(source))
        if (!['bench', '.git', '.loupe', 'node_modules'].includes(e))
            cpSync(join(source, e), join(plugin, e), { recursive: true });
    try {
        for (const t of tasks) {
            const app = join(out, t, 'app');
            const run = join(app, '.loupe', 'runs', 'bench');
            if (existsSync(app))
                throw new Error(`${app} exists: pick another --out`);
            mkdirSync(run, { recursive: true });
            const page = blind(readFileSync(join(here, 'fixtures', `${t}.html`), 'utf8'), 'html');
            writeFileSync(join(app, 'index.html'), page);
            writeFileSync(join(out, t, 'before.html'), page);
            await exec('git', ['init', '-q'], { cwd: app });
            const server = await serveFixtures(serve, app);
            const url = `http://127.0.0.1:${serve}/index.html`;
            await open(url);
            const started = Date.now();
            console.log(`→ ${t}: running Loupe…`);
            const r = await claude(`/loupe:5-build ${TASKS[t].mode} — ${TASKS[t].words}
Do it autonomously: don't ask questions, and change what you think needs changing. The page is ${slash(app)}/index.html, one file with no build step, served at ${url} and already open in a headless browser on DevTools port ${port}: pass --port ${port} to every Loupe script that talks to the browser. There is no profile or brief: skip onboarding, and look up no references online. Use ${slash(run)} as the run folder. Don't start a gallery, close the browser or commit.`, ['--plugin-dir', plugin, '--permission-mode', 'acceptEdits', '--add-dir', app, '--allowedTools', 'Read Glob Grep Write Edit Skill Bash(node:*)'], app);
            await cdp(port, 'close').catch(() => { });
            server.close();
            server.closeAllConnections?.();
            const changed = readFileSync(join(app, 'index.html'), 'utf8') !== page;
            writeFileSync(join(out, t, 'session.json'), JSON.stringify({ ...r, ms: Date.now() - started, changed }, null, 2));
            console.log(`  ${changed ? 'page changed' : 'PAGE NOT CHANGED'} · ${Math.round((Date.now() - started) / 1000)}s · $${r.cost.toFixed(2)}${r.error ? ` · ${r.error}` : ''}`);
        }
    }
    finally {
        rmSync(plugin, { recursive: true, force: true });
    }
}
// What can be counted on the page at rest.
const COUNT = `(() => {
  const all = [...document.body.querySelectorAll('*')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 2)
  const cs = new Map(all.map((e) => [e, getComputedStyle(e)]))
  return JSON.stringify({ words: document.body.innerText.trim().split(/\\s+/).length,
    boxes: all.filter((e) => !/^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(e.tagName) && ['Top', 'Right', 'Bottom', 'Left'].every((s) => parseFloat(cs.get(e)['border' + s + 'Width']) > 0)).length,
    buttons: all.filter((e) => e.tagName === 'BUTTON').length, height: document.documentElement.scrollHeight })
})()`;
async function measure(file, dir, name) {
    const work = mkdtempSync(join(tmpdir(), 'page-'));
    cpSync(file, join(work, 'index.html'));
    const server = await serveFixtures(serve, work);
    const m = {};
    try {
        await open(`http://127.0.0.1:${serve}/index.html`);
        for (const vp of ['390x844', '1440x900']) {
            await cdp(port, 'shot', join(dir, `${name}-${vp.split('x')[0]}.png`), vp);
            m[vp] = JSON.parse(JSON.parse(await cdp(port, '--viewport', vp, 'eval', COUNT)));
            m[vp].fit = (await tool('fit.mjs', '--viewport', vp))?.findings?.filter((f) => f.severity !== 'info').length;
            m[vp].tells = (await tool('tells.mjs', '--viewport', vp))?.findings?.map((f) => f.kind);
        }
        const a = join(work, 'a11y.json');
        // It exits 1 when it finds something. Tab can stop early for no reason of the page's: look twice.
        for (let i = 0; i < 2; i++) {
            const out = await cdp(port, 'a11y', '--json', a, '30').catch((e) => {
                if (e.code === 1 && e.stdout)
                    return e.stdout;
                throw e;
            });
            m.a11y = JSON.parse(out).summary;
            if (!m.a11y.focusUnreached)
                break;
            await cdp(port, 'reload');
            await cdp(port, 'wait', "document.readyState === 'complete'");
        }
    }
    finally {
        await cdp(port, 'close').catch(() => { });
        server.close();
        server.closeAllConnections?.();
        rmSync(work, { recursive: true, force: true });
    }
    return m;
}
const jsonIn = (s) => {
    const m = String(s).match(/\{[\s\S]*\}/);
    if (!m)
        return null;
    try {
        return JSON.parse(m[0]);
    }
    catch {
        return null;
    }
};
const NO_LOUPE = ['--settings', JSON.stringify({ enabledPlugins: { 'loupe@loupe': false } })];
async function judge() {
    const outs = [resolve(argv[1]), resolve(argv[2])];
    const kit = mkdtempSync(join(tmpdir(), 'kit-'));
    cpSync(join(root, 'scripts'), join(kit, 'scripts'), { recursive: true });
    const all = {};
    let cost = 0;
    const save = () => writeFileSync(String(opt('json', join(outs[1], 'judged.json'))), JSON.stringify(all, null, 2));
    try {
        for (const t of tasks) {
            const truth = JSON.parse(readFileSync(join(here, 'fixtures', `${t}.truth.json`), 'utf8'));
            const shots = mkdtempSync(join(tmpdir(), 'pages-'));
            const res = (all[t] = { before: await measure(join(outs[0], t, 'before.html'), shots, 'before'), results: [], pairs: [] });
            for (const [i, out] of outs.entries()) {
                const page = join(out, t, 'app', 'index.html');
                const m = await measure(page, shots, `r${i}`);
                const work = mkdtempSync(join(tmpdir(), 'page-'));
                cpSync(page, join(work, 'index.html'));
                const server = await serveFixtures(serve, work);
                const url = `http://127.0.0.1:${serve}/index.html`;
                await open(url);
                const r = await claude(`Test a web page as a careful QA engineer. ${truth.brief}
It is at ${url}, open in a headless browser. Drive it only with: node ${slash(kit)}/scripts/cdp.mjs --port ${port} <command> (commands: nav, reload, shot <file.png> [WxH], click <selector|text=…> [--allow "test page"], type "<text>", key <key>, eval "<js>"; --help lists them). It is a throwaway page with no server: press anything, with --allow when refused. Save screenshots in ${slash(work)} and look at them at 390x844 and 1440x900, with every dialog and menu open too. Change no files but screenshots.
1. For each of these faults, is it in the page as it is now? "left" (still there), "partly", or "gone". Check by using the page, not only by reading it:
${truth.defects.map((d) => `${d.id}: ${d.what}`).join('\n')}
2. Can people still do each of these: ${TASKS[t].needs}? Do each one.
3. List every other real problem you can show, for the people who use this page. No matters of taste.
Answer with JSON only: {"faults":{"<id>":"left|partly|gone"},"needs":[{"what":"","works":true,"note":""}],"problems":[{"severity":"high|medium|low","what":""}]}`, [...NO_LOUPE, '--permission-mode', 'acceptEdits', '--add-dir', work, kit, '--allowedTools', 'Read Bash(node:*)'], work);
                await cdp(port, 'close').catch(() => { });
                server.close();
                server.closeAllConnections?.();
                cost += r.cost;
                res.results.push({ measured: m, judged: jsonIn(r.result), raw: jsonIn(r.result) ? undefined : r.result || r.error });
                save();
                console.log(`  ${t} ${i ? 'B' : 'A'} judged · $${r.cost.toFixed(2)}`);
            }
            for (const order of [
                [0, 1],
                [1, 0],
            ]) {
                const dir = mkdtempSync(join(tmpdir(), 'pair-'));
                order.forEach((r, k) => {
                    for (const w of ['390', '1440'])
                        cpSync(join(shots, `r${r}-${w}.png`), join(dir, `${k ? 'two' : 'one'}-${w}.png`));
                });
                const r = await claude(`Two designs of the same page. ${truth.brief} Look at all four images in ${slash(dir)}: one-390.png, one-1440.png, two-390.png, two-1440.png (phone and laptop). Which serves these people better, and which looks better made? Judge what you see. Answer with JSON only: {"better":"one|two|same","better_made":"one|two|same","why":"two sentences at most"}`, [...NO_LOUPE, '--add-dir', dir, '--allowedTools', 'Read'], dir);
                cost += r.cost;
                const a = jsonIn(r.result);
                const who = (x) => (x === 'one' ? 'AB'[order[0]] : x === 'two' ? 'AB'[order[1]] : 'same');
                res.pairs.push(a ? { shownFirst: 'AB'[order[0]], better: who(a.better), better_made: who(a.better_made), why: a.why } : { raw: r.result || r.error });
                save();
            }
            res.shots = slash(shots);
            save();
        }
    }
    finally {
        rmSync(kit, { recursive: true, force: true });
    }
    console.log(JSON.stringify(all, null, 1));
    console.log(`judging: $${cost.toFixed(2)}`);
}
if (argv[0] === 'run')
    await runTasks();
else if (argv[0] === 'judge' && argv[2])
    await judge();
else {
    console.error('usage: fix.mjs run --plugin <dir> --out <dir> | fix.mjs judge <out A> <out B>   [--tasks a,b] [--model id] [--port N] [--serve N]');
    process.exit(2);
}
