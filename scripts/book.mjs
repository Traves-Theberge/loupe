#!/usr/bin/env node
// Loupe — the booklet: the whole app as pages to mark, redraw and hand over (.loupe/book/).
//
//   node scripts/book.mjs copy [project] [--group <name>]… [--screen <id>]… [--flat] [--listed] [--again] [--port N]
//   node scripts/book.mjs system [.loupe]                  the app's design system: as measured, and as decided
//   node scripts/book.mjs system set "<what>" --to "<value or rule>" [--was v] [--why "…"] [--from user|research] [--source url] [--as kind] [.loupe]
//                                                          what the user wants of it, or research proposes
//   node scripts/book.mjs system <agree|drop|done> <S1> [.loupe]
//   node scripts/book.mjs read [.loupe] [--all]            the marks sent to you; they show as being done
//   node scripts/book.mjs wait [.loupe] [--timeout 1800]   until the user sends marks, then the same
//   node scripts/book.mjs done <U1> "what changed" [.loupe]
//   node scripts/book.mjs edits [.loupe]                   what the user changed by hand
//   node scripts/book.mjs build [.loupe] [--page <id>]…    the approved pages, each with what to build
//   node scripts/book.mjs compare [.loupe] [--page <id>]… [--accept] [--port N]
//                                                          is the app like them yet, and what still differs
//   node scripts/book.mjs check [.loupe] [--page <id>]… [--port N]
//                                                          again, after fixing what a check found
//   node scripts/book.mjs hook                             for Claude Code: what was sent goes with the next message
//
// `copy` opens each screen of .loupe/app.json, and what opens in it, in a browser of its own, and
// (menus inside menus too), and goes on to every page its links lead to; those join the list
// (--listed: only what is on it). It keeps its elements and styles as plain HTML: no scripts, and nothing in the app is changed. A
// page already redrawn stays as it is; --again copies those too (undo brings the drawing back).
// Look at it with gallery.mjs .loupe, at /book. While it is open there, a change to the project's
// files copies the pages again by itself (app.json's `watch` says which folders).
//
// To do a mark: change .loupe/book/pages/<id>.html (data-lp numbers name the elements), or
// theme.css for every page; the booklet shows it at once. Then `done`. Nothing in the app's own
// code changes here: that is `build`, for pages the user approved. `compare` copies those screens
// again and compares; a page that matches is the app's own again, its marks and findings settled
// (--accept: also with what still differs, when the user is content with it).
//
// Nobody has to ask for a check: `done` does it when a page has no open mark left, `compare` when
// a page is built, and the open booklet after every change. It says what got worse than it was.
// Exit 1 when a screen failed, a page still differs or `check` found something, 124 when wait ran out, 2 on usage.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { args, helpOrUsage, loadProfile, main, neverPattern, profileNever, readLaunched, requireNode22, usageError, } from './lib/cdp-connect.mjs';
import { groupsOf, loadApp, probe, resolveScreens } from './lib/app-list.mjs';
import { SIZE, WAITING, at, bookDir, finishMark, readBook, readMarks, takeMarks, tell, tellEdits } from './lib/book.mjs';
import { checkPage, dueNow, tellCheck } from './lib/book-check.mjs';
import { checksNow } from './lib/book-checks.mjs';
import { bringIn } from './lib/book-compare.mjs';
import { built, pathsOf, takeAsked, takeBuild, tellAsked, waitingFor } from './lib/book-plan.mjs';
import { copier, takeIn } from './lib/book-take.mjs';
import { rememberSession } from './lib/orca.mjs';
import { about, addFound, finder } from './lib/app-find.mjs';
import { tellSystem } from './lib/system.mjs';
import { KINDS, addAim, aimsAsked, answerAim, sayAim, settleAims, takeAims, tellAims, tellAsk, tellPage, } from './lib/system-aims.mjs';
import { DEEP, cdp, freePort, tab, visit } from './lib/quiet-tab.mjs';
import { errorMessage } from './lib/types.mjs';
const usage = 'usage: book.mjs copy [project] [--group <name>]… [--screen <id>]… [--flat] [--listed] [--again] [--port N] | system [.loupe] | system set "<what>" --to "<value or rule>" [--was v] [--why "…"] [--from user|research] [--source url] [--as kind] [.loupe] | system <agree|drop|done> <S1> [.loupe] | read [.loupe] [--all] | wait [.loupe] [--timeout s] | done <U1> "what changed" [.loupe] | edits [.loupe] | build [.loupe] [--page <id>]… | compare [.loupe] [--page <id>]… [--accept] [--port N] | check [.loupe] [--page <id>]… [--port N] | hook';
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** The .loupe folder of where we are, or of what was given. */
const loupeAt = (given) => {
    if (given) {
        const p = resolve(given);
        return basename(p) === '.loupe' ? p : join(p, '.loupe');
    }
    for (let d = process.cwd();; d = dirname(d)) {
        if (existsSync(join(d, '.loupe')))
            return join(d, '.loupe');
        if (d === dirname(d))
            return resolve('.loupe');
    }
};
const HOW = (root) => `To do one: change its page under ${at(root, 'pages').replaceAll('\\', '/')}/ (or ../theme.css for every page), look at it, then: book.mjs done <mark> "what changed". The app's own code stays as it is until the user presses Build.`;
/** Everything the user sent: marks, pages to build, pages to check. */
const sentTo = (root) => readMarks(root).marks.some((m) => m.status === 'sent') ||
    Object.values(waitingFor(root)).some((l) => l.length > 0) ||
    aimsAsked(root).length > 0;
