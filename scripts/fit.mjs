#!/usr/bin/env node
// Loupe — does the screen fit this size? Read-only, on the page as it is now.
//
//   node scripts/fit.mjs [--viewport WxH] [--json out.json] [--port N] [--page TEXT]
//       What doesn't fit, at the held or given size (or the window's own):
//         past-edge         an element running past the left or right edge (outermost
//                           only; not inside an area that scrolls or clips on purpose),
//                           with the likely cause — a grid track, a row that won't wrap,
//                           nowrap text, a table, a fixed width
//         page-widened      the page wider than the emulated width: innerWidth or the
//                           document's scroll width past it (a tab strip that makes a
//                           390px page 855px wide)
//         clipped           content cut off sideways: overflow hidden or clip, more
//                           inside, and no text-overflow ellipsis (not a picture you pan and zoom)
//         dialog-too-big    a dialog or sheet taller or wider than the window
//         dialog-footer-unreachable  a footer button that stays off screen even after
//                           scrolling it into view (its Save is out of reach)
//         truncated         text cut with an ellipsis or line clamp (sub-pixel too), and
//                           whether the rest can be read: a title, tooltip or aria-label,
//                           a control it sits in that opens (aria-expanded / aria-haspopup)
//                           or a link, or a control in its own row that shows it (About,
//                           details, eye, expand…) — those are info; nothing is medium.
//                           All are counted (`truncated.total`); up to 30 listed, the
//                           unrevealed first
//         covered           a control or text under a fixed or sticky bar at the end
//                           of the scroll where it can't be scrolled out from under
//       Skips aria-hidden and decorative elements and sr-only text, and tooltips
//       (role=tooltip, [data-slot*=tooltip], their popper wrappers) — never a bar.
//   node scripts/fit.mjs --tooltips [--max 24] [--viewport WxH] [--json out.json]
//       Hovers each tooltip trigger with the mouse (real input, then a pointermove of
//       pointerType mouse), the ones nearest the edges first: Radix
//       [data-slot=tooltip-trigger] / [data-radix-popper-content-wrapper], role=tooltip,
//       aria-describedby targets, [data-tooltip] / [data-tip]. Reports a tooltip
//       outside the window (tooltip-off-screen), clipped inside its own box
//       (tooltip-clipped), over 300 characters (tooltip-long), or that never opened;
//       native `title` attributes are listed as info (native-title). Only moves the
//       pointer, and presses Escape only while a tooltip it opened is still up. Each
//       tooltip is closed after its probe — the mouse leaves, pointerleave and blur on
//       the trigger, then Escape — and one still mounted for an exit animation a hidden
//       window never plays gets the animationend it waits for (`closed` counts them).
//   node scripts/fit.mjs sweep <run-dir> <screen-id> [--sizes 390x844,…] [--skip tooltips,controls] [--max N]
//       Every check at every size, for the screen as it is now: fit, tooltips and
//       controls at each of the profile's viewports.sizes (run.json's first; default
//       390x844 768x1024 1280x800 1280x640 1440x900), writing
//       <run>/fit-<screen-id>-<w>.json, tooltips-… and controls-… (<w> is the width;
//       a second size at a width already used is named WxH, e.g. 1280x640). A size held
//       by `cdp viewport` is released for the sweep and held again after.
//       Reload: at each size, after the viewport is set, the page is reloaded and left to
//       settle before anything is measured — so JavaScript that reads the width once or
//       on a matchMedia change (a hidden window fires none) lays out for that size — then
//       reloaded once more at the window's own size, with its URL and scroll put back.
//       On by default when the window is hidden (and no dialog is open, which a reload
//       would close); --reload forces it, --no-reload turns it off. The summary says which.
//   Output: JSON on stdout (sweep: one summary); --json also writes it. Every finding
//   is { kind, severity (high|medium|low|info), rubric, selector, name, detail,
//   measured } — the selector resolves with `cdp mark`. Exit 0 always (a check that
//   finds things is not a failure); 1 on errors, 2 on usage.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoupeError, NEXT_FRAME, PAGE_HELPERS, args, capture, connect, emulate, fontsReady, heldSize, helpOrUsage, holdViewport, holderFor, isHidden, jsonOut, loadProfile, loaded, main, neverPattern, parseSize, profileSizes, releaseHolders, requireNode22, restoreScrolled, scrolledNow, settle, sizeKey, target, usageError, wait, writeJson, } from './lib/cdp-connect.mjs';
import { errorMessage } from './lib/types.mjs';
import { runControls } from './controls.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const usage = `usage: fit.mjs [--viewport WxH] [--json out.json]
       fit.mjs --tooltips [--max 24] [--viewport WxH] [--json out.json]
       fit.mjs sweep <run-dir> <screen-id> [--sizes 390x844,…] [--skip tooltips,controls] [--max N] [--reload | --no-reload]
       [--port N] [--page TEXT]   (--help for details)`;
// Transitions and animations off while measuring, so a box is read at its end state.
export const NO_MOTION = `(() => { if (document.getElementById('loupe-still')) return; const s = document.createElement('style'); s.id = 'loupe-still'; s.textContent = '*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }'; document.head.append(s) })()`;
export const MOTION_BACK = `document.getElementById('loupe-still')?.remove()`;
// The size the page is at: given, held, or the window's own.
async function sizeNow(conn, given) {
    const s = given || heldSize(conn);
    if (s)
        return parseSize(s);
    const [w, h] = await conn.evaluate('[innerWidth, innerHeight]');
    return [w, h];
}
// ------------------------------------------------------------------ fit
// Runs in the page (with PAGE_HELPERS and the scroll helpers): what doesn't fit at W×H.
export function fitPage(W, H) {
    W = W || document.documentElement.clientWidth;
    H = H || innerHeight;
    const out = [];
    const de = document.documentElement;
    const text = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
    const nameOf = (el) => (el.getAttribute('aria-label') || el.getAttribute('placeholder') || text(el) || el.tagName.toLowerCase()).slice(0, 60);
    const px = Math.round;
    const srOnly = (el, cs) => /^rect\(0(px)?,? ?0(px)?,? ?0(px)?,? ?0(px)?\)$/.test(cs.clip) ||
        cs.clipPath === 'inset(50%)' ||
        ((cs.position === 'absolute' || cs.position === 'fixed') &&
            el.offsetWidth <= 1 &&
            el.offsetHeight <= 1) ||
        el.classList.contains('sr-only') ||
        el.classList.contains('visually-hidden');
    const DIALOG = '[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true],[data-slot=sheet-content],[data-slot=drawer-content],[data-slot=dialog-content]';
    const TIP = '[role=tooltip],[data-slot*=tooltip]:not([data-slot*=trigger]),[data-radix-tooltip-content],[data-radix-popper-content-wrapper]:has(> [role=tooltip],> [data-slot*=tooltip-content])';
    const POPPER = '[data-radix-popper-content-wrapper]';
    // Every rendered element worth judging, in document order; hidden subtrees skipped whole.
    const els = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
        acceptNode(node) {
            const el = node;
            if (el.id === 'loupe-overlay' || el.id === 'loupe-still')
                return NodeFilter.FILTER_REJECT;
            // Tooltips are popups, not layout: one a probe left mounted (its exit animation never ends on a hidden window) is not a bar or content.
            if (el.matches(TIP))
                return NodeFilter.FILTER_REJECT;
            if (el.ownerSVGElement || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META'].includes(el.tagName)) {
                return NodeFilter.FILTER_REJECT;
            }
            if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden') || el.inert) {
                return NodeFilter.FILTER_REJECT;
            }
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || Number(cs.opacity) === 0 || srOnly(el, cs))
                return NodeFilter.FILTER_REJECT;
            if (cs.visibility === 'hidden')
                return NodeFilter.FILTER_SKIP;
            if (['presentation', 'none'].includes(el.getAttribute('role') ?? '') && !text(el))
                return NodeFilter.FILTER_SKIP;
            if (el.tagName === 'IMG' && el.getAttribute('alt') === '')
                return NodeFilter.FILTER_SKIP;
            return NodeFilter.FILTER_ACCEPT;
        },
    });
    for (let el = walker.nextNode(); el; el = walker.nextNode())
        els.push(el);
    const styleOf = new Map(els.map((el) => [el, getComputedStyle(el)]));
    const cs = (el) => styleOf.get(el) ?? getComputedStyle(el);
    // ---- past an edge (outermost; inside a clipping or scrolling area is that area's business)
    const past = [];
    for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1)
            continue;
        // A fixed element follows the layout viewport: on a widened page it stretches with it (a symptom, not a cause).
        let fixed = false;
        for (let a = el; a && a !== de; a = a.parentElement) {
            if (cs(a).position === 'fixed') {
                fixed = true;
                break;
            }
        }
        const edgeAt = fixed ? Math.max(W, innerWidth) : W;
        // Past the right edge, partly or wholly (in the flow, that widens the page); past the left, only partly —
        // something wholly off to the left is parked there on purpose (a skip link) and can't be scrolled to.
        const right = r.right > edgeAt + 1 && (r.left < edgeAt - 1 || !fixed);
        const left = r.left < -1 && r.right > 1;
        if (!right && !left)
            continue;
        let held = false;
        for (let a = el.parentElement; a && a !== document.body && a !== de; a = a.parentElement) {
            if (cs(a).overflowX !== 'visible') {
                held = true;
                break;
            }
        }
        if (!held)
            past.push({ el, r, edge: right ? 'right' : 'left', fixed });
    }
    const pastSet = new Set(past.map((p) => p.el));
    const outer = past.filter((p) => {
        for (let a = p.el.parentElement; a; a = a.parentElement)
            if (pastSet.has(a))
                return false;
        return true;
    });
    // Siblings past the edge together are one problem: their parent's row or track.
    const byParent = new Map();
    for (const p of outer) {
        const k = p.el.parentElement;
        byParent.set(k, [...(byParent.get(k) ?? []), p]);
    }
    const why = (el) => {
        const p = el.parentElement;
        const pc = p ? getComputedStyle(p) : null;
        const c = getComputedStyle(el);
        if (pc && pc.display.includes('grid')) {
            const tracks = pc.gridTemplateColumns.split(' ').map(parseFloat).filter((n) => !Number.isNaN(n));
            const sum = tracks.reduce((s, n) => s + n, 0) + (tracks.length - 1) * (parseFloat(pc.columnGap) || 0);
            if (sum > p.clientWidth + 1) {
                return `grid track (${pc.gridTemplateColumns}) wider than its ${p.clientWidth}px container — size it minmax(0, 1fr) so the child shrinks`;
            }
        }
        if (pc && pc.display.includes('flex') && pc.flexWrap === 'nowrap' && p.scrollWidth > p.clientWidth + 1) {
            return 'a flex row that neither wraps nor scrolls — let it wrap, scroll (overflow-x: auto) or collapse';
        }
        if (el.tagName === 'TABLE' || el.querySelector?.('table')) {
            return 'a table wider than its container — wrap it in an overflow-x: auto box, or stack its rows at this size';
        }
        if (/nowrap|pre/.test(c.whiteSpace))
            return 'white-space: nowrap on long content';
        if (parseFloat(c.minWidth) > W)
            return `min-width ${c.minWidth}`;
        if (/px$/.test(c.width) && parseFloat(c.width) > W)
            return `a fixed width (${c.width})`;
        return '';
    };
    const groups = [];
    for (const [parent, list] of byParent) {
        const widest = list.reduce((a, b) => (b.r.right > a.r.right ? b : a));
        const many = list.length > 1 && parent && parent !== document.body;
        const el = many ? parent : widest.el;
        groups.push({ el, right: widest.r.right, edge: widest.edge, fixed: widest.fixed });
        const by = widest.edge === 'right' ? widest.r.right - W : -widest.r.left;
        const cause = why(widest.el);
        out.push({
            kind: 'past-edge',
            severity: 'high',
            rubric: 'R6',
            selector: selectorFor(el),
            name: nameOf(el),
            detail: `${many ? `${list.length} children run` : 'runs'} ${px(by)}px past the ${widest.edge} edge of a ${W}px window${cause ? ` — ${cause}` : ''}`,
            measured: {
                edge: widest.edge,
                by: px(by),
                right: px(widest.r.right),
                width: px(widest.r.width),
                ...(many ? { children: list.length, widest: selectorFor(widest.el) } : {}),
            },
        });
    }
    // ---- the page itself wider than the window
    const sw = de.scrollWidth;
    if (innerWidth > W + 1 || sw > W + 1) {
        let culprit = groups
            .filter((g) => g.edge === 'right' && !g.fixed)
            .sort((a, b) => b.right - a.right)[0];
        // Nothing visible runs past? Then something skipped above does — often an aria-hidden decoration.
        if (!culprit) {
            for (const el of document.body.querySelectorAll('*')) {
                const r = el.getBoundingClientRect();
                if (r.right > W + 1 &&
                    getComputedStyle(el).position !== 'fixed' &&
                    (!culprit || r.right > culprit.right) &&
                    !(culprit && culprit.el.contains(el))) {
                    culprit = { el, right: r.right };
                }
            }
        }
        out.push({
            kind: 'page-widened',
            severity: 'high',
            rubric: 'R7',
            selector: culprit ? selectorFor(culprit.el) : 'html',
            name: culprit ? nameOf(culprit.el) : 'the page',
            detail: `the page is ${Math.max(innerWidth, sw)}px wide at a ${W}px window${culprit ? ` — widest: ${nameOf(culprit.el)} (to ${px(culprit.right)}px)` : ''}; on a phone it zooms out or scrolls sideways`,
            measured: { emulated: W, innerWidth, scrollWidth: sw, clientWidth: de.clientWidth },
        });
    }
    // ---- content clipped sideways
    for (const el of els) {
        const c = cs(el);
        if (!['hidden', 'clip'].includes(c.overflowX) || el.clientWidth <= 40)
            continue;
        if (el.scrollWidth <= el.clientWidth + 1 ||
            c.textOverflow === 'ellipsis' ||
            (c.webkitLineClamp && c.webkitLineClamp !== 'none') ||
            c.scrollSnapType !== 'none') {
            continue;
        }
        if (el.matches(DIALOG) || el.closest('[data-radix-popper-content-wrapper],[role=tooltip]'))
            continue;
        // A picture, map or canvas you pan and zoom is cropped on purpose: its cursor says so, and its content is placed with a transform.
        if (/grab|zoom|move|crosshair/.test(c.cursor) && [...el.children].some((k) => cs(k).transform !== 'none'))
            continue;
        out.push({
            kind: 'clipped',
            severity: 'medium',
            rubric: 'R6',
            selector: selectorFor(el),
            name: nameOf(el),
            detail: `${el.scrollWidth - el.clientWidth}px of its content is cut off sideways (overflow-x: ${c.overflowX}, no ellipsis) — wrap it, let it scroll, or truncate with an ellipsis and a way to read the rest`,
            measured: { content: el.scrollWidth, box: el.clientWidth },
        });
    }
    // ---- truncated text, and whether the rest can be read
    // Every truncation is found (no early cap, which made counts differ by size as rows moved in
    // and out of the first 30), nested ones once, a sub-pixel overflow that still shows an ellipsis
    // included; the ones nothing reveals are listed first, up to 30.
    const CLICK = 'a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],summary,[aria-expanded],[aria-haspopup]';
    const REVEALS = /\b(about|details?|info|more|expand|show|view|open|read|full|preview|eye|peek|see)\b/i;
    const tagOf = (b) => (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim();
    // The row a truncated label sits in: a list item, table row, option or card — or the nearest
    // few ancestors that are still row-sized.
    const rowOf = (el) => {
        const er = el.getBoundingClientRect();
        const known = el.closest('li,tr,[role=row],[role=listitem],[role=option],[role=treeitem],[role=gridcell],[role=article]');
        if (known && known.getBoundingClientRect().height <= Math.max(160, er.height * 4))
            return known;
        let row = el;
        for (let a = el.parentElement, i = 0; a && a !== document.body && i < 4; a = a.parentElement, i++) {
            if (a.getBoundingClientRect().height > Math.max(72, er.height * 3))
                break;
            row = a;
        }
        return row;
    };
    const cutEls = [];
    for (const el of els) {
        const c = cs(el);
        let ell = c.textOverflow === 'ellipsis' && c.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
        if (!ell && c.textOverflow === 'ellipsis' && c.overflowX !== 'visible' && el.clientWidth > 0 && el.firstChild) {
            // scrollWidth is whole pixels: text half a pixel too wide is cut with an ellipsis but reads as fitting.
            const range = document.createRange();
            range.selectNodeContents(el);
            const inner = el.clientWidth - (parseFloat(c.paddingLeft) || 0) - (parseFloat(c.paddingRight) || 0);
            ell = range.getBoundingClientRect().width > inner + 0.5;
        }
        const clamp = Boolean(c.webkitLineClamp && c.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 1);
        if (!ell && !clamp)
            continue;
        if (cutEls.some((o) => o.el.contains(el)))
            continue;
        cutEls.push({ el, ell });
    }
    const cuts = cutEls.map(({ el, ell }) => {
        const full = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const row = rowOf(el);
        const within = (a) => Boolean(a && (a === row || row.contains(a)));
        const ups = [];
        for (let a = el; within(a); a = a.parentElement)
            ups.push(a);
        // A title or tooltip only helps when it holds the text that is cut.
        const flat = (t) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const says = (t) => flat(t).includes(flat(full));
        const titled = ups.find((a) => says(a.getAttribute('title')));
        const other = !titled && ups.find((a) => flat(a.getAttribute('title')));
        const tipped = el.closest('[data-slot=tooltip-trigger],[data-radix-tooltip-trigger],[data-tooltip],[data-tip],[aria-describedby]');
        const tipText = tipped &&
            (tipped.getAttribute('data-tooltip') ||
                tipped.getAttribute('data-tip') ||
                (tipped.getAttribute('aria-describedby') || '')
                    .split(/\s+/)
                    .map((id) => document.getElementById(id)?.textContent ?? '')
                    .join(' ')
                    .trim());
        // Its words may only be in the page once it opens: then it gets the benefit of the doubt.
        const tip = tipped && (!tipText || says(tipText)) ? tipped : null;
        const label = el.closest('[aria-label]')?.getAttribute('aria-label') ?? '';
        // The label itself (or what it sits in, inside the row) opens something: a disclosure, a popup, a link.
        const opener = ups.find((a) => a.matches('[aria-expanded],[aria-haspopup]') || a.matches('a[href],[role=link]'));
        // Its own row has a control that shows the rest: an About / details / eye / expand button.
        const rowControl = opener
            ? null
            : [...row.querySelectorAll(CLICK)].find((b) => !b.contains(el) &&
                !el.contains(b) &&
                b.getBoundingClientRect().width > 0 &&
                (b.matches('[aria-expanded],[aria-haspopup],[aria-controls]') || REVEALS.test(tagOf(b))));
        const fullText = titled
            ? 'title'
            : tip
                ? 'tooltip'
                : label && label.length >= full.length
                    ? 'aria-label'
                    : opener
                        ? opener.matches('[aria-expanded],[aria-haspopup]')
                            ? 'expands'
                            : 'link'
                        : rowControl
                            ? 'row-control'
                            : 'none';
        const howMap = {
            title: 'its title',
            tooltip: 'its tooltip',
            'aria-label': 'its aria-label',
            expands: `the control it sits in, which opens (${opener?.matches('[aria-haspopup]') ? 'aria-haspopup' : 'aria-expanded'})`,
            link: 'the link it sits in',
            'row-control': `its row's "${rowControl ? tagOf(rowControl).slice(0, 30) || selectorFor(rowControl) : ''}" control`,
        };
        const how = howMap[fullText];
        return {
            kind: 'truncated',
            severity: fullText === 'none' ? 'medium' : 'info',
            rubric: 'T7',
            selector: selectorFor(el),
            name: full.slice(0, 60),
            detail: fullText === 'none'
                ? `cut with ${ell ? 'an ellipsis' : 'a line clamp'} and ${other ? 'its title says something else' : 'nothing shows the rest'} — add a title or tooltip, or let it wrap`
                : `cut with ${ell ? 'an ellipsis' : 'a line clamp'}; the rest can be read through ${how}`,
            measured: {
                chars: full.length,
                shown: ell ? el.clientWidth : el.clientHeight,
                needs: ell ? el.scrollWidth : el.scrollHeight,
                fullText,
                ...(rowControl ? { control: selectorFor(rowControl) } : {}),
            },
        };
    });
    cuts.sort((a, b) => (a.measured.fullText === 'none' ? 0 : 1) - (b.measured.fullText === 'none' ? 0 : 1));
    out.push(...cuts.slice(0, 30));
    const truncated = {
        total: cuts.length,
        unrevealed: cuts.filter((f) => f.measured.fullText === 'none').length,
        listed: Math.min(30, cuts.length),
    };
    // ---- dialogs and sheets: do they fit, and can their footer be reached?
    const vis = (el) => {
        const r = el.getBoundingClientRect();
        const c = getComputedStyle(el);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none';
    };
    const dialogs = [...document.querySelectorAll(DIALOG)].filter((d) => vis(d) && !d.closest('[aria-hidden=true]') && !d.parentElement?.closest(DIALOG));
    for (const d of dialogs) {
        const r = d.getBoundingClientRect();
        const fits = r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1;
        const scrolls = [d, ...d.querySelectorAll('*')].some((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY));
        const footer = d.querySelector('[data-slot$=footer],footer,[class*=footer],[class*=Footer],[class*=actions]');
        let buttons = [...(footer ?? d).querySelectorAll('button,[role=button],a[href],input[type=submit]')].filter(vis);
        if (!footer)
            buttons = buttons.slice(-2);
        const unreachable = [];
        const saved = scrolledNow();
        for (const b of buttons) {
            b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
            const br = b.getBoundingClientRect();
            const cx = br.left + br.width / 2;
            const cy = br.top + br.height / 2;
            const inside = br.left >= -1 && br.top >= -1 && br.right <= W + 1 && br.bottom <= H + 1;
            const hit = inside ? document.elementFromPoint(cx, cy) : null;
            if (!inside || !(hit && (hit === b || b.contains(hit))))
                unreachable.push({ b, br });
        }
        restoreScrolled(saved);
        if (!fits) {
            out.push({
                kind: 'dialog-too-big',
                severity: unreachable.length || !scrolls ? 'high' : 'medium',
                rubric: 'R8',
                selector: selectorFor(d),
                name: (d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role=heading]')?.textContent || 'dialog')
                    .trim()
                    .slice(0, 60),
                detail: `${px(r.width)}×${px(r.height)} in a ${W}×${H} window (top ${px(r.top)}, bottom ${px(r.bottom)})${scrolls ? ', scrolls inside' : ', and nothing inside scrolls'} — cap it at the window (max-height: 100dvh minus a margin) and let its body scroll`,
                measured: { width: px(r.width), height: px(r.height), top: px(r.top), bottom: px(r.bottom), window: `${W}x${H}`, scrolls },
            });
        }
        for (const { b, br } of unreachable) {
            out.push({
                kind: 'dialog-footer-unreachable',
                severity: 'high',
                rubric: 'R8',
                selector: selectorFor(b),
                name: nameOf(b),
                detail: `stays out of reach even scrolled into view (at ${px(br.top)}–${px(br.bottom)} of a ${H}px window) — pin the footer inside the dialog and scroll the body instead`,
                measured: { top: px(br.top), bottom: px(br.bottom), window: `${W}x${H}` },
            });
        }
    }
    // ---- fixed and sticky bars covering content where it can't be scrolled out from under
    const bars = els.filter((el) => {
        const p = cs(el).position;
        if (p !== 'fixed' && p !== 'sticky')
            return false;
        if (el.matches(DIALOG) || el.closest(DIALOG) || el.closest(TIP) || el.closest(POPPER))
            return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && r.height > 2 && r.width * r.height < W * H * 0.5;
    });
    if (bars.length && !dialogs.length) {
        const doc = document.scrollingElement || de;
        // Bars live in the layout viewport, which a widened page makes bigger than the emulated one.
        const VH = innerHeight;
        const saved = scrolledNow();
        const maxY = Math.max(0, doc.scrollHeight - doc.clientHeight);
        const CONTROL = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=menuitem]';
        const content = els.filter((el) => !el.closest(POPPER) &&
            !bars.some((b) => b.contains(el) || el.contains(b)) &&
            (el.matches(CONTROL) || [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())));
        const seen = new Set();
        for (const [at, y] of [
            ['top', 0],
            ['bottom', maxY],
        ]) {
            doc.scrollTo({ top: y, behavior: 'instant' });
            for (const bar of bars) {
                // A heading that sticks inside a scrolling list: that list is what scrolls clear of it.
                let area = bar.parentElement;
                while (area &&
                    area !== document.body &&
                    area !== de &&
                    !(area.scrollHeight > area.clientHeight + 1 && /auto|scroll/.test(cs(area).overflowY))) {
                    area = area.parentElement;
                }
                const own = cs(bar).position === 'sticky' && area && area !== document.body && area !== de;
                if (own)
                    area.scrollTo({ top: at === 'top' ? 0 : area.scrollHeight, behavior: 'instant' });
                const br = bar.getBoundingClientRect();
                const anchor = br.bottom <= VH / 2 ? 'top' : br.top >= VH / 2 ? 'bottom' : 'middle';
                // A top bar covers for good at the top of the scroll, a bottom bar at the end.
                if (anchor === 'middle' || ((maxY > 0 || own) && anchor !== at))
                    continue;
                for (const el of content) {
                    if (seen.has(el))
                        continue;
                    const r = el.getBoundingClientRect();
                    const cx = r.left + r.width / 2;
                    const cy = r.top + r.height / 2;
                    if (r.width < 1 || cx < br.left || cx > br.right || cy < br.top || cy > br.bottom || cy < 0 || cy > VH)
                        continue;
                    const hit = document.elementFromPoint(cx, cy);
                    if (!hit || !bar.contains(hit))
                        continue;
                    seen.add(el);
                    const control = el.matches(CONTROL);
                    out.push({
                        kind: 'covered',
                        severity: control ? 'high' : 'medium',
                        rubric: 'R10',
                        selector: selectorFor(el),
                        name: nameOf(el),
                        detail: `${control ? 'a control' : 'text'} under the ${cs(bar).position} ${anchor} bar ${selectorFor(bar)} at the ${at} of the scroll, where it can't be scrolled clear — pad the scroll area by the bar's height (${px(br.height)}px)`,
                        measured: { bar: selectorFor(bar), barHeight: px(br.height), at },
                    });
                    if (seen.size >= 20)
                        break;
                }
            }
        }
        restoreScrolled(saved);
    }
    const counts = {};
    for (const f of out)
        counts[f.kind] = (counts[f.kind] ?? 0) + 1;
    return { url: location.href, viewport: `${W}x${H}`, innerWidth, findings: out, counts, truncated };
}
export async function runFit(conn, size) {
    const [W, H] = await sizeNow(conn, size);
    await conn.evaluate(NO_MOTION);
    try {
        const r = await conn.evaluate(`(() => { ${PAGE_HELPERS} const scrolledNow = ${scrolledNow.toString()}; const restoreScrolled = ${restoreScrolled.toString()}; return (${fitPage.toString()})(${W}, ${H}) })()`);
        return finish(r);
    }
    finally {
        await conn.evaluate(MOTION_BACK).catch(() => { });
    }
}
// clean: nothing high or medium.
export const finish = (r) => ({
    ...r,
    clean: !r.findings.some((f) => f.severity === 'high' || f.severity === 'medium'),
});
// ------------------------------------------------------------------ tooltips
// Runs in the page: the tooltip triggers, nearest the edges first, and native titles.
function tipTriggers(max, W, _H) {
    const vis = (el) => {
        const r = el.getBoundingClientRect();
        const c = getComputedStyle(el);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    };
    const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.tagName.toLowerCase())
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
    const hidden = (el) => el.closest('[aria-hidden=true],[inert],#loupe-overlay');
    const MARK = '[data-slot=tooltip-trigger],[data-radix-tooltip-trigger],[data-tooltip],[data-tip]';
    const all = [...document.querySelectorAll(`${MARK},[aria-describedby]`)]
        .filter((el) => vis(el) && !hidden(el))
        .filter((el) => {
        if (el.matches(MARK))
            return true;
        // aria-describedby counts when it points at a tooltip, or at words not shown yet; an empty error slot under a field is neither.
        const t = document.getElementById((el.getAttribute('aria-describedby') || '').split(/\s+/)[0]);
        return Boolean(t && (t.getAttribute('role') === 'tooltip' || (!vis(t) && (t.textContent ?? '').trim())));
    });
    const doc = document.scrollingElement || document.documentElement;
    const edge = (el) => {
        const r = el.getBoundingClientRect();
        return Math.min(r.left, W - r.right, r.top + doc.scrollTop, doc.scrollHeight - (r.bottom + doc.scrollTop));
    };
    const picked = all
        .map((el) => [el, edge(el)])
        .sort((a, b) => a[1] - b[1])
        .slice(0, max)
        .map(([el]) => el);
    window.__loupeTips = picked;
    const titles = [...document.querySelectorAll('[title]')].filter((el) => vis(el) && !hidden(el) && (el.getAttribute('title') ?? '').trim());
    return {
        total: all.length,
        triggers: picked.map((el, i) => ({ i, selector: selectorFor(el), name: name(el) })),
        titles: titles.slice(0, 20).map((el) => ({
            selector: selectorFor(el),
            name: name(el),
            title: (el.getAttribute('title') ?? '').slice(0, 120),
            iconOnly: !(el.textContent || '').replace(/[^\p{L}\p{N}]/gu, ''),
        })),
        titleCount: titles.length,
    };
}
// Runs in the page: bring trigger i into view, remember which tooltips are already up, say where to point.
function tipAim(i) {
    const el = window.__loupeTips[i];
    if (!el || !el.isConnected)
        return null;
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    window.__loupeTipBefore = [
        ...document.querySelectorAll('[data-radix-popper-content-wrapper] > *,[data-slot=tooltip-content],[role=tooltip]'),
    ];
    return { x, y, reachable: !!hit && (hit === el || el.contains(hit)) };
}
// Runs in the page: the hover a mouse makes, dispatched on the trigger itself.
function tipHoverEvents(i) {
    const el = window.__loupeTips[i];
    const r = el.getBoundingClientRect();
    const o = {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        pointerType: 'mouse',
        pointerId: 1,
        isPrimary: true,
    };
    for (const t of ['pointerover', 'pointerenter', 'pointermove']) {
        el.dispatchEvent(new PointerEvent(t, { ...o, bubbles: t !== 'pointerenter' }));
    }
    for (const t of ['mouseover', 'mouseenter', 'mousemove']) {
        el.dispatchEvent(new MouseEvent(t, { ...o, bubbles: t !== 'mouseenter' }));
    }
}
// Runs in the page: is trigger i's tooltip up, and how does it sit?
function tipNow(i, W, H) {
    const el = window.__loupeTips[i];
    // A tooltip on its way out (data-state=closed, its exit animation still to finish) is not open.
    const vis = (t) => {
        if (!t || !t.isConnected || t.closest('[data-state=closed]'))
            return false;
        const r = t.getBoundingClientRect();
        const c = getComputedStyle(t);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    };
    const before = window.__loupeTipBefore || [];
    let tip = [...document.querySelectorAll('[data-radix-popper-content-wrapper] > *,[data-slot=tooltip-content]')].find((t) => vis(t) && !before.includes(t)) ?? null;
    if (!tip) {
        for (const id of (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)) {
            const t = document.getElementById(id);
            if (vis(t)) {
                tip = t;
                break;
            }
        }
    }
    if (!tip)
        tip = [...document.querySelectorAll('[role=tooltip]')].find((t) => vis(t) && !before.includes(t)) ?? null;
    if (!tip)
        return { open: false };
    const r = tip.getBoundingClientRect();
    const off = [r.top < -0.5 && 'top', r.left < -0.5 && 'left', r.right > W + 0.5 && 'right', r.bottom > H + 0.5 && 'bottom'].filter((x) => Boolean(x));
    const cut = [tip, ...tip.children].some((t) => {
        const c = getComputedStyle(t);
        return (t.scrollHeight > t.clientHeight + 1 && c.overflowY !== 'visible') || (t.scrollWidth > t.clientWidth + 1 && c.overflowX !== 'visible');
    });
    const text = (tip.textContent || '').replace(/\s+/g, ' ').trim();
    return {
        open: true,
        selector: selectorFor(tip),
        box: [r.left, r.top, r.right, r.bottom].map(Math.round),
        off,
        clipped: cut,
        chars: text.length,
        text: text.slice(0, 80),
        maxHeight: getComputedStyle(tip).maxHeight,
    };
}
// Runs in the page: let the tooltip go — the pointer leaves and the trigger loses focus; Escape
// only when asked, because the tooltip is still up (sent with nothing open, it would close the
// dialog being reviewed).
function tipLeave(i, escape) {
    const el = window.__loupeTips[i];
    if (!el)
        return;
    if (escape) {
        const k = { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true };
        (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', k));
        return;
    }
    const o = { bubbles: true, cancelable: true, composed: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: 0, clientY: 0 };
    for (const t of ['pointerout', 'pointerleave']) {
        el.dispatchEvent(new PointerEvent(t, { ...o, bubbles: t !== 'pointerleave' }));
    }
    for (const t of ['mouseout', 'mouseleave']) {
        el.dispatchEvent(new MouseEvent(t, { ...o, bubbles: t !== 'mouseleave' }));
    }
    if (el.contains(document.activeElement))
        document.activeElement.blur();
}
// Runs in the page: tooltips that were told to close but are still mounted — on a hidden window
// animations never run, so the animationend a library (Radix Presence) waits for to unmount never
// comes. Send it ourselves, with the element's own animation name, and report what was left.
function tipFinish() {
    const before = window.__loupeTipBefore || [];
    const SEL = '[data-radix-popper-content-wrapper] > *,[data-slot=tooltip-content],[role=tooltip]';
    const shown = (t) => {
        const r = t.getBoundingClientRect();
        const c = getComputedStyle(t);
        return r.width > 2 && r.height > 2 && c.display !== 'none' && c.visibility !== 'hidden';
    };
    const stuck = [...document.querySelectorAll(SEL)].filter((t) => !before.includes(t) && t.isConnected && shown(t));
    for (const t of stuck) {
        for (const n of [t, ...t.querySelectorAll('*')]) {
            const name = getComputedStyle(n).animationName;
            for (const a of name && name !== 'none' ? name.split(',').map((x) => x.trim()) : ['']) {
                n.dispatchEvent(new AnimationEvent('animationend', { animationName: a, bubbles: true }));
            }
            n.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'opacity', bubbles: true }));
        }
    }
    return {
        finished: stuck.length,
        left: [...document.querySelectorAll(SEL)].filter((t) => !before.includes(t) && t.isConnected && shown(t)).length,
    };
}
export async function runTooltips(conn, size, { max = 24 } = {}) {
    const [W, H] = await sizeNow(conn, size);
    const helpers = `${PAGE_HELPERS}`;
    await conn.evaluate(NO_MOTION);
    await conn.evaluate(`window.__loupeTipScroll = (${scrolledNow.toString()})()`);
    const findings = [];
    const closed = [];
    let opened = 0;
    let list;
    try {
        list = await conn.evaluate(`(() => { ${helpers} return (${tipTriggers.toString()})(${max}, ${W}, ${H}) })()`);
        for (const t of list.triggers) {
            const aim = await conn.evaluate(`(${tipAim.toString()})(${t.i})`);
            if (!aim)
                continue;
            await conn.evaluate(NEXT_FRAME);
            let now = { open: false };
            const poll = async (ms) => {
                const until = Date.now() + ms;
                while (Date.now() < until) {
                    now = await conn.evaluate(`(() => { ${helpers} return (${tipNow.toString()})(${t.i}, ${W}, ${H}) })()`);
                    if (now.open)
                        return true;
                    await wait(80);
                }
                return false;
            };
            let via = 'mouse';
            let answered = false;
            if (aim.reachable) {
                for (const dx of [0, 1]) {
                    const r = await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: aim.x + dx, y: aim.y }, 4000);
                    answered = !r?.error;
                }
            }
            if (!(answered && (await poll(1200)))) {
                via = 'pointer-events';
                await conn.evaluate(`(${tipHoverEvents.toString()})(${t.i})`);
                await poll(900);
            }
            if (now.open) {
                opened++;
                // Placement can settle a frame after opening (collision handling): read again.
                await wait(120);
                const again = await conn.evaluate(`(() => { ${helpers} return (${tipNow.toString()})(${t.i}, ${W}, ${H}) })()`);
                if (again.open)
                    now = again;
                const base = {
                    selector: t.selector,
                    name: t.name,
                    measured: { tooltip: now.selector, box: now.box, chars: now.chars, maxHeight: now.maxHeight, via },
                };
                if (now.off.length) {
                    findings.push({
                        kind: 'tooltip-off-screen',
                        severity: 'medium',
                        rubric: 'R9',
                        ...base,
                        detail: `its tooltip runs off the ${now.off.join(' and ')} edge (box ${now.box.join(', ')} in ${W}×${H}) — let it flip or shift to stay inside the window`,
                    });
                }
                if (now.clipped) {
                    findings.push({
                        kind: 'tooltip-clipped',
                        severity: 'medium',
                        rubric: 'R9',
                        ...base,
                        detail: `its tooltip's text is cut off inside its own box${now.maxHeight !== 'none' ? ` (max-height ${now.maxHeight})` : ''} — "${now.text}…"`,
                    });
                }
                if (now.chars > 300) {
                    findings.push({
                        kind: 'tooltip-long',
                        severity: now.chars > 1000 ? 'medium' : 'low',
                        rubric: 'R9',
                        ...base,
                        detail: `a ${now.chars}-character tooltip — keep tooltips to a line or two; move the rest into the page or a help panel`,
                    });
                }
            }
            else {
                findings.push({
                    kind: 'tooltip-did-not-open',
                    severity: 'info',
                    rubric: null,
                    selector: t.selector,
                    name: t.name,
                    detail: 'marked as a tooltip trigger, but no tooltip appeared on hover (it may open on focus only, or after a longer delay)',
                    measured: {},
                });
            }
            const stillOpen = () => conn.evaluate(`(() => { ${helpers} return (${tipNow.toString()})(${t.i}, ${W}, ${H}).open })()`);
            const gone = async () => {
                for (let k = 0; k < 8; k++) {
                    if (!(await stillOpen()))
                        return true;
                    await wait(60);
                }
                return false;
            };
            if (now.open) {
                // The real pointer leaves first (to the corner), then the pointer events and a blur on the trigger.
                await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 }, 2000);
                await conn.evaluate(`(${tipLeave.toString()})(${t.i}, false)`);
                let closedBy = 'pointer-leave';
                if (!(await gone())) {
                    await conn.evaluate(`(${tipLeave.toString()})(${t.i}, true)`);
                    closedBy = (await gone()) ? 'escape' : 'still-open';
                }
                // Closed, but still mounted while an exit animation waits for a frame that never comes?
                const fin = await conn.evaluate(`(${tipFinish.toString()})()`);
                if (fin.finished) {
                    closedBy += fin.left ? ' (still mounted)' : ' + animationend';
                    await wait(60);
                }
                const last = findings.length && findings[findings.length - 1].selector === t.selector ? findings[findings.length - 1] : null;
                if (last)
                    last.measured.closed = closedBy;
                closed.push(closedBy);
            }
        }
        for (const t of list.titles) {
            findings.push({
                kind: 'native-title',
                severity: 'info',
                rubric: t.iconOnly ? 'I10' : null,
                selector: t.selector,
                name: t.name,
                detail: `a native title tooltip ("${t.title}") — it never shows on touch or keyboard focus${t.iconOnly ? '; this icon-only control needs a real tooltip' : ''}`,
                measured: {},
            });
        }
    }
    finally {
        await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 }, 2000).catch(() => { });
        await conn.evaluate(`(${tipFinish.toString()})()`).catch(() => { });
        await conn
            .evaluate(`(${restoreScrolled.toString()})(window.__loupeTipScroll || []); delete window.__loupeTipScroll; delete window.__loupeTips; delete window.__loupeTipBefore`)
            .catch(() => { });
        await conn.evaluate(MOTION_BACK).catch(() => { });
    }
    const counts = {};
    for (const f of findings)
        counts[f.kind] = (counts[f.kind] ?? 0) + 1;
    const stuck = closed.filter((c) => /still/.test(c)).length;
    return finish({
        url: await conn.evaluate('location.href'),
        viewport: `${W}x${H}`,
        triggers: list?.total ?? 0,
        hovered: list?.triggers.length ?? 0,
        opened,
        closed: { clean: closed.length - stuck, stuck },
        titles: list?.titleCount ?? 0,
        findings,
        counts,
    });
}
// ------------------------------------------------------------------ sweep
const SHORT = 480;
const fitShort = (size) => `${size.split('x')[0]}x${SHORT}`;
// Runs in the page: where the reviewer left it — the URL, and every scrolled element by selector
// (element references don't survive a reload).
function placeNow() {
    const doc = document.scrollingElement || document.documentElement;
    const scrolled = [];
    for (const el of [doc, ...document.querySelectorAll('body *')]) {
        if (el.scrollTop || el.scrollLeft)
            scrolled.push([el === doc ? '' : selectorFor(el), el.scrollTop, el.scrollLeft]);
    }
    const shown = (d) => {
        const r = d.getBoundingClientRect();
        return r.width > 2 && r.height > 2;
    };
    const dialog = [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]')].some(shown);
    return { href: location.href, scrolled: scrolled.slice(0, 40), dialog };
}
function placeBack(scrolled) {
    const doc = document.scrollingElement || document.documentElement;
    let n = 0;
    for (const [sel, top, left] of scrolled) {
        const el = sel ? document.querySelector(sel) : doc;
        if (el) {
            el.scrollTo({ top, left, behavior: 'instant' });
            n++;
        }
    }
    return n;
}
// Reload at the size being measured, so JavaScript that reads the width once, or on a matchMedia
// change event (which a hidden window never fires), lays the page out for this size; then put
// the URL back if the app's router moved it.
async function reloadHere(conn, href) {
    await conn.call('Page.reload', {});
    await wait(300);
    await loaded(conn);
    if ((await conn.evaluate('location.href')) !== href) {
        const [a, b] = [href, await conn.evaluate('location.href')].map((u) => u.split('#')[0]);
        if (a === b) {
            await conn.evaluate(`location.hash = ${JSON.stringify(href.includes('#') ? href.slice(href.indexOf('#')) : '')}`);
        }
        else {
            await conn.call('Page.navigate', { url: href });
            await wait(300);
            await loaded(conn);
        }
    }
    await fontsReady(conn);
    await settle(conn, 300, 3000);
}
// Every check at every size for one screen; the files the Review stage keeps.
// reload: true (--reload), false (--no-reload) or null — on when the window is hidden.
async function sweep(conn, runDir, screen, { sizes, skip, max, never, reload = null, }) {
    const run = (() => {
        try {
            return JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
        }
        catch {
            return {};
        }
    })();
    const list = sizes ?? profileSizes(loadProfile(), run);
    const held = holderFor(conn.port, conn.page.id);
    if (held)
        releaseHolders(conn.port, conn.page.id);
    const place = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${placeNow.toString()})() })()`);
    const hidden = await isHidden(conn);
    // A reload loses state a click reached (an open dialog): only on request then.
    const doReload = reload === true || (reload === null && hidden && !place.dialog);
    const why = reload === true
        ? 'asked (--reload)'
        : reload === false
            ? 'off (--no-reload)'
            : !hidden
                ? 'off — the window is visible, so the page sees each resize'
                : place.dialog
                    ? 'off — a dialog is open and a reload would close it; pass --reload to force'
                    : 'on — the window is hidden, so matchMedia and resize-driven state would be stale';
    const summary = { screen, url: place.href, reload: { on: doReload, why }, sizes: [] };
    if (!doReload && hidden) {
        console.error(`note: the window is hidden and the sweep does not reload (${why}) — width-dependent JavaScript state may be stale at each size`);
    }
    try {
        for (const size of list) {
            const key = sizeKey(size, list);
            const emu = await emulate(conn, size);
            const row = { size, key, files: [] };
            try {
                if (doReload) {
                    await reloadHere(conn, place.href);
                    row.reloaded = true;
                }
                else {
                    await settle(conn, 200, 1500);
                }
                // A size nobody photographed is a size nobody looked at: keep a picture of each one.
                const shot = join(runDir, 'shots', `${screen}-${key}.png`);
                if (!existsSync(shot)) {
                    mkdirSync(join(runDir, 'shots'), { recursive: true });
                    try {
                        writeFileSync(shot, await capture(conn));
                        row.files.push(`shots/${screen}-${key}.png`);
                    }
                    catch (e) {
                        console.error(`${size}: no picture — ${errorMessage(e)}`);
                    }
                }
                const fit = await runFit(conn, size);
                // The same width in a short window: what must stay in reach, a dialog's buttons above all.
                const [w, h] = parseSize(size);
                if (w >= 600 && h > SHORT) {
                    const at = (height) => conn.call('Emulation.setDeviceMetricsOverride', { width: w, height, deviceScaleFactor: 1, mobile: false });
                    try {
                        await at(SHORT);
                        await settle(conn, 200, 1500);
                        const low = await runFit(conn, `${w}x${SHORT}`);
                        const had = new Set(fit.findings.map((f) => f.kind + f.selector));
                        fit.short = {
                            size: `${w}x${SHORT}`,
                            findings: low.findings.filter((f) => /^(dialog-|covered)/.test(f.kind) && !had.has(f.kind + f.selector)),
                        };
                    }
                    finally {
                        await at(h);
                        await settle(conn, 200, 1500);
                    }
                }
                writeJson(join(runDir, `fit-${screen}-${key}.json`), fit);
                row.files.push(`fit-${screen}-${key}.json`);
                row.fit = issues(fit);
                row.kinds = fit.counts;
                if (fit.short?.findings.length) {
                    row.short = issues(fit.short);
                    row.fit += row.short;
                }
                if (!skip.includes('tooltips')) {
                    const tips = await runTooltips(conn, size, { max: max ?? 24 });
                    writeJson(join(runDir, `tooltips-${screen}-${key}.json`), tips);
                    row.files.push(`tooltips-${screen}-${key}.json`);
                    row.tooltips = issues(tips);
                }
                if (!skip.includes('controls')) {
                    const ctl = await runControls(conn, size, { never, max: max ?? 150 });
                    writeJson(join(runDir, `controls-${screen}-${key}.json`), ctl);
                    row.files.push(`controls-${screen}-${key}.json`);
                    row.controls = issues(ctl);
                }
            }
            finally {
                await emu.release().catch(() => { });
            }
            summary.sizes.push(row);
            console.error(`${size.padEnd(9)} fit ${row.fit}${row.tooltips != null ? ` · tooltips ${row.tooltips}` : ''}${row.controls != null ? ` · controls ${row.controls}` : ''}${row.short ? ` · ${row.short} only in a short window (${fitShort(size)})` : ''}${row.reloaded ? ' (reloaded)' : ''}`);
        }
    }
    finally {
        // Back to the window's own size: reloaded once more there, at the URL and scroll it had.
        if (doReload) {
            await reloadHere(conn, place.href).catch(() => { });
            summary.restored = await conn.evaluate(`(${placeBack.toString()})(${JSON.stringify(place.scrolled)})`).catch(() => 0);
        }
        if (held) {
            await holdViewport(conn, held.size, Math.max(1, Math.round((Date.parse(held.until) - Date.now()) / 60000)), join(here, 'cdp.mjs'));
        }
    }
    summary.line = summary.sizes
        .map((r) => {
        const n = (r.fit ?? 0) + (r.tooltips ?? 0) + (r.controls ?? 0);
        return `${r.key}: ${n ? `${n} issue${n === 1 ? '' : 's'}` : 'clean'}`;
    })
        .join(', ');
    return summary;
}
// Issues worth a look: high and medium findings (controls: failed checks that aren't info).
const issues = (r) => (r.failures ?? r.findings ?? []).filter((f) => f.severity === 'high' || f.severity === 'medium').length;
// ------------------------------------------------------------------ command line
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    requireNode22();
    const a = args();
    helpOrUsage(a, usage);
    const profile = loadProfile();
    const tgt = target(a, profile);
    const viewport = a.flag('viewport', process.env.LOUPE_VIEWPORT ?? '');
    const tooltips = a.has('tooltips');
    const max = a.flag('max', '');
    const sizesFlag = a.flag('sizes', '');
    const skip = a
        .flag('skip', '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const reload = a.has('no-reload') ? false : a.has('reload') ? true : null;
    const out = jsonOut(a);
    const [cmd, ...rest] = a.argv;
    if (viewport && !parseSize(viewport))
        usageError(usage, '--viewport must be WxH, e.g. 390x844');
    if (max && !/^\d+$/.test(max))
        usageError(usage, '--max must be a whole number');
    const sizes = sizesFlag ? sizesFlag.split(',').map((s) => s.trim()) : null;
    if (sizes && !sizes.every(parseSize))
        usageError(usage, '--sizes must be a comma-separated list of WxH');
    if (cmd && cmd !== 'sweep')
        usageError(usage, `unknown command "${cmd}"`);
    if (cmd === 'sweep' && (!rest[0] || !rest[1]))
        usageError(usage, 'sweep needs <run-dir> <screen-id>');
    if (cmd === 'sweep' && !existsSync(rest[0]))
        usageError(usage, `no run folder at ${rest[0]}`);
    await main(async () => {
        const conn = await connect(tgt);
        try {
            let result;
            if (cmd === 'sweep') {
                if (viewport)
                    throw new LoupeError('sweep runs at every profile size — use --sizes, not --viewport', 2);
                result = await sweep(conn, rest[0], rest[1], {
                    sizes,
                    skip,
                    max: max ? Number(max) : null,
                    never: neverPattern(profile),
                    reload,
                });
            }
            else {
                const emu = viewport ? await emulate(conn, viewport) : null;
                try {
                    if (emu)
                        await settle(conn, 200, 1500);
                    result = tooltips
                        ? await runTooltips(conn, viewport, { max: max ? Number(max) : 24 })
                        : await runFit(conn, viewport);
                }
                finally {
                    if (emu)
                        await emu.release().catch(() => { });
                }
            }
            if (out)
                writeJson(out, result);
            console.log(JSON.stringify(result, null, 1).slice(0, 20000));
        }
        finally {
            conn.close();
        }
    });
}
