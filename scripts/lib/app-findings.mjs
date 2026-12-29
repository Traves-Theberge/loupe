// Loupe — what the runs in .loupe say about each screen of the app: when it was last
// reviewed, and what is still open. Files only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readApp } from './app-list.mjs';
const readJson = (p) => {
    try {
        return JSON.parse(readFileSync(p, 'utf8'));
    }
    catch {
        return null;
    }
};
const at = (p) => {
    try {
        return statSync(p).mtimeMs;
    }
    catch {
        return 0;
    }
};
const RANK = ['high', 'medium', 'low'];
const rank = (f) => f.severity && RANK.includes(f.severity) ? RANK.indexOf(f.severity) : 3;
const runIds = (loupe) => {
    try {
        return readdirSync(join(loupe, 'runs'), { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort()
            .reverse();
    }
    catch {
        return [];
    }
};
/** Changes when a run's findings or the user's answers do. */
export const reviewStamp = (loupe) => runIds(loupe)
    .map((r) => `${r}:${at(join(loupe, 'runs', r, 'findings.json'))}:${at(join(loupe, 'runs', r, 'feedback.json'))}`)
    .join('|');
const dateOf = (id, run, doc) => {
    const said = [run.updated, run.created, doc.created].find((v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)));
    if (said)
        return said;
    const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(id);
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00` : null;
};
/** The listed screens a run's screen is: by id, else by address. */
export function listedAs(screen, app) {
    const same = app.screens.filter((s) => s.id === screen?.id);
    if (same.length || typeof screen?.route !== 'string' || !app.url)
        return same;
    const route = screen.route
        .replace(/^route:\s*/, '')
        .replace(/^hash:\/?(?=\/)/, '#')
        .replace(/^hash:/, '#/');
    let url = null;
    try {
        url = new URL(route, app.url).href;
    }
    catch { }
    return app.screens.filter((s) => s.url === url);
}
/**
 * Map of screen id → { at, run, open: [{ id, run, title, severity }] }, for the screens that
 * were reviewed. The newest full review of a screen says what is open on it; a later run that
 * fixed one thing only adds its own, as it didn't look at the rest.
 */
export function reviewsOf(loupe, app) {
    const out = new Map();
    for (const id of runIds(loupe)) {
        const dir = join(loupe, 'runs', id);
        const doc = readJson(join(dir, 'findings.json'));
        if (!Array.isArray(doc?.screens))
            continue;
        const run = (readJson(join(dir, 'run.json')) ?? {});
        const verdicts = readJson(join(dir, 'feedback.json'))?.verdicts ?? {};
        const partial = (run.mode ?? doc.mode) === 'fix';
        for (const screen of doc.screens) {
            for (const { id: listed } of listedAs(screen, app)) {
                const r = out.get(listed) ?? {
                    at: dateOf(id, run, doc),
                    run: id,
                    open: [],
                    settledBy: null,
                };
                out.set(listed, r);
                if (r.settledBy && r.settledBy !== id)
                    continue;
                for (const f of Array.isArray(doc.findings) ? doc.findings : []) {
                    if (f?.screen !== screen.id ||
                        !['open', 'approved', undefined].includes(f.status) ||
                        verdicts[f.id]?.decision === 'deny') {
                        continue;
                    }
                    if (!r.open.some((o) => o.run === id && o.id === f.id)) {
                        r.open.push({
                            id: String(f.id),
                            run: id,
                            title: String(f.title ?? ''),
                            severity: f.severity,
                        });
                    }
                }
                if (!partial)
                    r.settledBy = id;
            }
        }
    }
    for (const r of out.values()) {
        delete r.settledBy;
        r.open.sort((a, b) => rank(a) - rank(b));
    }
    return out;
}
/** The whole app in a few numbers, for the side panels; null when the project has no list of its own. */
export function appSummary(loupe) {
    const app = loupe ? readApp(dirname(loupe)) : null;
    if (!app?.screens.length)
        return null;
    const seen = reviewsOf(loupe, app);
    const found = app.screens
        .filter((s) => seen.get(s.id)?.open.length)
        .map((s) => {
        const r = seen.get(s.id);
        return {
            id: s.id,
            name: `${s.group} › ${s.name}`,
            run: r.open[0].run,
            open: r.open.length,
            worst: r.open[0].severity,
        };
    });
    return {
        name: app.name,
        listed: app.screens.length,
        reviewed: seen.size,
        open: found.reduce((n, s) => n + s.open, 0),
        screens: found
            .sort((a, b) => rank({ severity: a.worst }) - rank({ severity: b.worst }) || b.open - a.open)
            .slice(0, 8),
    };
}
