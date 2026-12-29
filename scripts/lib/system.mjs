// Loupe — a project's design system, measured: every copied page and everything that opens in it says
// what it is made of (system/pages/<page>.json), and those are put together here each time one of them
// is copied again. So it follows the app: after a save, a refresh, a build.
//
//   .loupe/system/found.json     what the app uses now
//   .loupe/system/changes.json   what came, went and changed, newest last
//   .loupe/system/pictures/      one of each component's looks
//   .loupe/system.json           the system people and agents write; Loupe fills in only what is empty,
//                                and names what it filled in under "auto" so that it can keep it current
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeFile, writeJson } from './cdp-connect.mjs';
const at = (root, ...p) => join(root, 'system', ...p);
const json = (f, d) => {
    try {
        return JSON.parse(readFileSync(f, 'utf8'));
    }
    catch {
        return d;
    }
};
const picture = (c) => `${createHash('sha1').update(`${c.name}|${c.sign}|${JSON.stringify(c.css)}`).digest('hex').slice(0, 14)}.png`;
export const pictureFile = (root, name) => /^[0-9a-f]{14}\.png$/.test(name) ? at(root, 'pictures', name) : null;
/** For the copy: a picture of each component's look that has none yet. `take(box)` answers a PNG. */
export async function pictures(root, look, take, most = 60) {
    let left = most;
    for (const c of look.components) {
        c.picture = picture(c);
        if (existsSync(at(root, 'pictures', c.picture)))
            continue;
        if (left-- <= 0 || c.box[2] < 4 || c.box[3] < 4) {
            delete c.picture;
            continue;
        }
        try {
            writeFile(at(root, 'pictures', c.picture), await take(c.box));
        }
        catch {
            delete c.picture;
        }
    }
    return look;
}
export const keepLook = (root, page, look) => writeJson(at(root, 'pages', `${page.id}.json`), { page: page.id, screen: page.screen, ...look });
export const readFound = (root) => json(at(root, 'found.json'), null);
export const readChanges = (root) => json(at(root, 'changes.json'), []);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const near = (a, b) => a.length === 7 &&
    b.length === 7 &&
    a !== b &&
    Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 9;
