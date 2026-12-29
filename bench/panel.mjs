#!/usr/bin/env node
// Loupe bench — the side panel (assets/mcp-app.html) end to end, in both of its hosts.
//
//   node bench/panel.mjs [--host orca|mcp] [--port 9451] [--serve 4595] [--shots <dir>]
//
//   orca  the page with a stand-in `window.orca` whose plugin.request reaches the real
//         worker handlers (orca/worker.mjs); only Orca's own answers are faked
//   mcp   the page in an iframe of a minimal MCP Apps host (as Antigravity embeds it),
//         its tool calls relayed to a real scripts/mcp-server.mjs over stdio
//
// Both run side by side (own browser, own sample project, real mouse and keyboard input):
// images, screen / size pickers, annotate, verdicts, run switching, send, ack, new runs.
// Exit 1 if any check fails.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';
import { connect, wait } from '../scripts/lib/cdp-connect.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const script = (n) => join(root, 'scripts', n);
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(`--${n}`) ? (argv[argv.indexOf(`--${n}`) + 1] ?? d) : d);
const exec = promisify(execFile);
const hosts = opt('host', '') ? [String(opt('host', ''))] : ['orca', 'mcp'];
const shots = String(opt('shots', ''));
const tmp = mkdtempSync(join(tmpdir(), 'loupe-panel-'));
process.env.LOUPE_ORCA_STATE = join(tmp, 'orca.json');
const orcaLib = await import('../scripts/lib/orca.mjs');
const { createHandlers } = await import('../orca/worker.mjs');
/** A PNG; `noise` makes it too big for one 1 MiB answer. */
function png(w, h, [r, g, b], noise = false) {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        const out = Buffer.alloc(body.length + 8);
        out.writeUInt32BE(data.length, 0);
        body.copy(out, 4);
        out.writeUInt32BE(crc32(body), body.length + 4);
        return out;
    };
    const row = w * 3 + 1;
    const raw = noise ? randomBytes(row * h) : Buffer.alloc(row * h);
    for (let y = 0; y < h; y++) {
        raw[y * row] = 0;
        if (!noise)
            for (let x = 0; x < w; x++)
                raw.set([r, g, b], y * row + 1 + x * 3);
    }
    const head = Buffer.alloc(13);
    head.writeUInt32BE(w, 0);
    head.writeUInt32BE(h, 4);
    head.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const NEW = '20261224-1000-new';
