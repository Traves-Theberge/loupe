#!/usr/bin/env node
// Loupe — see everything, not just what fits on the first screen.
//
//   node scripts/scroll.mjs list [--json out.json] [--port 9222] [--page TEXT] [--viewport WxH]
//       Every scrollable area on screen — the document and each inner panel,
//       vertical and horizontal — with its visible size, total size and how
//       much is hidden. Apps often scroll inside panels (chat logs, settings,
//       tables), which a plain screenshot never shows. Prints JSON; with
//       --json (or a positional out.json) also writes it.
//   node scripts/scroll.mjs capture <out-prefix> [--max 12] [--json out.json] [--port] [--page] [--viewport WxH]
//       For the document and each scrollable area: scroll from the top in
//       steps of one visible height (with a little overlap), wait for lazy
//       content to load, capture each step as <out-prefix>-<area>-<n>.png
//       (n = 01, 02 …), then put every scroll position back where it was.
//       Horizontal scrollers are captured left → right. --max caps steps per area.
//       Pipeline name: <run>/shots/<screen-id>-scroll-<width> as the prefix.
// Read-only apart from scrolling. --help prints this; usage errors exit 2.
import { args, capture, connect, emulate, heldSize, helpOrUsage, jsonOut, main, requireNode22, target, usageError, wait, writeFile, writeJson, } from './lib/cdp-connect.mjs';
requireNode22();
const usage = 'usage: scroll.mjs list [--json out.json] | capture <out-prefix> [--max 12] [--json out.json]   [--port N] [--page TEXT] [--viewport WxH]';
const a = args();
helpOrUsage(a, usage);
await main(async () => {
    const { port, pageMatch } = target(a);
    const viewport = a.flag('viewport', process.env.LOUPE_VIEWPORT ?? '');
    const max = Number(a.flag('max', 12));
    const out = jsonOut(a);
    const [cmd, prefix] = a.argv;
    if (!['list', 'capture'].includes(cmd ?? ''))
        usageError(usage, cmd ? `unknown command "${cmd}"` : '');
    if (cmd === 'capture' && !prefix)
        usageError(usage, 'capture needs an output prefix');
    const conn = await connect({ port, pageMatch });
    const emu = viewport ? await emulate(conn, viewport) : null;
    try {
        await wait(100);
        const areas = await conn.evaluate(`(${findScrollables.toString()})()`);
        const size = viewport || heldSize(conn) || (await conn.evaluate('innerWidth + "x" + innerHeight'));
        let result;
        if (cmd === 'list') {
            result = {
                url: await conn.evaluate('location.href'),
                viewport: size,
                areas: areas.map(({ key: _key, ...x }) => x),
            };
            await conn.evaluate(`(${restorePositions.toString()})([])`);
        }
        else {
            const saved = await conn.evaluate(`(${savePositions.toString()})(${JSON.stringify(areas.map((x) => x.key))})`);
            const shots = [];
            try {
                for (const ar of areas) {
                    const vertical = ar.hiddenY > 0;
                    const steps = Math.min(max, Math.ceil((vertical ? ar.totalH : ar.totalW) / Math.max(1, (vertical ? ar.visibleH : ar.visibleW) * 0.9)));
                    for (let i = 0; i < steps; i++) {
                        const pos = await conn.evaluate(`(${scrollStep.toString()})(${JSON.stringify(ar.key)}, ${i}, ${vertical})`);
                        await wait(350); // lazy content, sticky headers, transitions
                        const clip = ar.key === 'document'
                            ? undefined
                            : { x: ar.box.x, y: ar.box.y, width: ar.box.w, height: ar.box.h, scale: 1 };
                        const png = await capture(conn, clip ? { clip } : {});
                        const file = `${prefix}-${ar.name}-${String(i + 1).padStart(2, '0')}.png`;
                        writeFile(file, png);
                        shots.push({ area: ar.name, step: i + 1, of: steps, at: pos, file });
                        if (pos.end)
                            break;
                    }
                }
            }
            finally {
                await conn.evaluate(`(${restorePositions.toString()})(${JSON.stringify(saved)})`);
            }
            result = {
                url: await conn.evaluate('location.href'),
                viewport: size,
                areas: areas.map(({ key: _key, ...x }) => x),
                shots,
            };
        }
        if (out)
            writeJson(out, result);
        console.log(JSON.stringify(result, null, 1));
    }
    finally {
        if (emu)
            await emu.release().catch(() => { });
        conn.close();
    }
});
// Runs in the page: the document plus every visible element that scrolls.
function findScrollables() {
    const path = (el) => {
        const b = [];
        for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) {
            let s = e.tagName.toLowerCase();
            if (e.id) {
                b.unshift(s + '#' + e.id);
                break;
            }
            const c = (e.getAttribute('class') || '')
                .split(/\s+/)
                .filter((x) => x && !/[:[\]/]/.test(x))
                .slice(0, 2);
            if (c.length)
                s += '.' + c.join('.');
            b.unshift(s);
        }
        return b.join(' > ');
    };
    const out = [];
    const doc = document.scrollingElement || document.documentElement;
    if (doc.scrollHeight > innerHeight + 4 || doc.scrollWidth > innerWidth + 4) {
        out.push({
            key: 'document',
            name: 'page',
            selector: 'document',
            visibleH: innerHeight,
            totalH: doc.scrollHeight,
            visibleW: innerWidth,
            totalW: doc.scrollWidth,
            hiddenY: Math.max(0, doc.scrollHeight - innerHeight),
            hiddenX: Math.max(0, doc.scrollWidth - innerWidth),
            box: { x: 0, y: 0, w: innerWidth, h: innerHeight },
        });
    }
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        const sy = /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4;
        const sx = /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 4;
        if (!sy && !sx)
            continue;
        const r = el.getBoundingClientRect();
        if (r.width < 40 || r.height < 40 || r.bottom < 0 || r.top > innerHeight)
            continue;
        const key = `loupe-scroll-${n++}`;
        el.setAttribute('data-loupe-scroll', key);
        // Its id first: a heading can change with the state, and before and after could not be paired.
        const label = (/^[a-z][\w-]{1,30}$/i.test(el.id) && !/\d{3}|^radix|^headlessui/.test(el.id) ? el.id : '') ||
            el.getAttribute('aria-label') ||
            el.querySelector('h1,h2,h3,[role=heading]')?.textContent?.trim().slice(0, 24) ||
            `area${n}`;
        let name = label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || `area${n}`;
        // Two panels with the same heading still get their own files.
        if (out.some((o) => o.name === name))
            name += `-${n}`;
        out.push({
            key,
            name,
            selector: path(el),
            visibleH: el.clientHeight,
            totalH: el.scrollHeight,
            visibleW: el.clientWidth,
            totalW: el.scrollWidth,
            hiddenY: sy ? el.scrollHeight - el.clientHeight : 0,
            hiddenX: sx ? el.scrollWidth - el.clientWidth : 0,
            box: {
                x: Math.max(0, r.left),
                y: Math.max(0, r.top),
                w: Math.min(r.width, innerWidth - Math.max(0, r.left)),
                h: Math.min(r.height, innerHeight - Math.max(0, r.top)),
            },
        });
    }
    return out;
}
function savePositions(keys) {
    return keys.map((k) => {
        const el = k === 'document'
            ? document.scrollingElement || document.documentElement
            : document.querySelector(`[data-loupe-scroll="${k}"]`);
        return { k, top: el?.scrollTop ?? 0, left: el?.scrollLeft ?? 0 };
    });
}
function scrollStep(key, i, vertical) {
    const el = key === 'document'
        ? document.scrollingElement || document.documentElement
        : document.querySelector(`[data-loupe-scroll="${key}"]`);
    if (!el)
        return { end: true };
    const view = key === 'document'
        ? vertical
            ? innerHeight
            : innerWidth
        : vertical
            ? el.clientHeight
            : el.clientWidth;
    const step = Math.round(view * 0.9);
    if (vertical)
        el.scrollTop = i * step;
    else
        el.scrollLeft = i * step;
    const pos = vertical ? el.scrollTop : el.scrollLeft;
    const maxPos = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    return { pos: Math.round(pos), max: Math.round(maxPos), end: pos >= maxPos - 2 };
}
function restorePositions(saved) {
    for (const s of saved) {
        const el = s.k === 'document'
            ? document.scrollingElement || document.documentElement
            : document.querySelector(`[data-loupe-scroll="${s.k}"]`);
        if (el) {
            el.scrollTop = s.top;
            el.scrollLeft = s.left;
        }
    }
    for (const el of document.querySelectorAll('[data-loupe-scroll]')) {
        el.removeAttribute('data-loupe-scroll');
    }
}
