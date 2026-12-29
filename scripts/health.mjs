#!/usr/bin/env node
// Loupe — is what's behind the UI working? Watch the page's network and runtime.
//
//   node scripts/health.mjs [--json out.json] [--seconds 8] [--reload] [--click <sel|text=…>]… [--port 9222] [--page TEXT]
//
// While watching (optionally from a fresh reload, optionally after a guarded
// click — the same guard as `cdp click`), records:
//   - requests that failed: HTTP 4xx/5xx, network errors, blocked (CORS, mixed
//     content, CSP), aborted — with method, URL (query stripped), status, type
//     and the page URL at the time;
//   - slow requests (> 2 s);
//   - WebSocket connections whose handshake failed, that errored or closed,
//     and EventSource streams that failed or were closed by the server;
//   - console errors and uncaught exceptions / unhandled promise rejections.
// Each item is a candidate for rubric D8 ("what's behind the UI is broken")
// or D6 (console errors). Use --click to tie a failure to what the user did
// (open the dialog, press "Load"). Read-only apart from that one guarded click;
// it never sends requests itself. Exit 1 when something failed, 3 when the
// click was refused. A positional out.json works as --json. --help prints this.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { args, connect, guardedClick, helpOrUsage, jsonOut, loadProfile, main, neverPattern, requireNode22, target, usageError, wait, writeJson, } from './lib/cdp-connect.mjs';
requireNode22();
const usage = 'usage: health.mjs [--json out.json] [--seconds 8] [--reload] [--click <sel|text=…>]… [--do "<drag|draw|key|type|click|wait …>"]… [--port N] [--page TEXT]';
const a = args();
helpOrUsage(a, usage);
await main(async () => {
    const profile = loadProfile();
    const { port, pageMatch } = target(a, profile);
    const seconds = Number(a.flag('seconds', 8));
    const reload = a.has('reload');
    // --click may repeat: each guarded click in order, 300 ms apart.
    const clicks = [];
    for (let c = a.flag('click', ''); c; c = a.flag('click', ''))
        clicks.push(c);
    // --do may repeat too: any cdp input command, while the watch runs (a drop that saves, a shortcut that loads).
    const doing = [];
    for (let c = a.flag('do', ''); c; c = a.flag('do', '')) {
        doing.push([...c.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]));
    }
    for (const [c] of doing) {
        if (!['drag', 'draw', 'key', 'type', 'click', 'wait'].includes(c)) {
            usageError(usage, `--do takes drag, draw, key, type, click or wait, not "${c}"`);
        }
    }
    const out = jsonOut(a);
    if (!Number.isFinite(seconds) || seconds <= 0)
        usageError(usage, '--seconds must be a positive number');
    if (a.argv.length)
        usageError(usage, `unexpected argument "${a.argv[0]}"`);
    const conn = await connect({ port, pageMatch });
    const events = [];
    conn.listen((m) => {
        if (m.method)
            events.push(m);
    });
    const clicked = [];
    let here = '';
    try {
        await conn.call('Network.enable');
        await conn.call('Runtime.enable');
        await conn.call('Log.enable');
        const started = Date.now();
        if (reload) {
            await conn.call('Page.reload');
            await wait(500);
        }
        for (const sel of clicks) {
            const r = await guardedClick(conn, sel, neverPattern(profile));
            clicked.push({ target: sel, ...r });
            if (r.refused)
                process.exitCode = 3;
            await wait(300);
        }
        for (const words of doing) {
            const r = await new Promise((res) => execFile(process.execPath, [
                fileURLToPath(new URL('./cdp.mjs', import.meta.url)),
                '--port',
                String(port),
                ...(pageMatch ? ['--page', pageMatch] : []),
                ...words,
            ], (e, stdout, stderr) => res({ code: e?.code ?? 0, stderr, stdout })));
            clicked.push({
                target: words.join(' '),
                ...(r.code === 3 ? { refused: true } : {}),
                ...(r.code && r.code !== 3 ? { error: (r.stderr || r.stdout).trim().split('\n')[0] } : {}),
            });
            if (r.code)
                process.exitCode = r.code === 3 ? 3 : 1;
            await wait(300);
        }
        await wait(Math.max(0, seconds * 1000 - (Date.now() - started)));
        here = await conn.evaluate('location.href').catch(() => '');
    }
    finally {
        conn.close();
    }
    const clean = (u) => {
        try {
            const x = new URL(String(u));
            return x.origin + x.pathname;
        }
        catch {
            return String(u).slice(0, 200);
        }
    };
    // Request lifecycle by requestId; sockets by their own ids.
    const req = new Map();
    const ws = new Map();
    for (const e of events) {
        const p = e.params ?? {};
        if (e.method === 'Network.requestWillBeSent') {
            req.set(p.requestId, {
                method: p.request.method,
                url: clean(p.request.url),
                type: p.type,
                start: p.timestamp,
                page: clean(p.documentURL ?? here),
            });
        }
        else if (e.method === 'Network.responseReceived') {
            Object.assign(req.get(p.requestId) ?? {}, {
                status: p.response.status,
                statusText: p.response.statusText,
                type: p.type,
            });
        }
        else if (e.method === 'Network.loadingFinished') {
            Object.assign(req.get(p.requestId) ?? {}, { end: p.timestamp, finished: true });
        }
        else if (e.method === 'Network.loadingFailed') {
            Object.assign(req.get(p.requestId) ?? {}, {
                failed: p.errorText,
                blocked: p.blockedReason ?? p.corsErrorStatus?.corsError,
                canceled: p.canceled,
                end: p.timestamp,
            });
        }
        else if (e.method === 'Network.webSocketCreated') {
            ws.set(p.requestId, { kind: 'websocket', url: clean(p.url) });
        }
        else if (e.method === 'Network.webSocketHandshakeResponseReceived') {
            Object.assign(ws.get(p.requestId) ?? {}, { status: p.response.status });
        }
        else if (e.method === 'Network.webSocketFrameError') {
            Object.assign(ws.get(p.requestId) ?? {}, { error: p.errorMessage });
        }
        else if (e.method === 'Network.webSocketClosed') {
            Object.assign(ws.get(p.requestId) ?? {}, { closed: true });
        }
    }
    const all = [...req.values()].filter((r) => r.url && !/^(data|blob|chrome-extension):/.test(r.url));
    const failed = all
        .filter((r) => r.type !== 'EventSource' && ((r.status ?? 0) >= 400 || (r.failed && !r.canceled)))
        .map((r) => ({
        method: r.method,
        url: r.url,
        status: r.status ?? null,
        error: r.failed ?? r.statusText ?? null,
        blocked: r.blocked ?? undefined,
        type: r.type,
        page: r.page,
    }));
    const slow = all
        .filter((r) => r.type !== 'EventSource' && r.end && r.start && r.end - r.start > 2)
        .map((r) => ({
        method: r.method,
        url: r.url,
        seconds: Math.round((r.end - r.start) * 10) / 10,
        type: r.type,
    }));
    const sockets = [
        ...[...ws.values()]
            .filter((s) => s.url && ((s.status && s.status !== 101) || s.error || s.closed))
            .map((s) => ({
            kind: 'websocket',
            url: s.url,
            event: s.error ? 'error' : s.status && s.status !== 101 ? 'handshake failed' : 'closed',
            status: s.status ?? null,
            error: s.error ?? null,
        })),
        // An EventSource stream should stay open: an error status, a failure or a finished load means it dropped.
        ...all
            .filter((r) => r.type === 'EventSource' && ((r.status ?? 0) >= 400 || (r.failed && !r.canceled) || r.finished))
            .map((r) => ({
            kind: 'eventsource',
            url: r.url,
            event: r.failed ? 'failed' : (r.status ?? 0) >= 400 ? `HTTP ${r.status}` : 'closed by the server',
            status: r.status ?? null,
            error: r.failed ?? null,
        })),
    ];
    const consoleErrors = events
        .filter((e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error')
        .map((e) => e.params.args
        .map((x) => x.value ?? x.description ?? '')
        .join(' ')
        .slice(0, 300));
    const exceptions = events
        .filter((e) => e.method === 'Runtime.exceptionThrown')
        .map((e) => String(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text)
        .split('\n')[0]
        .slice(0, 300));
    const logErrors = events
        .filter((e) => e.method === 'Log.entryAdded' && e.params?.entry?.level === 'error')
        .map((e) => `${e.params.entry.source}: ${e.params.entry.text}`.slice(0, 300));
    const report = {
        // The hash is the route in a hash-routed app.
        url: (() => {
            try {
                const x = new URL(here);
                return x.origin + x.pathname + x.hash;
            }
            catch {
                return clean(here);
            }
        })(),
        watched: `${seconds}s${reload ? ' from a reload' : ''}${clicks.length ? ` after clicking ${clicks.join(', then ')}` : ''}`,
        ...(clicked.length ? { clicks: clicked } : {}),
        requests: all.length,
        failed,
        slow,
        sockets,
        consoleErrors,
        exceptions,
        logErrors: logErrors.filter((l) => !failed.some((f) => l.includes(f.url))),
        summary: {
            failed: failed.length,
            slow: slow.length,
            sockets: sockets.length,
            consoleErrors: consoleErrors.length,
            exceptions: exceptions.length,
        },
    };
    if (out)
        writeJson(out, report);
    console.log(JSON.stringify(out
        ? {
            url: report.url,
            watched: report.watched,
            clicks: report.clicks,
            requests: report.requests,
            summary: report.summary,
            failed: failed.slice(0, 8),
            sockets: sockets.slice(0, 5),
            exceptions: exceptions.slice(0, 5),
        }
        : report, null, 1));
    if (!process.exitCode && (failed.length || exceptions.length || sockets.length)) {
        process.exitCode = 1;
    }
});
