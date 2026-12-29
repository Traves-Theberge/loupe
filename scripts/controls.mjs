#!/usr/bin/env node
// Loupe — does every control on the screen work, and does it show its states?
//
//   node scripts/controls.mjs [--viewport WxH] [--scope <sel>] [--max 150] [--no-exercise] [--json out.json] [--port N] [--page TEXT]
//
// For every interactive control in scope (the page, or --scope), at the held or
// given size, it records and checks:
//   every control      accessible name (A3); hover, active and focus-visible each
//                      differ from the default (C7, A7 — forced with DevTools, the
//                      ring may sit on a wrapper through :focus-within); disabled
//                      looks disabled next to an enabled twin (C4); target size
//                      ≥ 24×24 or spaced (WCAG 2.5.8, A5); icon-only controls have a
//                      name and a tooltip (I10)
//   inputs, textareas  a label, not a placeholder alone (A3); the placeholder fits;
//                      the width fits the window and its container; under 16px text
//                      at a phone width is info — iOS zooms the page on focus (I9)
//   dropdowns, selects, comboboxes, menus, popovers (Radix, Headless UI, aria-haspopup,
//                      aria-expanded): opens through the guarded path (real pointer,
//                      then the pointerdown sequence), the menu fits the window and
//                      isn't clipped by an overflow-hidden ancestor, its options are
//                      readable, ArrowDown moves the highlight, Escape closes it and
//                      returns focus to the trigger — then it is closed (I6, I7). No
//                      option is ever picked. A native <select> is judged without opening.
//   tabs               switch their panel, then the first tab is selected again (I8)
//   disclosures        open their region, then close again (I8)
//   filter inputs      (search / filter / find) typing narrows a list: every list-like
//                      region in the closest main (or section) is counted before and
//                      after, nearest the input first, up to three words; a region that
//                      lost visible items or a new "no results" message passes, nothing
//                      changing anywhere is `unknown` — then the text is cleared (I8).
//                      Nothing else is typed into.
// Selected or checked controls (aria-checked / aria-selected / aria-pressed true,
// data-state on|checked|active, data-active) with no hover or active change are info,
// not failures — hover on the chosen option changes nothing by design. A switch's
// hover counts on its track, its thumb (child or ::before / ::after), or the label or
// row around it (:hover forced there too).
// Anything consequential is guarded exactly like `cdp click` — Save, Submit, Delete,
// Send, Pay, Connect, Restart, Wake… (LOUPE_NEVER replaces the list, the profile's
// safety.never adds to it), buttons that submit a form — and so are real switches,
// checkboxes and segmented choices: never pressed, judged from their states only,
// and reported `notExercised: "guarded — …"`. Plain buttons and links are judged
// from their states too (`notExercised: "action"`). --no-exercise presses nothing.
// Scroll positions, the selected tab and any filter text are put back afterwards.
//
// Output: JSON — { url, viewport, controls: [{ selector, kind, name, checks: { <check>:
// { pass: true|false|null, … } }, notExercised? }], failures: [{ selector, kind, name,
// check, severity, rubric, detail }], counts } on stdout; --json also writes it.
// A check that couldn't be decided (`unknown: true`) is listed with severity "unknown".
// Exit 0 (findings are not errors); 1 on errors, 2 on usage.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_HELPERS, args, connect, domPress, emulate, heldSize, helpOrUsage, isTouchWidth, jsonOut, loadProfile, main, neverPattern, parseSize, requireNode22, restoreScrolled, scrolledNow, settle, target, usageError, wait, writeJson, } from './lib/cdp-connect.mjs';
const usage = 'usage: controls.mjs [--viewport WxH] [--scope <sel>] [--max 150] [--no-exercise] [--json out.json] [--port N] [--page TEXT]   (--help for details)';
const NO_MOTION = `(() => { if (document.getElementById('loupe-still')) return; const s = document.createElement('style'); s.id = 'loupe-still'; s.textContent = '*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }'; document.head.append(s) })()`;
// Where a check's failure lands in the rubric, and how much it matters.
const RUBRIC = {
    name: ['A3', 'high'],
    label: ['A3', 'high'],
    focusVisible: ['A7', 'high'],
    hover: ['C7', 'medium'],
    active: ['C7', 'low'],
    disabledLooksDisabled: ['C4', 'medium'],
    target: ['A5', 'medium'],
    tooltip: ['I10', 'medium'],
    placeholderFits: ['I9', 'low'],
    widthFits: ['I9', 'medium'],
    mobileFontSize: ['I9', 'info'],
    opens: ['I6', 'high'],
    fits: ['I6', 'high'],
    notClipped: ['I6', 'high'],
    readable: ['I6', 'medium'],
    arrowKeys: ['I7', 'medium'],
    escapeCloses: ['I7', 'medium'],
    focusReturns: ['I7', 'medium'],
    oneStop: ['I7', 'medium'],
    closed: ['I7', 'medium'],
    switchesPanel: ['I8', 'high'],
    opensRegion: ['I8', 'high'],
    narrows: ['I8', 'high'],
    restored: ['I8', 'info'],
};
// ------------------------------------------------------------------ in the page
// Every control in scope: kind, name, guard, and what each static check needs.
function ctlList(scope, never, W, _H, max) {
    const root = scope ? document.querySelector(scope) : document.body;
    if (!root)
        return { error: `--scope: nothing matches ${scope}` };
    const SEL = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=combobox],[role=searchbox],[role=textbox],[role=spinbutton],[role=slider],[aria-haspopup]:not([aria-haspopup=false]),[contenteditable=true]';
    const vis = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2)
            return false;
        const c = getComputedStyle(el);
        return c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    };
    const srOnly = (el) => {
        const c = getComputedStyle(el);
        return /^rect\(0/.test(c.clip) || c.clipPath === 'inset(50%)';
    };
    const POPUP = '[role=menu],[role=listbox],[data-radix-popper-content-wrapper]';
    const els = [...root.querySelectorAll(SEL)]
        .filter((el) => vis(el) && !el.closest('[aria-hidden=true],[inert],#loupe-overlay') && !el.closest(POPUP) && !srOnly(el))
        .filter((el, _i, all) => !all.some((o) => o !== el && o.contains(el) && o.matches('button,a[href],summary,[role=button],[role=link],[role=tab]')));
    const list = els.slice(0, max);
    window.__loupeCtl = list;
    const visibleText = (el) => {
        let t = '';
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
            const p = n.parentElement;
            if (p && p.offsetWidth > 1 && !srOnly(p) && getComputedStyle(p).visibility !== 'hidden') {
                t += n.textContent;
            }
        }
        return t.replace(/\s+/g, ' ').trim();
    };
    const nameOf = (el, tag, _role, type) => {
        const lb = el.getAttribute('aria-labelledby');
        if (lb) {
            const t = lb
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.textContent || '')
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (t)
                return { name: t, via: 'aria-labelledby' };
        }
        const al = (el.getAttribute('aria-label') || '').trim();
        if (al)
            return { name: al, via: 'aria-label' };
        const labels = el.labels;
        if (labels?.length) {
            const t = [...labels]
                .map((l) => l.textContent)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (t)
                return { name: t, via: 'label' };
        }
        const field = ['input', 'textarea', 'select'].includes(tag) && !['button', 'submit', 'reset', 'image'].includes(type);
        if (!field) {
            const t = textOf(el);
            if (t)
                return { name: t, via: 'text' };
            const img = el.querySelector('img[alt]:not([alt=""])')?.alt ||
                el.querySelector('svg title')?.textContent;
            if (img)
                return { name: img.trim(), via: 'image' };
            if (tag === 'input' && el.value)
                return { name: el.value, via: 'value' };
        }
        const ti = (el.getAttribute('title') || '').trim();
        if (ti)
            return { name: ti, via: 'title' };
        return { name: '', via: el.getAttribute('placeholder') ? 'placeholder only' : 'none' };
    };
    const rects = list.map((el) => el.getBoundingClientRect());
    const ctx = document.createElement('canvas').getContext('2d');
    const out = list.map((el, i) => {
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute('role') || '';
        const type = (el.getAttribute('type') || '').toLowerCase();
        const hp = el.getAttribute('aria-haspopup');
        const c = getComputedStyle(el);
        let kind;
        if (tag === 'select')
            kind = 'select';
        else if (role === 'combobox' ||
            hp === 'listbox' ||
            el.matches('[data-slot=select-trigger],[id^=headlessui-listbox-button],[id^=headlessui-combobox]')) {
            kind = 'combobox';
        }
        else if (hp === 'dialog' || el.matches('[data-slot=popover-trigger],[id^=headlessui-popover-button]')) {
            kind = 'popover';
        }
        else if ((hp && hp !== 'false') ||
            el.matches('[data-slot=dropdown-menu-trigger],[data-slot=menubar-trigger],[id^=headlessui-menu-button]')) {
            kind = 'menu';
        }
        else if (role === 'tab')
            kind = 'tab';
        else if (role === 'switch')
            kind = 'switch';
        else if (role === 'checkbox' || type === 'checkbox')
            kind = 'checkbox';
        else if (role === 'radio' || type === 'radio' || el.hasAttribute('aria-pressed'))
            kind = 'segment';
        else if (role === 'slider' || type === 'range')
            kind = 'slider';
        else if (tag === 'textarea' || el.isContentEditable || (role === 'textbox' && el.getAttribute('aria-multiline') === 'true')) {
            kind = 'textarea';
        }
        else if (tag === 'input' && ['button', 'submit', 'reset', 'image'].includes(type))
            kind = 'button';
        else if (tag === 'input' || ['searchbox', 'textbox', 'spinbutton'].includes(role))
            kind = 'input';
        else if (tag === 'summary' || (el.hasAttribute('aria-expanded') && el.hasAttribute('aria-controls')))
            kind = 'disclosure';
        else if (tag === 'a' || role === 'link')
            kind = 'link';
        else
            kind = 'button';
        const nm = nameOf(el, tag, role, type);
        const field = ['input', 'textarea'].includes(kind);
        const vt = visibleText(el);
        const iconOnly = (!field &&
            kind !== 'select' &&
            !vt.replace(/[^\p{L}\p{N}]/gu, '').length &&
            !!el.querySelector('svg,img,i,[class*=icon]')) ||
            (!field && kind !== 'select' && vt.length > 0 && vt.length <= 2 && !/[\p{L}\p{N}]/u.test(vt));
        const tip = el.closest('[data-slot=tooltip-trigger],[data-radix-tooltip-trigger],[data-tooltip],[data-tip]') ||
            (el.getAttribute('aria-describedby') &&
                document.getElementById(el.getAttribute('aria-describedby').split(/\s+/)[0]))
            ? 'tooltip'
            : el.getAttribute('title')
                ? 'title'
                : '';
        const disabled = !!(el.disabled ||
            el.getAttribute('aria-disabled') === 'true' ||
            el.closest('fieldset[disabled]'));
        const g = guardOf(el, never);
        const realSetting = ['switch', 'checkbox', 'segment', 'slider'].includes(kind);
        const da = el.getAttribute('data-active');
        const selected = ['aria-checked', 'aria-selected', 'aria-pressed'].some((a) => el.getAttribute(a) === 'true') ||
            /^(on|checked|active)$/.test(el.getAttribute('data-state') || '') ||
            (da != null && da !== 'false') ||
            (tag === 'input' && el.checked === true);
        const r = rects[i];
        // Target size (WCAG 2.5.8): 24×24, or a 24px circle on its centre clear of every other target; a link inside a sentence is exempt.
        const inline = kind === 'link' && [...(el.parentElement?.childNodes ?? [])].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
        let targetInfo = {
            pass: true,
            w: Math.round(r.width),
            h: Math.round(r.height),
        };
        const hit = hitSize(el);
        if (!inline && (hit.w < 24 || hit.h < 24)) {
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            const near = rects.findIndex((o, j) => {
                if (j === i || list[j].contains(el) || el.contains(list[j]))
                    return false;
                const dx = Math.max(o.left - cx, 0, cx - o.right);
                const dy = Math.max(o.top - cy, 0, cy - o.bottom);
                return Math.hypot(dx, dy) < 12;
            });
            targetInfo = {
                pass: near < 0,
                w: Math.round(r.width),
                h: Math.round(r.height),
                spaced: near < 0,
                ...(near >= 0 ? { crowdedBy: selectorFor(list[near]) } : {}),
            };
        }
        else if (inline) {
            targetInfo.inline = true;
        }
        const d = {
            i,
            selector: selectorFor(el),
            cls: el.getAttribute('class') || '',
            kind,
            name: nm.name.slice(0, 80),
            nameVia: nm.via,
            tag,
            role,
            iconOnly,
            tip,
            disabled,
            isSelected: selected,
            box: [r.left, r.top, r.width, r.height].map(Math.round),
            target: targetInfo,
            signature: [
                tag,
                kind,
                el.getAttribute('class') || '',
                el.parentElement?.getAttribute('class') || '',
                role,
                el.id,
                String(!!el.checked),
                ...['aria-expanded', 'aria-selected', 'aria-pressed', 'aria-checked', 'aria-current', 'data-state', 'data-active'].map((a) => el.getAttribute(a) ?? ''),
            ].join('|'),
            guard: g.refused ? `guarded — ${g.reason}` : realSetting ? 'guarded — a real setting, never toggled' : '',
            expanded: el.getAttribute('aria-expanded'),
            controls: el.getAttribute('aria-controls') || '',
            selected: el.getAttribute('aria-selected'),
            opacity: Number(c.opacity),
            cursor: c.cursor,
            color: c.color,
            background: c.backgroundColor,
            border: c.borderTopColor,
            filter: c.filter,
        };
        if (field) {
            const ph = el.getAttribute('placeholder') || '';
            ctx.font = c.font;
            const avail = el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
            const phw = ph ? ctx.measureText(ph).width : 0;
            let box = el.parentElement;
            while (box && getComputedStyle(box).display === 'contents')
                box = box.parentElement;
            const br = box?.getBoundingClientRect();
            const bc = box ? getComputedStyle(box) : null;
            const inner = br && bc ? br.right - parseFloat(bc.paddingRight) - parseFloat(bc.borderRightWidth) : W;
            d.input = {
                placeholder: ph.slice(0, 80),
                placeholderWidth: Math.round(phw),
                room: Math.round(avail),
                fontSize: parseFloat(c.fontSize),
                right: Math.round(r.right),
                left: Math.round(r.left),
                container: br ? Math.round(inner) : null,
                type: type || kind,
                filter: kind === 'input' &&
                    !disabled &&
                    !el.readOnly &&
                    (type === 'search' ||
                        role === 'searchbox' ||
                        /search|filter|find/i.test([el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.name, el.id, nm.name].join(' '))),
            };
        }
        // A radio group is one Tab stop; the arrows move inside it.
        const group = role === 'radio' && tag !== 'input' && el.closest('[role=radiogroup]');
        if (group) {
            const all = [...group.querySelectorAll('[role=radio]')];
            d.radio = { first: all[0] === el, stops: all.filter((x) => x.tabIndex >= 0).length };
        }
        if (kind === 'select')
            d.options = [...el.options].map((o) => (o.textContent ?? '').trim()).slice(0, 40);
        return d;
    });
    return { controls: out, total: els.length };
}
// The computed look of a control and the two boxes around it (a ring may sit on a wrapper).
// With `parts` (a switch): its thumb — child elements and ::before / ::after — and the label or row around it.
function ctlLook(i, parts) {
    const el = window.__loupeCtl[i];
    const pick = (e, pseudo) => {
        if (!e)
            return null;
        const c = getComputedStyle(e, pseudo);
        if (pseudo && (c.content === 'none' || c.content === 'normal'))
            return null;
        return {
            color: c.color,
            background: c.backgroundColor,
            backgroundImage: c.backgroundImage,
            border: [c.borderTopColor, c.borderRightColor, c.borderBottomColor, c.borderLeftColor].join(' '),
            borderWidth: c.borderTopWidth,
            outline: c.outlineStyle === 'none' || parseFloat(c.outlineWidth) === 0
                ? 'none'
                : `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}`,
            shadow: c.boxShadow,
            textDecoration: c.textDecorationLine,
            opacity: c.opacity,
            transform: c.transform,
            filter: c.filter,
        };
    };
    const out = {
        el: pick(el),
        up: [pick(el.parentElement), pick(el.parentElement?.parentElement)],
    };
    if (parts) {
        out.thumb = [
            ...[...el.querySelectorAll(':scope > *, :scope > * > *')].slice(0, 3).map((k) => pick(k)),
            pick(el, '::before'),
            pick(el, '::after'),
        ];
        out.row = pick(rowOf(el));
    }
    return out;
}
// The label or row a control sits in — hovering it may be what shows (a whole settings row lights up).
function rowOf(el) {
    const lab = el.closest('label');
    if (lab)
        return lab;
    const row = el.parentElement?.closest('[role=row],[role=listitem],li,tr,[class*=row],[class*=Row],[data-slot*=row],[data-slot=field]');
    if (row && !row.matches('html,body,main,[role=main]'))
        return row;
    const own = (el.textContent || '').trim().length;
    for (let a = el.parentElement, d = 0; a && d < 3 && !a.matches('html,body,main,[role=main]'); a = a.parentElement, d++) {
        if ((a.textContent || '').trim().length > own)
            return a;
    }
    return null;
}
// Aim at control i for a guarded press: refuse what `cdp click` refuses, bring it into view.
function ctlAim(i, never) {
    const el = window.__loupeCtl[i];
    if (!el || !el.isConnected)
        return { gone: true };
    const g = guardOf(el, never);
    if (g.refused)
        return { refused: true, reason: g.reason };
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    window.__loupeClick = el;
    return { x, y, reachable: !!hit && (hit === el || el.contains(hit)) };
}
const POPUPS = '[role=menu],[role=listbox],[role=dialog],[role=tree],[role=grid],[data-radix-popper-content-wrapper],[data-state=open][data-side],[data-headlessui-state~=open]';
function popMark(i) {
    const vis = (t) => {
        const r = t.getBoundingClientRect();
        const c = getComputedStyle(t);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    };
    window.__loupePopBefore = [...document.querySelectorAll(POPUPS)].filter(vis);
    window.__loupeCtlTrigger = window.__loupeCtl[i];
}
// The popup control i opened (or null), and how it sits.
function popNow(i, W, H) {
    const trig = window.__loupeCtl[i];
    const vis = (t) => {
        if (!t || !t.isConnected)
            return false;
        const r = t.getBoundingClientRect();
        const c = getComputedStyle(t);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    };
    const before = window.__loupePopBefore || [];
    let pop = null;
    for (const id of (trig.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean)) {
        const t = document.getElementById(id);
        if (vis(t)) {
            pop = t;
            break;
        }
    }
    if (!pop)
        pop = [...document.querySelectorAll(POPUPS)].find((t) => vis(t) && !before.includes(t) && !t.contains(trig)) ?? null;
    if (pop && pop.matches('[data-radix-popper-content-wrapper]')) {
        pop = pop.querySelector('[role=menu],[role=listbox],[role=dialog]') || pop.firstElementChild || pop;
    }
    window.__loupePop = pop;
    if (!pop)
        return { open: false, expanded: trig.getAttribute('aria-expanded') };
    const r = pop.getBoundingClientRect();
    const fits = r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1;
    // Clipped by an ancestor that hides overflow — only one that really contains it (its containing block or above).
    let clippedBy = null;
    {
        let pos = getComputedStyle(pop).position;
        for (let a = pop.parentElement; a && a !== document.documentElement; a = a.parentElement) {
            const c = getComputedStyle(a);
            const positioned = c.position !== 'static' || c.transform !== 'none';
            if (pos === 'fixed') {
                if (c.transform === 'none' && c.filter === 'none' && !/paint|strict|content/.test(c.contain))
                    continue;
                pos = 'absolute';
            }
            if (pos === 'absolute' && !positioned)
                continue;
            const ar = a.getBoundingClientRect();
            const cutX = c.overflowX !== 'visible' && (r.left < ar.left - 1 || r.right > ar.right + 1);
            const cutY = c.overflowY !== 'visible' && (r.top < ar.top - 1 || r.bottom > ar.bottom + 1);
            if (cutX || cutY) {
                clippedBy = a;
                break;
            }
            if (positioned)
                pos = c.position === 'fixed' ? 'fixed' : c.position === 'absolute' ? 'absolute' : 'static';
        }
    }
    let opts = [...pop.querySelectorAll('[role=option],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=treeitem]')];
    if (!opts.length && pop.getAttribute('role') !== 'dialog')
        opts = [...pop.querySelectorAll('li,a[href],button')];
    opts = opts.filter(vis);
    const seen = opts.filter((o) => {
        const q = o.getBoundingClientRect();
        const x = q.left + q.width / 2;
        const y = q.top + q.height / 2;
        if (x < 0 || y < 0 || x > W || y > H)
            return false;
        const h = document.elementFromPoint(x, y);
        return !!h && (h === o || o.contains(h) || h.contains(o));
    });
    const empty = opts.filter((o) => !(o.textContent || '').trim() && !o.getAttribute('aria-label')).length;
    const minFont = opts.length ? Math.min(...opts.map((o) => parseFloat(getComputedStyle(o).fontSize))) : null;
    return {
        open: true,
        selector: selectorFor(pop),
        role: pop.getAttribute('role') || '',
        box: [r.left, r.top, r.right, r.bottom].map(Math.round),
        fits,
        clippedBy: clippedBy ? selectorFor(clippedBy) : null,
        options: opts.length,
        readableOptions: seen.length,
        emptyOptions: empty,
        minFont,
        expanded: trig.getAttribute('aria-expanded'),
    };
}
// What is highlighted in the open popup now — so a key press can be seen to move it.
function popHighlight() {
    const pop = window.__loupePop;
    const trig = window.__loupeCtlTrigger;
    const ae = document.activeElement;
    const desc = [trig?.getAttribute('aria-activedescendant'), ae?.getAttribute?.('aria-activedescendant')]
        .filter(Boolean)
        .join(',');
    const hi = pop
        ? [
            ...pop.querySelectorAll('[data-highlighted],[aria-selected=true],[data-active],[data-focus],[data-headlessui-state~=active],.active,.highlighted'),
        ]
            .map((e) => (e.textContent || '').trim().slice(0, 30))
            .join('|')
        : '';
    const inPop = !!(pop && ae && pop.contains(ae) && ae !== pop);
    return {
        sig: [ae ? ae.tagName + '#' + (ae.id || '') + ':' + (ae.textContent || '').trim().slice(0, 30) : '', desc, hi].join(' / '),
        focusInPop: inPop,
        highlighted: !!(desc || hi || inPop),
    };
}
function popGone(i) {
    const pop = window.__loupePop ?? null;
    const trig = window.__loupeCtl[i];
    const vis = (t) => {
        if (!t || !t.isConnected)
            return false;
        const r = t.getBoundingClientRect();
        const c = getComputedStyle(t);
        return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05;
    };
    const ae = document.activeElement;
    return {
        closed: !vis(pop) && trig.getAttribute('aria-expanded') !== 'true',
        focusBack: !!ae && (ae === trig || trig.contains(ae)),
        focusOn: ae ? ae.tagName.toLowerCase() + (ae.id ? '#' + ae.id : '') : 'nothing',
    };
}
// Tabs: the selected tab of control i's tablist, and its panel.
function tabState(i) {
    const el = window.__loupeCtl[i];
    const list = el.closest('[role=tablist]') || el.parentElement;
    const tabs = [...list.querySelectorAll('[role=tab]')];
    const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    const panelOf = (t) => t && document.getElementById(t.getAttribute('aria-controls') || '');
    const shown = (p) => {
        if (!p)
            return false;
        const r = p.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !p.hidden;
    };
    const panels = [...document.querySelectorAll('[role=tabpanel]')]
        .filter(shown)
        .map((p) => (p.textContent || '').trim().slice(0, 40))
        .join('|');
    return { selected: sel ? tabs.indexOf(sel) : -1, mine: el.getAttribute('aria-selected') === 'true', panel: shown(panelOf(el)), panels };
}
function tabIndexOf(i, n) {
    const el = window.__loupeCtl[i];
    const list = el.closest('[role=tablist]') || el.parentElement;
    const t = [...list.querySelectorAll('[role=tab]')][n];
    window.__loupeCtl.push(t);
    return window.__loupeCtl.length - 1;
}
function discState(i) {
    const el = window.__loupeCtl[i];
    const region = document.getElementById(el.getAttribute('aria-controls') || '');
    const shown = (p) => {
        if (!p)
            return false;
        const r = p.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !p.hidden && getComputedStyle(p).visibility !== 'hidden';
    };
    if (el.tagName === 'SUMMARY') {
        const open = !!el.parentElement?.open;
        return { open, region: open, hasRegion: true };
    }
    return { open: el.getAttribute('aria-expanded') === 'true', region: shown(region), hasRegion: !!region };
}
// A filter input: the list it filters may be anywhere near it, not only beside it. Count the
// visible items of every list-like region in the closest main (or section), nearest the input
// first, and pick up to three words — each from a different region — that should narrow one.
// filterPrep and filterCount run in the page from their source text, so nothing outside them
// exists there: the pattern lives inside filterPrep and rides along on window.__loupeFilter.
// (A module-level constant once had to be injected beside them; an evaluation without it threw
// "NO_RESULTS is not defined".)
function filterPrep(i) {
    const NO_RESULTS = /\b(no (results?|matches|matching|settings?|items?|entries)|nothing (found|matches)|0 results)\b/i;
    const el = window.__loupeCtl[i];
    const shown = (e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    };
    const root = el.closest('main,[role=main]') || el.closest('section,[role=region],article') || document.body;
    const sig = (k) => k.tagName + '|' + (k.getAttribute('role') || '');
    const depth = (n) => {
        let d = 0;
        for (let a = n; a; a = a.parentElement)
            d++;
        return d;
    };
    const elDepth = depth(el);
    const regions = [];
    for (const group of [root, ...root.querySelectorAll('*')]) {
        if (group.children.length < 3 || group.closest('#loupe-overlay,[aria-hidden=true],svg,select'))
            continue;
        const kids = [...group.children].filter((k) => !k.contains(el) && (k.textContent || '').trim());
        if (kids.length < 3 || !shown(group))
            continue;
        const counts = {};
        for (const k of kids)
            counts[sig(k)] = (counts[sig(k)] ?? 0) + 1;
        const [s, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        if (n < 3)
            continue;
        const its = kids.filter((k) => sig(k) === s && shown(k));
        if (its.length < 3)
            continue;
        // Distance: steps from the input up to the closest ancestor the region shares with it.
        let common = group;
        while (common && !common.contains(el))
            common = common.parentElement;
        regions.push({ group, sig: s, before: its.length, dist: elDepth - depth(common), its });
    }
    regions.sort((a, b) => a.dist - b.dist || b.before - a.before);
    regions.splice(80);
    window.__loupeFilter = {
        el,
        root,
        re: NO_RESULTS,
        regions: regions.map(({ its: _its, ...r }) => r),
        noResults: NO_RESULTS.test(root.innerText || ''),
    };
    const words = (e) => (e.textContent || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
    const tried = [];
    for (const r of regions) {
        const first = new Set(words(r.its[0]));
        const last = words(r.its[r.its.length - 1]);
        const w = last.find((x) => !first.has(x)) || last[0];
        if (w && !tried.includes(w))
            tried.push(w);
        if (tried.length >= 3)
            break;
    }
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.focus({ preventScroll: true });
    return { list: regions.length > 0, regions: regions.length, scope: selectorFor(root), words: tried, value: el.value };
}
// Which regions lost visible items since filterPrep, and whether a "no results" message appeared.
function filterCount() {
    const f = window.__loupeFilter;
    if (!f)
        return { changed: [], noResults: false, same: true };
    const shown = (e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    };
    const sig = (k) => k.tagName + '|' + (k.getAttribute('role') || '');
    const changed = [];
    let same = true;
    for (const r of f.regions) {
        const after = r.group.isConnected && shown(r.group)
            ? [...r.group.children].filter((k) => sig(k) === r.sig && !k.contains(f.el) && (k.textContent || '').trim() && shown(k)).length
            : 0;
        if (after !== r.before)
            same = false;
        if (after < r.before) {
            changed.push({ list: selectorFor(r.group), before: r.before, after, ...(r.group.isConnected ? {} : { replaced: true }) });
        }
    }
    const noResults = !f.noResults && f.re.test(f.root.innerText || '');
    return { changed, noResults, same: same && !noResults };
}
// Put an input's value back the way a person's edit would (React and friends listen for input).
function setValue(i, v) {
    const el = window.__loupeCtl[i];
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.value;
}
// ------------------------------------------------------------------ in Node
const LOOK_KEYS = [
    'color',
    'background',
    'backgroundImage',
    'border',
    'borderWidth',
    'outline',
    'shadow',
    'textDecoration',
    'opacity',
    'transform',
    'filter',
];
const RING_KEYS = ['outline', 'shadow', 'border', 'borderWidth', 'background'];
const diff = (a, b, keys = LOOK_KEYS) => a && b ? keys.filter((k) => a[k] !== b[k]) : [];
async function key(conn, name) {
    const codes = { ArrowDown: 40, Escape: 27, Backspace: 8 };
    const base = { key: name, code: name, windowsVirtualKeyCode: codes[name], nativeVirtualKeyCode: codes[name] };
    const r = await conn.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base }, 4000);
    if (r?.error) {
        // A window that isn't painting may not answer input: the same key, dispatched on the focused element.
        await conn.evaluate(`(() => { const t = document.activeElement || document.body; const o = { key: ${JSON.stringify(name)}, code: ${JSON.stringify(name)}, keyCode: ${codes[name]}, bubbles: true, cancelable: true, composed: true }; t.dispatchEvent(new KeyboardEvent('keydown', o)); t.dispatchEvent(new KeyboardEvent('keyup', o)) })()`);
        return;
    }
    await conn.call('Input.dispatchKeyEvent', { type: 'keyUp', ...base }, 4000);
}
// A guarded press on control i: real mouse when it can be reached, else the pointer sequence on the element.
async function press(conn, i, never, opened) {
    const t = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${ctlAim.toString()})(${i}, ${JSON.stringify(never)}) })()`);
    if (t.gone || t.refused)
        return { pressed: false, ...t };
    let via = 'mouse';
    let answered = Boolean(t.reachable);
    if (t.reachable) {
        const steps = [
            ['mouseMoved', {}],
            ['mousePressed', { button: 'left', buttons: 1, clickCount: 1 }],
            ['mouseReleased', { button: 'left', buttons: 0, clickCount: 1 }],
        ];
        for (const [type, extra] of steps) {
            const r = await conn.call('Input.dispatchMouseEvent', { type, x: t.x, y: t.y, ...extra }, 4000);
            if (r?.error) {
                answered = false;
                break;
            }
            if (type === 'mousePressed')
                await wait(30);
        }
    }
    await settle(conn, 150, 1200);
    if (!answered || (opened && !(await opened()))) {
        via = 'dom-events';
        await conn.evaluate(`(() => { window.__loupeClick = window.__loupeCtl[${i}]; return (${domPress.toString()})() })()`);
        await settle(conn, 150, 1200);
    }
    await conn.evaluate('delete window.__loupeClick').catch(() => { });
    return { pressed: true, via };
}
async function nodeOf(conn, expr) {
    const r = await conn.call('Runtime.evaluate', { expression: expr, objectGroup: 'loupe-ctl' });
    if (!r.result?.objectId)
        return null;
    return (await conn.call('DOM.requestNode', { objectId: r.result.objectId })).nodeId ?? null;
}
// Force hover, active and focus-visible (with :focus-within on the two boxes around it) and compare with the default.
// A switch (`parts`) also counts a change on its thumb, and on the label or row around it with :hover forced there.
async function looks(conn, i, parts = false) {
    const el = await nodeOf(conn, `window.__loupeCtl[${i}]`);
    if (!el)
        return null;
    const ups = (await Promise.all([
        nodeOf(conn, `window.__loupeCtl[${i}].parentElement`),
        nodeOf(conn, `window.__loupeCtl[${i}].parentElement?.parentElement`),
    ])).filter((n) => Boolean(n));
    const read = () => conn.evaluate(`(() => { const rowOf = ${rowOf.toString()}; return (${ctlLook.toString()})(${i}, ${parts}) })()`);
    // What is inside it: a row whose arrow lights up on hover does answer, though its own box doesn't.
    const inner = () => conn.evaluate(`JSON.stringify([...window.__loupeCtl[${i}].querySelectorAll('*')].slice(0, 40).map((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.borderColor, c.opacity, c.transform, c.textDecorationLine, c.boxShadow, c.visibility, c.fill].join() }))`);
    const force = async (classes, within) => {
        await conn.call('CSS.forcePseudoState', { nodeId: el, forcedPseudoClasses: classes });
        for (const u of ups)
            await conn.call('CSS.forcePseudoState', { nodeId: u, forcedPseudoClasses: within ? ['focus-within'] : [] });
        await wait(40);
    };
    const base = await read();
    const baseIn = await inner();
    let hoverLook;
    let activeLook;
    let focusLook;
    let seen = false;
    const within = { hover: '', active: '' };
    try {
        await force(['hover']);
        hoverLook = await read();
        within.hover = await inner();
        await force(['active', 'hover']);
        activeLook = await read();
        within.active = await inner();
        await force(['focus', 'focus-visible'], true);
        focusLook = await read();
        seen = await conn.evaluate(`(() => { ${PAGE_HELPERS} return ringSeen(window.__loupeCtl[${i}]) })()`);
    }
    finally {
        await force([], false).catch(() => { });
    }
    const ring = [
        ...diff(base.el, focusLook.el, RING_KEYS),
        ...base.up.flatMap((u, n) => diff(u, focusLook.up[n], RING_KEYS).map((k) => `wrapper ${n + 1} ${k}`)),
    ];
    // A ring the window or a scroller cuts away is no ring, unless something else changes too.
    const cut = ring.length > 0 && !seen && ring.every((k) => k === 'outline' || k === 'shadow');
    // Track and thumb: the control itself, its thumb children and pseudo-elements.
    const own = (a, b) => [
        ...diff(a.el, b.el),
        ...(a.thumb ?? []).flatMap((t, n) => diff(t, b.thumb?.[n]).map((k) => `thumb ${k}`)),
    ];
    const out = {
        hover: own(base, hoverLook),
        active: own(base, activeLook),
        focusVisible: cut ? [] : ring,
        ringCut: cut,
        base: base.el,
    };
    for (const st of ['hover', 'active']) {
        if (!out[st].length && within[st] !== baseIn)
            out[st].push('something inside it');
    }
    if (parts && (!out.hover.length || !out.active.length)) {
        // Hovering the switch hovers its row too: force :hover on the closest label or row and look again.
        const row = await nodeOf(conn, `(() => { const rowOf = ${rowOf.toString()}; return rowOf(window.__loupeCtl[${i}]) })()`);
        if (row) {
            const viaRow = (a, b) => [
                ...own(a, b),
                ...diff(a.row, b.row).map((k) => `row ${k}`),
            ];
            try {
                await conn.call('CSS.forcePseudoState', { nodeId: row, forcedPseudoClasses: ['hover'] });
                if (!out.hover.length) {
                    await conn.call('CSS.forcePseudoState', { nodeId: el, forcedPseudoClasses: ['hover'] });
                    await wait(40);
                    out.hover = viaRow(base, await read());
                }
                if (!out.active.length) {
                    await conn.call('CSS.forcePseudoState', { nodeId: el, forcedPseudoClasses: ['active', 'hover'] });
                    await wait(40);
                    out.active = viaRow(base, await read());
                }
            }
            finally {
                await conn.call('CSS.forcePseudoState', { nodeId: row, forcedPseudoClasses: [] }).catch(() => { });
                await conn.call('CSS.forcePseudoState', { nodeId: el, forcedPseudoClasses: [] }).catch(() => { });
            }
        }
    }
    return out;
}
export async function runControls(conn, size, { never = neverPattern(loadProfile()), scope = '', max = 150, exercise = true } = {}) {
    const wh = size
        ? parseSize(size)
        : heldSize(conn)
            ? parseSize(heldSize(conn))
            : await conn.evaluate('[innerWidth, innerHeight]');
    const [W, H] = wh;
    await conn.call('DOM.enable');
    await conn.call('CSS.enable');
    await conn.call('DOM.getDocument', { depth: 0 });
    // A pointer left over a control by an earlier click would make its default look like its hover.
    await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -10, y: -10 });
    await conn.evaluate(NO_MOTION);
    await conn.evaluate(`window.__loupeCtlScroll = (${scrolledNow.toString()})()`);
    const result = {
        url: await conn.evaluate('location.href'),
        viewport: `${W}x${H}`,
        controls: [],
        failures: [],
        counts: {},
    };
    try {
        const list = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${ctlList.toString()})(${JSON.stringify(scope)}, ${JSON.stringify(never)}, ${W}, ${H}, ${max}) })()`);
        if (list.error)
            throw new Error(list.error);
        result.total = list.total;
        if (list.total > list.controls.length) {
            result.note = `${list.total} controls; the first ${list.controls.length} checked (--max)`;
        }
        // States once per look (same tag, kind, classes and role): controls that share them share the result.
        const bySig = new Map();
        for (const c of list.controls) {
            if (c.disabled)
                continue;
            if (!bySig.has(c.signature))
                bySig.set(c.signature, await looks(conn, c.i, c.kind === 'switch'));
        }
        const twinKey = (c) => [c.tag, c.kind, c.cls, c.role].join('|');
        const enabledTwin = (c) => list.controls.find((o) => !o.disabled && twinKey(o) === twinKey(c));
        const isTouch = isTouchWidth(W);
        const pop = (i) => conn.evaluate(`(() => { ${PAGE_HELPERS} const POPUPS = ${JSON.stringify(POPUPS)}; return (${popNow.toString()})(${i}, ${W}, ${H}) })()`);
        const markPop = (i) => conn.evaluate(`(() => { const POPUPS = ${JSON.stringify(POPUPS)}; return (${popMark.toString()})(${i}) })()`);
        let menus = 0;
        const tabsDone = new Set();
        let discs = 0;
        let filters = 0;
        for (const c of list.controls) {
            const checks = {};
            const entry = {
                selector: c.selector,
                kind: c.kind,
                name: c.name,
                box: c.box,
                ...(c.disabled ? { disabled: true } : {}),
                checks,
            };
            // name
            if (c.kind !== 'input' && c.kind !== 'textarea') {
                checks.name = {
                    pass: !!c.name,
                    via: c.nameVia,
                    ...(c.name ? {} : { detail: c.iconOnly ? 'icon-only, and nothing names it — add aria-label' : 'no accessible name' }),
                };
            }
            if (c.iconOnly) {
                checks.tooltip = {
                    pass: c.tip === 'tooltip',
                    via: c.tip || 'none',
                    ...(c.tip === 'tooltip'
                        ? {}
                        : {
                            detail: c.tip === 'title'
                                ? 'only a native title, which never shows on touch or keyboard focus — wrap it in the tooltip component'
                                : 'icon-only with no tooltip — say what it does on hover and focus',
                        }),
                };
            }
            // states
            const lk = bySig.get(c.signature);
            if (lk && !c.disabled) {
                // A selected or checked option: hover changing nothing is by design — info, not a failure.
                const unchanged = (plain) => c.isSelected ? { info: true, selected: true, detail: 'selected — no hover change is expected' } : { detail: plain };
                if (!['input', 'textarea', 'select'].includes(c.kind)) {
                    checks.hover = {
                        pass: lk.hover.length > 0,
                        changes: lk.hover,
                        ...(lk.hover.length ? {} : unchanged('hover looks exactly like the default')),
                    };
                }
                checks.focusVisible = {
                    pass: lk.focusVisible.length > 0,
                    changes: lk.focusVisible,
                    ...(lk.focusVisible.length
                        ? {}
                        : {
                            detail: lk.ringCut
                                ? 'its focus ring is drawn outside it, where the window or a scrolling box cuts it off — draw it inside (a negative outline-offset)'
                                : 'keyboard focus shows no ring or change — on the control or the two boxes around it',
                        }),
                };
                if (!['input', 'textarea', 'select', 'link'].includes(c.kind)) {
                    checks.active = {
                        pass: lk.active.length > 0,
                        changes: lk.active,
                        ...(lk.active.length ? {} : unchanged('pressed looks exactly like the default')),
                    };
                }
            }
            if (c.disabled) {
                const twin = enabledTwin(c);
                const plain = c.opacity >= 0.75 && !/not-allowed|default/.test(c.cursor) && c.filter === 'none';
                if (twin) {
                    const same = twin.opacity === c.opacity &&
                        twin.color === c.color &&
                        twin.background === c.background &&
                        twin.border === c.border &&
                        twin.cursor === c.cursor &&
                        twin.filter === c.filter;
                    checks.disabledLooksDisabled = {
                        pass: !same,
                        twin: twin.selector,
                        ...(same ? { detail: `disabled, but it looks exactly like the enabled ${twin.name || twin.kind}` } : {}),
                    };
                }
                else {
                    checks.disabledLooksDisabled = {
                        pass: plain ? null : true,
                        ...(plain ? { detail: 'no enabled twin to compare with; full opacity and a pointer cursor' } : {}),
                    };
                }
            }
            if (c.radio?.first) {
                checks.oneStop = {
                    pass: c.radio.stops === 1,
                    stops: c.radio.stops,
                    ...(c.radio.stops === 1
                        ? {}
                        : {
                            detail: `${c.radio.stops} Tab stops in one radio group — only the checked one should be, and the arrow keys move between them`,
                        }),
                };
            }
            checks.target = {
                ...c.target,
                ...(c.target.pass ? {} : { detail: `${c.target.w}×${c.target.h}, under 24×24 and crowded by ${c.target.crowdedBy}` }),
            };
            // inputs
            if (c.input) {
                checks.label = {
                    pass: !!c.name,
                    via: c.nameVia,
                    ...(c.name
                        ? {}
                        : {
                            detail: c.nameVia === 'placeholder only' ? 'only a placeholder — it disappears as you type; add a <label>' : 'no label',
                        }),
                };
                if (c.input.placeholder && c.kind === 'input') {
                    checks.placeholderFits = {
                        pass: c.input.placeholderWidth <= c.input.room + 1,
                        needs: c.input.placeholderWidth,
                        room: c.input.room,
                        ...(c.input.placeholderWidth <= c.input.room + 1
                            ? {}
                            : { detail: `placeholder needs ${c.input.placeholderWidth}px, has ${c.input.room}px — it is cut off` }),
                    };
                }
                const inWindow = c.input.left >= -1 && c.input.right <= W + 1;
                const inBox = c.input.container == null || c.input.right <= c.input.container + 1;
                checks.widthFits = {
                    pass: inWindow && inBox,
                    right: c.input.right,
                    ...(inWindow && inBox
                        ? {}
                        : {
                            detail: inWindow
                                ? `runs ${c.input.right - (c.input.container ?? 0)}px past its container`
                                : `runs past the window (right edge ${c.input.right} of ${W})`,
                        }),
                };
                if (isTouch) {
                    checks.mobileFontSize = {
                        pass: c.input.fontSize >= 16,
                        info: true,
                        fontSize: c.input.fontSize,
                        ...(c.input.fontSize >= 16
                            ? {}
                            : { detail: `${c.input.fontSize}px text — iOS Safari zooms the page when it is focused; 16px avoids that` }),
                    };
                }
            }
            if (c.kind === 'select') {
                const opts = c.options ?? [];
                checks.readable = {
                    pass: opts.length > 0 && opts.every(Boolean),
                    options: opts.length,
                    ...(opts.every(Boolean) && opts.length ? {} : { detail: 'a native select with empty or no options' }),
                };
            }
            // exercise — safe kinds only, never a guarded one
            if (c.guard)
                entry.notExercised = c.guard;
            else if (!exercise)
                entry.notExercised = 'not exercised (--no-exercise)';
            else if (c.disabled)
                entry.notExercised = 'disabled';
            else if (c.kind === 'select')
                entry.notExercised = 'native select — its list is drawn by the browser, not the page';
            else if (['menu', 'combobox', 'popover'].includes(c.kind)) {
                if (menus++ >= 16)
                    entry.notExercised = 'over the limit of 16 menus per screen';
                else {
                    await markPop(c.i);
                    const p = await press(conn, c.i, never, async () => (await pop(c.i)).open);
                    if (!p.pressed)
                        entry.notExercised = p.refused ? `guarded — ${p.reason}` : 'gone before it could be opened';
                    else {
                        const now = await pop(c.i);
                        entry.via = p.via;
                        checks.opens = {
                            pass: now.open,
                            via: p.via,
                            ...(now.open ? {} : { detail: `nothing opened (aria-expanded ${now.expanded ?? 'not set'}) — by mouse or by the pointer sequence` }),
                        };
                        if (now.open) {
                            entry.popup = now.selector;
                            checks.fits = {
                                pass: now.fits,
                                box: now.box,
                                ...(now.fits ? {} : { detail: `the ${now.role || 'popup'} runs out of the ${W}×${H} window (box ${now.box.join(', ')})` }),
                            };
                            checks.notClipped = {
                                pass: !now.clippedBy,
                                ...(now.clippedBy
                                    ? {
                                        by: now.clippedBy,
                                        detail: `cut off by ${now.clippedBy}, which hides overflow — portal the menu to the body or let it escape`,
                                    }
                                    : {}),
                            };
                            if (c.kind !== 'popover') {
                                checks.readable = {
                                    pass: now.options > 0 && now.emptyOptions === 0 && now.readableOptions === now.options && (now.minFont ?? 12) >= 11,
                                    options: now.options,
                                    visible: now.readableOptions,
                                    minFont: now.minFont,
                                    ...(now.options > 0 && now.readableOptions === now.options && !now.emptyOptions
                                        ? {}
                                        : {
                                            detail: now.options
                                                ? `${now.options - now.readableOptions} of ${now.options} options can't be seen${now.emptyOptions ? `, ${now.emptyOptions} empty` : ''}`
                                                : 'no options inside',
                                        }),
                                };
                                const h0 = await conn.evaluate(`(${popHighlight.toString()})()`);
                                await key(conn, 'ArrowDown');
                                await wait(120);
                                const h1 = await conn.evaluate(`(${popHighlight.toString()})()`);
                                const moved = h1.sig !== h0.sig && h1.highlighted;
                                checks.arrowKeys = {
                                    pass: moved,
                                    ...(moved ? {} : { detail: "ArrowDown moved no highlight — keyboard users can't reach the options" }),
                                };
                            }
                            await key(conn, 'Escape');
                            await settle(conn, 120, 800);
                            let gone = await conn.evaluate(`(${popGone.toString()})(${c.i})`);
                            checks.escapeCloses = { pass: gone.closed, ...(gone.closed ? {} : { detail: 'Escape left it open' }) };
                            if (gone.closed) {
                                checks.focusReturns = {
                                    pass: gone.focusBack,
                                    ...(gone.focusBack ? {} : { detail: `focus went to ${gone.focusOn}, not back to the trigger` }),
                                };
                            }
                            if (!gone.closed) {
                                await key(conn, 'Escape');
                                await settle(conn, 120, 800);
                                gone = await conn.evaluate(`(${popGone.toString()})(${c.i})`);
                                if (!gone.closed) {
                                    await press(conn, c.i, never);
                                    gone = await conn.evaluate(`(${popGone.toString()})(${c.i})`);
                                }
                            }
                            checks.closed = { pass: gone.closed, ...(gone.closed ? {} : { detail: 'could not be closed again — left open' }) };
                        }
                    }
                }
            }
            else if (c.kind === 'tab') {
                const key2 = c.selector.split(' > ').slice(0, -1).join(' > ');
                if (c.selected === 'true')
                    entry.notExercised = 'already the selected tab';
                else if (tabsDone.has(key2))
                    entry.notExercised = 'one tab per tab list is switched';
                else {
                    tabsDone.add(key2);
                    const s0 = await conn.evaluate(`(${tabState.toString()})(${c.i})`);
                    const p = await press(conn, c.i, never);
                    if (!p.pressed)
                        entry.notExercised = p.refused ? `guarded — ${p.reason}` : 'gone';
                    else {
                        const s1 = await conn.evaluate(`(${tabState.toString()})(${c.i})`);
                        const ok = s1.mine && (s1.panel || s1.panels !== s0.panels);
                        checks.switchesPanel = {
                            pass: ok,
                            via: p.via,
                            ...(ok ? {} : { detail: s1.mine ? 'selected, but no panel changed' : 'pressing it did not select it' }),
                        };
                        if (s0.selected >= 0) {
                            const back = await conn.evaluate(`(${tabIndexOf.toString()})(${c.i}, ${s0.selected})`);
                            await press(conn, back, never);
                            const s2 = await conn.evaluate(`(${tabState.toString()})(${c.i})`);
                            checks.restored = { pass: s2.selected === s0.selected, info: true };
                        }
                    }
                }
            }
            else if (c.kind === 'disclosure') {
                if (discs++ >= 8)
                    entry.notExercised = 'over the limit of 8 disclosures per screen';
                else {
                    const d0 = await conn.evaluate(`(${discState.toString()})(${c.i})`);
                    const p = await press(conn, c.i, never);
                    if (!p.pressed)
                        entry.notExercised = p.refused ? `guarded — ${p.reason}` : 'gone';
                    else {
                        const d1 = await conn.evaluate(`(${discState.toString()})(${c.i})`);
                        const ok = d1.open !== d0.open && (d1.hasRegion === false || d1.region !== d0.region);
                        checks.opensRegion = {
                            pass: ok,
                            via: p.via,
                            ...(ok
                                ? {}
                                : {
                                    detail: d1.open === d0.open
                                        ? 'pressing it changed nothing (aria-expanded stayed the same)'
                                        : 'aria-expanded changed, but its region did not show or hide',
                                }),
                        };
                        await press(conn, c.i, never);
                        const d2 = await conn.evaluate(`(${discState.toString()})(${c.i})`);
                        checks.restored = { pass: d2.open === d0.open, info: true };
                    }
                }
            }
            else if (c.input?.filter) {
                if (filters++ >= 4)
                    entry.notExercised = 'over the limit of 4 filters per screen';
                else {
                    const inPage = (fn, a = '') => conn.evaluate(`(() => { ${PAGE_HELPERS} return (${fn.toString()})(${a}) })()`);
                    const f = await inPage(filterPrep, c.i);
                    if (!f.list || !f.words.length)
                        entry.notExercised = 'no list near it to filter';
                    else {
                        // Up to three words, each from a different region: pass on the first that narrows any region or brings up "no results".
                        let hit = null;
                        for (const word of f.words) {
                            await conn.evaluate(`window.__loupeCtl[${c.i}].focus({ preventScroll: true })`);
                            await conn.call('Input.insertText', { text: word }, 4000);
                            await settle(conn, 250, 1500);
                            const now = await inPage(filterCount);
                            if (now.changed.length || now.noResults) {
                                hit = { word, ...now };
                                break;
                            }
                            await conn.evaluate(`(${setValue.toString()})(${c.i}, ${JSON.stringify(f.value)})`);
                            await settle(conn, 150, 1000);
                        }
                        if (hit) {
                            const first = hit.changed[0];
                            checks.narrows = {
                                pass: true,
                                typed: hit.word,
                                ...(first ? { list: first.list, before: first.before, after: first.after } : {}),
                                ...(hit.noResults ? { noResults: true } : {}),
                                regions: hit.changed.length,
                            };
                        }
                        else {
                            checks.narrows = {
                                pass: null,
                                unknown: true,
                                typed: f.words,
                                regions: f.regions,
                                scope: f.scope,
                                detail: 'could not find the list it filters — check by hand',
                            };
                        }
                        await conn.evaluate(`(${setValue.toString()})(${c.i}, ${JSON.stringify(f.value)})`);
                        await settle(conn, 250, 1500);
                        checks.restored = { pass: (await inPage(filterCount)).same, info: true };
                        await conn.evaluate('document.activeElement?.blur?.()');
                    }
                }
            }
            else if (['switch', 'checkbox', 'segment', 'slider'].includes(c.kind)) {
                entry.notExercised = 'guarded — a real setting, never toggled';
            }
            else {
                entry.notExercised =
                    c.kind === 'link'
                        ? 'a link — not followed'
                        : c.kind === 'input' || c.kind === 'textarea'
                            ? 'not a filter — nothing typed'
                            : 'action — judged from its states only';
            }
            result.controls.push(entry);
        }
    }
    finally {
        await conn
            .evaluate(`(() => { document.activeElement?.blur?.(); (${restoreScrolled.toString()})(window.__loupeCtlScroll || []); for (const k of ['__loupeCtlScroll', '__loupeCtl', '__loupePop', '__loupePopBefore', '__loupeCtlTrigger', '__loupeFilter']) delete window[k]; document.getElementById('loupe-still')?.remove() })()`)
            .catch(() => { });
        await conn.call('Runtime.releaseObjectGroup', { objectGroup: 'loupe-ctl' }).catch(() => { });
    }
    for (const c of result.controls) {
        for (const [check, v] of Object.entries(c.checks)) {
            if (v.pass !== false && !v.unknown)
                continue;
            const [rubric, sev] = RUBRIC[check] ?? [null, 'low'];
            result.failures.push({
                selector: c.selector,
                kind: c.kind,
                name: c.name,
                check,
                severity: v.unknown ? 'unknown' : v.info ? 'info' : sev,
                rubric,
                detail: v.detail ?? '',
            });
        }
    }
    for (const f of result.failures)
        result.counts[f.check] = (result.counts[f.check] ?? 0) + 1;
    result.exercised = result.controls.filter((c) => !c.notExercised).length;
    result.guarded = result.controls
        .filter((c) => /^guarded/.test(c.notExercised ?? ''))
        .map((c) => c.name || c.selector);
    result.clean = !result.failures.some((f) => f.severity === 'high' || f.severity === 'medium');
    return result;
}
// ------------------------------------------------------------------ command line
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    requireNode22();
    const a = args();
    helpOrUsage(a, usage);
    const profile = loadProfile();
    const tgt = target(a, profile);
    const viewport = a.flag('viewport', process.env.LOUPE_VIEWPORT ?? '');
    const scope = a.flag('scope', '');
    const max = a.flag('max', '150');
    const exercise = !a.has('no-exercise');
    const out = jsonOut(a);
    if (a.argv.length)
        usageError(usage, `unexpected "${a.argv[0]}"`);
    if (viewport && !parseSize(viewport))
        usageError(usage, '--viewport must be WxH, e.g. 390x844');
    if (!/^\d+$/.test(max))
        usageError(usage, '--max must be a whole number');
    await main(async () => {
        const conn = await connect(tgt);
        try {
            const emu = viewport ? await emulate(conn, viewport) : null;
            let r;
            try {
                if (emu)
                    await settle(conn, 200, 1500);
                r = await runControls(conn, viewport, { never: neverPattern(profile), scope, max: Number(max), exercise });
            }
            finally {
                if (emu)
                    await emu.release().catch(() => { });
            }
            if (out)
                writeJson(out, r);
            // Whole JSON always (a cut-off one can't be parsed): indented when short, compact when long.
            const shown = out
                ? {
                    url: r.url,
                    viewport: r.viewport,
                    total: r.total,
                    exercised: r.exercised,
                    guarded: r.guarded,
                    failures: r.failures,
                    counts: r.counts,
                    clean: r.clean,
                }
                : r;
            const text = JSON.stringify(shown, null, 1);
            console.log(text.length > 20000 ? JSON.stringify(shown) : text);
        }
        finally {
            conn.close();
        }
    });
}
