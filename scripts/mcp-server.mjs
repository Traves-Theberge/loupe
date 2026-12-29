#!/usr/bin/env node
// Loupe — Native Antigravity MCP App server (SEP-1865 / stdio JSON-RPC 2.0, zero npm deps).
//
// Exposes:
//   - Resource `ui://loupe/app.html` (MIME `text/html;profile=mcp-app`)
//   - Tool `loupe_open` (aux_pane + global left-sidebar entrypoints, auto-opens side pane)
//   - App-only tools `loupe_get_run`, `loupe_save_feedback`, `loupe_list_projects`, `loupe_open_board`
//
// Reads & writes the exact same `.loupe/runs/<id>/` files and `feedback.json` schema
// as `scripts/gallery.mjs` and `scripts/feedback.mjs`.
// Everything it knows about .loupe lives in scripts/lib/app-data.mjs, which Orca's
// plugin worker (orca/worker.mjs) shares.
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { appSummary } from './lib/app-findings.mjs';
import { bookSummary } from './lib/book-plan.mjs';
import { createStore, getRunPayload, listRuns, projectName, rootIn, rootKey, saveFeedback } from './lib/app-data.mjs';
import { openBoard } from './lib/open-board.mjs';
import { errorMessage } from './lib/types.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(here, '..');
const VERSION = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8')).version;
const appHtmlPath = process.env.LOUPE_APP_HTML || join(pluginRoot, 'assets', 'mcp-app.html');
const dataDirArg = process.argv.find((a) => a.startsWith('--data_dir='))?.slice('--data_dir='.length);
const dataDir = dataDirArg ? resolve(dataDirArg) : join(tmpdir(), 'loupe');
const { loadState: savedState, saveState } = createStore([
    join(dataDir, 'mcp-state.json'),
    join(tmpdir(), 'loupe', 'sidecar-state.json'),
]);
// The project this conversation is in: the folders the client says are open (MCP roots), else
// the folder the server was started in. The saved one — the last project used in any window —
// only when neither tells.
let openFolders = [];
function loadState() {
    const st = savedState();
    const cwd = join(process.cwd(), '.loupe');
    const detected = openFolders.length
        ? openFolders.map((f) => rootIn(f, st.recent)).sort((a, b) => Number(existsSync(b)) - Number(existsSync(a)))[0]
        : existsSync(cwd) && rootKey(process.cwd()) !== rootKey(pluginRoot)
            ? cwd
            : null;
    return { ...st, root: detected ?? st.root };
}
const APP_URI = 'ui://loupe/app.html';
// ---------------------------------------------------------------- JSON-RPC 2.0 stdio server
const TOOLS = [
    {
        name: 'loupe_open',
        title: 'Loupe',
        description: "Open Loupe's interactive Architectural Monochrome visual QA inspector in Antigravity's side pane (auto-opens next to chat) or left sidebar. Works with empty {} to open the latest run, or pass { root, run } to focus a workspace/run.",
        inputSchema: {
            type: 'object',
            properties: {
                root: { type: 'string', description: 'Optional absolute path to a workspace .loupe directory' },
                run: { type: 'string', description: 'Optional run id to display' },
            },
        },
        _meta: {
            ui: { resourceUri: APP_URI },
            'com.google.antigravity/ui': {
                entrypoints: [
                    { type: 'aux_pane', title: 'Loupe', hideFloatingComposer: true },
                    { type: 'global', title: 'Loupe' },
                ],
            },
        },
    },
    {
        name: 'loupe_get_run',
        title: 'Load Loupe run data',
        description: 'App-only tool: loads full screenshots (data URIs), mark sidecars, findings, feedback, and references for a run.',
        inputSchema: {
            type: 'object',
            properties: {
                root: { type: 'string' },
                run: { type: 'string' },
            },
        },
        _meta: { ui: { visibility: ['app'] } },
    },
    {
        name: 'loupe_save_feedback',
        title: 'Save Loupe feedback',
        description: 'App-only tool: persists verdicts, U1..Un screenshot annotation marks, and general note to <run>/feedback.json.',
        inputSchema: {
            type: 'object',
            properties: {
                root: { type: 'string' },
                run: { type: 'string' },
                marks: { type: 'array' },
                verdicts: { type: 'object' },
                note: { type: 'string' },
                submitted: { type: 'boolean' },
            },
        },
        _meta: { ui: { visibility: ['app'] } },
    },
    {
        name: 'loupe_open_board',
        title: 'Open the app board',
        description: 'App-only tool: opens every screen of the project in the browser, live or as the booklet.',
        inputSchema: {
            type: 'object',
            properties: {
                root: { type: 'string' },
                page: { type: 'string', enum: ['app', 'book'] },
                at: { type: 'string' },
            },
        },
        _meta: { ui: { visibility: ['app'] } },
    },
    {
        name: 'loupe_list_projects',
        title: 'List Loupe workspaces',
        description: 'App-only tool: lists active and recent .loupe workspaces.',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { visibility: ['app'] } },
    },
];
const send = (msg) => {
    process.stdout.write(JSON.stringify(msg) + '\n');
};
const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
// The client answers our `roots/list`; a tool called meanwhile waits for it (at most a second).
let asksRoots = false;
let rootsKnown = Promise.resolve();
let gotRoots = null;
let asked = 0;
function askRoots() {
    rootsKnown = new Promise((done) => {
        gotRoots = done;
        setTimeout(done, 1000).unref();
    });
    send({ jsonrpc: '2.0', id: `roots-${++asked}`, method: 'roots/list' });
}
function takeRoots({ id, result }) {
    if (id !== `roots-${asked}`)
        return;
    openFolders = (result?.roots ?? []).flatMap((r) => {
        try {
            return [fileURLToPath(r.uri)];
        }
        catch {
            return [];
        }
    });
    gotRoots?.();
}
function handleRequest(req) {
    const { id, method = '', params = {} } = req;
    if (method === 'initialize')
        asksRoots = Boolean(params.capabilities?.roots);
    if (asksRoots && /^notifications\/(initialized|roots\/list_changed)$/.test(method))
        askRoots();
    // Notifications have no id
    if (id === undefined || id === null)
        return;
    try {
        if (method === 'initialize') {
            return ok(id, {
                protocolVersion: params.protocolVersion || '2025-03-26',
                capabilities: {
                    tools: { listChanged: false },
                    resources: { subscribe: false, listChanged: false },
                },
                serverInfo: { name: 'loupe', version: VERSION },
            });
        }
        if (method === 'ping')
            return ok(id, {});
        if (method === 'resources/list') {
            return ok(id, {
                resources: [
                    {
                        uri: APP_URI,
                        name: 'Loupe Inspector',
                        description: 'Interactive visual QA inspector, screenshot annotator, and feedback dock for Loupe.',
                        mimeType: 'text/html;profile=mcp-app',
                        _meta: { ui: { prefersBorder: false } },
                    },
                ],
            });
        }
        if (method === 'resources/read') {
            if (params.uri !== APP_URI)
                return err(id, -32602, `Unknown resource: ${String(params.uri)}`);
            const html = readFileSync(appHtmlPath, 'utf8');
            return ok(id, {
                contents: [
                    {
                        uri: APP_URI,
                        mimeType: 'text/html;profile=mcp-app',
                        text: html,
                        _meta: { ui: { prefersBorder: false } },
                    },
                ],
            });
        }
        if (method === 'tools/list') {
            return ok(id, { tools: TOOLS });
        }
        if (method === 'tools/call') {
            const { name, arguments: a = {} } = params;
            if (name === 'loupe_open') {
                const st = loadState();
                const activeRoot = a.root ? resolve(String(a.root)) : st.root;
                if (a.root && activeRoot && existsSync(activeRoot))
                    saveState(activeRoot);
                const runs = listRuns(activeRoot);
                const runId = a.run && runs.some((r) => r.id === a.run) ? String(a.run) : runs[0]?.id ?? null;
                const summary = runId
                    ? `Opened Loupe inspector for ${projectName(activeRoot)} · run ${runId} (${runs.length} total runs).`
                    : `Opened Loupe inspector (${activeRoot ? projectName(activeRoot) : 'no runs yet'}).`;
                return ok(id, {
                    content: [{ type: 'text', text: summary }],
                    structuredContent: { root: activeRoot, run: runId, project: projectName(activeRoot), runsCount: runs.length },
                });
            }
            if (name === 'loupe_get_run') {
                const st = loadState();
                const activeRoot = a.root ? resolve(String(a.root)) : st.root;
                if (a.root && activeRoot && existsSync(activeRoot))
                    saveState(activeRoot);
                const payload = {
                    ...getRunPayload({ root: activeRoot, run: a.run, recent: st.recent }),
                    app: appSummary(activeRoot),
                    book: bookSummary(activeRoot),
                };
                return ok(id, {
                    content: [{ type: 'text', text: `Loaded Loupe data for ${payload.project || 'workspace'}` }],
                    structuredContent: payload,
                });
            }
            if (name === 'loupe_save_feedback') {
                const res = saveFeedback({
                    ...a,
                    root: a.root ? resolve(String(a.root)) : loadState().root,
                });
                return ok(id, {
                    content: [{ type: 'text', text: `Saved feedback for ${res.run} (${res.verdicts} verdicts, ${res.marks} marks)` }],
                    structuredContent: res,
                });
            }
            if (name === 'loupe_open_board') {
                const targetRoot = a.root ? resolve(String(a.root)) : loadState().root;
                openBoard(targetRoot, { page: a.page, at: a.at }).then((res) => ok(id, { content: [{ type: 'text', text: `Open in the browser: ${res.url}` }], structuredContent: res }), (e) => ok(id, { isError: true, content: [{ type: 'text', text: errorMessage(e) }] }));
                return;
            }
            if (name === 'loupe_list_projects') {
                const st = loadState();
                const projects = [...new Set([st.root, ...st.recent].filter((p) => Boolean(p && existsSync(p))))].map((p) => ({
                    root: p,
                    name: projectName(p),
                    runs: listRuns(p).length,
                    active: p === st.root,
                }));
                return ok(id, {
                    content: [{ type: 'text', text: `${projects.length} Loupe workspaces` }],
                    structuredContent: { root: st.root, projects },
                });
            }
            return err(id, -32602, `Unknown tool: ${name}`);
        }
        return err(id, -32601, `Method not found: ${method}`);
    }
    catch (e) {
        return ok(id, {
            isError: true,
            content: [{ type: 'text', text: errorMessage(e) }],
        });
    }
}
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed)
        return;
    try {
        const msg = JSON.parse(trimmed);
        if (!msg.method)
            takeRoots(msg);
        else if (msg.method === 'tools/call')
            rootsKnown.then(() => handleRequest(msg));
        else
            handleRequest(msg);
    }
    catch (e) {
        process.stderr.write(`loupe-mcp parse error: ${errorMessage(e)}\n`);
    }
});
