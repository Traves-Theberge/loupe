// Loupe — where each page of the booklet is on its way into the code, .loupe/book/plan.json:
//
//   marked → redrawn → approved → asked → building → built
//
// Only what can't be read off the page itself is kept: when it was approved and as what, when the
// build was asked for and taken up, how near the app is, and when it matched. approved/<id>.html
// is the page as it was approved, theme.css written into it: what the code has to look like. A
// page changed after that is only "redrawn" again, so nothing is built that wasn't approved.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { beforeFile, hash, themeOf, themed as withTheme } from './book-checks.mjs';
import { findingsOn, settleFinding } from './book-findings.mjs';
import { at, fileOf, historyOf, keep, locked, original, placeOf, readBook, readMarks, readPage, takeFresh, tellEdits, withMarks, write, } from './book.mjs';
const now = () => new Date().toISOString();
export const approvedFile = (root, id) => at(root, 'approved', `${id}.html`);
export const freshFile = (root, id) => at(root, 'fresh', `${id}.html`);
export const readPlan = (root) => {
    try {
        const doc = JSON.parse(readFileSync(at(root, 'plan.json'), 'utf8'));
        return doc.pages ?? {};
    }
    catch {
        return {};
    }
};
const withPlan = (root, fn) => locked(root, () => {
    const pages = readPlan(root);
    const out = fn(pages);
    write(at(root, 'plan.json'), { pages });
    return out;
});
/** Page id → { state, match, at }: the first thing of the way that is not behind it. */
export function pathsOf(root, pages = readBook(root)?.pages ?? []) {
    const plan = readPlan(root);
    const theme = themeOf(root);
    const open = new Set(readMarks(root)
        .marks.filter((m) => m.status !== 'done')
        .map((m) => m.page));
    const out = {};
    const themed = theme && hash(theme);
    for (const { id } of pages) {
        const e = plan[id] ?? {};
        const holds = Boolean(e.approved && e.page === hash(readPage(root, id) ?? '') && (!themed || themed === e.theme));
        const state = open.has(id)
            ? 'marked'
            : holds
                ? e.read
                    ? 'building'
                    : e.asked
                        ? 'asked'
                        : 'approved'
                : historyOf(root, id).changed
                    ? 'redrawn'
                    : e.built
                        ? 'built'
                        : theme
                            ? 'themed'
                            : '';
        out[id] = {
            state,
            ...(holds && e.match ? { match: e.match } : {}),
            ...(state === 'built' ? { at: e.built } : {}),
            ...(e.check && !e.check.done ? { check: e.check.read ? 'being done' : 'asked' } : {}),
        };
    }
    return out;
}
/** Approved, and on its way: the app's new copy waits beside it, whatever it is. */
export const onItsWay = (root, id) => ['approved', 'asked', 'building'].includes(pathsOf(root, [{ id }])[id].state);
export function approve(root, id) {
    keep(root, id);
    keep(root, 'theme');
    const page = readPage(root, id);
    const theme = themeOf(root);
    if (page === null)
        throw new Error('No such page');
    if (!historyOf(root, id).changed && !theme)
        throw new Error('This page is as it is in the app');
    if (readMarks(root).marks.some((m) => m.page === id && m.status !== 'done')) {
        throw new Error('It still has open marks');
    }
    write(approvedFile(root, id), withTheme(root, page));
    withPlan(root, (p) => {
        p[id] = { approved: now(), page: hash(page), theme: theme ? hash(theme) : '' };
    });
}
export const takeBack = (root, id) => {
    withPlan(root, (p) => {
        delete p[id];
    });
    rmSync(approvedFile(root, id), { force: true });
};
/** Ask for the approved pages to be built; answers which. */
export const askBuild = (root) => {
    const paths = pathsOf(root);
    return withPlan(root, (p) => Object.keys(paths)
        .filter((id) => ['approved', 'asked'].includes(paths[id].state))
        .map((id) => {
        p[id].asked ??= now();
        return id;
    }));
};
export const askCheck = (root, id) => {
    withPlan(root, (p) => {
        p[id] = { ...p[id], check: { at: now() } };
    });
};
/** What was asked for and nobody took up yet: { build: [ids], check: [ids] }. Taking it says so. */
export const waitingFor = (root) => {
    const paths = pathsOf(root);
    const ids = Object.keys(paths);
    return {
        build: ids.filter((id) => paths[id].state === 'asked'),
        check: ids.filter((id) => paths[id].check === 'asked'),
    };
};
export function takeAsked(root, { all = false } = {}) {
    const got = waitingFor(root);
    const paths = pathsOf(root);
    if (all) {
        got.build = Object.keys(paths).filter((id) => ['asked', 'building'].includes(paths[id].state));
        got.check = Object.keys(paths).filter((id) => Boolean(paths[id].check));
    }
    if (got.build.length || got.check.length) {
        withPlan(root, (p) => {
            for (const id of got.build) {
                if (p[id])
                    p[id].read ??= now();
            }
            for (const id of got.check) {
                if (p[id]?.check)
                    p[id].check.read ??= now();
            }
        });
    }
    return got;
}
/** The agent builds what is approved, asked for in the booklet or in the chat. */
export const takeBuild = (root, only = null) => {
    const paths = pathsOf(root);
    const ids = Object.keys(paths).filter((id) => ['approved', 'asked', 'building'].includes(paths[id].state) &&
        (!only?.length || only.includes(id)));
    if (ids.length) {
        withPlan(root, (p) => {
            for (const id of ids) {
                p[id].asked ??= now();
                p[id].read ??= now();
            }
        });
    }
    return ids;
};
export const checked = (root, ids) => {
    withPlan(root, (p) => {
        for (const id of ids) {
            if (p[id]?.check)
                p[id].check.done = now();
        }
    });
};
/** How near the app is to a page: { progress 0–1, areas, size, copy } from lib/book-compare.mjs. */
export const noteMatch = (root, id, match) => {
    withPlan(root, (p) => {
        if (p[id]?.approved)
            p[id].match = { ...match, at: now() };
    });
};
/** It is in the app: the page is the app again, its marks and findings are settled. */
export function built(root, id) {
    if (!existsSync(freshFile(root, id)))
        return false;
    const was = original(root, id);
    if (!takeFresh(root, id, { built: true }))
        return false;
    if (was !== null)
        write(beforeFile(root, id), was); // for the check that follows
    const settled = withMarks(root, (doc) => doc.marks
        .filter((m) => m.page === id && m.status === 'done' && !m.built)
        .map((m) => Object.assign(m, { built: now() })));
    for (const m of settled) {
        if (m.from)
            settleFinding(root, m.from.run, m.from.id);
    }
    withPlan(root, (p) => {
        p[id] = { built: now() };
    });
    rmSync(approvedFile(root, id), { force: true });
    return true;
}
const slashes = (p) => p.replaceAll('\\', '/');
/** One page for whoever builds it: what it should look like, what changed and why, where it is written. */
export function brief(root, id, more = '') {
    const p = readBook(root)?.pages.find((x) => x.id === id);
    if (!p)
        throw new Error(`No such page: ${id}`);
    const marks = readMarks(root).marks.filter((m) => m.page === id && m.status === 'done' && !m.built);
    const edits = tellEdits(root, id);
    const theme = themeOf(root);
    return [
        `## ${p.name}`,
        `design:   ${slashes(approvedFile(root, id))}`,
        `original: /book/page/${id}?original=1`,
        `app:      ${p.url}${p.path?.length ? `, then open ${p.path.join(', then ')}` : ''}`,
        p.files?.length && `code:     ${p.files.join(', ')}`,
        theme &&
            `all pages: ${slashes(fileOf(root, 'theme'))} (empty it once its rules are in the code)`,
        ...marks.flatMap((m) => [
            `- ${m.id}: ${m.note}${placeOf(m.element) ? `  [${placeOf(m.element)}]` : ''}`,
            m.answer && `    on the page: ${m.answer}`,
        ]),
        ...edits.map((e) => `- by hand: ${e}`),
        more,
        !marks.length &&
            !edits.length &&
            '- redrawn without a mark: compare the design with the original',
    ]
        .filter(Boolean)
        .join('\n');
}
/** What the user pressed Build or Check for, said to whoever does it. */
export function tellAsked(root, { build, check }, say = 'book.mjs', more = () => '') {
    const pages = readBook(root)?.pages ?? [];
    const name = (id) => pages.find((p) => p.id === id);
    return [
        build.length &&
            `The user approved ${build.length === 1 ? 'this page' : `these ${build.length} pages`} and pressed Build:\n\n${build.map((id) => brief(root, id, more(root, id))).join('\n\n')}\n\nChange the project's own code until the app looks like each design, in its own patterns. Then: ${say} compare. It says what still differs; a page that matches is done.`,
        check.length &&
            `The user wants ${check.map((id) => `"${name(id).name}" (screen ${name(id).screen}, ${name(id).url})`).join(', ')} checked: review ${check.length === 1 ? 'it' : 'them'} with Loupe under that screen id. What you find shows on the page by itself.`,
    ]
        .filter(Boolean)
        .join('\n\n');
}
const NEXT = ['marked', 'redrawn', 'building', 'asked', 'approved', 'built'];
/**
 * The booklet for the side panels: its screens, how many pages are being built, the marks still
 * open, and each screen with where it stands and the page to open for it. Null when there is none.
 */