const OLD = '20261223-1000-old';
function sample(dir) {
    const loupe = join(dir, '.loupe');
    const write = (p, v) => {
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, Buffer.isBuffer(v) ? v : JSON.stringify(v));
    };
    const finding = (id, severity, screen = 'settings') => ({ id, screen, viewport: '1440', axis: 'dead', severity, title: `${id} — ${severity} finding about this screen`, detail: 'What is wrong, in a sentence or two.', selector: 'button', fix: 'What to do about it.', evidence: { rubric: 'D7' }, status: 'open' });
    for (const id of [NEW, OLD]) {
        const run = join(loupe, 'runs', id);
        write(join(run, 'run.json'), { run: id, mode: 'audit', request: `review ${id}`, stage: 'summary' });
        write(join(run, 'findings.json'), {
            run: id,
            screens: [
                { id: 'settings', name: 'Settings', shots: {} },
                { id: 'settings-team', name: 'Settings › Team members', shots: {} },
            ],
            findings: [finding('F1', 'high'), finding('F2', 'medium'), finding('F3', 'low', 'settings-team'), finding('F4', 'low')],
        });
        write(join(run, 'marked', 'settings-1440.png'), png(1200, 750, [0, 0, 0], true));
        write(join(run, 'marked', 'settings-1440.json'), [{ id: 'F1', x: 100, y: 80, w: 300, h: 60 }]);
        write(join(run, 'marked', 'settings-390.png'), png(390, 844, [40, 90, 160]));
        write(join(run, 'marked', 'settings-390.json'), [{ id: 'F1', x: 20, y: 60, w: 200, h: 40 }]);
        write(join(run, 'marked', 'settings-team-1440.png'), png(1000, 500, [160, 90, 40]));
        write(join(run, 'marked', 'settings-team-1440.json'), [{ id: 'F3', x: 10, y: 10, w: 200, h: 60 }]);
        write(join(run, 'shots', 'settings-c2-1440.png'), png(1100, 700, [30, 30, 30]));
        write(join(run, 'shots', 'settings-c10-1440.png'), png(1440, 900, [40, 120, 70]));
    }
    write(join(loupe, 'references', 'linear', 'ref.json'), { name: 'Linear', source: 'https://linear.app', borrow: ['Quiet rows'], avoid: ['Tiny text'] });
    write(join(loupe, 'references', 'linear', 'desktop.png'), png(800, 500, [90, 90, 200]));
    return loupe;
}
const results = [];
async function drive(host, port, serve) {
    const check = (name, pass, note = '') => {
        results.push(!!pass);
        console.log(`${pass ? 'PASS' : 'FAIL'}  [${host}] ${name}${!pass && note !== '' ? `  — ${typeof note === 'string' ? note : JSON.stringify(note)}` : ''}`);
    };
    const dir = join(tmp, host, 'app');
    const other = join(tmp, host, 'other');
    const bare = join(tmp, host, 'bare');
    const mono = join(tmp, host, 'mono'); // never reviewed; reviewed in a folder further in
    mkdirSync(bare, { recursive: true });
    const loupe = sample(dir);
    sample(other);
    const runDir = join(loupe, 'runs', NEW);
    const feedback = (id = NEW) => {
        try {
            return JSON.parse(readFileSync(join(loupe, 'runs', id, 'feedback.json'), 'utf8'));
        }
        catch {
            return null;
        }
    };
    // ---- the host
    const world = { focus: 'w1', agents: [], sent: [], biggest: 0 };
    const html = () => readFileSync(join(root, 'assets', 'mcp-app.html'), 'utf8');
    let answer;
    let child = null;
    if (host === 'orca') {
        const handlers = createHandlers({
            host: {
                call: async (m, p) => {
                    if (m === 'workspace.readContext')
                        return { workspaceId: world.focus };
                    if (m === 'workspace.list')
                        return {
                            workspaces: [
                                { id: 'w1', path: dir, hostId: 'local' },
                                { id: 'w2', path: other, hostId: null },
                                { id: 'w3', path: '/far/away', hostId: 'ssh:x' },
                                { id: 'w4', path: bare, hostId: 'local' },
                                { id: 'w5', path: mono, hostId: 'local' },
                            ],
                        };
                    if (m === 'agents.list')
                        return { agents: [] };
                    throw new Error(`unexpected ${m} ${JSON.stringify(p)}`);
                },
            },
        }, {
            ...orcaLib,
            orcaCli: (async (args) => {
                if (args[1] === 'list')
                    return { agents: world.agents };
                world.sent.push(args);
                return {};
            }),
            openBoard: async (_at, how) => {
                world.opened = how;
                return { url: 'http://127.0.0.1/' };
            },
        });
        answer = async ({ name, args }) => {
            if (world.down)
                throw new Error('worker stopped');
            const out = await handlers[name](args);
            world.biggest = Math.max(world.biggest, JSON.stringify(out).length);
            return out;
        };
    }
    else {
        const proc = spawn('node', [script('mcp-server.mjs'), `--data_dir=${join(tmp, host, 'data')}`], { cwd: dir, env: { ...process.env, TMP: join(tmp, host), TEMP: join(tmp, host), TMPDIR: join(tmp, host) }, stdio: ['pipe', 'pipe', 'inherit'] });
        child = proc;
        const waiting = new Map();
        createInterface({ input: proc.stdout }).on('line', (l) => {
            const m = JSON.parse(l);
            waiting.get(m.id)?.(m);
            waiting.delete(m.id);
        });
        let n = 0;
        answer = ({ method, params }) => new Promise((done) => {
            waiting.set(++n, done);
            proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
        });
    }
    const ORCA = `<script>(() => {
    const on = {}
    window.__fire = (e, p) => (on[e] ?? []).forEach((h) => h(p))
    document.documentElement.classList.add('dark')
    window.orca = { on: (e, h) => { (on[e] ??= []).push(h) }, plugin: { request: async (name, args) => {
      const r = await fetch('/rpc', { method: 'POST', body: JSON.stringify({ name, args }) }); const d = await r.json()
      if (!r.ok) throw new Error(d.error); return d } } }
  })()</script><style>:root{--orca-background:#101114;--orca-foreground:#eee;--orca-card:#17181c;--orca-muted:#222328;--orca-muted-foreground:#a0a0a8;--orca-border:#2c2d33;--orca-input:#44454c;--orca-accent:#2a2b31;--orca-primary:#eee;--orca-primary-foreground:#111;--orca-font-sans:system-ui;--orca-font-mono:monospace}</style>`;
    const MCP = `<!doctype html><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><iframe></iframe><script>
    window.__messages = []
    const frame = document.querySelector('iframe')
    const post = (m) => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*')
    const relay = async (method, params) => (await fetch('/rpc', { method: 'POST', body: JSON.stringify({ method, params }) })).json()
    addEventListener('message', async ({ data: m }) => {
      if (m?.jsonrpc !== '2.0' || !m.method) return
      if (m.method === 'ui/initialize') return post({ id: m.id, result: { protocolVersion: m.params.protocolVersion, hostInfo: { name: 'bench', version: '1' }, hostCapabilities: { serverTools: {}, message: { text: {} } }, hostContext: { theme: 'dark' } } })
      if (m.method === 'ui/notifications/initialized') {
        post({ method: 'ui/notifications/tool-input', params: { arguments: {} } })
        const r = await relay('tools/call', { name: 'loupe_open', arguments: {} })
        return post({ method: 'ui/notifications/tool-result', params: r.result })
      }
      if (m.method === 'ui/message') { window.__messages.push(m.params); return post({ id: m.id, result: {} }) }
      if (m.method === 'tools/call') { const r = await relay(m.method, m.params); return post({ id: m.id, ...(r.error ? { error: r.error } : { result: r.result }) }) }
      if (m.id !== undefined) post({ id: m.id, result: {} })
    })
    frame.src = '/app'</script>`;
    const server = createServer(async (req, res) => {
        if (req.url === '/rpc') {
            let body = '';
            for await (const c of req)
                body += c;
            try {
                return res.end(JSON.stringify(await answer(JSON.parse(body))));
            }
            catch (e) {
                res.statusCode = 500;
                return res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
            }
        }
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(req.url === '/app' ? html() : req.url === '/' ? (host === 'orca' ? html().replace('<head>', () => '<head>' + ORCA) : MCP) : '');
    });
    await new Promise((r) => server.listen(serve, '127.0.0.1', r));
    const cdp = (...a) => exec('node', [script('cdp.mjs'), '--port', String(port), ...a]);
    let conn;
    try {
        await cdp('launch', 'about:blank', '--headless');
        const c = await connect({ port, warnHidden: false });
        conn = c;
        await c.call('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
        await c.call('Page.enable');
        await c.call('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errors = []; addEventListener('error', (e) => __errors.push(e.message)); addEventListener('unhandledrejection', (e) => __errors.push(String(e.reason)))` });
        await c.call('Page.navigate', { url: `http://127.0.0.1:${serve}/` });
        // ---- hands
        const run = (js) => c.evaluate(host === 'orca' ? js : `frames[0].eval(${JSON.stringify(js)})`);
        const until = async (js, ms = 8000) => {
            for (const end = Date.now() + ms; Date.now() < end; await wait(60))
                if (await run(js).catch(() => false))
                    return true;
            return false;
        };
        const settle = async (f, ms = 5000) => {
            for (const end = Date.now() + ms; Date.now() < end; await wait(60))
                if (f())
                    return true;
            return false;
        };
        const mouse = (type, x, y) => c.call('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
        const at = (find) => run(`(() => { const e = ${find}; if (!e) return null; const b = e.getBoundingClientRect(); const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); /* also when it has scrolled behind the picture */ if (b.top < 45 || b.bottom > innerHeight - 90 || !(e.contains(top) || top?.contains(e))) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`);
        const click = async (find) => {
            const r = await at(find);
            if (!r)
                throw new Error(`nothing at ${find}`);
            const x = r.x + r.w / 2;
            const y = r.y + r.h / 2;
            await mouse('mouseMoved', x, y);
            await mouse('mousePressed', x, y);
            await mouse('mouseReleased', x, y);
            await wait(40);
        };
        const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
        const byText = (sel, t) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(t)}))`;
        const key = async (k) => {
            for (const type of ['keyDown', 'keyUp'])
                await c.call('Input.dispatchKeyEvent', { type, key: k, text: type === 'keyDown' && k.length === 1 ? k : undefined });
            await wait(40);
        };
        const type = (text) => c.call('Input.insertText', { text });
        const picture = `(() => { const i = document.querySelector('.sheet img'); return i && i.complete ? i.naturalWidth : 0 })()`;
        const shot = async (name) => {
            if (!shots)
                return;
            mkdirSync(shots, { recursive: true });
            writeFileSync(join(shots, `${host}-${name}.png`), Buffer.from((await c.call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        };
        // ---- 1 · what it shows
        check('opens the newest run', await until(`document.querySelector('.title')?.title.includes('${NEW}')`), await run(`document.body.innerText.slice(0, 200)`));
        check('a screenshot over 1 MiB arrives whole', await until(`${picture} === 1200`), await run(picture));
        check('its finding is outlined', await until(`document.querySelectorAll('.mk').length === 1`));
        await shot('1-open');
        check('the title says what was reviewed', (await run(`document.querySelector('.title').textContent`)) === 'Settings', await run(`document.querySelector('.title').textContent`));
        check('one solid button at a time', (await run(`[...document.querySelectorAll('.btn.go')].filter((b) => b.offsetParent).length`)) === 1);
        const images = await run(`[...document.querySelectorAll('.tools option')].map((o) => o.textContent)`);
        check('one picker for every screen and size, none twice', [...images].sort().join('|') === 'Desktop 1440, Settings|Desktop 1440, Team members|Phone 390, Settings', images);
        const pick = (text) => run(`(() => { const s = document.querySelector('.tools select'); s.value = [...s.options].find((o) => o.textContent === ${JSON.stringify(text)}).value; s.dispatchEvent(new Event('change')) })()`);
        await click(q('[data-k="after"]'));
        check('After shows the latest fix cycle (c10 over c2)', await until(`${picture} === 1440`), await run(picture));
        const zoom = await run(`Number(document.querySelector('.sheet').style.getPropertyValue('--z'))`);
        check('at the same place, to compare', zoom > 1, zoom);
        await click(q('[data-k="after"]'));
        check('and back to before', await until(`${picture} === 1200`), await run(picture));
        await pick('Phone 390, Settings');
        check('picks another size', await until(`${picture} === 390`));
        check('and the open finding stays open on it', await until(`document.querySelector('.row.open')?.id === 'finding-F1' && document.querySelector('.mk.on')?.dataset.id === 'F1'`));
        await click(q('[data-k="row:F3"]'));
        check('a finding opens on its own screen', await until(`${picture} === 1000 && document.querySelector('.mk.on')?.title.startsWith('F3: ')`));
        await click(q('[data-k="row:F1"]'));
        await until(`${picture} === 1200`);
        // ---- 2 · annotate
        await key('a');
        check('A turns annotating on', await run(`document.body.classList.contains('drawing')`));
        check('drawing gives the picture the panel', await run(`document.querySelector('#list').offsetParent === null && document.querySelector('#stage').clientHeight > innerHeight * 0.7`));
        if (await run(`document.querySelector('[data-k="zoom"]').textContent === 'Whole page'`))
            await click(q('[data-k="zoom"]'));
        await wait(350); // the picture eases back to its whole
        const im = (await at(q('.sheet img')));
        const want = { x: 300, y: 200, w: 400, h: 100 };
        const k = 1200 / im.w;
        await mouse('mouseMoved', im.x + want.x / k, im.y + want.y / k);
        await mouse('mousePressed', im.x + want.x / k, im.y + want.y / k);
        for (let i = 1; i <= 5; i++)
            await c.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: im.x + (want.x + (want.w * i) / 5) / k, y: im.y + (want.y + (want.h * i) / 5) / k, button: 'left', buttons: 1 });
        await mouse('mouseReleased', im.x + (want.x + want.w) / k, im.y + (want.y + want.h) / k);
        check('dragging asks for a note', await until(`document.activeElement?.matches('.pop textarea')`));
        check('the box stays while its note is written', await run(`document.querySelectorAll('.um').length === 1`));
        await type('A little more air here');
        await click(byText('.pop .kinds button', 'Idea'));
        await click(q('.pop .go'));
        await settle(() => feedback()?.marks?.length === 1);
        const mark = feedback()?.marks?.[0];
        check('the mark is saved in image pixels', mark?.id === 'U1' && mark.kind === 'idea' && mark.image === 'marked/settings-1440.png' && ['x', 'y', 'w', 'h'].every((coord) => Math.abs(mark.box[coord] - want[coord]) <= 6), mark);
        check('one note, then back to reviewing', !(await run(`document.body.classList.contains('drawing')`)) && (await run(`document.querySelector('.row.open')?.id`)) === 'finding-U1');
        await click(q('[data-k="edit:U1"]'));
        check('a note can be edited, with its words in place', await until(`document.querySelector('.pop textarea')?.value === 'A little more air here' && document.querySelector('.kinds [aria-checked=true]').textContent === 'Idea'`));
        await run(`document.querySelector('.pop textarea').select()`);
        await type('More air here');
        await click(q('.pop .go'));
        check('the edit is saved on the same mark', (await settle(() => feedback()?.marks?.[0]?.note === 'More air here')) && feedback().marks.length === 1 && feedback().marks[0].box.x === mark.box.x, feedback()?.marks);
        await click(q('#undoBtn'));
        check('and can be undone', await settle(() => feedback()?.marks?.[0]?.note === 'A little more air here'), feedback()?.marks);
        await click(q('[data-k="edit:U1"]'));
        await run(`document.querySelector('.pop textarea').select()`);
        await type('a long rewrite');
        await key('Escape');
        await click(q('[data-k="edit:U1"]'));
        check('Escape out of an edit keeps its words too', await until(`document.querySelector('.pop textarea')?.value === 'a long rewrite'`), await run(`document.querySelector('.pop textarea')?.value`));
        await click(byText('.pop .btn', 'Cancel'));
        check('and Cancel leaves the note as it was', (await run(`document.querySelector('.row.mine .name').textContent`)) === 'A little more air here');
        await click(q('[data-k="delete:U1"]'));
        check('a deleted note leaves the keyboard on Undo', (await run(`document.activeElement.id`)) === 'undoBtn' && (await run(`document.querySelectorAll('.row.mine').length`)) === 0);
        await key('z');
        await until(`document.querySelectorAll('.row.mine').length === 1`);
        await key('a');
        await click(q('#stage'));
        check('a press is enough to note something', await until(`document.activeElement?.matches('dialog.pop textarea')`));
        await click(q('.pop .go'));
        check('an empty note says what is missing', await run(`document.querySelector('#noteHint').textContent === 'Write a note first' && !!document.querySelector('.pop')`));
        await type('half a thought');
        await key('Escape');
        check('Escape closes the note only, and keeps its words', await until(`!document.querySelector('.pop') && document.body.classList.contains('drawing')`));
        await key('Enter');
        check('Enter notes the middle of the picture', await until(`document.querySelector('.pop textarea')?.value === 'half a thought'`));
        await click(byText('.pop .btn', 'Cancel'));
        await key('Escape');
        check('Escape turns annotating off', !(await run(`document.body.classList.contains('drawing')`)));
        await key('a');
        await key('Enter');
        await until(`!!document.querySelector('.pop textarea')`);
        await type('one too many');
        await click(q('.pop .go'));
        const two = await run(`document.querySelectorAll('.row.mine').length`);
        await key('z');
        await key('a');
        await key('Enter');
        check('a new note can be taken back, and its words wait', two === 2 && (await until(`document.querySelectorAll('.row.mine').length === 1 && document.querySelector('.pop textarea')?.value === 'one too many'`)), two);
        await click(byText('.pop .btn', 'Cancel'));
        await key('Escape');
        // ---- 3 · verdicts
        const open = `document.querySelector('.row.open')?.id`;
        const focus = `document.activeElement?.dataset?.k`;
        await click(q('[data-k="row:F2"]'));
        check('one finding is open at a time', (await run(`document.querySelectorAll('.row.open').length`)) === 1 && (await run(open)) === 'finding-F2');
        await click(q('[data-k="all:low"]'));
        const all = await run(`document.querySelectorAll('.row.yes').length`);
        await click(q('#undoBtn'));
        check('approving a whole group can be undone', all === 2 && (await run(`document.querySelectorAll('.row.yes').length`)) === 0 && (await run(`document.querySelector('#undoBtn').hidden`)), all);
        await click(q('[data-k="row:F2"]'));
        await run(`(() => { window.__f1 = document.querySelector('#finding-F1'); window.__blank = 0; const i = document.querySelector('.sheet img'); new MutationObserver(() => { if (i.style.visibility === 'hidden') __blank++ }).observe(i, { attributes: true }) })()`);
        await click(q('[data-k="approve:F2"]'));
        await until(`${picture} === 1000`);
        check('an answer redraws only what it changed', await run(`__f1.isConnected && __blank === 0`), await run(`[__f1.isConnected, __blank]`));
        const inView = `(() => { const r = document.querySelector('.row.open').getBoundingClientRect(), l = document.querySelector('#list').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1 })()`;
        check('approving moves on to the next undecided one, in view', (await run(open)) === 'finding-F3' && (await run(focus)) === 'approve:F3' && (await run(inView)), { open: await run(open), focus: await run(focus) });
        await click(q('[data-k="deny:F3"]'));
        check('denying stays and asks why', (await run(open)) === 'finding-F3' && (await run(focus)) === 'note:F3', await run(focus));
        // A short panel: the place to say why is on screen, and an open finding shows its buttons.
        await c.call('Emulation.setDeviceMetricsOverride', { width: 340, height: 560, deviceScaleFactor: 1, mobile: false });
        await wait(80);
        await key('Escape');
        await key('n');
        await key('n');
        const why = `(() => { const r = document.querySelector('.row.open .field').getBoundingClientRect(), l = document.querySelector('#list').getBoundingClientRect(); return r.top >= l.top && r.bottom <= l.bottom })()`;
        check('on a short panel too, where it can be seen', (await run(focus)) === 'note:F3' && (await run(why)), await run(focus));
        await c.call('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
        await wait(80);
        await type('on purpose');
        await settle(() => feedback()?.verdicts?.F3?.note === 'on purpose');
        await key('Escape');
        check('Escape leaves the reason for the row', (await run(focus)) === 'row:F3', await run(focus));
        await key('ArrowUp');
        check('arrows move, and the keyboard goes along', (await run(focus)) === 'row:F2' && (await run(open)) === 'finding-F2', await run(focus));
        await key('n');
        await key('Escape');
        await key('z');
        check('Z takes back one answer', await run(`document.querySelector('#finding-F2').className.includes('yes')`), await run(`document.querySelector('#finding-F2').className`));
        await key('ArrowDown');
        await click(q('[data-k="note:F3"]'));
        await key('End');
        check('verdicts and a note are saved', await settle(() => feedback()?.verdicts?.F2?.decision === 'approve' && feedback()?.verdicts?.F3?.note === 'on purpose'), feedback()?.verdicts);
        await shot('2-answered');
        if (host === 'orca') {
            world.down = true;
            await type(', really');
            check('a failed save says so', await until(`document.querySelector('#status').textContent.includes('Not saved')`));
            world.down = false;
            check('and is saved once it can be', (await settle(() => feedback()?.verdicts?.F3?.note === 'on purpose, really', 8000)) && (await until(`!document.querySelector('#status').textContent.includes('Not saved')`)), feedback()?.verdicts?.F3);
        }
        if (host === 'mcp') {
            // New results arrive between press and release.
            const r = (await at(q('[data-k="row:F2"]')));
            const x = r.x + r.w / 2;
            const y = r.y + 12;
            await mouse('mouseMoved', x, y);
            await mouse('mousePressed', x, y);
            await c.evaluate(`post({ method: 'ui/notifications/tool-result', params: { content: [], structuredContent: {} } })`);
            await wait(500);
            await mouse('mouseReleased', x, y);
            await run(`dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
            await run(`window.__stale = document.querySelector('#status').textContent = 'stale'`);
            await c.evaluate(`post({ method: 'ui/notifications/tool-result', params: { content: [], structuredContent: {} } })`);
            check('a press that never ends holds nothing up for long', await until(`document.querySelector('#status').textContent !== 'stale'`, 6000));
            check('new results do not swallow a press', await until(`document.querySelector('.row.open')?.id === 'finding-F2'`, 1500), await run(`document.querySelector('.row.open')?.id`));
        }
        // ---- 4 · an edit, then straight to another run
        await click(q('[data-k="row:F1"]'));
        await key('y');
        await run(`document.querySelector('#runBtn').click(), [...document.querySelectorAll('.list-row')].find((e) => e.textContent.includes('${OLD}')).click()`);
        check('opens an older run', await until(`document.querySelector('.title')?.title.includes('${OLD}')`));
        await wait(500);
        check('the last edit went to the run it was made in', feedback()?.verdicts?.F1?.decision === 'approve' && !feedback(OLD), { new: feedback()?.verdicts, old: feedback(OLD) });
        await click(q('#runBtn'));
        check('back leads to every run and project', await run(`document.querySelector('.where').textContent === 'Home' && document.querySelector('.now .go') && document.querySelectorAll('#sheet .list-row').length >= 2 && document.querySelector('#work').hidden`));
        await shot('3-runs');
        check('a review says how far it is', await run(`[...document.querySelectorAll('#sheet .list-row')].some((e) => e.textContent.includes('3 of 4 decided'))`), await run(`document.querySelector('#sheet').innerText`));
        await click(byText('.list-row', `review ${NEW}`));
        check('and back, with everything as it was', await until(`document.querySelector('.title')?.title.includes('${NEW}') && document.querySelectorAll('.row.yes').length === 2 && document.querySelectorAll('.row.no').length === 1`));
        check('the keyboard lands on its open finding', await until(`document.activeElement?.closest('.row.open')`), await run(`document.activeElement?.outerHTML.slice(0, 80)`));
        await key('?');
        check('? lists the shortcuts', await until(`document.querySelector('dialog.pop')?.innerText.includes('approve, deny')`));
        await key('Escape');
        await click(q('#runBtn'));
        check('references show their picture', await until(`(() => { const i = document.querySelector('.ref-card img'); return i?.complete && i.naturalWidth === 800 })()`));
        await click(q('#runBtn'));
        // ---- 5 · send, and hear back
        if (host === 'orca') {
            const chat = (id, title) => ({ kind: 'chat', orcaSessionId: id, agent: 'claude', state: 'working', title });
            await click(q('#sendBtn'));
            check('with no session open it never says sent', await until(`document.querySelector('#status').textContent === 'Saved. Ask Claude to continue' && document.querySelector('#sendBtn').textContent === 'Try again'`), await run(`document.querySelector('#status').textContent`));
            world.agents = [chat('s1', 'Redesign'), chat('s2', 'Tests'), { ...chat('s3', 'Codex'), agent: 'codex' }];
            await click(q('#sendBtn'));
            check('unsure which session: it asks, offering only agents Loupe runs in', await until(`document.querySelectorAll('.choices button').length === 2`));
            await shot('4-choose');
            await click(byText('.choices button', 'Tests'));
            check('sends to the chosen chat', (await settle(() => world.sent.length === 1)) && world.sent[0][2] === 'orca_session_id:s2' && world.sent[0][3].includes(NEW) && world.sent[0][3].includes('feedback.json'), world.sent);
            check('and then it says sent', await until(`document.querySelector('#status').textContent.endsWith('sent')`), await run(`document.querySelector('#status').textContent`));
            const id = { ORCA_AGENT_SESSION_ID: 's1' };
            Object.assign(process.env, id);
            orcaLib.rememberSession(loupe);
            delete process.env.ORCA_AGENT_SESSION_ID;
            await click(q('#sendBtn'));
            check('knows the session that ran Loupe', (await settle(() => world.sent.length === 2)) && world.sent[1][2] === 'orca_session_id:s1', world.sent[1]);
            await click(q('#noteInput'));
            await exec('node', [script('feedback.mjs'), 'ack', runDir]);
            check('shows "applied" by itself, even with the cursor in a field', await until(`document.querySelector('#status').textContent.includes('applied by Loupe')`));
            const waiter = exec('node', [script('feedback.mjs'), 'wait', runDir, '--timeout', '20'], { env: { ...process.env, ...id } });
            await settle(() => existsSync(join(runDir, 'feedback.waiting')));
            await click(q('#sendBtn'));
            const { stdout } = await waiter;
            check('a waiting agent wakes, and gets no second message', /2 approved · 1 denied · 1 mark/.test(stdout) && world.sent.length === 2, { stdout, sent: world.sent.length });
            check('the waiter cleans up', !existsSync(join(runDir, 'feedback.waiting')));
        }
        else {
            await click(q('#sendBtn'));
            check('sends into the conversation', await (async () => {
                for (let i = 0; i < 60; i++) {
                    if (await c.evaluate('__messages.length'))
                        return true;
                    await wait(60);
                }
                return false;
            })());
            const text = await c.evaluate('__messages[0]?.content?.[0]?.text');
            check('with what was decided', text?.includes(NEW) && text.includes('2 approved, 1 denied, 1 mark (U1)'), text);
            await exec('node', [script('feedback.mjs'), 'ack', runDir]);
            await click(q('#refreshBtn'));
            check('a refresh shows "applied"', await until(`document.querySelector('#status').textContent.includes('applied by Loupe')`));
        }
        check('submittedAt is recorded', !!feedback()?.submittedAt);
        // ---- 6 · a new run starts: captures before any findings
        const next = join(loupe, 'runs', '20261225-1000-next');
        mkdirSync(join(next, 'shots'), { recursive: true });
        writeFileSync(join(next, 'run.json'), JSON.stringify({ mode: 'audit', request: 'the next review', stage: 'review' }));
        writeFileSync(join(next, 'shots', 'home-1440.png'), png(720, 450, [10, 80, 90]));
        if (host === 'mcp') {
            await click(q('#refreshBtn'));
        }
        check(host === 'orca' ? 'follows a new run by itself' : 'a refresh goes to the new run', await until(`document.querySelector('.title')?.textContent === 'the next review' && ${picture} === 720`), await run(`document.querySelector('.title')?.textContent`));
        writeFileSync(join(next, 'run.json'), JSON.stringify({ mode: 'fix', request: 'the next review', stage: 'fix' }));
        if (host === 'mcp') {
            await click(q('#refreshBtn'));
        }
        check('a fix under way is not called clean', await until(`document.querySelector('#list').innerText.includes('making the change') && !document.body.innerText.includes('Waiting for findings')`), await run(`document.body.innerText.slice(0, 300)`));
        // A quick fix shows its plan, then before and after, then that it is done.
        const refresh = async () => {
            if (host === 'mcp') {
                await click(q('#refreshBtn'));
            }
        };
        const quick = (stage, review, fix) => writeFileSync(join(next, 'run.json'), JSON.stringify({
            mode: 'fix',
            request: 'the next review',
            stage,
            steps: [
                { name: 'discover', status: 'done', note: '1 screen · 2 states' },
                { name: 'review', status: review, note: '' },
                { name: 'fix', status: fix, note: 'cycle 1' },
                { name: 'handoff', status: stage === 'done' ? 'skipped' : 'pending', note: '' },
            ],
        }));
        const plan = `[...document.querySelectorAll('.plan li')].map((e) => e.className).join()`;
        quick('fix', 'done', 'running');
        await refresh();
        check('it shows its steps, and which is under way', await until(`${plan} === 'done,done,now,next' && document.querySelector('.plan').innerText.includes('1 screen, 2 states') && document.querySelector('.head').classList.contains('live')`), await run(plan));
        await shot('6-plan');
        writeFileSync(join(next, 'shots', 'home-c1-1440.png'), png(730, 450, [90, 80, 10]));
        await refresh();
        check('the result comes up by itself, with before to compare', await until(`${picture} === 730 && document.querySelector('[data-k="after"]')`), await run(picture));
        check('the title is still the request', (await run(`document.querySelector('.title').textContent`)) === 'the next review');
        quick('fix', 'done', 'done');
        await refresh();
        check('a change that is made is not still being made', await until(`document.querySelector('.stage-now').textContent === 'Fixed' && !document.querySelector('.head').classList.contains('live') && document.querySelector('#list').innerText.includes('The change is made')`), await run(`document.querySelector('.stage-now').textContent`));
        quick('done', 'done', 'done');
        await refresh();
        check('and a finished run says done', await until(`document.querySelector('.stage-now').textContent === 'Done' && !document.body.innerText.includes('Findings appear here')`), await run(`document.body.innerText.slice(0, 200)`));
        // ---- 7 · the focused workspace (Orca)
        if (host === 'orca') {
            await run(`__fire('workspace.changed', { context: { workspaceId: 'w1' } })`);
            world.focus = 'w2';
            await run(`__fire('workspace.changed', { context: { workspaceId: 'w2' } })`);
            check('moves with the focused workspace', await until(`document.querySelector('.sub')?.textContent.includes('other') && document.querySelector('.title').title.includes('${NEW}')`), await run(`document.querySelector('.sub')?.textContent`));
            const focus = async (id) => {
                world.focus = id;
                await run(`__fire('workspace.changed', { context: { workspaceId: '${id}' } })`);
            };
            await focus('w4');
            check('a project never reviewed shows as empty, not as the last project used', await until(`document.querySelector('#list').innerText.includes('No reviews yet') && !document.querySelector('.row')`), await run(`document.body.innerText.slice(0, 160)`));
            check('and offers the projects that have one', await until(`[...document.querySelectorAll('#list .list-row')].map((e) => e.querySelector('.name').textContent).sort().join() === 'app,other'`), await run(`document.querySelector('#list').innerText`));
            await run(`[...document.querySelectorAll('#list .list-row')].find((e) => e.textContent.startsWith('other')).click()`);
            await until(`document.querySelector('.sub').textContent.startsWith('other')`);
            await click(q('#runBtn'));
            await click(byText('.list-row', 'Go to the current project'));
            check('from another project, back to the current one', await until(`document.querySelector('#list').innerText.includes('No reviews yet')`));
            sample(bare);
            check('and fills in when Loupe runs there', await until(`document.querySelector('.title').title.includes('${NEW}') && document.querySelector('.sub').textContent.startsWith('bare')`));
            const web = sample(join(mono, 'apps', 'app'));
            process.env.ORCA_AGENT_SESSION_ID = 's9';
            orcaLib.rememberSession(web);
            delete process.env.ORCA_AGENT_SESSION_ID;
            await focus('w5');
            check('finds a review inside a monorepo, and tells same-named projects apart', await until(`document.querySelector('.sub').textContent.startsWith('apps/app')`), await run(`document.querySelector('.sub').textContent`));
            world.agents = [
                { kind: 'chat', orcaSessionId: 's9', agent: 'claude', state: 'working', title: 'Mono' },
                { kind: 'chat', orcaSessionId: 's1', agent: 'claude', state: 'working', title: 'Redesign' },
            ];
            const sentBefore = world.sent.length;
            await answer({ name: 'loupe_send', args: { run: NEW, message: 'hi' } });
            check('feedback goes to the session of the project shown', world.sent[sentBefore]?.[2] === 'orca_session_id:s9' && world.sent[sentBefore][3].includes('/mono/apps/app/'), world.sent[sentBefore]);
            await focus('w3');
            check('a workspace on another machine shows no other project', await until(`!document.querySelector('.row') && document.querySelector('#list').innerText.includes('No reviews yet')`));
            await focus('w2');
            await until(`document.querySelector('.sub').textContent.includes('other') && ${picture} === 1200`);
            check("every answer fits Orca's 1 MiB", world.biggest < 1024 * 1024, world.biggest);
            const refused = async (name, args) => answer({ name, args }).then(() => false, () => true);
            check('refuses paths outside .loupe images', (await refused('loupe_get_image', { root: loupe, path: 'runs/../../secret.png' })) && (await refused('loupe_get_image', { root: loupe, path: `runs/${NEW}/run.json` })) && (await refused('loupe_get_run', { root: tmp })));
            await run(`document.documentElement.classList.replace('dark', 'light'), __fire('theme', {})`);
            check('follows the theme', (await run(`document.documentElement.dataset.theme`)) === 'light');
        }
        // ---- 7 · several projects at once (Antigravity, browser)
        if (host === 'mcp') {
            const opened = (roots, cwd) => new Promise((done) => {
                const p = spawn('node', [script('mcp-server.mjs'), `--data_dir=${join(tmp, host, 'data')}`], { cwd, env: { ...process.env, TMP: join(tmp, host), TEMP: join(tmp, host), TMPDIR: join(tmp, host) }, stdio: ['pipe', 'pipe', 'inherit'] });
                const say = (m) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
                createInterface({ input: p.stdout }).on('line', (l) => {
                    const m = JSON.parse(l);
                    if (m.method === 'roots/list')
                        say({ id: m.id, result: { roots: (roots ?? []).map((r) => ({ uri: pathToFileURL(r).href })) } });
                    if (m.id === 2) {
                        p.kill();
                        done(m.result?.structuredContent);
                    }
                });
                say({ id: 1, method: 'initialize', params: { capabilities: roots ? { roots: {} } : {} } });
                say({ method: 'notifications/initialized' });
                say({ id: 2, method: 'tools/call', params: { name: 'loupe_open', arguments: {} } });
            });
            // `app` is the last project used; each window must still get its own.
            check('the open folder decides, not the last project used', (await opened([other], root)).project === 'other');
            check('also when it was never reviewed', (await opened([bare], root)).project === 'bare');
            check('without that, the folder it runs in', (await opened(null, other)).project === 'other');
            const galleries = [];
            const start = (cwd) => new Promise((done) => {
                const p = spawn('node', [script('gallery.mjs'), '.loupe', '--standalone', '--no-open'], { cwd, env: { ...process.env, LOUPE_GALLERY_PORT: String(serve + 40), LOUPE_ORCA_STATE: join(tmp, host, 'orca.json'), TMP: join(tmp, host), TEMP: join(tmp, host), TMPDIR: join(tmp, host) }, stdio: ['ignore', 'pipe', 'inherit'] });
                galleries.push(p);
                p.stdout.once('data', (d) => done(String(d)));
            });
            const first = await start(dir);
            const second = await start(other);
            const again = await start(other);
            galleries.forEach((p) => p.kill());
            check('each project gets its own browser gallery, once', first.includes(`:${serve + 40}/`) && second.includes(`:${serve + 41}/`) && again.includes('already running') && again.includes(`:${serve + 41}/`), { first, second, again });
        }
        // ---- 8 · narrow, and quiet
        if (host === 'mcp') {
            for (let i = 1; i <= 9; i++) {
                const old = join(loupe, 'runs', `2020010${i}-0900-old`);
                mkdirSync(old, { recursive: true });
                writeFileSync(join(old, 'run.json'), JSON.stringify({ request: `old ${i}`, stage: 'summary' }));
            }
            await click(q('#refreshBtn'));
            await until(`document.querySelector('#sheet').hidden`);
            await click(q('#runBtn'));
            await until(`!!document.querySelector('[data-k="allRuns"]')`);
            const few = await run(`document.querySelectorAll('#sheet .list-row.has').length`);
            await click(q('[data-k="allRuns"]'));
            const every = await run(`document.querySelectorAll('#sheet .list-row.has').length`);
            check('a long history is folded, and opens', few === 6 && every >= 11, { few, every });
            await click(byText('.list-row', `review ${NEW}`));
            await until(`${picture} === 1200`);
        }
        for (const k of ['approve:F4', 'row:F1'])
            if (await at(q(`[data-k="${k}"]`)))
                await click(q(`[data-k="${k}"]`));
        for (const width of [200, 218, 280, 420, 760]) {
            await c.call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
            await wait(120);
            // Nothing scrolls sideways or is cut by the edge, except inside the picture and the size strip.
            const over = await run(`[...document.querySelectorAll('.head, .tools, .tools > *, #list, #list *, .dock, .dock *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5) }).map((e) => e.className || e.tagName).concat(document.querySelector('#list').scrollWidth > document.querySelector('#list').clientWidth ? ['#list scrolls'] : [])`);
            check(`nothing spills at ${width}px`, over.length === 0, over);
            const [pic, list] = await run(`['#stage', '#list'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.round(r.height) })`);
            check(`the picture and the findings share ${width}px`, pic >= 100 && list >= 300, { pic, list });
            await shot(`5-${width}`);
        }
        if (host === 'mcp') {
            // A short panel and one question left, the last: that is what the review opens on.
            await c.call('Emulation.setDeviceMetricsOverride', { width: 340, height: 520, deviceScaleFactor: 1, mobile: false });
            await click(q('#runBtn'));
            await click(byText('.list-row', 'the next review'));
            await until(`document.querySelector('.title')?.textContent === 'the next review'`);
            await wait(400);
            writeFileSync(join(runDir, 'feedback.json'), JSON.stringify({ marks: [], verdicts: Object.fromEntries(['F1', 'F2', 'F3'].map((id) => [id, { decision: 'approve', note: '' }])), note: '' }));
            await click(q('#runBtn'));
            await click(byText('.list-row', `review ${NEW}`));
            const seen = `(() => { const o = document.querySelector('.row.open'); if (o?.id !== 'finding-F4') return false; const r = o.querySelector('button').getBoundingClientRect(), l = document.querySelector('#list').getBoundingClientRect(); return r.top >= l.top && r.bottom <= l.bottom })()`;
            const where = `(() => { const o = document.querySelector('.row.open'); return [o?.id, o?.getBoundingClientRect().top, document.querySelector('#list').scrollTop] })()`;
            check('a review opens on its next question, in view', await until(seen, 4000), await run(where));
            await click(q('#runBtn'));
            await click(q('#runBtn'));
            check('it is still there after a look at the list', await run(seen), await run(where));
            await key('a');
            await key('Escape');
            check('and after drawing', await run(seen), await run(where));
        }
        // ---- a booklet shows by itself, and first once the newest review has nothing left to answer
        world.focus = 'w1';
        const last = '20291231-2359-last';
        mkdirSync(join(loupe, 'runs', last), { recursive: true });
        writeFileSync(join(loupe, 'runs', last, 'run.json'), JSON.stringify({ request: 'the last review', stage: 'summary' }));
        writeFileSync(join(loupe, 'runs', last, 'findings.json'), JSON.stringify({ run: last, screens: [{ id: 'settings', name: 'Settings' }], findings: [{ id: 'F1', screen: 'settings', viewport: '1440', axis: 'dead', severity: 'low', title: 'One' }, ...['H1', 'H2', 'H3'].map((id) => ({ id, screen: 'settings', viewport: '1440', axis: 'dead', severity: 'high', title: id }))] }));
        writeFileSync(join(loupe, 'runs', last, 'feedback.json'), JSON.stringify({ marks: [], verdicts: Object.fromEntries(['H1', 'H2', 'H3'].map((id) => [id, { decision: 'approve', note: '' }])) }));
        await c.call('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
        const reload = async () => {
            await c.call('Page.navigate', { url: `http://127.0.0.1:${serve}/` });
            await wait(300);
            return until(`!document.querySelector('#runBtn').disabled`);
        };
        check('without a booklet there is no button for one', (await reload()) && (await run(`document.querySelector('#bookBtn').hidden`)));
        check('a finished group is folded, and opens', (await until(`document.querySelector('[data-k="fold:high"]')?.textContent === 'Show' && document.querySelectorAll('.row').length === 1`)) &&
            ((await click(q('[data-k="fold:high"]'))), await run(`document.querySelectorAll('.row').length === 4 && document.activeElement.dataset.k === 'fold:high'`)), await run(`document.querySelector('#list').innerText`));
        const leaf = (id, group, title) => ({ id, group, title, name: title, screen: id, files: [] });
        const put = (f, v) => {
            mkdirSync(dirname(join(loupe, 'book', f)), { recursive: true });
            writeFileSync(join(loupe, 'book', f), JSON.stringify(v));
        };
        put('book.json', { name: 'Sample', pages: [leaf('home', 'Main', 'Home'), leaf('people', 'Main', 'People')] });
        if (host === 'orca')
            check('a booklet made meanwhile shows by itself', await until(`!document.querySelector('#bookBtn').hidden`, 9000));
        else {
            await reload();
            check('a booklet has its button on a review', await until(`!document.querySelector('#bookBtn').hidden`));
        }
        put('marks.json', { next: 2, marks: [{ id: 'U1', page: 'people', note: 'Calmer', status: 'saved', size: '1440x900' }] });
        const newest = join(loupe, 'runs', last, 'findings.json');
        const doc = JSON.parse(readFileSync(newest, 'utf8'));
        writeFileSync(newest, JSON.stringify({ ...doc, findings: doc.findings.map((f) => ({ ...f, status: 'fixed' })) }));
        await reload();
        check('with the newest review done, the panel opens at the booklet', await until(`!document.querySelector('#sheet').hidden && document.querySelector('#sheet .list-row')?.dataset.k === 'book'`), await run(`document.body.innerText.slice(0, 400)`));
        check('and does not ask for more answers', (await run(`document.querySelector('.now .go').textContent`)) === 'Open');
        check('with the screens something is open on', (await run(`[...document.querySelectorAll('.leaf')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join('|')`)) === 'People 1 mark', await run(`document.querySelector('#sheet').innerText`));
        if (host === 'orca') {
            await click(q('.leaf'));
            check('a screen opens at its page of the booklet', await settle(() => world.opened?.at === 'people' && world.opened.page === 'book'), world.opened);
        }
        await shot('6-booklet');
        const errors = await run('__errors');
        check('no script errors', errors.length === 0, errors);
    }
    catch (e) {
        check('ran to the end', false, e instanceof Error ? (e.stack ?? e.message) : String(e));
    }
    finally {
        conn?.close();
        await cdp('close').catch(() => { });
        child?.kill();
        server.close();
        server.closeAllConnections();
    }
}
const base = Number(opt('port', 9451));
const web = Number(opt('serve', 4595));
await Promise.all(hosts.map((h, i) => drive(h, base + i, web + i)));
try {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
catch {
    /* Windows can still hold a file for a moment; it is a temp folder */
}
const passed = results.filter(Boolean).length;
console.log(`\npanel: ${passed}/${results.length} checks pass`);
if (passed !== results.length)
    process.exitCode = 1;
