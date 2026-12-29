// Loupe — watch a few folders of a project: which file changed last, and a stamp that is
// new after each change has settled. A save writes a file several times; that is one change.
import { existsSync, readdirSync, statSync, watch } from 'node:fs';
import { join, relative } from 'node:path';
const SKIP = /(^|[\\/])(node_modules|\.git|\.loupe|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|dist|coverage|\.?venv|site-packages|__pycache__|obj)([\\/]|$)|[~]$|\.(tmp|swp|log)$|\.tmp\./i;
const QUIET = 150;
const LONGEST = 1000;
const MOST = 20000;
export function createWatch(project, names) {
    const born = Date.now();
    let n = 0;
    let last = null;
    let timer = null;
    let since = 0;
    const open = new Map();
    const settle = (file) => {
        since ||= Date.now();
        last = { file: relative(project, file).replaceAll('\\', '/'), at: Date.now() };
        if (timer)
            clearTimeout(timer);
        timer = setTimeout(() => {
            n++;
            since = 0;
        }, Math.max(0, Math.min(QUIET, since + LONGEST - Date.now())));
        timer.unref?.();
    };
    const isFolder = (p) => {
        try {
            return statSync(p).isDirectory();
        }
        catch {
            return false;
        }
    };
    const stateOf = (p) => {
        try {
            const st = statSync(p);
            return st.isFile() ? `${st.mtimeMs}:${st.size}` : '';
        }
        catch {
            return '';
        }
    };
    const skipped = (p) => SKIP.test(relative(project, p));
    const walk = (d, seen = new Map()) => {
        let list = [];
        try {
            list = readdirSync(d, { withFileTypes: true });
        }
        catch { }
        for (const e of list) {
            const p = join(d, e.name);
            if (skipped(p) || seen.size > MOST)
                continue;
            if (e.isDirectory())
                walk(p, seen);
            else
                seen.set(p, stateOf(p));
        }
        return seen;
    };
    const start = (name) => {
        const at = join(project, name);
        if (!existsSync(at))
            return null; // not there yet: tried again at the next ask
        const folder = isFolder(at);
        // Snapshot each file's mtime:size because the OS also reports reads or no-op saves.
        const was = folder ? walk(at) : new Map([[at, stateOf(at)]]);
        const see = (p) => {
            const now = stateOf(p);
            if (now === (was.get(p) ?? ''))
                return;
            if (now)
                was.set(p, now);
            else
                was.delete(p);
            settle(p);
        };
        try {
            const w = watch(at, { recursive: folder, persistent: false }, (_event, file) => {
                const p = folder && file ? join(at, String(file)) : at;
                if (skipped(p))
                    return;
                if (!isFolder(p)) {
                    see(p);
                }
                else if (p !== at) {
                    // A folder moved in or out brings its files with it.
                    for (const f of walk(p).keys())
                        see(f);
                }
            });
            w.on('error', () => {
                w.close();
                open.delete(name);
            });
            return w;
        }
        catch {
            // Fallback when recursive fs.watch is unsupported: poll files periodically.
            const every = setInterval(() => {
                const now = folder ? walk(at) : new Map([[at, stateOf(at)]]);
                for (const p of new Set([...now.keys(), ...was.keys()]))
                    see(p);
            }, 2000);
            every.unref();
            return { close: () => clearInterval(every) };
        }
    };
    return {
        names: names.join('\n'),
        now() {
            for (const name of names) {
                if (!open.has(name)) {
                    const w = start(name);
                    if (w)
                        open.set(name, w);
                }
            }
            return { stamp: `${born}:${n}`, changes: n, last };
        },
        close() {
            if (timer)
                clearTimeout(timer);
            for (const w of open.values())
                w.close();
            open.clear();
        },
    };
}
