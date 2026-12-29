// Takes the README's pictures anew: a small app for finding gigs (bench/demo) goes through the real
// booklet, is marked, redrawn, reviewed, approved and built, and is photographed in light and dark. The web page (site/) shows them too.
//   node bench/readme.mjs [folder]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { connect } from '../scripts/lib/cdp-connect.mjs';
import { cdp, freePort } from '../scripts/lib/quiet-tab.mjs';
import { CHANGES, SCREENS, STYLES, openApp } from './demo/nightjar.mjs';
import { USES } from './demo/uses.mjs';
const here = import.meta.dirname;
const out = resolve(process.argv[2] ?? join(here, '..', 'assets', 'readme'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 12000) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(80)) {
        const v = await Promise.resolve().then(fn).catch(() => null);
        if (v)
            return v;
    }
    throw new Error(`waited in vain for ${what}`);
};
const dir = mkdtempSync(join(tmpdir(), 'loupe-readme-'));
const project = join(dir, 'nightjar');
const root = join(project, '.loupe');
const RUN = '20260102-0900-tonight';
const run = join(root, 'runs', RUN);
const put = (f, v) => {
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2));
};
// No chat hears of it: whatever says where this was started from is left out.
const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/i.test(k))),
    LOUPE_ORCA_STATE: join(dir, 'orca.json'),
};
const running = [];
const start = (...a) => {
    const p = spawn(process.execPath, a, { cwd: project, env, stdio: 'ignore' });
    running.push(p);
    return p;
};
const cli = (...a) => new Promise((ok, no) => {
    let said = '';
    const p = spawn(process.execPath, [join(here, '..', 'scripts', 'book.mjs'), ...a], { cwd: project, env });
    for (const s of [p.stdout, p.stderr])
        s.on('data', (d) => (said += String(d)));
    p.on('close', (code) => (code ? no(new Error(said)) : ok(said)));
});
const app = await openApp(project);
const port = await freePort();
const web = await freePort();
const side = await freePort();
try {
    put(join(root, 'app.json'), { name: 'Nightjar', url: app.url, watch: ['src'], screens: SCREENS });
    await Promise.all([cli('copy', project), cdp(port, 'launch', 'about:blank', '--headless')]);
    const c = await connect({ port });
    const ev = (e) => c.evaluate(e);
    // Enlarged as the picture is taken: a denser screen would draw the page inside the booklet too small.
    let seen = null;
    const size = (w, h, scale = 1.5) => {
        seen = { x: 0, y: 0, width: w, height: h, scale };
        return c.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    };
    const theme = (value) => c.call('Emulation.setEmulatedMedia', {
        features: [
            { name: 'prefers-color-scheme', value },
            { name: 'prefers-reduced-motion', value: 'reduce' },
        ],
    });
    const shot = async () => Buffer.from((await c.call('Page.captureScreenshot', { format: 'png', clip: seen })).data, 'base64');
    const go = async (url) => {
        await c.call('Page.navigate', { url: 'about:blank' });
        await wait(100);
        await c.call('Page.navigate', { url });
        await wait(500);
    };
    const save = async (name) => {
        for (const t of ['light', 'dark']) {
            await theme(t);
            await wait(450);
            put(join(out, `${name}-${t}.png`), await shot());
        }
        console.log(name);
    };
    // The review: a picture of the page, and what is wrong on it.
    await theme('light');
    await size(1440, 900, 1);
    await go(app.url);
    const boxes = JSON.parse(await ev(`JSON.stringify(Object.fromEntries([['F1','.cards'],['F2','.acts button'],['F3','h1']].map(([k,q])=>{const r=document.querySelector(q).getBoundingClientRect();return [k,[r.x,r.y,r.width,r.height].map(Math.round)]})))`));
    const picture = await shot();
    // For the web page's opening: the page as it is, and after each change to it. And where things are on it, in %.
    await c.call('Emulation.setScrollbarsHidden', { hidden: true });
    const places = async (n) => console.log(n, await ev(`JSON.stringify(Object.fromEntries(['h1', '.hero', '.cards'].filter((q) => document.querySelector(q)).map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, [r.x / 14.4, r.y / 8.2, r.width / 14.4, r.height / 8.2].map((n) => +n.toFixed(1))] })))`));
    const changesMap = CHANGES;
    const stylesMap = STYLES;
    const make = (names) => `(d) => { for (const change of [${names.map((n) => changesMap[n]).join(',')}]) change(d); const css = ${JSON.stringify(names.map((n) => stylesMap[n] ?? '').join(''))}; if (css) d.head.insertAdjacentHTML('beforeend', '<style>' + css + '</style>') }`;
    const change = async (...names) => {
        await ev(`(${make(names)})(document)`);
        await ev(`document.fonts.ready.then(() => 1)`);
        await wait(250);
    };
    await size(1440, 820, 1.5);
    put(join(out, 'open-1.png'), await shot());
    await places('as it is');
    await change('words');
    await places('new words');
    await ev(`document.querySelector('h1').style.visibility = 'hidden'`);
    put(join(out, 'open-2.png'), await shot());
    await ev(`document.querySelector('h1').style.visibility = ''`);
    put(join(out, 'open-3.png'), await shot());
    console.log('the words', await ev(`(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('h1')); const b = r.getBoundingClientRect(); return JSON.stringify([b.x / 14.4, b.y / 8.2, b.width / 14.4, b.height / 8.2].map((n) => +n.toFixed(1))) })()`));
    await change('night');
    put(join(out, 'open-4.png'), await shot());
    await change('wall');
    put(join(out, 'open-5.png'), await shot());
    // The new page at the sizes a review goes through, and the other two uses.
    for (const [w, h] of [
        [390, 844],
        [768, 1024],
        [1280, 640],
        [1440, 900],
    ]) {
        await size(w, h, w < 1000 ? 1 : 0.75);
        await wait(200);
        put(join(out, `size-${w}.png`), await shot());
    }
    for (const [name, html] of Object.entries(USES)) {
        const f = join(dir, name + '.html');
        put(f, html);
        await (name.startsWith('tide') ? size(390, 844, 1.5) : size(1440, 900, 1));
        await go(pathToFileURL(f).href);
        await ev(`document.fonts.ready.then(() => 1)`);
        await wait(200);
        put(join(out, `use-${name}.png`), await shot());
    }
    await c.call('Emulation.setScrollbarsHidden', { hidden: false });
    console.log('opening');
    const finding = (id, severity, axis, title, detail, selector, fix) => ({ id, screen: 'tonight', viewport: '1440', axis, severity, title, detail, selector, fix, status: 'open' });
    const F = [
        finding('F1', 'high', 'intent', 'No gig on a page for finding gigs', 'People come to see what is on. The page describes itself in three cards instead.', '.cards', 'Show tonight’s gigs here, each with its time, place and price.'),
        finding('F2', 'medium', 'a11y', 'The button’s words are too faint on its right', 'White on the light end of the purple has a contrast of 3.96 to 1. Text this size needs 4.5 to 1.', '.acts button', 'Use one darker colour for the whole button.'),
        finding('F3', 'medium', 'intent', 'The headline would fit any gig site', 'It names no city and no day, so it says nothing about what is here.', 'h1', 'Say where and when: Tonight in Leeds.'),
    ];
    const review = () => {
        put(join(run, 'run.json'), {
            run: RUN,
            created: '2026-01-02T09:00:00Z',
            updated: '2026-01-02T09:10:00Z',
            mode: 'audit',
            request: 'Review the front page',
            stage: 'elicit',
            steps: ['discover', 'review', 'critique', 'summary']
                .map((name) => ({ name, status: 'done' }))
                .concat({ name: 'elicit', status: 'running' }),
            viewports: { desktop: '1440x900', mobile: '390x844' },
        });
        put(join(run, 'findings.json'), {
            run: RUN,
            mode: 'audit',
            request: 'Review the front page',
            screens: [
                {
                    id: 'tonight',
                    name: 'Gigs › Tonight',
                    route: '/',
                    state: 'default',
                    shots: { 1440: 'shots/tonight-1440.png' },
                    works: ['One clear heading', 'It works on a phone'],
                },
            ],
            findings: F,
        });
        for (const f of ['shots', 'marked', 'marked/clean'])
            put(join(run, f, 'tonight-1440.png'), picture);
        put(join(run, 'marked', 'tonight-1440.json'), F.map(({ id }) => {
            const [x, y, w, h] = boxes[id];
            return { id, x, y, w, h };
        }));
    };
    start(join(here, '..', 'scripts', 'gallery.mjs'), root, '--port', String(web), '--standalone', '--no-open');
    const at = `http://127.0.0.1:${web}`;
    await until('the gallery', () => fetch(`${at}/book/data.json`).then((r) => r.ok));
    const post = (path, body) => fetch(`${at}/book/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    }).then(async (r) => {
        if (!r.ok)
            throw new Error(await r.text());
        return r.json();
    });
    const today = async () => {
        await go(`${at}/book#page=tonight`);
        await until('the page', () => ev('frame && frame.shown'));
        await wait(600);
    };
    const says = (t) => until(t, () => ev(`document.querySelector('.margin').innerText.includes(${JSON.stringify(t)})`), 40000);
    await size(1440, 900);
    await go(`${at}/book`);
    await save('cover');
    // What a full review found on the page as it is, in the booklet and in the side panel.
    review();
    await today();
    await says('No gig on a page');
    await ev(`document.querySelector('.note.found .link').click()`);
    await wait(700);
    await save('findings');
    start(join(here, 'panel-host.mjs'), project, String(side));
    await until('the panel', () => fetch(`http://127.0.0.1:${side}/`).then((r) => r.ok));
    await size(420, 900, 2);
    for (const t of ['light', 'dark']) {
        await theme(t);
        await go(`http://127.0.0.1:${side}/${t === 'light' ? 'light' : ''}`);
        await until('the findings', () => ev(`!!document.querySelector('.row.open')`));
        await wait(900);
        put(join(out, `panel-${t}.png`), await shot());
    }
    console.log('panel');
    rmSync(run, { recursive: true, force: true });
    await size(1440, 900);
    // Someone marks the page; Loupe redraws it and answers; the next mark is being written.
    const known = `(sel) => { const d = new DOMParser().parseFromString(PAGE, 'text/html'); return Number(d.querySelector(sel).dataset.lp) }`;
    const file = join(root, 'book', 'pages', 'tonight.html');
    const lp = (sel) => ev(`(${known.replace('PAGE', () => JSON.stringify(readFileSync(file, 'utf8')))})(${JSON.stringify(sel)})`);
    await today();
    await post('marks', {
        add: {
            page: 'tonight',
            size: '1440x900',
            note: 'Make it feel like a night out. Dark, with big type',
            element: { lp: await lp('.hero'), what: 'Section', text: 'Tonight in Leeds', selector: '.hero', chain: [] },
        },
    });
    await post('send', {});
    await cli('read');
    const redraw = async (...names) => writeFileSync(file, await ev(`(() => { const d = new DOMParser().parseFromString(${JSON.stringify(readFileSync(file, 'utf8'))}, 'text/html'); (${make(names)})(d); return '<!doctype html>' + d.documentElement.outerHTML })()`));
    await redraw('words', 'night');
    await cli('done', 'U1', 'Night colours, and the city in large type.');
    await today();
    await says('Nothing got worse');
    const cards = JSON.parse(await ev(`JSON.stringify((() => { const r = [...document.querySelectorAll('iframe')].at(-1).contentDocument?.querySelector('.cards')?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round) : null })())`)) ?? [56, 323, 1328, 233];
    await ev(`(() => { area = ${JSON.stringify([cards[0] - 6, cards[1] - 14, cards[2] + 12, 244])}; mode = 'draw'; draw(); tell({ loupe: 'set', mode, marks: marksIn(), area }); margin(); const t = $('write').querySelector('textarea'); t.value = 'Show tonight’s gigs here, as a wall of posters'; t.focus() })()`);
    await wait(500);
    await save('page');
    await ev(`clear(); setMode('use')`);
    await redraw('wall');
    await cli('check', root).catch((e) => console.log(e instanceof Error ? e.message : String(e)));
    await size(1280, 900);
    await today();
    await ev(`(() => { size = '390x844'; fit(); draw() })()`);
    await wait(600);
    await save('phone');
    // Approved, built into the app's own file, and compared: what is said and changed is the web page's example of Build.
    await post('approve', { page: 'tonight' });
    await post('build', {});
    await cli('build', root);
    const source = join(project, 'src', 'index.html');
    const sheet = join(project, 'src', 'app.css');
    const was = readFileSync(source, 'utf8');
    const plain = readFileSync(sheet, 'utf8');
    void plain;
    writeFileSync(source, '<!doctype html>\n' +
        (await ev(`(() => { const d = new DOMParser().parseFromString(${JSON.stringify(was)}, 'text/html'); for (const change of [${Object.values(CHANGES).join(',')}]) change(d); return d.documentElement.outerHTML })()`)));
    app.style(STYLES.night + STYLES.wall);
    console.log((await cli('compare', root).catch((e) => (e instanceof Error ? e.message : String(e)))).trim());
    await size(1440, 900);
    await go(`${at}/system`);
    await ev(`(() => { for (const i of document.images) i.loading = 'eager'; [...document.querySelectorAll('.parts h3')].find((h) => h.textContent === 'Poster').scrollIntoView({ block: 'center' }); scrollBy(0, 40) })()`);
    await c.call('Emulation.setScrollbarsHidden', { hidden: true });
    await wait(700);
    seen.y = Math.round(Number(await ev('scrollY')));
    await save('system');
    await c.call('Emulation.setScrollbarsHidden', { hidden: false });
    console.log(await cli('system', root));
}
finally {
    for (const p of running)
        p.kill();
    await cdp(port, 'close').catch(() => { });
    app.close();
    await wait(400);
    try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    }
    catch { }
}
process.exit(0);