/** A message can come after its work was done: say so, instead of only that nothing is there. */
function settled(root) {
    const pages = readBook(root)?.pages ?? [];
    const paths = pathsOf(root, pages);
    const done = pages.filter((p) => paths[p.id].state === 'built');
    const marks = readMarks(root).marks.filter((m) => m.status === 'done');
    return `${marks.length ? `\nAlready done: ${marks.map((m) => m.id).join(', ')}.` : ''}${done.length ? `\nAlready built: ${done.map((p) => `${p.name} (${p.id})`).join('; ')}.` : ''}`;
}
function take(root, all = false) {
    const marks = takeMarks(root, { all });
    const asked = takeAsked(root, { all });
    const aims = takeAims(root);
    return [
        marks.length ? `${marks.map((m) => tell(root, m)).join('\n')}\n${HOW(root)}` : '',
        tellAsked(root, asked, undefined, tellPage),
        tellAsk(aims),
    ]
        .filter(Boolean)
        .join('\n\n');
}
const each = (a, name) => {
    const out = [];
    for (let v; (v = a.flag(name, undefined)) !== undefined;)
        out.push(v);
    return out;
};
const closeOwn = async (port) => {
    const mine = readLaunched().find((b) => Number(b.port) === port);
    await cdp(port, 'close');
    if (mine?.profile) {
        try {
            rmSync(mine.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
        }
        catch { }
    }
};
/** What the design system should be: also before there is a booklet, as research comes first in a new app. */
function decide(a) {
    const does = a.argv.shift() ?? '';
    const f = (n) => String(a.flag(n, ''));
    const to = f('to');
    const was = f('was');
    const why = f('why');
    const from = f('from') || 'user';
    const source = f('source');
    const kind = f('as');
    const what = a.argv.shift();
    const root = loupeAt(a.argv.shift());
    if (!what?.trim() || a.argv.length) {
        usageError(usage, `system ${does} needs ${does === 'set' ? 'what it is about: system set "Buttons" --to "fully round"' : 'its number: system ' + does + ' S1'}`);
    }
    if (does === 'set') {
        if (!to?.trim() || !['user', 'research'].includes(from) || (kind && !KINDS.includes(kind))) {
            usageError(usage, `system set needs --to, --from user or research, and --as one of ${KINDS.join(', ')}`);
        }
        const x = addAim(root, {
            what,
            to,
            was,
            why,
            from,
            source,
            kind: kind || undefined,
        });
        console.log(`${x.id} ${sayAim(x)}: ${x.state === 'proposed' ? 'proposed; the user agrees at /system, or tells you' : 'decided, and in system.json'}`);
        return;
    }
    const nextState = { agree: 'decided', drop: 'dropped', done: 'in the app' };
    const x = answerAim(root, what, nextState[does]);
    if (!x) {
        console.log(`No ${what}`);
        process.exitCode = 1;
        return;
    }
    console.log(`${x.id} ${sayAim(x)}: ${x.state}`);
}
/** Measure pages beside what they were, in a browser of Loupe's own or the tab that is open. */
async function check(root, ids, { t = null, asked = 0 } = {}) {
    const name = (id) => readBook(root)?.pages.find((p) => p.id === id)?.name ?? id;
    const own = !t;
    const port = own ? asked || (await freePort()) : 0;
    let bad = 0;
    try {
        if (own) {
            if (!asked) {
                const b = await cdp(port, 'launch', 'about:blank', '--headless');
                if (b.code)
                    throw new Error(`Loupe couldn't start its browser: ${b.err.trim().split('\n')[0]}`);
            }
            t = await tab(port, 0, { own: !asked });
        }
        for (const id of ids) {
            const r = await checkPage(t, root, id);
            if ('failed' in r || r.found.length)
                bad++;
            console.log(tellCheck(name(id), r));
        }
    }
    finally {
        if (own) {
            await t?.end();
            if (!asked)
                await closeOwn(port);
        }
    }
    return bad;
}
/** Copy the approved pages' screens again and say how near each is. */
async function compare(root, only, { accept, asked }) {
    const project = dirname(root);
    const pages = readBook(root)?.pages ?? [];
    const paths = pathsOf(root);
    const ids = pages
        .map((p) => p.id)
        .filter((id) => ['approved', 'asked', 'building'].includes(paths[id].state) && (!only.length || only.includes(id)));
    if (!ids.length) {
        console.log('No approved page to compare.');
        return;
    }
    takeBuild(root, ids);
    const app = await loadApp(project);
    const mine = pages.filter((p) => ids.includes(p.id));
    const up = await probe(app.url ?? '', 8000);
    if (!up.ok && up.code === 'not-running') {
        console.log(up.message);
        process.exitCode = 1;
        return;
    }
    const port = asked || (await freePort());
    const profile = loadProfile(project);
    const rules = { never: neverPattern(profile), own: profileNever(profile), max: DEEP.max };
    let t;
    try {
        if (!asked) {
            const b = await cdp(port, 'launch', 'about:blank', '--headless');
            if (b.code)
                throw new Error(`Loupe couldn't start its browser: ${b.err.trim().split('\n')[0]}`);
        }
        t = await tab(port, 0, { own: !asked });
        for (const s of app.screens.filter((sc) => mine.some((p) => p.screen === sc.id))) {
            const flat = !mine.some((p) => p.screen === s.id && p.of);
            const visited = await visit(t, { url: s.url ?? '' }, SIZE, {
                ...rules,
                depth: flat ? 0 : DEEP.depth,
                copy: copier(root),
            });
            takeIn(root, app, [s], new Map([[s.id, visited]]), { flat });
        }
        const got = await bringIn(t, root, ids);
        for (const p of mine) {
            const c = got[p.id];
            const still = ['approved', 'asked', 'building'].includes(pathsOf(root, [p])[p.id].state);
            if (!still) {
                console.log(`built    ${p.name}`);
            }
            else if (accept && built(root, p.id)) {
                settleAims(root);
                console.log(`built    ${p.name}, with ${plural(c?.areas.length ?? 0, 'difference')} accepted`);
            }
            else {
                process.exitCode = 1;
                console.log(`${c ? `${String(Math.round(c.progress * 100)).padStart(3)}%    ` : 'not yet  '}${p.name}${c ? '' : ': the app looks as it did before'}`);
                for (const x of c?.areas ?? []) {
                    console.log(`         ${x.at} at ${x.box.slice(0, 2).join(', ')}: ${x.say}`);
                }
            }
        }
        const fresh = dueNow(root).filter((id) => ids.includes(id) && pathsOf(root)[id].state === 'built');
        if (fresh.length) {
            console.log('');
            if (await check(root, fresh, { t })) {
                process.exitCode = 1;
                console.log('Fix that in the code too.');
            }
        }
    }
    finally {
        await t?.end();
        if (!asked)
            await closeOwn(port);
    }
}
async function copy(a) {
    const every = (name) => each(a, name);
    const groups = every('group').map((g) => g.toLowerCase());
    const ids = every('screen');
    const flat = a.has('flat');
    const listed = a.has('listed');
    const again = a.has('again');
    const asked = Number(a.flag('port', '')) || 0;
    if (a.argv.some((x) => x.startsWith('--')) || a.argv.length > 1) {
        usageError(usage, `not understood: ${a.argv.join(' ')}`);
    }
    const project = resolve(a.argv[0] ?? '.');
    const root = join(project, '.loupe');
    const profile = loadProfile(project);
    let app = await loadApp(project);
    if (app.screensFrom && app.pending && !app.errors.length)
        app = await resolveScreens(project);
    if (app.errors.length) {
        for (const e of app.errors)
            console.log(`error    ${e.code}: ${e.message}`);
        process.exitCode = 1;
        return;
    }
    const part = groups.length || ids.length || listed;
    const chosen = app.screens.filter((s) => !(groups.length || ids.length) || groups.includes(s.group.toLowerCase()) || ids.includes(s.id));
    if (!chosen.length) {
        usageError(usage, `no such screen. Groups: ${groupsOf(app.screens).map((g) => g.name).join(', ')}`);
    }
    const up = await probe(app.url ?? '', 8000);
    if (!up.ok && up.code === 'not-running') {
        console.log(`${up.message}${app.start ? ` Start it with: ${app.start}` : ''}`);
        process.exitCode = 1;
        return;
    }
    const began = Date.now();
    const port = asked || (await freePort());
    const tabs = [];
    const got = new Map();
    const failed = [];
    const jobs = [...chosen];
    const full = [];
    const rules = {
        never: neverPattern(profile),
        own: profileNever(profile),
        depth: flat ? 0 : DEEP.depth,
        max: DEEP.max,
        copy: copier(root),
    };
    // A copy of the whole app goes to every page its links lead to, not only those on its list.
    const find = part ? null : finder(app, rules.never);
    if (find)
        rules.about = about;
    try {
        if (!asked) {
            const b = await cdp(port, 'launch', 'about:blank', '--headless');
            if (b.code)
                throw new Error(`Loupe couldn't start its browser: ${b.err.trim().split('\n')[0]}`);
        }
        let working = 0;
        await Promise.all(Array.from({ length: find ? 3 : Math.min(3, jobs.length) }, async (_, n) => {
            const t = await tab(port, n, { own: !asked });
            tabs.push(t);
            for (;;) {
                const s = jobs.shift();
                if (!s) {
                    if (!working)
                        break;
                    await new Promise((r) => setTimeout(r, 80));
                    continue;
                } // another tab may find more
                working++;
                try {
                    // One more of a kind that is known needs no going through.
                    const mine = { ...rules, stop: (o) => Boolean(find && !find.know(s, o.about)) };
                    const targetScreen = { url: s.url ?? '' };
                    const v = await visit(t, targetScreen, SIZE, mine).catch(() => visit(t, targetScreen, SIZE, mine));
                    if (s.dropped)
                        continue;
                    if (find) {
                        jobs.push(...find.next([
                            ...(v.about?.links ?? []),
                            ...[...v.elsewhere].map((href) => ({ href, label: '', nav: false })),
                        ]));
                    }
                    if (v.full)
                        full.push(s.name);
                    got.set(s.id, v);
                    console.log(`${s.group ? `${s.group} › ` : ''}${s.name}${v.inside.length ? `  and ${v.inside.length} inside` : ''}`);
                }
                catch (e) {
                    if (s.found) {
                        s.dropped = true;
                        continue;
                    }
                    failed.push(s.id);
                    console.log(`failed   ${s.group ? `${s.group} › ` : ''}${s.name}: ${errorMessage(e).split('\n')[0]}`);
                }
                finally {
                    working--;
                }
            }
        }));
    }
    finally {
        await Promise.all(tabs.map((t) => t.end()));
        if (!asked)
            await closeOwn(port);
    }
    // What was found goes on the list, under the name it has there.
    let fresh = [];
    if (find?.found.length) {
        fresh = addFound(project, app, find.found.filter((s) => got.has(s.id)));
        for (const { from, screen } of fresh) {
            const v = got.get(from);
            if (v)
                got.set(screen.id, v);
            chosen.push(screen);
            app.screens.push(screen);
        }
        for (const s of find.found)
            got.delete(s.id);
    }
    // Pages of screens not copied now stay as they are.
    const { pages, stayed, system } = takeIn(root, app, chosen, got, { again, flat });
    console.log(`\n${plural(pages.length, 'page')} in the booklet, ${plural(got.size, 'screen')} copied in ${Math.round((Date.now() - began) / 1000)} s${stayed.length ? `; ${plural(stayed.length, 'redrawn page')} left as drawn (--again copies them)` : ''}\n${bookDir(root)}\nlook at it: gallery.mjs .loupe, at /book`);
    if (fresh.length) {
        console.log(`found by following links, and added to ${app.file}: ${fresh.map((f) => f.screen.name).join(', ')}`);
    }
    else if (find?.found.some((s) => !s.dropped) && app.screensFrom) {
        console.log(`not on the app's own list (screensFrom): ${find.found.filter((s) => !s.dropped).map((s) => s.path).join(', ')}`);
    }
    if (find?.left)
        console.log(`${plural(find.left, 'more link')} not followed: ${find.found.length} pages is the most`);
    if (full.length)
        console.log(`stopped at ${DEEP.max} things opened on ${full.join(', ')}`);
    const sysChange = system;
    console.log(`design system: .loupe/system/found.json, at /system${sysChange?.added ? `; since last time ${sysChange.added.length} new, ${sysChange.changed?.length ?? 0} changed, ${sysChange.gone?.length ?? 0} gone` : ''}`);
    if (failed.length)
        process.exitCode = 1;
}
await main(async () => {
    requireNode22();
    const a = args();
    const cmd = a.argv.shift();
    if (cmd === 'hook') {
        // Before every message in Claude Code: quick, silent when there is nothing, and never in the way.
        try {
            let given = '';
            if (!process.stdin.isTTY)
                given = readFileSync(0, 'utf8');
            const cwd = JSON.parse(given || '{}').cwd;
            if (cwd)
                process.chdir(cwd);
            const root = loupeAt();
            if (existsSync(at(root, 'book.json')) && sentTo(root)) {
                console.log(`From the user, sent in Loupe's booklet:\n${take(root)}`);
            }
        }
        catch { }
        process.exitCode = 0;
        return;
    }
    if (!cmd || cmd === '--help' || a.has('help')) {
        console.log(usage);
        return;
    }
    if (cmd === 'copy')
        return copy(a);
    if (cmd === 'system' && ['set', 'agree', 'drop', 'done'].includes(a.argv[0] ?? ''))
        return decide(a);
    const all = a.has('all');
    const timeout = Number(a.flag('timeout', 1800));
    const only = each(a, 'page');
    const accept = a.has('accept');
    const asked = Number(a.flag('port', '')) || 0;
    const [one, answer] = cmd === 'done' ? [a.argv.shift(), a.argv.shift()] : [];
    const root = loupeAt(a.argv.shift());
    if (!['read', 'wait', 'done', 'edits', 'build', 'compare', 'check', 'system'].includes(cmd) ||
        a.argv.length ||
        !(timeout > 0)) {
        usageError(usage, `not understood: ${[cmd, ...a.argv].join(' ')}`);
    }
    const book = readBook(root);
    if (!book) {
        console.log(`No booklet in ${root} yet: book.mjs copy makes one`);
        process.exitCode = 1;
        return;
    }
    rememberSession(root);
    if (cmd === 'read')
        return console.log(take(root, all) || `Nothing new was sent.${settled(root)}`);
    const odd = only.find((id) => !book.pages.some((p) => p.id === id));
    if (odd)
        usageError(usage, `no page ${odd}`);
    if (cmd === 'build') {
        const ids = takeBuild(root, only);
        return console.log(ids.length
            ? tellAsked(root, { build: ids, check: [] }, undefined, tellPage)
            : `No page is waiting to be built: the user approves one in the booklet first.${settled(root)}`);
    }
    if (cmd === 'compare')
        return compare(root, only, { accept, asked });
    if (cmd === 'check') {
        const waits = only.length
            ? only.filter((id) => pathsOf(root)[id].state !== 'built' || dueNow(root).includes(id))
            : [
                ...new Set([
                    ...dueNow(root),
                    ...Object.entries(checksNow(root))
                        .filter(([id, c]) => ('failed' in c || c.found.length > 0) && pathsOf(root)[id]?.state !== 'built')
                        .map(([id]) => id),
                ]),
            ];
        if (!waits.length)
            return console.log('Every changed page was checked, and nothing got worse.');
        if (await check(root, waits, { asked }))
            process.exitCode = 1;
        return;
    }
    if (cmd === 'system') {
        return console.log([tellSystem(root), tellAims(root)].filter(Boolean).join('\n') || 'No design system yet: book.mjs copy measures one');
    }
    if (cmd === 'edits') {
        const e = tellEdits(root);
        return console.log(e.length ? e.join('\n') : 'Nothing was changed by hand.');
    }
    if (cmd === 'done') {
        if (!/^U\d+$/.test(one ?? '') || !answer?.trim()) {
            usageError(usage, 'done needs a mark and what changed: done U1 "The button is wider"');
        }
        const m = finishMark(root, one, answer.trim().slice(0, 1000));
        if (!m) {
            console.log(`No mark ${one}`);
            process.exitCode = 1;
            return;
        }
        const left = readMarks(root).marks.filter((x) => x.status === 'sent' || x.status === 'read').length;
        console.log(`${one} is done${left ? `; ${plural(left, 'mark')} left` : '; none left'}`);
        // The page is as asked now, so it is looked at once, by itself. The mark stays done whatever comes of it.
        const dueAll = dueNow(root);
        const here = dueAll.filter((id) => id === m.page);
        if (here.length) {
            try {
                if (await check(root, here))
                    console.log(`Fix that on the page, then: book.mjs check --page ${m.page}`);
            }
            catch (e) {
                console.log(`The page couldn't be checked now (${errorMessage(e).split('\n')[0]}). Later: book.mjs check --page ${m.page}`);
            }
        }
        else {
            const prevCheck = checksNow(root)[m.page];
            if (prevCheck && 'found' in prevCheck && prevCheck.found.length) {
                // Nothing was changed for it: what was found last time still stands.
                const pageName = readBook(root)?.pages.find((p) => p.id === m.page)?.name ?? m.page;
                console.log(`${tellCheck(pageName, prevCheck)}\nFix that on the page, then: book.mjs check --page ${m.page}`);
            }
        }
        if (dueAll.length > here.length) {
            console.log(`${plural(dueAll.length - here.length, 'other page')} changed as well: book.mjs check`);
        }
        return;
    }
    const beat = at(root, WAITING);
    const end = Date.now() + timeout * 1000;
    process.on('exit', () => rmSync(beat, { force: true }));
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'])
        process.on(s, () => process.exit(130));
    for (let last = 0; Date.now() < end; await new Promise((r) => setTimeout(r, 400))) {
        if (Date.now() - last > 3000) {
            last = Date.now();
            writeFileSync(beat, String(process.pid));
        }
        if (sentTo(root))
            return console.log(take(root));
    }
    console.log('No marks were sent in that time.');
    process.exitCode = 124;
});
