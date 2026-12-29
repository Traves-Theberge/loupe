// Loupe — the Orca side of things: is this an Orca session, open Loupe's panel in
// its right sidebar, and remember which session ran Loupe on a workspace so the
// panel's "Send feedback" reaches that one. Every function is a no-op outside Orca.
import { execFile } from 'node:child_process';
import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { readJson, rootKey } from './app-data.mjs';
import { withLock } from './lock.mjs';
const env = process.env;
const stateFile = () => env.LOUPE_ORCA_STATE || join(tmpdir(), 'loupe', 'orca.json');
/**
 * Orca's CLI, as a full path. Orca names it in the sessions it starts, but not in plugin
 * workers; those run on Orca's own binary, whose resources hold the CLI. Never a bare
 * `orca`: from a worker Windows finds the app itself, and on Linux it is the screen reader.
 */
export function cliPath({ e = env, resources = process.resourcesPath, exec = process.execPath, platform = process.platform, } = {}) {
    if (e.ORCA_CLI_COMMAND)
        return e.ORCA_CLI_COMMAND;
    const name = { win32: 'orca.exe', linux: 'orca-ide' }[platform] ?? 'orca';
    const dirs = [
        resources && join(resources, 'bin'),
        join(dirname(exec), 'resources', 'bin'),
        ...(e.PATH ?? e.Path ?? '').split(delimiter),
    ];
    return (dirs
        .filter((d) => Boolean(d))
        .map((d) => join(d, name))
        .find((p) => existsSync(p)) ?? null);
}
export const inOrca = () => Boolean(env.ORCA_CLI_COMMAND || env.ORCA_AGENT_SESSION_ID || env.ORCA_TERMINAL_HANDLE);
/** Run an Orca CLI command and return its `result`; throws Orca's own message when it fails. */
export const orcaCli = (args, timeout = 10000, cli = cliPath()) => new Promise((done, fail) => {
    if (!cli)
        return fail(new Error("Orca's command line tool was not found"));
    const { ELECTRON_RUN_AS_NODE: _drop, ...clean } = env; // set in a worker; it would turn an Electron CLI into plain Node
    execFile(cli, [...args, '--json'], { timeout, env: clean, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
        let doc = null;
        try {
            doc = JSON.parse(stdout);
        }
        catch { }
        if (doc?.ok)
            done(doc.result);
        else
            fail(new Error(doc?.error?.message ?? err?.message ?? 'Orca gave no answer'));
    });
});
export { rootKey };
const readState = () => {
    const s = readJson(stateFile());
    return {
        root: typeof s?.root === 'string' ? s.root : null,
        sessions: s?.sessions && typeof s.sessions === 'object' ? s.sessions : {},
    };
};
export const lastRoot = () => readState().root;
/** Every project Loupe ran in from Orca, newest first. */
export const knownRoots = () => Object.values(readState().sessions)
    .sort((a, b) => String(b?.at).localeCompare(String(a?.at)))
    .map((x) => x?.root)
    .filter((p) => typeof p === 'string');
export const sessionFor = (root) => readState().sessions[rootKey(root)] ?? null;
/** Record that this agent session works on `root` (the .loupe folder). */
export function rememberSession(root) {
    if (!inOrca())
        return;
    const file = stateFile();
    try {
        withLock(file, () => {
            const { sessions } = readState();
            sessions[rootKey(root)] = {
                root: resolve(root),
                chat: env.ORCA_AGENT_SESSION_ID || null,
                terminal: env.ORCA_TERMINAL_HANDLE || null,
                cli: cliPath(),
                at: new Date().toISOString(),
            };
            const newest = Object.entries(sessions)
                .sort((a, b) => String(b[1]?.at).localeCompare(String(a[1]?.at)))
                .slice(0, 30);
            const tmp = `${file}.${process.pid}.tmp`;
            writeFileSync(tmp, JSON.stringify({ root: resolve(root), sessions: Object.fromEntries(newest) }, null, 2));
            renameSync(tmp, file);
        });
    }
    catch { }
}
/** Say `text` in the Orca chat that ran Loupe on this project. { sent: false } when there is none; a busy chat queues it. */
export async function sendToChat(root, text) {
    const ran = sessionFor(root);
    if (!ran?.chat)
        return { sent: false };
    const cli = env.ORCA_CLI_COMMAND || (ran.cli && existsSync(ran.cli) ? ran.cli : cliPath());
    if (!cli)
        return { sent: false };
    await orcaCli(['agent', 'send', `orca_session_id:${ran.chat}`, text.replace(/\s+/g, ' ')], 20000, cli);
    return { sent: true };
}
/** Show Loupe's panel in Orca's sidebar. False when not in Orca, or the plugin isn't installed and approved. */
export async function openPanel({ show = true } = {}) {
    if (!inOrca())
        return false;
    try {
        const { plugins } = await orcaCli(['plugin', 'list']);
        const loupe = plugins.find((p) => /\.loupe$/.test(p.pluginKey) && ['running', 'idle'].includes(p.status));
        if (!loupe)
            return false;
        if (show)
            await orcaCli(['plugin', 'open', loupe.pluginKey, '--panel', 'loupe']);
        return true;
    }
    catch {
        return false;
    }
}
