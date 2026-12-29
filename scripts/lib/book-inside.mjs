// Loupe — what runs inside a page of the booklet: choosing elements, drawing an area, typing on
// the page, and the marks on it. The page has an address of its own to the browser (it is
// sandboxed), so it only talks with the booklet around it, by message.
//
// IMPORTANT: `inside` is serialized via `inside.toString()` and injected into a sandboxed iframe.
// Keep it completely self-contained with zero runtime references to outer module scope or
// TypeScript emit helpers.
export function inside() {
    const say = (kind, more = {}) => parent.postMessage({ loupe: kind, ...more }, '*');
    let mode = 'use';
    let marks = [];
    let k = 1;
    let chosen = null;
    let over = null;
    let typing = null;
    let draft = null;
    let act = null;
    let swallow = false;
    let ready = false;
    const host = document.createElement('loupe-tools');
    host.style.cssText =
        'all:initial;position:absolute;left:0;top:0;width:0;height:0;overflow:clip;z-index:2147483647;pointer-events:none';
    const top = host.attachShadow({ mode: 'closed' });
    top.innerHTML = `<style>
  :host{--pen:#d8432b;--k:1}
  *{corner-shape:squircle}
  [hidden]{display:none!important}
  .box{position:absolute;box-sizing:border-box;pointer-events:none;box-shadow:0 0 0 calc(1.5px*var(--k)) var(--pen),0 0 0 calc(3px*var(--k)) #ffffffd9}
  .box.over{background:#d8432b14}.box.sel{box-shadow:0 0 0 calc(2px*var(--k)) var(--pen),0 0 0 calc(3.5px*var(--k)) #ffffffe6,0 calc(6px*var(--k)) calc(22px*var(--k)) #0000002e}
  .glide{transition:left .13s cubic-bezier(.2,.8,.3,1),top .13s cubic-bezier(.2,.8,.3,1),width .13s cubic-bezier(.2,.8,.3,1),height .13s cubic-bezier(.2,.8,.3,1),border-radius .13s}
  .tag{position:absolute;left:0;bottom:calc(100% + 7px*var(--k));white-space:nowrap;font:600 calc(11.5px*var(--k))/calc(21px*var(--k)) "Loupe Sans",system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#fff;background:var(--pen);padding:0 calc(8px*var(--k));border-radius:calc(8px*var(--k));box-shadow:0 calc(1px*var(--k)) calc(5px*var(--k)) #0003}
  .tag em{font-style:normal;font-weight:500;margin-left:calc(7px*var(--k))}
  .tag.low{bottom:auto;top:calc(100% + 7px*var(--k))}.tag.in{bottom:auto;top:calc(5px*var(--k));left:calc(5px*var(--k))}.tag.foot{bottom:calc(5px*var(--k));left:calc(5px*var(--k))}.tag.end{left:auto;right:0}
  .h{position:absolute;width:calc(24px*var(--k));height:calc(24px*var(--k));margin:calc(-12px*var(--k));display:grid;place-items:center;pointer-events:auto;touch-action:none}
  .h::before{content:"";width:calc(10px*var(--k));height:calc(10px*var(--k));border-radius:calc(4px*var(--k));background:#fff;box-shadow:0 0 0 calc(1.5px*var(--k)) var(--pen),0 calc(1px*var(--k)) calc(4px*var(--k)) #0005;transition:scale .12s}.h:hover::before{scale:1.25}
  .h[data-h=n]::before,.h[data-h=s]::before{width:calc(18px*var(--k));height:calc(6px*var(--k))}.h[data-h=e]::before,.h[data-h=w]::before{width:calc(6px*var(--k));height:calc(18px*var(--k))}
  .thin .h[data-h=n],.thin .h[data-h=s],.flat .h[data-h=e],.flat .h[data-h=w]{display:none}
  .side{position:absolute;inset:calc(-6px*var(--k));border:calc(12px*var(--k)) solid transparent;clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,calc(12px*var(--k)) calc(12px*var(--k)),calc(100% - 12px*var(--k)) calc(12px*var(--k)),calc(100% - 12px*var(--k)) calc(100% - 12px*var(--k)),calc(12px*var(--k)) calc(100% - 12px*var(--k)),calc(12px*var(--k)) calc(12px*var(--k)));pointer-events:auto;cursor:move;touch-action:none}
  .line{position:absolute;background:var(--pen);border-radius:9px;box-shadow:0 0 0 calc(1px*var(--k)) #ffffffb3}.line.snap{box-shadow:none}
  .ghost{position:absolute;box-sizing:border-box;border-radius:calc(8px*var(--k));background:#d8432b24;box-shadow:0 0 0 calc(1.5px*var(--k)) var(--pen),0 calc(10px*var(--k)) calc(26px*var(--k)) #0003}
  .pin{position:absolute;pointer-events:auto;cursor:pointer;all:unset;position:absolute;box-sizing:border-box;min-width:calc(24px*var(--k));height:calc(24px*var(--k));padding:0 calc(5px*var(--k));border-radius:calc(11px*var(--k));background:var(--pen);color:#fff;font:600 calc(12px*var(--k))/calc(24px*var(--k)) "Loupe Sans",system-ui,sans-serif;text-align:center;box-shadow:0 0 0 calc(2px*var(--k)) #fff,0 calc(2px*var(--k)) calc(8px*var(--k)) #0004;pointer-events:auto;cursor:pointer}
  .pin.found{background:#fff;color:var(--pen);box-shadow:inset 0 0 0 calc(2px*var(--k)) var(--pen),0 calc(2px*var(--k)) calc(8px*var(--k)) #0004}.pin.found.on,.pin.found:hover{background:var(--pen);color:#fff}
  .pin.on:not(.found){box-shadow:0 0 0 calc(2px*var(--k)) #fff,0 0 0 calc(4.5px*var(--k)) var(--pen),0 calc(2px*var(--k)) calc(8px*var(--k)) #0004}.pin.done{background:#345a3d}.pin:focus-visible{outline:calc(2px*var(--k)) solid #000}
  .pin::after{content:attr(data-t);position:absolute;right:0;top:calc(100% + 7px*var(--k));width:max-content;max-width:calc(260px*var(--k));padding:calc(7px*var(--k)) calc(12px*var(--k));border-radius:calc(14px*var(--k));background:#212420;color:#f9f9f7;font:500 calc(12.5px*var(--k))/1.45 "Loupe Sans",system-ui,sans-serif;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;opacity:0;visibility:hidden;transition:opacity .12s .2s,visibility 0s .32s;pointer-events:none;z-index:2}.pin:hover,.pin:focus-visible{z-index:3}.pin:hover::after,.pin:focus-visible::after{opacity:1;visibility:visible;transition-delay:.2s,.2s}
  .area{position:absolute;box-sizing:border-box;border-radius:calc(10px*var(--k));background:#d8432b14;box-shadow:0 0 0 calc(2px*var(--k)) var(--pen),0 0 0 calc(3.5px*var(--k)) #ffffffd9}
  .area.done{box-shadow:0 0 0 calc(2px*var(--k)) #345a3d,0 0 0 calc(3.5px*var(--k)) #ffffffd9;background:none}
  .area.new{background:none;pointer-events:auto;cursor:move;touch-action:none;box-shadow:0 0 0 calc(2px*var(--k)) var(--pen),0 0 0 calc(3.5px*var(--k)) #ffffffe6,0 0 0 9999px #1a1c1933}
  .busy .h,.busy .side{pointer-events:none}.drawing .h{display:none}
  @media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important}}
  </style><div id="d"></div><div id="m"></div><div id="o"></div><div id="c"></div><div id="g"></div>`;
    const layer = (id) => top.getElementById(id);
    const put = () => {
        if (!host.isConnected)
            document.documentElement.append(host);
    };
    // What is drawn over the page never makes the page itself larger.
    let wide = 0;
    let high = 0;
    const measure = () => {
        put();
        host.style.display = 'none';
        const d = document.documentElement;
        wide = d.scrollWidth;
        high = d.scrollHeight;
        Object.assign(host.style, { display: '', width: wide + 'px', height: high + 'px' });
    };
    const by = (lp) => document.querySelector(`[data-lp="${Number(lp)}"]`);
    /** A finding knows its element as the review did: a selector, or text=<its words>. */
    const seek = (s) => {
        if (!s)
            return null;
        const t = /^text=(.+)$/.exec(s)?.[1].replace(/^["']|["']$/g, '').trim();
        if (t)
            return [...document.querySelectorAll('[data-lp]')].findLast((e) => words(e) === t) ?? null;
        try {
            const all = [
                ...document.querySelectorAll(s.replace(/\[(href|src)=(["'])\//g, '[$1$=$2/')),
            ].filter((e) => e.dataset.lp);
            return all.find((e) => e.getClientRects().length) ?? all[0] ?? null;
        }
        catch {
            return null;
        }
    };
    /** The part of it that shows: a picture larger than its frame is outlined at the frame. */
    const boxOf = (e) => {
        const r = e.getBoundingClientRect();
        let l = r.left;
        let t = r.top;
        let x = r.right;
        let y = r.bottom;
        if (getComputedStyle(e).position !== 'fixed') {
            for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
                const s = getComputedStyle(p);
                if (s.overflow !== 'visible') {
                    const q = p.getBoundingClientRect();
                    l = Math.max(l, q.left);
                    t = Math.max(t, q.top);
                    x = Math.min(x, q.right);
                    y = Math.min(y, q.bottom);
                }
                if (s.position === 'fixed')
                    break;
            }
        }
        if (x <= l || y <= t) {
            l = r.left;
            t = r.top;
            x = r.right;
            y = r.bottom;
        }
        return { x: l + scrollX, y: t + scrollY, w: x - l, h: y - t };
    };
    /** Words as they are written in the code: one run of text, not several put together. */
    const piece = (e) => {
        const w = document.createTreeWalker(e, 4);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
            const t = n.data.replace(/\s+/g, ' ').trim();
            if (t.length > 3)
                return t.slice(0, 90);
        }
        return '';
    };
    const spot = (e, b) => {
        Object.assign(e.style, {
            left: b.x + 'px',
            top: b.y + 'px',
            width: b.w + 'px',
            height: b.h + 'px',
        });
    };
    const NAMES = {
        a: 'Link',
        hr: 'Line',
        button: 'Button',
        input: 'Field',
        textarea: 'Field',
        select: 'Choice',
        img: 'Picture',
        svg: 'Icon',
        table: 'Table',
        tr: 'Row',
        td: 'Cell',
        th: 'Heading cell',
        li: 'List item',
        ul: 'List',
        ol: 'List',
        nav: 'Navigation',
        header: 'Header',
        footer: 'Footer',
        form: 'Form',
        dialog: 'Dialog',
        main: 'Main part',
        aside: 'Side part',
        section: 'Section',
        label: 'Label',
        body: 'Page',
        p: 'Text',
        span: 'Text',
    };
    const own = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    const what = (e) => {
        const t = e.localName;
        const r = e.getAttribute('role');
        if (e.dataset.lpShape)
            return e.dataset.lpShape;
        if (r && !/presentation|none/.test(r))
            return r[0].toUpperCase() + r.slice(1);
        if (/^h[1-6]$/.test(t))
            return 'Heading';
        return NAMES[t] ?? (own(e) ? 'Text' : 'Group');
    };
    const plain = (e) => ![...e.children].some((c) => c.localName !== 'br') &&
        !/^(input|textarea|select|img|svg|canvas|video)$/.test(e.localName);
    const words = (e) => (e.getAttribute('aria-label') ||
        e.innerText ||
        e.getAttribute('placeholder') ||
        e.getAttribute('alt') ||
        '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
    const pathOf = (e) => {
        const out = [];
        for (let x = e; x && x !== document.documentElement && out.length < 5; x = x.parentElement) {
            if (x.id) {
                out.unshift('#' + CSS.escape(x.id));
                break;
            }
            const c = [...x.classList]
                .filter((n) => n.length < 40)
                .slice(0, 2)
                .map((n) => '.' + CSS.escape(n))
                .join('');
            const same = x.parentElement
                ? [...x.parentElement.children].filter((s) => s.localName === x.localName)
                : [];
            out.unshift(x.localName + c + (same.length > 1 ? `:nth-of-type(${same.indexOf(x) + 1})` : ''));
        }
        return out.join(' > ');
    };
    const LOOK = [
        'color',
        'background-color',
        'font-size',
        'font-weight',
        'line-height',
        'letter-spacing',
        'text-align',
        'padding-top',
        'padding-right',
        'padding-bottom',
        'padding-left',
        'gap',
        'border-radius',
        'display',
        'flex-direction',
        'justify-content',
        'align-items',
        'font-family',
    ];
    /** What holds a picture that can be swapped: the picture itself, or one behind other things. */
    const picOf = (e) => e.localName === 'img' || /url\(/.test(getComputedStyle(e).backgroundImage)
        ? e.localName === 'img'
            ? 'img'
            : 'ground'
        : '';
    const about = (e) => {
        const s = getComputedStyle(e);
        const chain = [];
        for (let x = e; x; x = x.parentElement) {
            if (x.dataset.lp) {
                chain.push(Number(x.dataset.lp), ...(x.dataset.lpOf ? [Number(x.dataset.lpOf)] : []));
            }
        }
        const kin = (x) => x?.dataset?.lp ? Number(x.dataset.lp) : null;
        const r = e.getBoundingClientRect();
        return {
            lp: Number(e.dataset.lp),
            chain,
            what: what(e),
            text: words(e),
            selector: pathOf(e),
            classes: [...e.classList].slice(0, 8),
            id: e.id,
            near: e.id ? '' : e.closest('[id]')?.id ?? '',
            piece: piece(e),
            plain: plain(e) && !e.dataset.lpShape,
            pic: picOf(e),
            alt: e.localName === 'img' ? e.alt : null,
            before: kin(e.previousElementSibling),
            after: kin(e.nextElementSibling),
            box: boxOf(e),
            seen: [r.left, r.top, r.width, r.height],
            look: Object.fromEntries(LOOK.map((p) => [p, s.getPropertyValue(p)])),
        };
    };
    // ---- drawn over the page
    const div = (cls, ...children) => {
        const n = document.createElement('div');
        n.className = cls;
        n.append(...children);
        return n;
    };
    const grips = (list) => list.map((h) => {
        const n = div('h');
        n.dataset.h = h;
        n.style.cssText =
            'left:' +
                (/w/.test(h) ? 0 : /e/.test(h) ? 100 : 50) +
                '%;top:' +
                (/n/.test(h) ? 0 : /s/.test(h) ? 100 : 50) +
                '%;cursor:' +
                h +
                '-resize';
        return n;
    });
    const tag = () => Object.assign(document.createElement('span'), { className: 'tag' });
    // One of each, moved from place to place, so that it glides instead of blinking.
    const overBox = div('box over', tag());
    const selBox = div('box sel', tag(), ...grips(['e', 's', 'se']));
    const areaBox = div('area', div('side'), tag(), ...grips(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']));
    overBox.hidden = selBox.hidden = areaBox.hidden = true;
    layer('o').append(overBox);
    layer('c').append(selBox);
    layer('d').append(areaBox);
    const sized = (b) => Math.round(b.w) + ' × ' + Math.round(b.h);
    /** The label: above, or below, or inside where there is no room; never past the right edge. */
    const label = (n, b, name, first = '') => {
        const t = n.querySelector('.tag');
        const up = b.y - scrollY > 32 * k;
        const down = b.y + b.h - scrollY + 32 * k < innerHeight;
        t.replaceChildren(name, ...(!name
            ? [sized(b)]
            : act
                ? [Object.assign(document.createElement('em'), { textContent: sized(b) })]
                : []));
        t.className =
            'tag' +
                (first === 'low'
                    ? down
                        ? ' low'
                        : up && n !== selBox
                            ? ''
                            : n === selBox
                                ? ' foot'
                                : ' in'
                    : up
                        ? ''
                        : down
                            ? ' low'
                            : ' in');
        if (b.x - scrollX + t.offsetWidth > innerWidth)
            t.classList.add('end');
    };
    let heldAt = '';
    /** Where the chosen thing is in the view, for the toolbar beside it. Not while it is dragged or typed in. */
    const held = () => {
        const b = mode === 'edit' && chosen?.isConnected && !typing && !act ? boxOf(chosen) : null;
        const box = b ? [b.x - scrollX, b.y - scrollY, b.w, b.h].map(Math.round) : null;
        const now = JSON.stringify(box);
        if (now !== heldAt) {
            heldAt = now;
            say('held', { box });
        }
    };
    const small = (n, b) => {
        n.classList.toggle('thin', b.w < 64 * k);
        n.classList.toggle('flat', b.h < 64 * k);
    };
    function outline(n, e) {
        if (!e) {
            n.hidden = true;
            n.of = null;
            return;
        }
        if (n.of !== e) {
            n.classList.toggle('glide', Boolean(n.of));
            clearTimeout(n.still);
            n.still = setTimeout(() => n.classList.remove('glide'), 170);
        }
        n.of = e;
        n.hidden = false;
        const b = boxOf(e);
        const s = getComputedStyle(e);
        const r = s.borderTopLeftRadius;
        const g = 2 * k;
        spot(n, { x: b.x - g, y: b.y - g, w: b.w + 2 * g, h: b.h + 2 * g });
        n.style.borderRadius = r.endsWith('%')
            ? r
            : (parseFloat(r) || 0) + g * (parseFloat(r) ? 1 : 1.5) + 'px';
        n.style.setProperty('corner-shape', s.getPropertyValue('corner-top-left-shape') || 'round');
        label(n, b, e.dataset.lpName || what(e), n === selBox ? 'low' : '');
        small(n, b);
    }
    const sizes = (e) => mode === 'edit' &&
        e.localName !== 'body' &&
        (getComputedStyle(e).display !== 'inline' || /^(img|svg|video|canvas)$/.test(e.localName));
    const mine = () => marks.find((m) => m.on && m.area && !m.done && !m.found);
    const asBox = (a) => ({
        x: a[0],
        y: a[1],
        w: a[2],
        h: a[3],
    });
    /** The box being drawn or written about, or the drawn mark that is chosen: both can be moved. */
    function paintArea() {
        const m = draft || act?.fresh ? null : mine();
        const r = act?.r ?? draft ?? (m?.area ? asBox(m.area) : null);
        areaBox.hidden = !r;
        if (!r)
            return;
        areaBox.className =
            'area' + (m ? '' : ' new') + (act ? ' busy' : '') + (act?.fresh ? ' drawing' : '');
        spot(areaBox, r);
        label(areaBox, r, '', 'low');
        small(areaBox, r);
    }
    function paint() {
        put();
        top.host.style.setProperty('--k', String(k));
        outline(overBox, over && over !== chosen && over.isConnected && !typing && !act ? over : null);
        outline(selBox, chosen?.isConnected && !typing && act?.kind !== 'move' ? chosen : null);
        for (const h of selBox.querySelectorAll('.h')) {
            h.hidden = !(chosen && sizes(chosen));
        }
        paintArea();
        held();
        const drawn = draft || act?.fresh ? null : mine();
        const used = [];
        layer('m').replaceChildren(...marks.flatMap((m) => {
            const e = (m.lp != null ? by(m.lp) : null) ?? seek(m.selector);
            const b = e && e.getClientRects().length
                ? boxOf(e)
                : m.area
                    ? { x: m.area[0], y: m.area[1], w: m.area[2], h: m.area[3] }
                    : null;
            if (!b)
                return [];
            const p = document.createElement('button');
            p.className =
                'pin' + (m.done ? ' done' : '') + (m.found ? ' found' : '') + (m.on ? ' on' : '');
            p.textContent = m.found || m.id.slice(1);
            p.dataset.t = m.note;
            p.setAttribute('aria-label', `${m.found ? `Found ${m.found}` : `Mark ${m.id}`}: ${m.note}`);
            let x = Math.min(Math.max(b.x + b.w - 12 * k, 2 * k), wide - 28 * k);
            const y = Math.max(b.y - 12 * k, 2 * k);
            while (used.some(([u, v]) => Math.abs(u - x) < 26 * k && Math.abs(v - y) < 20 * k)) {
                x -= 28 * k;
            }
            used.push([x, y]);
            p.style.left = x + 'px';
            p.style.top = y + 'px';
            p.onclick = (ev) => {
                ev.stopPropagation();
                say('mark', { id: m.id });
            };
            if (e || !m.area || m === drawn)
                return [p];
            const a = document.createElement('div');
            a.className = 'area' + (m.done ? ' done' : '');
            spot(a, b);
            return [a, p];
        }));
        if (!act)
            cursor(mode === 'draw' ? 'crosshair' : mode === 'use' ? '' : 'default');
    }
    // The page's own links and buttons would show their own cursor.
    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    let shown = '';
    function cursor(c) {
        if (c !== shown) {
            shown = c;
            sheet.replaceSync(c
                ? '*{cursor:' +
                    c +
                    '!important' +
                    (mode === 'draw' ? ';touch-action:none!important' : '') +
                    '}'
                : '');
        }
    }
    const choose = (e, tell = true) => {
        chosen = e;
        draft = null;
        over = null;
        paint();
        if (tell)
            say('chosen', { element: e ? about(e) : null });
    };
    // ---- the pointer
    const hit = (ev) => ev
        .composedPath()
        .find((n) => n.nodeType === 1 && n.dataset?.lp) ?? null;
    const ours = (ev) => ev.composedPath().includes(host);
    const on = (type, fn) => addEventListener(type, fn, { capture: true, passive: false });
    let soon = 0;
    const later = () => {
        soon ||= requestAnimationFrame(() => {
            soon = 0;
            if (act)
                step();
            else
                paint();
        });
    };
    on('pointermove', (ev) => {
        if (act) {
            if (ev.pointerId === act.id) {
                if (!ev.buttons)
                    return finish(true);
                Object.assign(act, { cx: ev.clientX, cy: ev.clientY, shift: ev.shiftKey, alt: ev.altKey });
                later();
            }
            return;
        }
        if (mode !== 'edit' || ev.pointerType === 'touch')
            return;
        const e = ours(ev) ? null : hit(ev);
        if (e !== over) {
            over = e;
            later();
        }
    });
    on('mouseout', (ev) => {
        if (!ev.relatedTarget && over && !act) {
            over = null;
            paint();
        }
    });
    // ---- dragging: a new box, a box by its handles or as a whole, an element's size, its place
    /** The edges of what is on the page, for a box to fall in line with. */
    const edges = (not) => {
        const x = [];
        const y = [];
        for (const e of [...document.querySelectorAll('[data-lp]')].slice(0, 1500)) {
            const r = e.getBoundingClientRect();
            if (e === not ||
                r.width < 8 ||
                r.height < 8 ||
                r.bottom < -innerHeight ||
                r.top > 2 * innerHeight) {
                continue;
            }
            const l = r.left + scrollX;
            const t = r.top + scrollY;
            const w = r.right + scrollX;
            const h = r.bottom + scrollY;
            x.push([l, t, h], [w, t, h]);
            y.push([t, l, w], [h, l, w]);
        }
        return { x, y };
    };
    const near = (list, v) => {
        let best = null;
        if (!act?.alt) {
            for (const l of list) {
                const d = Math.abs(l[0] - v);
                if (d < 6 * k && (!best || d < Math.abs(best[0] - v)))
                    best = l;
            }
        }
        return best;
    };
    const line = (cls, x, y, w, h) => {
        const n = div('line ' + cls);
        spot(n, { x, y, w, h });
        return n;
    };
    const guides = (r, gx, gy) => {
        layer('g').replaceChildren(...(gx
            ? [
                line('snap', gx[0] - k / 2, Math.min(gx[1], r.y), k, Math.max(gx[2], r.y + r.h) - Math.min(gx[1], r.y)),
            ]
            : []), ...(gy
            ? [
                line('snap', Math.min(gy[1], r.x), gy[0] - k / 2, Math.max(gy[2], r.x + r.w) - Math.min(gy[1], r.x), k),
            ]
            : []));
    };
    const within = (v, most) => Math.min(Math.max(v, 0), most);
    function begin(ev, more) {
        measure();
        act = {
            id: ev.pointerId,
            cx: ev.clientX,
            cy: ev.clientY,
            sx: ev.clientX + scrollX,
            sy: ev.clientY + scrollY,
            shift: ev.shiftKey,
            alt: ev.altKey,
            ...more,
        };
        focus();
    }
    function step() {
        const a = act;
        const px = a.cx + scrollX;
        const py = a.cy + scrollY;
        if (!a.moved) {
            if (Math.hypot(px - a.sx, py - a.sy) < 3 * k)
                return;
            a.moved = true;
            over = null;
            a.lines = edges(a.not);
            try {
                document.documentElement.setPointerCapture(a.id);
            }
            catch { }
            a.start?.();
            paint();
            cursor(a.cursor);
        }
        a.run(px, py, px - a.sx, py - a.sy);
        // At the edge of the view the page goes along.
        const go = a.cy < 10 * k ? -1 : a.cy > innerHeight - 10 * k ? 1 : 0;
        const was = scrollY;
        if (go) {
            scrollBy({ top: go * 9 * k, behavior: 'instant' });
            if (scrollY !== was)
                later();
        }
    }
    function finish(keep) {
        const a = act;
        if (!a)
            return;
        if (keep)
            step();
        act = null;
        cancelAnimationFrame(soon);
        soon = 0;
        swallow = Boolean(a.moved);
        layer('g').replaceChildren();
        try {
            document.documentElement.releasePointerCapture(a.id);
        }
        catch { }
        if (a.moved) {
            if (keep)
                a.done(a.r);
            else
                a.undo?.();
        }
        measure();
        paint();
    }
    const told = (r) => ({
        area: [r.x, r.y, r.w, r.h].map(Math.round),
        seen: [r.x - scrollX, r.y - scrollY, r.w, r.h].map(Math.round),
    });
    /** Where a box ends up: a new one goes to the booklet, a mark's own is changed there. */
    const placed = (m, keep) => (r) => {
        if (!r)
            return;
        if (m) {
            m.area = told(r).area;
            say('resize', { id: m.id, ...told(r) });
        }
        else {
            draft = r;
            say('area', { ...told(r), keep });
        }
    };
    function sizing(from, h, more) {
        return {
            cursor: h + '-resize',
            ...more,
            run(_px, _py, dx, dy) {
                let l = from.x;
                let t = from.y;
                let r = from.x + from.w;
                let b = from.y + from.h;
                const gx = /[ew]/.test(h) ? near(act.lines.x, (/w/.test(h) ? l : r) + dx) : null;
                const gy = /[ns]/.test(h) ? near(act.lines.y, (/n/.test(h) ? t : b) + dy) : null;
                if (/w/.test(h))
                    l = within(gx?.[0] ?? l + dx, wide);
                if (/e/.test(h))
                    r = within(gx?.[0] ?? r + dx, wide);
                if (/n/.test(h))
                    t = within(gy?.[0] ?? t + dy, high);
                if (/s/.test(h))
                    b = within(gy?.[0] ?? b + dy, high);
                const square = act.shift && h.length === 2;
                if (square) {
                    const s = Math.max(Math.abs(r - l), Math.abs(b - t));
                    if (/w/.test(h))
                        l = r - s * (r < l ? -1 : 1);
                    else
                        r = l + s * (r < l ? -1 : 1);
                    if (/n/.test(h))
                        t = b - s * (b < t ? -1 : 1);
                    else
                        b = t + s * (b < t ? -1 : 1);
                }
                act.r = {
                    x: Math.min(l, r),
                    y: Math.min(t, b),
                    w: Math.max(Math.abs(r - l), more.least ?? 0),
                    h: Math.max(Math.abs(b - t), more.least ?? 0),
                };
                paintArea();
                guides(act.r, square ? null : gx, square ? null : gy);
            },
        };
    }
    const moving = (from, more) => ({
        cursor: 'grabbing',
        ...more,
        run(_px, _py, dx, dy) {
            if (act.shift) {
                if (Math.abs(dx) > Math.abs(dy))
                    dy = 0;
                else
                    dx = 0;
            }
            const pull = (list, v, len) => {
                const a = near(list, v);
                const b = near(list, v + len);
                if (a && (!b || Math.abs(a[0] - v) <= Math.abs(b[0] - v - len)))
                    return [a[0], a];
                if (b)
                    return [b[0] - len, b];
                return [v, null];
            };
            const [x, gx] = pull(act.lines.x, from.x + dx, from.w);
            const [y, gy] = pull(act.lines.y, from.y + dy, from.h);
            act.r = { ...from, x: within(x, wide - from.w), y: within(y, high - from.h) };
            paintArea();
            guides(act.r, gx, gy);
        },
    });
    /** An element's own size, seen at once and written down when let go. */
    function resizing(e, h) {
        const was = e.getAttribute('style');
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        const n = (p) => parseFloat(s.getPropertyValue(p)) || 0;
        const less = s.boxSizing === 'border-box'
            ? [0, 0]
            : [
                n('padding-left') + n('padding-right') + n('border-left-width') + n('border-right-width'),
                n('padding-top') + n('padding-bottom') + n('border-top-width') + n('border-bottom-width'),
            ];
        let props = {};
        return {
            kind: 'size',
            not: e,
            cursor: h + '-resize',
            run(_px, _py, dx, dy) {
                const x = r.left + scrollX;
                const y = r.top + scrollY;
                const gx = /e/.test(h) ? near(act.lines.x, x + r.width + dx) : null;
                const gy = /s/.test(h) ? near(act.lines.y, y + r.height + dy) : null;
                props = {};
                if (/e/.test(h)) {
                    Object.assign(props, {
                        width: Math.max(8, Math.round((gx ? gx[0] - x : r.width + dx) - less[0])) + 'px',
                        'max-width': '100%',
                    });
                }
                if (/s/.test(h)) {
                    props.height = Math.max(8, Math.round((gy ? gy[0] - y : r.height + dy) - less[1])) + 'px';
                }
                for (const [p, v] of Object.entries(props))
                    e.style.setProperty(p, v, 'important');
                outline(selBox, e);
                guides(boxOf(e), gx, gy);
            },
            done() {
                say('edit', { op: { op: 'style', lp: Number(e.dataset.lp), props }, element: about(e) });
                say('chosen', { element: about(e), quiet: true });
            },
            undo() {
                if (was == null)
                    e.removeAttribute('style');
                else
                    e.setAttribute('style', was);
            },
        };
    }
    /** An element's place among its neighbours: a line shows where it will go. */
    function reordering(e) {
        const parentEl = e.parentElement;
        if (!parentEl)
            return null;
        const kin = [...parentEl.children].filter((x) => x.dataset.lp && x.getClientRects().length);
        const others = kin.filter((x) => x !== e);
        if (!others.length || e.localName === 'body')
            return null;
        const was = e.getAttribute('style');
        const from = boxOf(e);
        const back = () => {
            if (was == null)
                e.removeAttribute('style');
            else
                e.setAttribute('style', was);
        };
        let to = null;
        let after = false;
        return {
            kind: 'move',
            cursor: 'grabbing',
            start: () => e.style.setProperty('opacity', '.3', 'important'),
            run(px, py, dx, dy) {
                const boxes = others.map((x) => [x, boxOf(x)]);
                const away = ([, b]) => Math.hypot(Math.max(b.x - px, 0, px - b.x - b.w), Math.max(b.y - py, 0, py - b.y - b.h));
                const [x, b] = boxes.reduce((p, q) => (away(q) < away(p) ? q : p));
                const all = [...boxes.map((q) => q[1]), from];
                const row = all.some((p) => p !== b &&
                    Math.min(p.y + p.h, b.y + b.h) - Math.max(p.y, b.y) > Math.min(p.h, b.h) / 2);
                after = row ? px > b.x + b.w / 2 : py > b.y + b.h / 2;
                const i = kin.indexOf(x);
                const same = kin[after ? i + 1 : i - 1] === e;
                to = same ? null : x;
                const ghost = div('ghost');
                spot(ghost, { ...from, x: from.x + dx, y: from.y + dy });
                const w = 3 * k;
                layer('g').replaceChildren(ghost, ...(same
                    ? []
                    : [
                        row
                            ? line('', b.x + (after ? b.w + w / 2 : -1.5 * w), b.y, w, b.h)
                            : line('', b.x, b.y + (after ? b.h + w / 2 : -1.5 * w), b.w, w),
                    ]));
            },
            done() {
                back();
                if (to) {
                    say('edit', {
                        op: { op: 'move', lp: Number(e.dataset.lp), to: Number(to.dataset.lp), after },
                        element: about(e),
                        redraw: true,
                    });
                }
            },
            undo: back,
        };
    }
    on('pointerdown', (ev) => {
        swallow = false;
        if (act || ev.button || !ev.isPrimary || typing || ours(ev))
            return;
        if (mode === 'draw') {
            const was = draft;
            begin(ev, sizing({ x: ev.clientX + scrollX, y: ev.clientY + scrollY, w: 0, h: 0 }, 'se', {
                fresh: true,
                cursor: 'crosshair',
                done(r) {
                    if (r && r.w * r.h > 60 && r.w > 4 && r.h > 4)
                        placed()(r);
                    else
                        draft = was;
                },
            }));
        }
        else if (mode === 'edit' &&
            ev.pointerType !== 'touch' &&
            chosen?.contains(ev.composedPath()[0])) {
            const m = reordering(chosen);
            if (m)
                begin(ev, m);
        }
    });
    top.addEventListener('pointerdown', (e) => {
        const ev = e;
        if (act || ev.button || !ev.isPrimary)
            return;
        const target = ev.target;
        const h = target?.closest('.h')?.dataset.h;
        if (h && target && selBox.contains(target) && chosen)
            return begin(ev, resizing(chosen, h));
        if (!target || !areaBox.contains(target))
            return;
        const m = draft ? null : mine();
        const from = draft ?? (m?.area ? asBox(m.area) : null);
        if (!from)
            return;
        begin(ev, h ? sizing(from, h, { least: 6, done: placed(m) }) : moving(from, { done: placed(m) }));
    });
    on('pointerup', (ev) => {
        if (act?.id === ev.pointerId) {
            Object.assign(act, { cx: ev.clientX, cy: ev.clientY });
            finish(true);
        }
    });
    on('pointercancel', (ev) => {
        if (act?.id === ev.pointerId)
            finish(false);
    });
    on('mousedown', (ev) => {
        if (ours(ev)) {
            if (act)
                ev.preventDefault();
            return;
        }
        if (mode === 'use' || (typing && typing.contains(ev.target)))
            return;
        if (typing) {
            typing.blur();
            ev.preventDefault();
            return;
        }
        ev.preventDefault();
        focus();
    });
    /** The drawn box by keyboard: the arrows move it, with Alt they size it, with Shift in steps of ten. */
    function nudge(name, stepBy, size) {
        const m = draft ? null : mine();
        const r = draft ?? (m?.area ? asBox(m.area) : null);
        if (!r)
            return false;
        const dx = Number(name === 'ArrowRight') - Number(name === 'ArrowLeft');
        const dy = Number(name === 'ArrowDown') - Number(name === 'ArrowUp');
        placed(m, true)(size
            ? { ...r, w: Math.max(6, r.w + dx * stepBy), h: Math.max(6, r.h + dy * stepBy) }
            : {
                ...r,
                x: within(r.x + dx * stepBy, wide - r.w),
                y: within(r.y + dy * stepBy, high - r.h),
            });
        paint();
        return true;
    }
    on('click', (ev) => {
        if (swallow) {
            swallow = false;
            ev.preventDefault();
            ev.stopPropagation();
            return;
        }
        if (ours(ev) || (typing && typing.contains(ev.target)))
            return;
        ev.preventDefault();
        ev.stopPropagation();
        if (mode === 'edit') {
            const e = hit(ev);
            if (e)
                choose(e);
        }
        else if (mode === 'use') {
            const path = ev.composedPath();
            const a = path.find((n) => n.localName === 'a' && n.href);
            const b = path.find((n) => n.nodeType === 1 &&
                n.matches('button,summary,[role=tab],[role=button],[aria-haspopup],[aria-expanded]'));
            const inner = path.find((n) => n.localName === 'summary');
            if (inner && !a && inner.parentElement) {
                const det = inner.parentElement;
                det.open = !det.open;
            }
            if (a || b)
                say('go', { href: a?.href ?? '', label: words((a ?? b)) });
        }
    });
    on('dblclick', (ev) => {
        if (mode === 'edit' && chosen && !ours(ev)) {
            ev.preventDefault();
            if (chosen.localName === 'img')
                say('swap');
            else
                type();
        }
    });
    for (const t of ['submit', 'dragstart'])
        on(t, (ev) => ev.preventDefault());
    function type() {
        const e = chosen;
        if (!e || !plain(e) || e.dataset.lpShape || e.localName === 'hr' || typing)
            return;
        const was = e.innerText;
        typing = e;
        say('typing', { on: true });
        e.contentEditable = 'plaintext-only';
        paint();
        e.focus();
        getSelection()?.selectAllChildren(e);
        const end = (keep) => {
            if (typing !== e)
                return;
            typing = null;
            e.removeAttribute('contenteditable');
            say('typing', { on: false });
            const now = e.innerText.replace(/\n$/, '');
            if (!keep)
                e.innerText = was;
            else if (now !== was) {
                say('edit', { op: { op: 'text', lp: Number(e.dataset.lp), text: now }, element: about(e) });
            }
            getSelection()?.removeAllRanges();
            paint();
        };
        e.onblur = () => end(true);
        e.onkeydown = (ev) => {
            ev.stopPropagation();
            if (ev.key === 'Escape') {
                ev.preventDefault();
                end(false);
            }
            else if (ev.key === 'Enter' && !ev.shiftKey) {
                ev.preventDefault();
                end(true);
            }
        };
    }
    // ---- adding things, and swapping pictures
    const shows = (e) => Boolean(e.dataset.lp) &&
        e.getClientRects().length > 0 &&
        /^(static|relative)$/.test(getComputedStyle(e).position);
    const rgb = (c) => {
        const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(c);
        return m && !(Number(m[4]) < 0.5) ? m.slice(1, 4).map(Number) : null;
    };
    /** The colour something is filled with; of a gradient, its first. */
    const fill = (e) => {
        const s = getComputedStyle(e);
        return rgb(s.backgroundColor) ?? (/gradient/.test(s.backgroundImage) ? rgb(s.backgroundImage) : null);
    };
    const strong = (c) => Boolean(c) && Math.max(...c) - Math.min(...c) > 40;
    /** Where a new thing goes: in the box that is chosen, or after what is chosen, or by what is in the middle of the view. */
    function place() {
        const HOLDS = /^(div|section|main|article|aside|header|footer|form|nav)$/;
        const CLOSED = 'p,h1,h2,h3,h4,h5,h6,a,button,label,summary,ul,ol,dl,table,thead,tbody,tr,select,picture,svg';
        const given = chosen && chosen !== document.body ? chosen : null;
        let e = given ??
            document
                .elementsFromPoint(innerWidth / 2, innerHeight * 0.45)
                .find((x) => x.dataset?.lp &&
                x !== document.body &&
                !/^(main|section)$/.test(x.localName)) ??
            null;
        if (given && e && HOLDS.test(e.localName) && !own(e))
            return { e, inside: true };
        if (!e) {
            return {
                e: document.querySelector('main[data-lp],[role=main][data-lp]') ?? document.body,
                inside: true,
            };
        }
        for (let p = e.parentElement; p && p !== document.body; p = e.parentElement) {
            const s = getComputedStyle(p);
            const row = !given &&
                (/grid/.test(s.display) || (/flex/.test(s.display) && !/column/.test(s.flexDirection)));
            if (!p.dataset.lp ||
                (!p.matches(CLOSED) && !p.closest('svg,table') && !row && HOLDS.test(p.localName))) {
                break;
            }
            e = p;
        }
        return { e, inside: false };
    }
    function add({ kind, src, name }) {
        const { e, inside: putInside } = place();
        const model = (q, ok = () => true) => {
            const all = [...document.querySelectorAll(q)].filter((x) => shows(x) && plain(x) && Boolean(words(x)) && ok(x));
            const y = boxOf(e).y;
            return all.sort((a, b) => Math.abs(boxOf(a).y - y) - Math.abs(boxOf(b).y - y))[0];
        };
        const main = model('button,a,[role=button]', (x) => strong(fill(x)) && !x.closest('nav')) ??
            model('button,a,[role=button]', (x) => Boolean(fill(x)) && !x.closest('nav'));
        const like = kind === 'heading'
            ? model('h2') ?? model('h3')
            : kind === 'text'
                ? model('p')
                : kind === 'button'
                    ? main
                    : null;
        const own1 = main && fill(main);
        const dye = own1 && Math.min(...own1) < 225 ? own1 : [138, 143, 152];
        const ground = rgb(getComputedStyle(document.body).backgroundColor) ?? [255, 255, 255];
        const css = (c) => `rgb(${c.join(', ')})`;
        const ink = css(dye);
        const soft = css(dye.map((v, i) => Math.round(v * 0.14 + ground[i] * 0.86)));
        const into = getComputedStyle(putInside ? e : e.parentElement ?? e);
        const air = /flex|grid/.test(into.display) ? {} : { 'margin-top': '16px' };
        const LOOKS = {
            heading: like?.localName === 'h2'
                ? {}
                : like
                    ? { 'font-size': '28px', 'line-height': '1.25' }
                    : { 'font-size': '32px', 'font-weight': '700', 'line-height': '1.2' },
            text: {},
            button: like
                ? {}
                : {
                    'background-color': '#1f2937',
                    color: '#ffffff',
                    'font-weight': '600',
                    'padding-top': '12px',
                    'padding-bottom': '12px',
                    'padding-left': '20px',
                    'padding-right': '20px',
                    'border-radius': '10px',
                    'border-width': '0px',
                },
            picture: { width: '480px', 'max-width': '100%', 'border-radius': '12px' },
            box: {
                width: '360px',
                'max-width': '100%',
                'min-height': '160px',
                'padding-top': '24px',
                'padding-right': '24px',
                'padding-bottom': '24px',
                'padding-left': '24px',
                'background-color': soft,
                'border-radius': '16px',
            },
            circle: { width: '120px', height: '120px', 'background-color': ink, 'border-radius': '50%' },
            line: { width: '100%', height: '2px', 'background-color': ink, 'border-width': '0px' },
        };
        say('edit', {
            op: {
                op: 'add',
                kind,
                lp: Number(e.dataset.lp),
                inside: putInside,
                ...(like ? { like: Number(like.dataset.lp) } : {}),
                ...(src ? { src, name } : {}),
                props: { ...air, ...LOOKS[kind] },
            },
            element: about(e),
            redraw: true,
        });
    }
    /** Another picture in the same frame: the new one fills it, whatever its own shape is. */
    async function swap({ lp, src, name }) {
        const e = by(lp);
        if (!e)
            return;
        const op = { op: 'picture', lp, src, name };
        if (e.localName !== 'img') {
            e.style.setProperty('background-image', `url(${src})`, 'important');
            say('edit', { op, element: about(e) });
            return;
        }
        const img = e;
        const r = img.getBoundingClientRect();
        const w = Math.round(r.width);
        const h = Math.round(r.height);
        if (w && h) {
            op.props = {
                'aspect-ratio': `${w} / ${h}`,
                'object-fit': getComputedStyle(img).objectFit === 'contain' ? 'contain' : 'cover',
            };
        }
        const wear = () => {
            for (const [p, v] of Object.entries(op.props ?? {}))
                img.style.setProperty(p, v, 'important');
        };
        if (img.parentElement?.localName === 'picture') {
            for (const s of img.parentElement.querySelectorAll('source'))
                s.remove();
        }
        img.removeAttribute('srcset');
        img.removeAttribute('sizes');
        img.alt = '';
        wear();
        img.src = src;
        await img.decode().catch(() => { });
        if (op.props && Math.abs(img.getBoundingClientRect().width - w) > 1) {
            Object.assign(op.props, { width: w + 'px', 'max-width': '100%' });
            wear();
        }
        say('edit', { op, element: about(img) });
        say('chosen', { element: about(img), quiet: true });
        measure();
        paint();
    }
    const files = (d) => [...(d?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    on('dragover', (ev) => {
        if (!ev.dataTransfer?.types.includes('Files'))
            return;
        ev.preventDefault();
        if (mode !== 'edit')
            return;
        const e = hit(ev);
        if (e !== over) {
            over = e;
            later();
        }
    });
    on('drop', (ev) => {
        ev.preventDefault();
        const [f] = files(ev.dataTransfer);
        const e = hit(ev);
        if (!f || mode !== 'edit')
            return;
        if (e && e !== document.body)
            choose(e);
        say('dropped', { file: f, lp: e?.localName === 'img' ? Number(e.dataset.lp) : null });
    });
    on('paste', (ev) => {
        const [f] = files(ev.clipboardData);
        if (f && mode === 'edit') {
            ev.preventDefault();
            say('dropped', { file: f, lp: null });
        }
    });
    // ---- by keyboard: the arrows walk the page's elements
    function key(name) {
        if (typing)
            return;
        if (mode === 'draw' && /^Arrow/.test(name) && nudge(name, 1))
            return;
        if (name === 'Escape') {
            if (act)
                return finish(false);
            if (chosen)
                return choose(null);
            return say('key', { key: name });
        }
        if (mode !== 'edit' || (!chosen && /^Arrow(Left|Right)$/.test(name))) {
            return say('key', { key: name });
        }
        const e = chosen;
        const real = (n, d) => {
            while (n && !n.dataset?.lp)
                n = d(n);
            return n;
        };
        const to = !e
            ? /^Arrow/.test(name)
                ? real(document.querySelector('main,[role=main],h1') ?? document.body, (n) => n.parentElement)
                : null
            : name === 'ArrowUp'
                ? real(e.parentElement, (n) => n.parentElement)
                : name === 'ArrowDown'
                    ? real(e.firstElementChild, (n) => n.nextElementSibling)
                    : name === 'ArrowLeft'
                        ? real(e.previousElementSibling, (n) => n.previousElementSibling)
                        : name === 'ArrowRight'
                            ? real(e.nextElementSibling, (n) => n.nextElementSibling)
                            : null;
        if (to && to !== document.documentElement) {
            to.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
            return choose(to);
        }
        if (!/^Arrow/.test(name))
            say('key', { key: name });
    }
    on('keydown', (ev) => {
        if (mode === 'draw' && !typing && !ev.ctrlKey && !ev.metaKey) {
            if (/^Arrow/.test(ev.key) && nudge(ev.key, ev.shiftKey ? 10 : 1, ev.altKey)) {
                ev.preventDefault();
                return;
            }
            if (ev.key === 'Enter' && !draft) {
                ev.preventDefault();
                placed(null, true)({
                    x: scrollX + innerWidth * 0.35,
                    y: scrollY + innerHeight * 0.35,
                    w: innerWidth * 0.3,
                    h: innerHeight * 0.3,
                });
                paint();
                return;
            }
        }
        if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) {
            if (!typing && /^[zy]$/i.test(ev.key)) {
                ev.preventDefault();
                say('key', { key: ev.key === 'y' || ev.shiftKey ? 'redo' : 'undo' });
            }
            else if (chosen && !ev.altKey && /^d$/i.test(ev.key)) {
                ev.preventDefault();
                say('key', { key: 'double' });
            }
            return;
        }
        const first = ev.composedPath()[0];
        if (mode === 'use' &&
            /^Arrow(Left|Right)$/.test(ev.key) &&
            !first?.matches?.('input,textarea,select')) {
            return key(ev.key);
        }
        if (mode === 'use' && !/^(Escape|[a-z])$/i.test(ev.key))
            return;
        if ((/^Arrow|^Enter$/.test(ev.key) || mode !== 'use') && ev.key !== 'Tab')
            ev.preventDefault();
        if (ev.key === 'Enter' && mode === 'edit')
            return type();
        key(ev.key);
    });
    // ---- from the booklet
    addEventListener('message', (ev) => {
        if (ev.source !== parent || !ev.data?.loupe)
            return;
        const d = ev.data;
        if (d.loupe === 'set') {
            if (d.k)
                k = d.k;
            if (d.marks)
                marks = d.marks;
            if (d.mode && d.mode !== mode) {
                finish(false);
                mode = d.mode;
                typing?.blur();
                over = null;
                draft = null;
                if (mode !== 'edit')
                    chosen = null;
            }
            if (d.scroll && !ready)
                scrollTo(d.scroll[0], d.scroll[1]);
            if (!ready) {
                const seen = () => {
                    requestAnimationFrame(() => requestAnimationFrame(() => say('painted')));
                };
                if (document.readyState === 'complete')
                    seen();
                else
                    addEventListener('load', seen, { once: true });
            }
            ready = true;
            if ('chosen' in d) {
                const e = d.chosen == null ? null : by(d.chosen);
                if (e !== chosen)
                    choose(e, Boolean(e));
            }
            if ('area' in d)
                draft = d.area ? asBox(d.area) : null;
            measure();
            paint();
        }
        else if (d.loupe === 'style') {
            const e = by(d.lp);
            if (e) {
                for (const [p, v] of Object.entries(d.props)) {
                    if (v)
                        e.style.setProperty(p, v, 'important');
                    else
                        e.style.removeProperty(p);
                }
                paint();
                if (d.tell)
                    say('chosen', { element: about(e), quiet: true });
            }
        }
        else if (d.loupe === 'show') {
            const e = (d.lp != null ? by(d.lp) : null) ?? seek(d.selector);
            if (e)
                e.scrollIntoView({ block: d.near ? 'nearest' : 'center', behavior: 'instant' });
            else if (d.area)
                scrollTo(0, Math.max(0, d.area[1] - innerHeight / 3));
            paint();
        }
        else if (d.loupe === 'find') {
            say('found', {
                ask: d.ask,
                elements: d.selectors.map((s) => {
                    const e = seek(s);
                    return e ? about(e) : null;
                }),
            });
        }
        else if (d.loupe === 'drop') {
            if (act)
                finish(true);
        }
        else if (d.loupe === 'type') {
            type();
        }
        else if (d.loupe === 'add') {
            add(d);
        }
        else if (d.loupe === 'swap') {
            void swap(d);
        }
        else if (d.loupe === 'key') {
            key(d.key);
        }
    });
    addEventListener('scroll', () => say('scroll', { at: [scrollX, scrollY] }), { passive: true });
    // A panel inside the page scrolls too, and what is outlined goes with it.
    document.addEventListener('scroll', later, { capture: true, passive: true });
    addEventListener('resize', () => {
        measure();
        paint();
    });
    for (const e of document.querySelectorAll('[data-lp-scroll]')) {
        const [x, y] = (e.dataset.lpScroll ?? '').split(',').map(Number);
        e.scrollTo(x, y);
    }
    document.fonts?.ready.then(() => {
        measure();
        paint();
    });
    measure();
    say('ready');
}