export function bookSummary(root) {
    const pages = root ? readBook(root)?.pages : null;
    if (!root || !pages?.length)
        return null;
    const marks = readMarks(root).marks.filter((m) => m.status !== 'done');
    const found = findingsOn(root);
    const paths = pathsOf(root, pages);
    const leaves = new Map();
    for (const p of pages) {
        const key = `${p.group}\n${p.title ?? p.name}`;
        const was = leaves.get(key);
        const state = NEXT.includes(paths[p.id].state) ? paths[p.id].state : '';
        const l = was ?? {
            page: p.id,
            name: p.title ?? p.name,
            group: p.group ?? '',
            state: '',
            marks: 0,
            found: 0,
        };
        const here = found.filter((f) => f.page === p.id).length;
        // It opens at what comes next on it.
        if (state && (!l.state || NEXT.indexOf(state) < NEXT.indexOf(l.state))) {
            Object.assign(l, { page: p.id, state, progress: paths[p.id].match?.progress ?? null });
        }
        else if (here && !l.state && !l.found) {
            l.page = p.id;
        }
        l.marks += marks.filter((m) => m.page === p.id).length;
        l.found += here;
        leaves.set(key, l);
    }
    return {
        building: Object.values(paths).filter((x) => ['asked', 'building'].includes(x.state)).length,
        screens: leaves.size,
        marks: marks.length,
        pages: [...leaves.values()],
    };
}