/** Everything measured, as one system. `ids`: the pages there are. */
export function gather(root, ids) {
    const dir = at(root, 'pages');
    const pages = existsSync(dir)
        ? readdirSync(dir)
            .filter((f) => f.endsWith('.json'))
            .map((f) => json(join(dir, f), null))
            .filter((p) => Boolean(p && ids.has(p.page)))
            .sort((a, b) => a.page.localeCompare(b.page))
        : [];
    // The same thing is on a page and behind its open menu: of one screen, the most seen at once counts.
    const sum = (key, more = () => ({})) => {
        const by = new Map();
        for (const p of pages) {
            for (const x of p[key]) {
                const val = x.value;
                const v = by.get(val) ??
                    { value: val, screens: new Map(), on: new Set(), ...more(x) };
                v.screens.set(p.screen, Math.max(v.screens.get(p.screen) ?? 0, x.n));
                v.on.add(p.page);
                by.set(val, v);
            }
        }
        return [...by.values()]
            .map(({ screens, on, ...v }) => ({
            ...v,
            uses: [...screens.values()].reduce((a, b) => a + b, 0),
            on: [...on],
        }))
            .sort((a, b) => b.uses - a.uses || String(a.value).localeCompare(String(b.value)));
    };
    const tokens = new Map();
    for (const p of pages) {
        for (const t of p.tokens)
            tokens.set(t.name, t);
    }
    const nameOf = new Map();
    for (const t of tokens.values()) {
        if (t.color && !nameOf.has(t.color))
            nameOf.set(t.color, t.name);
    }
    const colors = new Map();
    for (const c of sum('colors')) {
        const [role, value] = String(c.value).split(/ (.*)/);
        const v = colors.get(value) ?? {
            value,
            ...(nameOf.has(value) && { token: nameOf.get(value) }),
            as: {},
            uses: 0,
            on: new Set(),
        };
        v.as[role] = c.uses;
        v.uses += c.uses;
        for (const o of c.on)
            v.on.add(o);
        colors.set(value, v);
    }
    const shades = [...colors.values()]
        .map((c) => ({ ...c, on: [...c.on] }))
        .sort((a, b) => b.uses - a.uses || a.value.localeCompare(b.value));
    // A shade nobody would tell from another that is used more: most often a slip.
    for (const c of shades) {
        if (!c.token) {
            const like = shades.find((o) => o.uses > c.uses && near(c.value, o.value));
            if (like)
                c.like = like.value;
        }
    }
    const parts = new Map();
    for (const p of pages) {
        for (const c of p.components) {
            const v = parts.get(c.name) ?? {
                name: c.name,
                kind: c.kind,
                from: c.from,
                on: new Set(),
                within: new Set(),
                looks: new Map(),
            };
            if (c.file && !v.file) {
                v.file = c.file;
                if (c.line)
                    v.line = c.line;
            }
            v.on.add(p.page);
            if (c.within)
                v.within.add(c.within);
            const l = v.looks.get(c.sign) ?? {
                text: c.text,
                css: c.css,
                ...(c.disabled && { disabled: true }),
                on: new Set(),
                screens: new Map(),
            };
            if (c.picture && !l.picture && existsSync(at(root, 'pictures', c.picture))) {
                l.picture = c.picture;
            }
            l.on.add(p.page);
            l.screens.set(p.screen, Math.max(l.screens.get(p.screen) ?? 0, c.n));
            v.looks.set(c.sign, l);
            parts.set(c.name, v);
        }
    }
    const total = (m) => [...m.values()].reduce((a, b) => a + b, 0);
    const components = [...parts.values()]
        .map((v) => {
        const variants = [...v.looks.values()]
            .map(({ screens, on, ...l }) => ({ ...l, uses: total(screens), on: [...on] }))
            .sort((a, b) => b.uses - a.uses);
        return {
            name: v.name,
            kind: v.kind,
            from: v.from,
            ...(v.file && { file: v.file, ...(v.line && { line: v.line }) }),
            uses: variants.reduce((n, l) => n + l.uses, 0),
            on: [...v.on],
            within: [...v.within],
            holds: [],
            variants,
        };
    })
        .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
    for (const c of components) {
        for (const w of c.within)
            components.find((o) => o.name === w)?.holds.push(c.name);
    }
    const type = sum('type', (x) => ({ sample: x.sample, tag: x.tag }))
        .map(({ value, ...x }) => {
        const [family, size, weight, line, spacing] = String(value).split('|');
        return {
            family,
            size: Number(size),
            weight: Number(weight),
            line: line === 'normal' ? 'normal' : Number(line),
            spacing: Number(spacing),
            ...x,
        };
    })
        .sort((a, b) => b.size - a.size || b.uses - a.uses);
    const times = new Map();
    for (const p of pages) {
        for (const t of p.times)
            times.set(t.value, Math.max(times.get(t.value) ?? 0, t.n));
    }
    return {
        pages: pages.length,
        screens: new Set(pages.map((p) => p.screen)).size,
        tokens: [...tokens.values()],
        colors: shades,
        type,
        spacing: sum('spacing').sort((a, b) => Number(a.value) - Number(b.value)),
        radii: sum('radii').sort((a, b) => (parseFloat(String(a.value)) || 1e4) - (parseFloat(String(b.value)) || 1e4)),
        shadows: sum('shadows'),
        breakpoints: [...new Set(pages.flatMap((p) => p.breakpoints))].sort((a, b) => parseFloat(a) - parseFloat(b)),
        times: [...times].map(([value, uses]) => ({ value, uses })),
        components,
    };
}
/** What is different, in words: { added, gone, changed }. */
export function compare(was, now) {
    const added = [];
    const gone = [];
    const changed = [];
    const old = new Map(was.tokens.map((t) => [t.name, t]));
    const cur = new Map(now.tokens.map((t) => [t.name, t]));
    for (const t of now.tokens) {
        const o = old.get(t.name);
        if (!o)
            added.push(`${t.name}: ${t.value}`);
        else if (o.value !== t.value || o.dark !== t.dark) {
            changed.push(`${t.name}: ${o.value} is now ${t.value}${o.dark !== t.dark ? ` (dark: ${t.dark ?? 'none'})` : ''}`);
        }
    }
    for (const t of was.tokens) {
        if (!cur.has(t.name))
            gone.push(`${t.name}: ${t.value}`);
    }
    const both = (key, say, id = (x) => x.value) => {
        const a = new Set(was[key].map((x) => id(x)));
        const b = new Set(now[key].map((x) => id(x)));
        for (const x of now[key])
            if (!a.has(id(x)))
                added.push(say(x));
        for (const x of was[key])
            if (!b.has(id(x)))
                gone.push(say(x));
    };
    both('colors', (c) => `Colour ${c.token ? `${c.token} ` : ''}${c.value}`);
    both('type', (x) => `Type ${x.family} ${x.size} px, weight ${x.weight}`, (x) => [x.family, x.size, x.weight].join());
    both('radii', (x) => `Corner ${x.value}${x.value === 'full' ? '' : ' px'}`);
    both('shadows', (x) => `Shadow ${x.value}`);
    const parts = new Map(was.components.map((c) => [c.name, c]));
    for (const c of now.components) {
        const o = parts.get(c.name);
        if (!o)
            added.push(`Component ${c.name}`);
        else if (o.variants.length !== c.variants.length) {
            changed.push(`${c.name}: ${o.variants.length} ${o.variants.length === 1 ? 'look' : 'looks'}, now ${c.variants.length}`);
        }
    }
    for (const c of was.components) {
        if (!now.components.some((x) => x.name === c.name))
            gone.push(`Component ${c.name}`);
    }
    return {
        added: [...new Set(added)],
        gone: [...new Set(gone)],
        changed: [...new Set(changed)],
    };
}
// A value used once, or almost another one, is more often a slip than a part of the system: a review must
// still be able to say so, so it isn't written down as one.
const COMMON = (list, most, pick = (x) => x.value) => [
    ...new Set(list
        .filter((x) => !x.like && (x.token || x.uses > 1))
        .sort((a, b) => b.uses - a.uses)
        .slice(0, most)
        .map(pick)),
];
/** What the written system holds: of what was measured, what nobody wrote; of what was decided, all of it. */
export function fill(root, f, aims = []) {
    const file = join(root, 'system.json');
    const had = json(file, {});
    const auto = new Set(Array.isArray(had.auto) ? had.auto : []);
    const size = (a, b) => a - b;
    if (existsSync(file) && !Object.keys(had).length)
        return; // it can't be read: not ours to replace
    const holds = aims.filter((a) => a.state === 'decided' || (a.state === 'in the app' && a.kind === 'rule'));
    const to = (kind) => holds.filter((a) => a.kind === kind).map((a) => a.to);
    const numbers = (kind) => to(kind)
        .flatMap((v) => v.split(' '))
        .map(Number)
        .filter((n) => n > 0);
    const now = !f
        ? {}
        : {
            colors: COMMON(f.colors, 40),
            roles: Object.fromEntries(f.tokens
                .filter((t) => t.color)
                .slice(0, 60)
                .map((t) => [t.name.replace(/^--(color-)?/, ''), t.color])),
            spacing: [0, ...COMMON(f.spacing, 16)].sort(size),
            radii: COMMON(f.radii.filter((r) => typeof r.value === 'number'), 8).sort(size),
            fontSizes: COMMON(f.type, 14, (t) => t.size).sort(size),
            weights: COMMON(f.type, 6, (t) => t.weight).sort(size),
            shadows: COMMON(f.shadows, 6),
            components: Object.fromEntries(f.components.map((c) => [c.name, c.variants.slice(0, 8).map((v) => v.text).filter(Boolean)])),
        };
    const out = { ...had };
    const list = (k, v) => {
        if (v.length)
            out[k] = [...new Set([...(Array.isArray(out[k]) ? out[k] : []), ...v])];
        if (v.length && typeof v[0] === 'number')
            out[k].sort(size);
    };
    for (const [k, v] of Object.entries(now)) {
        if (auto.has(k) || had[k] === undefined) {
            out[k] = v;
            auto.add(k);
        }
    }
    if (auto.size)
        out.auto = [...auto];
    // A decision joins a list, whoever wrote that; it leaves with the decision, unless it was there before.
    const hadDecided = had.decided;
    const mine = hadDecided?.added ?? {};
    const before = (k) => {
        if (!auto.has(k) && mine[k] && Array.isArray(out[k])) {
            out[k] = out[k].filter((v) => !mine[k].includes(v));
        }
    };
    const added = {};
    const entries = {
        colors: to('colour').filter((v) => !v.startsWith('gradient')),
        spacing: numbers('spacing'),
        radii: numbers('corner'),
        fontSizes: numbers('type'),
        weights: numbers('weight'),
        shadows: to('shadow'),
    };
    for (const [k, v] of Object.entries(entries)) {
        before(k);
        const cur = Array.isArray(out[k]) ? out[k] : [];
        const fresh = v.filter((x) => !cur.includes(x));
        if (fresh.length) {
            if (!auto.has(k))
                added[k] = fresh;
            list(k, fresh);
        }
    }
    const rules = (Array.isArray(had.rules) ? had.rules : []).filter((r) => !r?.aim);
    const said = holds
        .filter((a) => a.kind === 'rule')
        .map((a) => ({
        rule: `${a.what}: ${a.to}`,
        source: `${a.id}, ${a.from === 'research' ? `research${a.source ? `, ${a.source}` : ''}` : 'the user'}`,
        aim: a.id,
    }));
    if (rules.length || said.length)
        out.rules = [...rules, ...said];
    else if (Array.isArray(had.rules))
        out.rules = [];
    const open = holds
        .filter((a) => a.state === 'decided' && a.kind !== 'rule')
        .map((a) => ({
        what: a.what,
        ...(a.was && { was: a.was }),
        to: a.to,
        ...(a.why && { why: a.why }),
    }));
    if (open.length) {
        out.decided = {
            note: 'agreed, and not in the app yet: the app is to follow these',
            changes: open,
            ...(Object.keys(added).length && { added }),
        };
    }
    else {
        delete out.decided;
    }
    if (JSON.stringify(out) !== JSON.stringify(had)) {
        writeJson(file, { ...out, updated: new Date().toISOString().slice(0, 10) });
    }
}
/** Put it together again. `ids`: the pages of the booklet. Answers what changed, or null. */
export function refreshSystem(root, ids) {
    const dir = at(root, 'pages');
    if (!existsSync(dir))
        return null;
    for (const f of readdirSync(dir)) {
        if (!ids.has(f.replace(/\.json$/, '')))
            rmSync(join(dir, f), { force: true });
    }
    const was = readFound(root);
    const now = gather(root, ids);
    const changes = readChanges(root);
    if (!now.pages)
        return null;
    let c = null;
    if (was) {
        c = compare(was, now);
        if (c.added.length + c.gone.length + c.changed.length) {
            changes.push({ at: new Date().toISOString(), ...c });
        }
        else {
            c = null;
        }
    }
    if (JSON.stringify(was) !== JSON.stringify(now)) {
        writeJson(at(root, 'found.json'), now);
    }
    if (c || !existsSync(at(root, 'changes.json'))) {
        writeJson(at(root, 'changes.json'), changes.slice(-200));
    }
    // Looks that are gone take their pictures with them.
    const used = new Set(now.components.flatMap((x) => x.variants.map((v) => v.picture)));
    const pics = at(root, 'pictures');
    if (existsSync(pics)) {
        for (const f of readdirSync(pics)) {
            if (!used.has(f))
                rmSync(join(pics, f), { force: true });
        }
    }
    return c;
}
/** The system in words, for the agent. */
export function tellSystem(root) {
    const f = readFound(root);
    if (!f)
        return '';
    const list = (t, xs) => xs.length ? `\n${t}\n${xs.map((x) => `  ${x}`).join('\n')}` : '';
    const where = (x) => `${x.uses} on ${x.on.length} ${x.on.length === 1 ? 'page' : 'pages'}`;
    const last = readChanges(root).at(-1);
    return [
        `Measured on ${f.screens} screens, ${f.pages} pages with what opens in them.`,
        list('Colours', f.colors
            .slice(0, 30)
            .map((c) => `${c.value.padEnd(10)}${(c.token ?? 'no name').padEnd(24)}${Object.keys(c.as).join(', ')}; ${where(c)}${c.like ? `; almost ${c.like}` : ''}`)),
        list('Type', f.type
            .slice(0, 24)
            .map((t) => `${t.family} ${t.size} px, weight ${t.weight}, line ${t.line}; ${where(t)}; "${t.sample}"`)),
        list('Spacing, px', [f.spacing.map((s) => `${s.value} (${s.uses})`).join(', ')]),
        list('Corners', [f.radii.map((s) => `${s.value} (${s.uses})`).join(', ')].filter(Boolean)),
        list('Shadows', f.shadows.slice(0, 8).map((s) => s.value)),
        list('Components', f.components.map((c) => `${c.name}: ${c.variants.length} ${c.variants.length === 1 ? 'look' : 'looks'}, ${where(c)}${c.file ? `, ${c.file}${c.line ? `:${c.line}` : ''}` : ''}${c.holds.length ? `; holds ${c.holds.join(', ')}` : ''}`)),
        last
            ? list(`Last change, ${last.at.slice(0, 16).replace('T', ' ')}`, [
                ...last.changed,
                ...last.added.map((x) => `new: ${x}`),
                ...last.gone.map((x) => `gone: ${x}`),
            ])
            : '',
    ]
        .filter(Boolean)
        .join('\n');
}
