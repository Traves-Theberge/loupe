#!/usr/bin/env node
// Loupe — a live gallery of the current run, in the user's browser or Antigravity side pane.
//
//   node scripts/gallery.mjs [.loupe] [--port 4477] [--no-open] [--standalone] [--app]
//
// Why it exists: the agent can read its screenshots, but in a terminal the
// user cannot see them — Claude Code draws text, not images. So Loupe shows
// its work where images do render: a browser tab (or Antigravity's native
// sidecar pane when running inside Antigravity) that follows the run — and
// where the user can answer it: approve or deny findings, and draw their own
// marks on the screenshots.
//
//   /                        the newest run's report (marked shots + findings), live
//   /runs                    every run, newest first, with its per-size line (fit, controls, tooltips)
//   /run/<id>/               a specific run's report
//   /run/<id>/<file>         any file in the run (shots/, marked/, references…)
//   GET  /run/<id>/feedback  the user's feedback for the run (feedback.json)
//   POST /run/<id>/feedback  save it — same-origin JSON only, ≤ 256 kB, written atomically
//   /app                     the project's whole app: every screen in one list (lib/app-board.mjs)
//   /book                    the booklet: the app's pages as mocks to mark and design in (lib/book-server.mjs)
//   /refs                    references (images, borrow / avoid)
//   /system                  what the app is made of, measured from every page (lib/system-page.mjs)
//   /refs/<slug>/...         reference files
//   /__version               changes whenever anything in .loupe changes (pages poll it)
//   /__status                sidecar status (root, port, pid, recent projects)
//   POST /__root             (sidecar mode) switch the active .loupe root
//
// Run it in the background; it prints its URL and stays up. If an Antigravity
// Loupe sidecar is running (and neither --port nor --standalone was passed),
// it points the sidecar at this workspace's .loupe and exits 0. If a standalone
// gallery is already running on the port it says so, opens it again (unless
// --no-open) and exits 0, so calling it again is safe. Serves only .loupe,
// only on 127.0.0.1. --app opens the app board (/app) instead of the newest run; the
// board shows live pages, which Orca's panel can't, so there it opens in the browser.
// LOUPE_GALLERY_PORT sets the default port.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBoard } from './lib/app-board.mjs';
import { readApp } from './lib/app-list.mjs';
import { createBooklet } from './lib/book-server.mjs';
import { readBook } from './lib/book.mjs';
import { pictureFile } from './lib/system.mjs';
import { systemPage, systemStamp } from './lib/system-page.mjs';
import { openPanel, rememberSession, rootKey } from './lib/orca.mjs';
import { esc, openInBrowser, pngSize, progress, renderReport, shell, stepper } from './report.mjs';
import { errorMessage } from './lib/types.mjs';
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
    '.md': 'text/plain; charset=utf-8',
    '.css': 'text/css',
};
const MAX_BODY = 256 * 1024;
const KINDS = ['issue', 'idea', 'keep'];
const DECISIONS = ['approve', 'deny'];
const VERSION = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8')).version;
/** Is `a` a later version than `b`? One without a number is from before 0.25.0. */
export const later = (a, b) => {
    const [x, y] = [a, b].map((v) => String(v ?? '0').split('.').map(Number));
    const i = [0, 1, 2].find((n) => (x[n] || 0) !== (y[n] || 0));
    return i !== undefined && (x[i] || 0) > (y[i] || 0);
};
export const loupeTmpDir = join(tmpdir(), 'loupe');
export const sidecarInfoFile = join(loupeTmpDir, 'sidecar.json');
function readJson(p) {
    try {
        return JSON.parse(readFileSync(p, 'utf8'));
    }
    catch {
        return null;
    }
}
const safeJoin = (base, rel) => {
    let p;
    try {
        p = normalize(join(base, decodeURIComponent(rel)));
    }
    catch {
        return null;
    }
    return p.startsWith(base + sep) || p === base ? p : null;
};
const isLoupeRoot = (p) => {
    if (basename(p) === '.loupe')
        return true;
    if (!existsSync(p) || !statSync(p).isDirectory())
        return false;
    return ['runs', 'book', 'app.json', 'brief.json'].some((name) => existsSync(join(p, name)));
};
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const iso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString();
/** Validate and normalise a posted feedback document; throws a sentence on anything malformed. */
function cleanFeedback(body, runDir) {
    if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new Error('expected a JSON object');
    const rawBody = body;
    const marks = rawBody.marks ?? [];
    const verdicts = rawBody.verdicts ?? {};
    if (!Array.isArray(marks) || marks.length > 500)
        throw new Error('marks must be a list of at most 500');
    if (!verdicts || typeof verdicts !== 'object' || Array.isArray(verdicts) || Object.keys(verdicts).length > 2000) {
        throw new Error('verdicts must be an object');
    }
    const seen = new Set();
    const outMarks = marks.map((raw, i) => {
        if (!raw || typeof raw !== 'object')
            throw new Error(`mark ${i + 1} is not an object`);
        const m = raw;
        const id = text(m.id, 12);
        if (!/^U\d{1,5}$/.test(id) || seen.has(id))
            throw new Error(`mark ${i + 1} needs a unique id like U1`);
        seen.add(id);
        const note = text(m.note, 2000).trim();
        if (!note)
            throw new Error(`${id} needs a note`);
        if (typeof m.kind !== 'string' || !KINDS.includes(m.kind)) {
            throw new Error(`${id}: kind is one of ${KINDS.join(', ')}`);
        }
        const image = text(m.image, 300).replaceAll('\\', '/');
        if (!image || image.startsWith('/') || image.split('/').includes('..') || !safeJoin(runDir, image)) {
            throw new Error(`${id}: image must be a path inside the run`);
        }
        const b = (m.box && typeof m.box === 'object' ? m.box : {});
        const box = {
            x: Math.round(Number(b.x)),
            y: Math.round(Number(b.y)),
            w: Math.round(Number(b.w)),
            h: Math.round(Number(b.h)),
        };
        if (!Object.values(box).every((v) => Number.isFinite(v) && v >= 0 && v <= 100000)) {
            throw new Error(`${id}: box needs x, y, w, h in image pixels`);
        }
        return {
            id,
            screen: text(m.screen, 200),
            viewport: text(String(m.viewport ?? ''), 12),
            image,
            box,
            kind: m.kind,
            note,
            at: iso(m.at),
        };
    });
    const outVerdicts = {};
    for (const [id, rawV] of Object.entries(verdicts)) {
        if (!/^[\w.-]{1,40}$/.test(id))
            throw new Error(`verdict key ${JSON.stringify(id.slice(0, 40))} is not a finding id`);
        const v = rawV && typeof rawV === 'object' ? rawV : null;
        if (!v || typeof v.decision !== 'string' || !DECISIONS.includes(v.decision)) {
            throw new Error(`${id}: decision is approve or deny`);
        }
        outVerdicts[id] = { decision: v.decision, note: text(v.note, 2000), at: iso(v.at) };
    }
    const note = text(rawBody.note, 4000).trim();
    const submitted = rawBody.submitted === true;
    const submittedAt = submitted
        ? iso(rawBody.submittedAt)
        : typeof rawBody.submittedAt === 'string' && !Number.isNaN(Date.parse(rawBody.submittedAt))
            ? new Date(rawBody.submittedAt).toISOString()
            : null;
    const appliedAt = typeof rawBody.appliedAt === 'string' && !Number.isNaN(Date.parse(rawBody.appliedAt))
        ? new Date(rawBody.appliedAt).toISOString()
        : null;
    const out = { updated: new Date().toISOString(), marks: outMarks, verdicts: outVerdicts };
    if (note)
        out.note = note;
    if (submittedAt)
        out.submittedAt = submittedAt;
    if (appliedAt)
        out.appliedAt = appliedAt;
    return out;
}
const readBody = (req, most = MAX_BODY) => new Promise((done, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
        size += c.length;
        if (size > most) {
            fail(Object.assign(new Error(`that is larger than ${most < 1e6 ? `${most >> 10} kB` : `${Math.floor(most / 1e6)} MB`}`), { status: 413 }));
            req.destroy();
        }
        else {
            chunks.push(c);
        }
    });
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
});
const send = (res, code, type, body) => {
    res.writeHead(code, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
    });
    res.end(body);
};
const projectName = (rootPath) => {
    if (!rootPath)
        return '';
    const b = basename(rootPath);
    return b === '.loupe' ? basename(dirname(rootPath)) || rootPath : b;
};
/**
 * Create the Loupe gallery HTTP server.
 * Used both by the standalone CLI and by the Antigravity sidecar extension.
 */
