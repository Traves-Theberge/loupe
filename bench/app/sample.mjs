// A made-up app for the board's checks: Fernwood, a village library, with 300 screens in
// 11 groups. One page that draws whatever its hash asks for, a list of its own screens (TOUR),
// a design system page, two documents and an API file.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { connect, wait } from '../../scripts/lib/cdp-connect.mjs';
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const script = (n) => join(root, 'scripts', n);
const exec = promisify(execFile);
export const node = (file, args = [], opts = {}) => exec(process.execPath, [file, ...args], { encoding: 'utf8', ...opts }).then((r) => ({ code: 0, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') }), (e) => ({
    code: e.code ?? 1,
    stdout: String(e.stdout ?? ''),
    stderr: String(e.stderr ?? ''),
}));
const GROUPS = ['Home', 'Shelves', 'A book', 'Loans', 'Holds', 'Members', 'Events', 'Rooms', 'Reports', 'Settings', 'Dialogs']; // 24 states each, and 60 shelves
const STATES = ['Everyday', 'Nothing yet', 'Loading', 'Not answering', 'One item', 'Very many', 'Long names', 'Filtered', 'Nothing found', 'Selected', 'Editing', 'Saved', 'Not allowed', 'Offline', 'Overdue', 'Due today', 'Archived', 'Printing', 'Shared', 'Keyboard help', 'Large text', 'First visit', 'Closed today', 'Half full'];
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const statesOf = (g) => (g === 'Shelves' ? ['All', 'Fiction', 'Children'].flatMap((x) => STATES.slice(0, 20).map((s) => `${x}: ${s}`)) : STATES);
export const TOUR = GROUPS.flatMap((g) => statesOf(g).map((s) => [g, s, `view=${slug(g)}&state=${slug(s)}`]));
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fernwood Library</title><link rel="stylesheet" href="app.css"></head>
<body><header><b>Fernwood Library</b><nav></nav></header><main></main><script src="tour.js"></script><script src="app.js"></script></body></html>`;
const CSS = `body{margin:0;font:16px/1.5 system-ui;background:#f7f5ef;color:#24301f}header{display:flex;flex-wrap:wrap;gap:8px 20px;padding:14px 24px;background:#24452f;color:#fff}nav{display:flex;flex-wrap:wrap;gap:4px 14px}nav a{color:#dcebdd}main{padding:28px 24px;max-width:960px}h1{margin:0 0 4px}ul{padding:0;list-style:none}li{padding:12px 0;border-bottom:1px solid #d8d4c5}`;
const APP = `const draw=()=>{const q=new URLSearchParams(location.hash.slice(1)),t=TOUR.find(x=>x[2]===location.hash.slice(1))||TOUR[0];
document.querySelector('nav').innerHTML=[...new Set(TOUR.map(x=>x[0]))].slice(0,8).map(g=>'<a href="#">'+g+'</a>').join('');
document.querySelector('main').innerHTML='<h1>'+t[0]+'</h1><p>'+t[1]+'</p><ul>'+['The Salt Path','Piranesi','Small Things Like These','Orbital'].map(b=>'<li>'+b+'</li>').join('')+'</ul>'};
draw();addEventListener('hashchange',draw)`;
export const API = `openapi: 3.1.0
info:
  title: Fernwood API
paths:
  /books:
    get:
      summary: List the books
      tags: [Books]
    post:
      operationId: addBook
      description: |
        Adds a book.
        paths:
          /not-a-path:
            get: {}
  "/books/{id}":
    parameters:
      - name: id
    delete:
      summary: 'Remove a <book>'
      deprecated: true
components:
  schemas: {}
`;
export const DOC = `# Every control\n\nPress **Borrow** to call \`POST /loans\`. <script>window.pwned=1</script>\n\n| Control | Calls |\n| --- | --- |\n| Borrow | \`POST /loans\` |\n| Return | \`DELETE /loans/{id}\` |\n\n- one\n  - inside one\n- two\n\n1. first\n2. second\n\n\`\`\`js\nif (a < b) go()\n\`\`\`\n\n> A note.\n\n[The API](api.yaml) · [a trap](javascript:alert(1)) · [site](https://example.org/a?b=1&c=2)\n`;
export const appJson = (url, more = {}) => ({
    name: 'Fernwood Library', url, watch: ['src'],
    screens: TOUR.map(([group, name, hash], i) => ({ group, name, path: `#${hash}`, ...(i < 25 ? { files: ['src/app.js', 'src/app.css'] } : {}) })),
    system: 'system.html',
    playbook: [{ title: 'Every control and what it calls', file: 'docs/controls.md' }, { title: 'The API', file: 'docs/api.yaml' }],
    journeys: [{ name: 'Borrow a book', steps: ['Open Shelves', 'Press Borrow'], start: '#view=shelves&state=all-everyday' }],
    checks: [{ name: 'Every screen fits', command: './sweep.sh' }],
    ...more,
});
/** The project on disk. `app` is what app.json says; null leaves it out. */
export function project({ app, profile = {}, files = {} } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'loupe-app-'));
    const write = (name, body) => {
        const p = join(dir, name);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body, null, 2));
    };
    const all = {
        'src/index.html': PAGE, 'src/app.css': CSS, 'src/app.js': APP, 'src/tour.js': `const TOUR = ${JSON.stringify(TOUR)}\n`, 'src/system.html': '<!doctype html><title>System</title><h1>Fernwood colours</h1>',
        'docs/controls.md': DOC, 'docs/api.yaml': API, 'package.json': { name: 'fernwood', scripts: { dev: 'node serve.js' } },
        '.claude/loupe.json': { app: '.loupe/app.json', start: { command: 'npm run dev' }, ...profile }, ...(app ? { '.loupe/app.json': app } : {}), ...files,
    };
    for (const [name, body] of Object.entries(all))
        if (body !== null)
            write(name, body);
    return { dir, loupe: join(dir, '.loupe'), write, read: (n) => readFileSync(join(dir, n), 'utf8'), remove: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}
