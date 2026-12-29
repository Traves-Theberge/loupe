#!/usr/bin/env node
// Loupe — clean up what Loupe left behind.
//
//   node scripts/clean.mjs [.loupe] [--keep 5] [--all] [--keep-gallery] [--slim] [--processes] [--everything] [--dry-run]
//
// Removes, in order:
//   1. browsers Loupe launched for this project (cdp.mjs launch records them) — closed, and
//      their temporary profiles deleted. Another project's, or one whose project isn't
//      known, is left open and named; --everything closes those too;
//   2. this project's live gallery (gallery.mjs records its pid); --everything: all of them;
//   3. leftover temporary folders (loupe-*, loupe-bench-*) in the system temp dir;
//   4. old runs in <.loupe>/runs beyond the newest --keep (default 5), except a finished
//      project's kept run (finish.mjs) and runs with open findings or answers not applied yet. Kept
//      runs keep every file: findings.json, the report and Fix point at
//      shots/. With --slim, kept runs other than the newest lose only the raw
//      shots no findings.json entry refers to;
//   5. benchmark runs beyond the newest --keep: <temp>/loupe-bench/<stamp>
//      (where bench/run.mjs writes) and, from the plugin repo, bench/results.
// Viewport holders (`cdp viewport`) are stopped with the browsers.
// --keep-gallery leaves the live gallery running — for the end of a flow,
// while the user may still be looking.
// Never touches the brief, system model, references, decisions or profile.
// --all also removes every run but a finished project's. --processes stops after 3.
// Done with a project? finish.mjs keeps what matters of every run first. --dry-run lists without deleting.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forgetLaunched, readHolders, readLaunched, releaseHolders } from './lib/cdp-connect.mjs';
import { isInside, rootKey } from './lib/app-data.mjs';
import { foldRuns, isFinished, runsWithOpen } from './lib/finished.mjs';
const args = process.argv.slice(2);
if (args.includes('--help')) {
    console.log('usage: clean.mjs [.loupe] [--keep 5] [--all] [--keep-gallery] [--slim] [--processes] [--everything] [--dry-run]');
    process.exit(0);
}
const opt = (name, fallback) => args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback;
const dry = args.includes('--dry-run');
const all = args.includes('--all');
const keep = all ? 0 : Number(opt('keep', 5));
const keepGallery = args.includes('--keep-gallery');
if (!Number.isInteger(keep) || keep < 0) {
    console.error('--keep needs a whole number');
    process.exit(2);
}
const base = resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--keep') ?? '.loupe');
const project = dirname(base);
const everything = args.includes('--everything');
const ours = (folder) => Boolean(folder) && (rootKey(folder) === rootKey(project) || isInside(project, folder));
const done = [];
const remove = (p, what) => {
    if (!p || !existsSync(p))
        return;
    if (dry) {
        done.push(`would remove ${what}: ${p}`);
        return;
    }
    try {
        rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
        done.push(`removed ${what}: ${p}`);
    }
    catch (e) {
        // A browser still has it open — report it rather than failing the whole cleanup.
        done.push(`skipped ${what} (in use: ${e.code}): ${p}`);
    }
};
const alive = (pid) => {
    try {
        process.kill(pid, 0);
        return true;
    }
    catch {
        return false;
    }
};
const stop = (pid, what) => {
    if (!pid || !alive(pid))
        return;
    done.push(`${dry ? 'would stop' : 'stopped'} ${what} (pid ${pid})`);
    if (!dry) {
        try {
            process.kill(pid);
        }
        catch { }
    }
};
// 1. launched browsers, and their viewport holders
const launched = readLaunched();
const left = new Set();
for (const b of launched) {
    // On Windows the browser can go on in another process than the one that was started.
    const running = alive(b.pid) ||
        (await fetch(`http://127.0.0.1:${b.port}/json/version`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false));
    if (!everything && !ours(b.project) && running) {
        left.add(resolve(b.profile ?? ''));
        done.push(`left open: the browser on port ${b.port}, ${b.project ? `opened for ${b.project}` : 'opened for an unknown project'} (cdp.mjs --port ${b.port} close)`);
        continue;
    }
    if (dry) {
        stop(b.pid, `browser on port ${b.port}`);
        remove(b.profile, 'browser profile');
        continue;
    }
    releaseHolders(b.port);
    if (running) {
        try {
            execFileSync(process.execPath, [fileURLToPath(new URL('./cdp.mjs', import.meta.url)), '--port', String(b.port), 'close'], { stdio: 'ignore' });
            done.push(`closed browser on port ${b.port}`);
        }
        catch { }
        stop(b.pid, `browser on port ${b.port}`);
    }
    forgetLaunched(b.port);
    remove(b.profile, 'browser profile');
}
// A holder on a browser Loupe didn't launch: the user's own app, held at a size.
for (const h of readHolders()) {
    if (!launched.some((b) => Number(b.port) === Number(h.port)) && (everything || ours(h.project))) {
        stop(h.pid, `viewport holder ${h.size} on port ${h.port}`);
        if (!dry)
            releaseHolders(h.port, h.pageId);
    }
}
// 2. galleries — one pid file per port (gallery-<port>.pid)
const pidDir = join(tmpdir(), 'loupe');
const pidFiles = existsSync(pidDir) ? readdirSync(pidDir).filter((f) => /^gallery(-\d+)?\.pid$/.test(f)) : [];
if (keepGallery) {
    done.push('gallery left running (--keep-gallery)');
}
else {
    for (const f of pidFiles) {
        const pid = Number(readFileSync(join(pidDir, f), 'utf8'));
        const port = /\d+/.exec(f)?.[0];
        if (alive(pid)) {
            // The number may belong to another program by now: only a gallery that says it is this one is stopped.
            const says = port
                ? await fetch(`http://127.0.0.1:${port}/__status`, { signal: AbortSignal.timeout(2000) })
                    .then((r) => r.json())
                    .catch(() => null)
                : null;
            if (says?.pid !== pid)
                continue;
            if (!everything && rootKey(says.root ?? '') !== rootKey(base)) {
                done.push(`left running: the gallery on port ${port}, for ${says.root}`);
                continue;
            }
            stop(pid, `gallery (${f.replace(/\.pid$/, '')})`);
        }
        if (!dry)
            rmSync(join(pidDir, f), { force: true });
    }
}
// 3. stray temp folders
for (const e of readdirSync(tmpdir(), { withFileTypes: true })) {
    if (e.isDirectory() && /^(loupe-|ui-qa-)/.test(e.name) && e.name !== 'loupe-bench') {
        const p = join(tmpdir(), e.name);
        if (left.has(resolve(p)))
            continue; // the profile of a browser left open
        if (Date.now() - statSync(p).mtimeMs > 10 * 60 * 1000)
            remove(p, 'temp folder'); // leave anything in use right now
    }
}
// 4. old runs, and raw shots in kept runs
const prune = (dir, label, slim) => {
    if (!existsSync(dir))
        return;
    const runs = readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse();
    const fold = slim && !all ? foldRuns(base) : null;
    const open = fold ? runsWithOpen(fold) : new Set();
    const waiting = new Set(fold?.waiting.map((w) => w.run));
    for (const r of runs.slice(keep)) {
        if (slim && isFinished(base, r))
            done.push(`kept ${r}: the finished project`);
        else if (open.has(r))
            done.push(`kept ${r}: it has open findings nothing newer covers`);
        else if (waiting.has(r))
            done.push(`kept ${r}: it has answers that weren't applied, or is being worked on`);
        else
            remove(join(dir, r), label);
    }
    // Opt-in, and never the newest run (it may still be fixed or verified):
    // only shots that findings.json doesn't point at.
    if (slim && args.includes('--slim')) {
        for (const r of runs.slice(1, keep)) {
            const run = join(dir, r);
            const shots = join(run, 'shots');
            if (!existsSync(shots))
                continue;
            let used = '';
            try {
                used = readFileSync(join(run, 'findings.json'), 'utf8').replaceAll('\\\\', '/');
            }
            catch {
                continue;
            }
            for (const f of readdirSync(shots)) {
                if (!used.includes(`shots/${f}`))
                    remove(join(shots, f), 'raw shot no finding uses');
            }
        }
    }
};
if (!args.includes('--processes')) {
    prune(join(base, 'runs'), 'old run', true);
    prune(join(tmpdir(), 'loupe-bench'), 'old bench run', false);
    const benchResults = resolve(new URL('../bench/results', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
    if (resolve(process.cwd()).startsWith(resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')))) {
        prune(benchResults, 'old bench result', false);
    }
}
console.log(done.length ? done.join('\n') : 'nothing to clean');
if (!args.includes('--processes')) {
    console.log(`${dry ? 'dry run — nothing deleted' : 'clean'} · kept the newest ${keep} run(s) · brief, system, references and decisions untouched`);
}