export function createGalleryServer({ root: initialRoot = null, port = 4477, sidecar = false, getRoot = null, setRoot = null, getRecent = null, } = {}) {
    let activeRoot = initialRoot ? resolve(initialRoot) : null;
    let generation = 0;
    const currentRoot = () => (getRoot ? getRoot() : activeRoot);
    const updateRoot = (next) => {
        const resolved = resolve(next);
        if (setRoot)
            setRoot(resolved);
        else
            activeRoot = resolved;
        generation += 1;
        return resolved;
    };
    const recentRoots = () => (getRecent ? getRecent() : activeRoot ? [activeRoot] : []);
    const currentPort = () => {
        const addr = server.address();
        return addr?.port ?? port;
    };
    const runsDir = () => {
        const r = currentRoot();
        return r ? join(r, 'runs') : null;
    };
    const runs = () => {
        const dir = runsDir();
        return dir && existsSync(dir)
            ? readdirSync(dir, { withFileTypes: true })
                .filter((d) => d.isDirectory())
                .map((d) => d.name)
                .sort()
                .reverse()
            : [];
    };
    /** Newest modification time anywhere under .loupe — cheap enough at this size. The user's own feedback doesn't count: saving it must not reload the page they are working in. */
    const version = () => {
        const r = currentRoot();
        let newest = 0;
        const walk = (dir, depth) => {
            if (!dir || depth > 4 || !existsSync(dir))
                return;
            for (const e of readdirSync(dir, { withFileTypes: true })) {
                const p = join(dir, e.name);
                // The booklet and the design system follow their own changes; those are no news to a report.
                if (e.isDirectory()) {
                    if (depth || (e.name !== 'book' && e.name !== 'system'))
                        walk(p, depth + 1);
                }
                else if (!/^feedback\.json(\.\d+\.tmp)?$/.test(e.name)) {
                    newest = Math.max(newest, statSync(p).mtimeMs);
                }
            }
        };
        walk(r, 0);
        return sidecar ? `${generation}:${Math.round(newest)}` : String(Math.round(newest));
    };
    const navHtml = () => sidecar
        ? '<a href="/book" title="The app as pages to mark and redraw">Booklet</a><a href="/" title="The newest review">Latest</a><a href="/app" title="Every screen, live">App</a><a href="/system" title="Colours, type and components, as the app draws them">System</a><a href="/runs" title="Every review, newest first">Reviews</a><a href="/refs" title="What to borrow, from products you like">Refs</a><a href="/projects" title="Other projects Loupe has seen">Projects</a>'
        : '<a href="/book" title="The app as pages to mark and redraw">Booklet</a><a href="/" title="The newest review">Latest</a><a href="/app" title="Every screen, live">App</a><a href="/system" title="Colours, type and components, as the app draws them">System</a><a href="/runs" title="Every review, newest first">Reviews</a><a href="/refs" title="What to borrow, from products you like">References</a>';
    const page = (title, body, here = '') => {
        const r = currentRoot();
        return shell(title, body, {
            live: true,
            crumb: r ? esc(readApp(dirname(r))?.name || basename(dirname(r))) : '',
            nav: here ? navHtml().replace(`href="/${here}"`, `href="/${here}" aria-current="page"`) : navHtml(),
            sidecar,
        });
    };
    /** References as cards — what onboarding shows before any run exists. */
    const refsHtml = () => {
        const r = currentRoot();
        const dir = r ? join(r, 'references') : null;
        if (!dir || !existsSync(dir))
            return '';
        const cards = readdirSync(dir, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => {
            const base = join(dir, d.name);
            const ref = readJson(join(base, 'ref.json')) ?? {};
            const img = readdirSync(base).find((f) => /^desktop\.(png|jpe?g|webp)$/.test(f)) ??
                readdirSync(base).find((f) => /\.(png|jpe?g|webp)$/.test(f));
            const size = img ? pngSize(join(base, img)) : null;
            const list = (xs, label) => Array.isArray(xs) && xs.length ? `<p>${label}</p><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
            const src = img ? `/refs/${encodeURIComponent(d.name)}/${encodeURIComponent(img)}` : '';
            return `<section><header style="margin-bottom:16px"><h2>${esc(ref.name ?? d.name)}</h2>${ref.source ? `<p class="lede" style="font-size:13px">${esc(ref.source)}</p>` : ''}</header>
<div class="ref" data-set><div class="row">${img ? `<figure${size ? ` style="max-width:${size.w}px"` : ''}><a class="shot" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${esc(ref.name ?? d.name)}" loading="lazy"${size ? ` width="${size.w}" height="${size.h}"` : ''}></a></figure>` : '<p class="empty">No image.</p>'}</div><div>${list(ref.borrow, 'Borrow')}${list(ref.avoid, 'Avoid')}${existsSync(join(base, 'study.json')) ? `<p><a href="/refs/${encodeURIComponent(d.name)}/index.html">Look through every part</a></p>` : ''}</div></div></section>`;
        });
        return cards.length ? `<div class="refs">${cards.join('')}</div>` : '';
    };
    const projectsHtml = () => {
        const active = currentRoot();
        const list = recentRoots();
        if (!list.length) {
            return '<p class="empty">No projects yet. Run Loupe in any workspace and this pane will connect automatically.</p>';
        }
        return `<ul class="runs">${list
            .map((p) => {
            const isCurrent = p === active;
            const runCount = existsSync(join(p, 'runs'))
                ? readdirSync(join(p, 'runs'), { withFileTypes: true }).filter((d) => d.isDirectory()).length
                : 0;
            return `<li><a href="#" data-switch-root="${esc(p)}"><span class="t">${esc(projectName(p))}${isCurrent ? ' (active)' : ''}</span><span class="m"><span class="mono">${esc(p)}</span></span><span class="c">${runCount} run${runCount === 1 ? '' : 's'}</span></a></li>`;
        })
            .join('')}</ul><script>document.querySelectorAll('[data-switch-root]').forEach((a)=>{a.addEventListener('click',async(e)=>{e.preventDefault();const root=a.getAttribute('data-switch-root');const r=await fetch('/__root',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({root})});if(r.ok)location.href='/';});});</script>`;
    };
    const waiting = () => {
        const r = currentRoot();
        const subtitle = sidecar && !r
            ? 'Ask Antigravity to audit, polish, or check accessibility on your UI — this pane connects to your workspace automatically and updates live as screenshots and findings arrive.'
            : 'This page fills in on its own as screenshots and findings arrive — leave it open.';
        const recentBlock = sidecar && recentRoots().length ? `<section class="block"><h3>Recent projects</h3>${projectsHtml()}</section>` : '';
        return page('Loupe', `<header><h1>${sidecar && !r ? 'Ready for Loupe' : 'Waiting for the first run'}</h1><p class="lede">${subtitle}</p></header>${stepper({}, null)}${refsHtml() ? `<section class="block"><h3>References</h3>${refsHtml()}</section>` : ''}${recentBlock}`, r ? esc(projectName(r)) : '');
    };
    /** A run id from a URL segment, only if it names an existing run folder. */
    const runId = (seg) => {
        const dir = runsDir();
        if (!dir)
            return null;
        let id;
        try {
            id = decodeURIComponent(seg);
        }
        catch {
            return null;
        }
        return /^[\w.-]+$/.test(id) && !/^\.+$/.test(id) && existsSync(join(dir, id)) && statSync(join(dir, id)).isDirectory()
            ? id
            : null;
    };
    const reportFor = (id) => {
        const r = currentRoot();
        const dir = runsDir();
        const runDir = join(dir, id);
        const file = join(runDir, 'findings.json');
        if (!existsSync(file)) {
            const run = readJson(join(runDir, 'run.json')) ?? {};
            const shots = existsSync(join(runDir, 'shots'))
                ? readdirSync(join(runDir, 'shots')).filter((f) => /\.(png|jpe?g|webp)$/.test(f)).sort()
                : [];
            return page(`Loupe — ${id}`, `<header><h1>${esc(run.request ?? id)}</h1><p class="lede">${esc(run.mode ?? 'run')}, ${shots.length} screenshot${shots.length === 1 ? '' : 's'} so far — findings appear here once the critique is written.</p></header>
${stepper(run, null)}
${shots.length
                ? `<section class="block" data-set><h3>Captured</h3><div class="thumbs">${shots
                    .map((f) => {
                    const src = `/run/${encodeURIComponent(id)}/shots/${encodeURIComponent(f)}`;
                    const size = pngSize(join(runDir, 'shots', f));
                    return `<figure><a class="shot" href="${src}" target="_blank" rel="noopener" data-cap="${esc(f)}"><img src="${src}" alt="${esc(f)}" loading="lazy"${size ? ` width="${size.w}" height="${size.h}"` : ''}></a><figcaption>${esc(f.replace(/\.png$/, ''))}</figcaption></figure>`;
                })
                    .join('')}</div></section>`
                : ''}`, `<span class="run">${esc(id)}</span>`);
        }
        // Rendered fresh on every request; files map to the URLs this server serves them on.
        const refsDir = join(r, 'references');
        const under = (base, abs) => {
            const rel = relative(base, abs);
            return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : null;
        };
        const urlFor = (abs) => {
            const inRun = under(runDir, abs);
            if (inRun)
                return `/run/${encodeURIComponent(id)}/${inRun.split(sep).map(encodeURIComponent).join('/')}`;
            const inRefs = under(refsDir, abs);
            return inRefs ? `/refs/${inRefs.split(sep).map(encodeURIComponent).join('/')}` : null;
        };
        return renderReport(file, {
            out: join(runDir, 'report.html'),
            live: true,
            url: urlFor,
            nav: navHtml(),
            feedback: `/run/${encodeURIComponent(id)}/feedback`,
            sidecar,
            board: board.linkTo,
        });
    };
    const runsHtml = () => {
        const dir = runsDir();
        const list = runs();
        if (!dir || !list.length)
            return '<p class="empty">No reviews yet.</p>';
        return `<ul class="runs">${list
            .map((r) => {
            const run = readJson(join(dir, r, 'run.json')) ?? {};
            const data = readJson(join(dir, r, 'findings.json'));
            const p = progress(run, data);
            const said = readJson(join(dir, r, 'feedback.json'))?.verdicts ?? {};
            const turn = p.now?.id === 'elicit';
            const left = (data?.findings ?? []).filter((f) => ['open', 'approved', undefined].includes(f.status) &&
                said[f.id]?.decision !== 'deny' &&
                !(turn && said[f.id])).length;
            const day = new Date(run.created ?? run.updated ?? data?.created ?? NaN);
            const when = Number.isNaN(day.getTime())
                ? ''
                : day.toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    ...(day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
                });
            return `<li><a href="/run/${encodeURIComponent(r)}/" title="${esc(r)}"><span class="t">${esc(run.request ?? data?.request ?? r)}</span><span class="m">${esc([when, p.standing].filter(Boolean).join(', '))}</span><span class="c">${!data ? '' : left ? `${left} ${turn ? 'to answer' : 'open'}` : 'Nothing left'}</span></a></li>`;
        })
            .join('')}</ul>`;
    };
    /**
     * Only the gallery's own pages may write.
     * In standalone browser mode, Host and Origin must match 127.0.0.1:<port> / localhost:<port>.
     * In Antigravity sidecar mode, the pane may be loaded through a host proxy (e.g. plugin:// or
     * vscode-webview://), so we still block external web origins and cross-site fetches while
     * allowing loopback and Antigravity's own host-proxy origins.
     */
    const sameOrigin = (req) => {
        const p = currentPort();
        const hosts = [`127.0.0.1:${p}`, `localhost:${p}`];
        const origin = req.headers.origin;
        const site = req.headers['sec-fetch-site'];
        if (sidecar) {
            if (site && site === 'cross-site')
                return false;
            if (origin && /^https?:\/\//i.test(origin) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
                return false;
            }
            return true;
        }
        if (!hosts.includes(String(req.headers.host ?? '')))
            return false;
        if (origin && !hosts.some((h) => origin === `http://${h}`))
            return false;
        return !site || site === 'same-origin';
    };
    async function feedback(req, res, id) {
        const runDir = join(runsDir(), id);
        const file = join(runDir, 'feedback.json');
        if (req.method === 'GET') {
            return send(res, 200, TYPES['.json'], existsSync(file) ? readFileSync(file) : JSON.stringify({ updated: null, marks: [], verdicts: {} }));
        }
        if (req.method !== 'POST')
            return send(res, 405, 'text/plain', 'GET or POST');
        if (!sameOrigin(req))
            return send(res, 403, 'text/plain', 'only the gallery page itself can save feedback');
        if (!/^application\/json\b/.test(String(req.headers['content-type'] ?? ''))) {
            return send(res, 415, 'text/plain', 'send application/json');
        }
        if (Number(req.headers['content-length'] ?? 0) > MAX_BODY) {
            return send(res, 413, 'text/plain', 'feedback is larger than 256 kB');
        }
        let doc;
        try {
            doc = cleanFeedback(JSON.parse(await readBody(req)), runDir);
        }
        catch (e) {
            const status = typeof e?.status === 'number' ? e.status : 400;
            return send(res, status, 'text/plain', errorMessage(e));
        }
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify(doc, null, 2));
        renameSync(tmp, file);
        send(res, 200, TYPES['.json'], JSON.stringify({
            ok: true,
            marks: doc.marks.length,
            verdicts: Object.keys(doc.verdicts).length,
            updated: doc.updated,
            submittedAt: doc.submittedAt ?? null,
            appliedAt: doc.appliedAt ?? null,
        }));
    }
    const board = createBoard({
        root: currentRoot,
        port: currentPort,
        sidecar,
        nav: () => navHtml().replace('href="/app"', 'href="/app" aria-current="page"'),
        send,
    });
    const booklet = createBooklet({
        root: currentRoot,
        sidecar,
        version: VERSION,
        nav: () => navHtml().replace('href="/book"', 'href="/book" aria-current="page"'),
        send,
        sameOrigin,
        readBody,
    });
    const server = createServer(async (req, res) => {
        const baseUrl = `http://127.0.0.1:${currentPort()}/`;
        let path;
        try {
            path = new URL(req.url ?? '/', baseUrl).pathname;
        }
        catch {
            return send(res, 400, 'text/plain', 'bad request');
        }
        try {
            if (path === '/__status' && (req.method === 'GET' || req.method === 'HEAD')) {
                return send(res, 200, TYPES['.json'], JSON.stringify({
                    mode: sidecar ? 'sidecar' : 'standalone',
                    root: currentRoot(),
                    recent: recentRoots(),
                    port: currentPort(),
                    pid: process.pid,
                    version: VERSION,
                }));
            }
            if (sidecar && path === '/__root') {
                if (req.method !== 'POST')
                    return send(res, 405, 'text/plain', 'POST');
                if (!sameOrigin(req))
                    return send(res, 403, 'text/plain', 'forbidden origin');
                if (!/^application\/json\b/.test(String(req.headers['content-type'] ?? ''))) {
                    return send(res, 415, 'text/plain', 'send application/json');
                }
                let body;
                try {
                    body = JSON.parse(await readBody(req));
                }
                catch (e) {
                    const status = typeof e?.status === 'number' ? e.status : 400;
                    return send(res, status, 'text/plain', errorMessage(e));
                }
                const next = typeof body?.root === 'string' ? body.root.trim() : '';
                if (!next || next.includes('\0'))
                    return send(res, 400, 'text/plain', 'root must be a valid path');
                const candidate = resolve(next);
                if (!isLoupeRoot(candidate))
                    return send(res, 400, 'text/plain', 'root must be a .loupe directory');
                const resolved = updateRoot(candidate);
                return send(res, 200, TYPES['.json'], JSON.stringify({ ok: true, root: resolved, recent: recentRoots() }));
            }
            if ((await board(req, res, path)) || (await booklet(req, res, path)))
                return;
            let m = path.match(/^\/run\/([^/]+)\/feedback$/);
            if (m) {
                const id = runId(m[1]);
                return id ? await feedback(req, res, id) : send(res, 404, 'text/plain', 'no such run');
            }
            if (req.method !== 'GET' && req.method !== 'HEAD')
                return send(res, 405, 'text/plain', 'read-only');
            if (path === '/__version')
                return send(res, 200, 'text/plain', version());
            if (path === '/') {
                const latest = runs()[0];
                return send(res, 200, TYPES['.html'], latest ? reportFor(latest) : waiting());
            }
            if (sidecar && (path === '/projects' || path === '/projects/')) {
                return send(res, 200, TYPES['.html'], page('Loupe — projects', `<header><h1>Projects</h1><p class="lede">Switch between workspaces that Loupe has inspected.</p></header><section class="block">${projectsHtml()}</section>`, 'projects'));
            }
            if (path === '/refs' || path === '/refs/') {
                return send(res, 200, TYPES['.html'], page('Loupe — references', `<header><h1>References</h1><p class="lede">What to borrow and what to avoid, from the sites and images you chose.</p></header><section class="block">${refsHtml() || '<p class="empty">No references yet. Add one with /loupe:add-reference &lt;url or image&gt;.</p>'}</section>`, 'refs'));
            }
            if (path === '/system' || path === '/system/') {
                const r = currentRoot();
                return send(res, 200, TYPES['.html'], page('Loupe: design system', systemPage(r, (r && readBook(r)?.pages) || [], { esc, pngSize }), 'system'));
            }
            if (path === '/system/now') {
                const r = currentRoot();
                return send(res, 200, 'text/plain', r ? systemStamp(r) : '0');
            }
            m = path.match(/^\/system\/pictures\/([\w.]+)$/);
            if (m) {
                const r = currentRoot();
                const f = r ? pictureFile(r, m[1]) : null;
                return f && existsSync(f) ? send(res, 200, 'image/png', readFileSync(f)) : send(res, 404, 'text/plain', 'no such picture');
            }
            if (path === '/runs' || path === '/runs/') {
                return send(res, 200, TYPES['.html'], page('Loupe — reviews', `<header><h1>Reviews</h1><p class="lede">Newest first.</p></header><section class="block">${runsHtml()}</section>`, 'runs'));
            }
            m = path.match(/^\/run\/([^/]+)\/?$/);
            if (m) {
                const id = runId(m[1]);
                return id ? send(res, 200, TYPES['.html'], reportFor(id)) : send(res, 404, 'text/plain', 'no such run');
            }
            m = path.match(/^\/run\/([^/]+)\/(.+)$/) ?? path.match(/^\/(refs)\/(.+)$/);
            if (m) {
                const r = currentRoot();
                const validRun = m[1] === 'refs' ? null : runId(m[1]);
                const base = m[1] === 'refs' ? (r ? join(r, 'references') : null) : validRun && runsDir() ? join(runsDir(), validRun) : null;
                const file = base && safeJoin(base, m[2]);
                if (file && existsSync(file) && statSync(file).isFile()) {
                    return send(res, 200, TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', readFileSync(file));
                }
            }
            send(res, 404, 'text/plain', 'not found');
        }
        catch (err) {
            send(res, 500, 'text/plain', errorMessage(err));
        }
    });
    return server;
}
/** Check whether an Antigravity Loupe sidecar is running; return its info or null. */
export async function readLiveSidecar() {
    const info = readJson(sidecarInfoFile);
    if (!info?.port)
        return null;
    try {
        const r = await fetch(`http://127.0.0.1:${info.port}/__status`, { signal: AbortSignal.timeout(1000) });
        if (!r.ok)
            return null;
        const status = (await r.json());
        return status?.mode === 'sidecar' ? { ...info, port: status.port ?? info.port } : null;
    }
    catch {
        return null;
    }
}
// ---------------------------------------------------------------- CLI entry point
const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
    const args = process.argv.slice(2);
    const usage = 'usage: gallery.mjs [.loupe] [--port 4477] [--no-open] [--standalone] [--app]';
    if (args.includes('--help')) {
        console.log(usage);
        process.exit(0);
    }
    const unknown = args.filter((a) => a.startsWith('--') && !['--port', '--no-open', '--standalone', '--app', '--book', '--at'].includes(a));
    if (unknown.length) {
        console.error(`unknown option ${unknown[0]}\n${usage}`);
        process.exit(2);
    }
    const flag = (n, d) => {
        const i = args.indexOf(`--${n}`);
        return i >= 0 ? (args[i + 1] ?? d) : d;
    };
    const hasExplicitPort = args.includes('--port');
    const standalone = args.includes('--standalone');
    const root = resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--port' && args[i - 1] !== '--at') ?? '.loupe');
    const port = Number(flag('port', process.env.LOUPE_GALLERY_PORT ?? 4477));
    const shouldOpen = !args.includes('--no-open');
    let at = port;
    const showBook = args.includes('--book');
    const showApp = args.includes('--app') || showBook;
    const leaf = args.includes('--at') ? (args[args.indexOf('--at') + 1] ?? '') : '';
    const url = () => `http://127.0.0.1:${at}/`;
    // Under the app's own name for this computer, or the browser keeps its cookies from the frames.
    const boardUrl = (p) => {
        let host = '127.0.0.1';
        try {
            const appUrl = readApp(dirname(root))?.url;
            if (appUrl && new URL(appUrl).hostname === 'localhost')
                host = 'localhost';
        }
        catch { }
        return `http://${host}:${p}/${showBook ? 'book' + (leaf ? `#page=${encodeURIComponent(leaf)}` : '') : 'app'}`;
    };
    const opened = () => {
        if (showApp)
            console.log(`app board: ${boardUrl(at)}`);
        if (shouldOpen)
            openInBrowser(showApp ? boardUrl(at) : url());
    };
    // When an Antigravity Loupe sidecar is running and the caller didn't ask for a
    // specific port or standalone server, point the sidecar at this workspace's .loupe.
    let routedToSidecar = false;
    if (!standalone && !hasExplicitPort) {
        const sidecar = await readLiveSidecar();
        if (sidecar) {
            const r = await fetch(`http://127.0.0.1:${sidecar.port}/__root`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ root }),
            });
            await r.text().catch(() => { });
            if (r.ok) {
                console.log(`loupe gallery (Antigravity sidecar): http://127.0.0.1:${sidecar.port}/  (serving ${root})`);
                console.log('pane: [Loupe](sidecar://loupe/gallery/)');
                if (showApp) {
                    console.log(`app board: http://127.0.0.1:${sidecar.port}/${showBook ? 'book  (Booklet' : 'app  (App'}, in the pane)`);
                }
                routedToSidecar = true;
            }
        }
    }
    // In an Orca session with the Loupe plugin on, the panel in Orca's right sidebar is the gallery.
    rememberSession(root);
    let routedToOrca = false;
    if (!routedToSidecar && !standalone && !hasExplicitPort && !showApp) {
        const panel = await openPanel({ show: shouldOpen });
        if (panel) {
            console.log(`loupe gallery (Orca sidebar): the Loupe panel${shouldOpen ? ' is open' : ' is ready'} in Orca's right sidebar  (serving ${root})`);
            console.log('for a browser tab as well: gallery.mjs .loupe --standalone');
            routedToOrca = true;
        }
    }
    if (!routedToSidecar && !routedToOrca) {
        const server = createGalleryServer({ root, port, sidecar: false });
        let tries = 0;
        server.on('error', async (err) => {
            if (err.code === 'EADDRINUSE') {
                const other = (await fetch(url() + '__status', { signal: AbortSignal.timeout(2000) })
                    .then((r) => r.json())
                    .catch(() => null));
                if (other?.root && rootKey(other.root) === rootKey(root)) {
                    // One left from before an update would go on showing the old Loupe: this one takes its place.
                    if (other.mode === 'standalone' && later(VERSION, other.version) && Number.isInteger(other.pid) && tries++ < 20) {
                        if (tries === 1) {
                            try {
                                process.kill(other.pid);
                            }
                            catch {
                                tries = 99;
                            }
                        }
                        if (tries < 99)
                            return void setTimeout(() => server.listen(at, '127.0.0.1'), 150);
                    }
                    console.log(`gallery already running: ${url()}`);
                    opened();
                    setTimeout(() => process.exit(0), 300);
                    return;
                }
                // Another project's gallery (or something else) has it: this project gets its own port.
                if (!hasExplicitPort && at < port + 20) {
                    at += 1;
                    server.listen(at, '127.0.0.1');
                    return;
                }
                console.error(other?.root
                    ? `port ${at} is showing another project (${other.root}); pass another --port`
                    : `port ${at} is taken by something else; pass --port`);
                process.exit(2);
            }
            throw err;
        });
        server.on('listening', () => {
            try {
                mkdirSync(loupeTmpDir, { recursive: true });
                writeFileSync(join(loupeTmpDir, `gallery-${at}.pid`), String(process.pid)); /* per port: two galleries never overwrite each other's pid */
            }
            catch { }
            console.log(`loupe gallery: ${url()}  (serving ${root})`);
            opened();
        });
        server.listen(at, '127.0.0.1');
    }
}