/** Serves the project's src/. `hits` lists what was asked for; `mode` can break it. */
export async function serveApp(dir, port) {
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    const state = { hits: [], mode: '' };
    const server = createServer((req, res) => {
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        if (req.headers['sec-fetch-dest'] === 'iframe')
            state.hits.push(path);
        if (state.mode === 'slow' && path === '/' && !req.headers['sec-fetch-dest']) {
            setTimeout(() => res.end('late'), 9000).unref();
            return;
        }
        if (state.mode === 'broken') {
            res.writeHead(500).end('no');
            return;
        }
        const headers = state.mode === 'unframed' ? { 'x-frame-options': 'DENY' } : {};
        try {
            const body = readFileSync(join(dir, 'src', path === '/' ? 'index.html' : path.slice(1)));
            res.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] ?? 'text/plain', 'cache-control': 'no-store', ...headers }).end(body);
        }
        catch {
            res.writeHead(404).end('not found');
        }
    });
    const listen = () => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok()); });
    const stop = () => new Promise((ok) => { server.closeAllConnections?.(); server.close(() => ok()); });
    await listen();
    return { ...state, state, url: `http://127.0.0.1:${port}/`, listen, stop };
}
/** The real gallery on its own port. */
export async function gallery(loupe, port, args = []) {
    const child = spawn(process.execPath, [script('gallery.mjs'), loupe, '--port', String(port), '--no-open', ...args], { env: { ...process.env, LOUPE_ORCA_STATE: join(loupe, 'orca.json') }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    await new Promise((ok, fail) => {
        const t = setTimeout(() => fail(new Error(`gallery did not start: ${out}`)), 15000);
        const see = (d) => { out += d; if (/loupe gallery:/.test(out)) {
            clearTimeout(t);
            setTimeout(() => ok(), 50);
        } };
        child.stdout.on('data', see);
        child.stderr.on('data', see);
        child.on('exit', (c) => fail(new Error(`gallery exited ${c}: ${out}`)));
    });
    return { base: `http://127.0.0.1:${port}`, out: () => out, stop: () => child.kill() };
}
/** A headless browser on its own port, driven with real input. */
export async function browser(port) {
    const cdp = (...a) => node(script('cdp.mjs'), ['--port', String(port), ...a]);
    const r = await cdp('launch', 'about:blank', '--headless');
    if (r.code)
        throw new Error(r.stderr);
    const conn = await connect({ port });
    const call = conn.call, js = conn.evaluate;
    const until = async (expr, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60))
        if (await js(expr).catch(() => false))
            return true; return false; };
    const size = (width, height) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const click = async (sel) => {
        const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`);
        if (!p)
            throw new Error(`nothing matches ${sel}`);
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
            await call('Input.dispatchMouseEvent', { type, ...p, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
        await wait(60);
    };
    const type = async (text) => { await call('Input.insertText', { text }); await wait(60); };
    const key = async (k, code = k, vk = 0) => { for (const t of ['keyDown', 'keyUp'])
        await call('Input.dispatchKeyEvent', { type: t, key: k, code, windowsVirtualKeyCode: vk, ...(t === 'keyDown' && k.length === 1 ? { text: k } : {}) }); await wait(60); };
    const open = async (url) => { await call('Page.navigate', { url }); await until(`document.readyState === 'complete'`); };
    const shot = async (file) => { const r = await call('Page.captureScreenshot', { format: 'png' }); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(r.data, 'base64')); };
    // Inside the framed app: another origin, so in that frame's own world.
    const framed = async (expr, at = 0) => {
        const kids = (await call('Page.getFrameTree')).frameTree?.childFrames ?? [];
        if (!kids[at])
            return null;
        const { executionContextId } = await call('Page.createIsolatedWorld', { frameId: kids[at].frame.id });
        return (await call('Runtime.evaluate', { expression: expr, contextId: executionContextId, returnByValue: true })).result?.value ?? null;
    };
    return { conn, call, js, until, size, click, type, key, open, shot, framed, close: async () => { conn.close(); await cdp('close'); } };
}
