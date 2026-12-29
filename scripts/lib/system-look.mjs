// Loupe — what one copied page is made of: its colours, type, spacing, corners, shadows and its
// components, each as it is drawn. Runs in the page, as part of the copy (lib/book-copy.mjs), so the
// design system is measured whenever a page is copied. lib/system.mjs puts the pages together.
/** `mine`: the page's elements; `known`: by index, the component each belongs to; `kinds`: [{ kind, match }].
 * `each`: every element's own look too, by its data-lp, to compare a drawn page with what it was. */
export function look(mine, known, kinds, each = false) {
    const layers = [
        ...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[popover]'),
    ].filter((e) => {
        const r = e.getBoundingClientRect();
        return (r.width > 8 &&
            r.height > 8 &&
            getComputedStyle(e).visibility === 'visible' &&
            (!e.hasAttribute('popover') || e.matches(':popover-open')));
    });
    const inLayer = (e) => layers.some((l) => l.contains(e));
    const num = (v) => Math.round(parseFloat(v) * 2) / 2;
    const hex = (c) => {
        const m = /rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c);
        if (!m)
            return /^(color|okl|lab|lch)/.test(c) ? c : '';
        const a = m[4] === undefined ? 1 : Number(m[4]);
        return a === 0
            ? ''
            : '#' +
                [m[1], m[2], m[3]]
                    .map((n) => Math.round(Number(n)).toString(16).padStart(2, '0'))
                    .join('') +
                (a < 1 ? Math.round(a * 255).toString(16).padStart(2, '0') : '');
    };
    const words = (e) => (e.getAttribute('aria-label') ||
        e.innerText ||
        e.getAttribute('placeholder') ||
        e.getAttribute('alt') ||
        '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
    const tally = () => {
        const m = new Map();
        return {
            add: (k, more) => {
                const v = m.get(k) ?? { n: 0, ...more };
                v.n++;
                m.set(k, v);
            },
            list: () => [...m].map(([value, v]) => ({ value, ...v })),
        };
    };
    const colors = tally();
    const type = tally();
    const spacing = tally();
    const radii = tally();
    const shadows = tally();
    const utility = /^(-|\[|.*[:[\]/]|(flex|grid|block|inline|hidden|relative|absolute|fixed|sticky|container|group|peer|rounded|border|shadow|bg|text|font|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|w|h|min|max|gap|space|items|justify|self|content|overflow|z|top|left|right|bottom|inset|transition|duration|ease|col|row|cursor|select|leading|tracking|divide|ring|opacity|size|shrink|grow|order|truncate|antialiased)(-.*)?|(css|sc|jsx|svelte|astro|_)[-_]?\w*\d\w*|ng-.*|rt-r-.*)$/;
    // Class names made by a build: Df4XUG, BY5QG.
    const made = (c) => /^(?=\w*\d)(?=\w*[A-Z])\w{4,10}$/.test(c);
    // What libraries build with, and what only places things: no part of a design anyone would name.
    const plumbing = /^(Primitive|Slot|Slottable|Styled|motion|Motion|m|Anonymous|ForwardRef|Memo|Fragment|Portal|Presence|Teleport|Transition|Suspense|Outlet|Box|Flex|Grid|Stack|HStack|VStack|Row|Col|Column|Center|Container|Wrapper|Inner|Root|Section|Main|Page|App|Text|Heading|Span|Div|Paragraph|Popper|Popper Content|Popper Anchor|Focus Scope|Dismissable Layer|Collection|Roving Focus Group|Visually Hidden|Scroll Area|Base)$|^(Scroll Area|Popper)\b|(Slot|Item Indicator|Viewport)$|^Arrow$|^(Rt|Mui) (Box|Flex|Grid|Text)\b|(Provider|Impl|Boundary|Context|Router|Route|Routes|Layout|Icon|Page|Screen|View|Template|Segment|Consumer)$/;
    const title = (t) => {
        t = t
            .replace(/^(?=\S*\d\S*_)[\w-]{4,12}_+(?=[A-Za-z]{3,}$)/, '')
            .replace(/^Mui([A-Z]\w*)-.*/, '$1')
            .replace(/^(app|ui|c|l|js|rt|ant|mat|mdc|chakra|mantine|el|v|q|p)-/, '')
            .replace(/^Base(?=[A-Z])/, '')
            .replace(/^btn$/i, 'Button')
            .replace(/__.*|--.*/g, '')
            .replace(/_[A-Za-z0-9]{5,}$/, '')
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/[-_]+/g, ' ')
            .trim();
        return t ? t[0].toUpperCase() + t.slice(1) : '';
    };
    const KIND = {
        'nav-link': 'Navigation link',
        'row-action': 'Row action',
        'menu-button': 'Menu button',
        'dialog-button': 'Button',
        disclosure: 'Disclosure',
        input: 'Field',
        button: 'Button',
        link: 'Link',
    };
    const PART = {
        HEADER: 'Header',
        FOOTER: 'Footer',
        NAV: 'Navigation',
        TABLE: 'Table',
        FORM: 'Form',
        DIALOG: 'Dialog',
    };
    const ROLE = {
        dialog: 'Dialog',
        alertdialog: 'Dialog',
        menu: 'Menu',
        listbox: 'List of choices',
        tablist: 'Tabs',
        navigation: 'Navigation',
        table: 'Table',
        grid: 'Table',
        tooltip: 'Tooltip',
    };
    // The component an element is of, by the name people use: past the plumbing, and Table.Cell is of Table.
    const names = new Map();
    const owner = (i) => {
        if (i < 0)
            return '';
        if (names.has(i))
            return names.get(i);
        let n = '';
        for (const c of known[i]?.component ?? []) {
            const [first, ...rest] = String(c).split('.');
            const t = title(first);
            if (t && !plumbing.test(t) && !(rest.length && plumbing.test(rest.join(' ')) && rest[0] !== 'Root')) {
                n = t.replace(/ /g, '');
                break;
            }
        }
        names.set(i, n);
        return n;
    };
    const components = [];
    const byElement = new Map();
    const all = [];
    const drawn = [];
    const place = new Map(mine.map((e, i) => [e, i]));
    mine.forEach((e, i) => {
        if (e.closest('svg,head,script,style,loupe-tools') && e.tagName !== 'svg')
            return;
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || (layers.length && !inLayer(e)))
            return;
        const s = getComputedStyle(e);
        if (s.visibility !== 'visible' || s.display === 'contents' || Number(s.opacity) < 0.05)
            return;
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
        const field = e.matches('input,select,textarea');
        const bg = hex(s.backgroundColor);
        const line = parseFloat(s.borderTopWidth) || parseFloat(s.borderBottomWidth)
            ? hex(parseFloat(s.borderTopWidth) ? s.borderTopColor : s.borderBottomColor)
            : '';
        if (own || field) {
            const c = hex(s.color);
            if (c)
                colors.add(`text ${c}`);
            type.add([
                s.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
                num(s.fontSize),
                s.fontWeight,
                s.lineHeight === 'normal' ? 'normal' : num(s.lineHeight),
                s.letterSpacing === 'normal' ? 0 : Math.round(parseFloat(s.letterSpacing) * 100) / 100,
            ].join('|'), { sample: words(e), tag: e.tagName.toLowerCase() });
        }
        if (bg)
            colors.add(`background ${bg}`);
        if (line)
            colors.add(`line ${line}`);
        if (/gradient/.test(s.backgroundImage)) {
            for (const [c] of s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)) {
                if (hex(c))
                    colors.add(`gradient ${hex(c)}`);
            }
        }
        for (const p of [
            'paddingTop',
            'paddingRight',
            'paddingBottom',
            'paddingLeft',
            'marginTop',
            'marginBottom',
            'rowGap',
            'columnGap',
        ]) {
            const v = num(s[p]);
            if (v > 0 && v <= 160)
                spacing.add(v);
        }
        const round = s.borderTopLeftRadius.endsWith('%')
            ? s.borderTopLeftRadius
            : num(s.borderTopLeftRadius);
        const boxed = !!bg || !!line || s.boxShadow !== 'none' || s.backgroundImage !== 'none';
        if (round && round !== '0%' && boxed) {
            radii.add(round === '50%' || (typeof round === 'number' && round >= Math.min(r.width, r.height) / 2)
                ? 'full'
                : round);
        }
        if (s.boxShadow !== 'none')
            shadows.add(s.boxShadow);
        if (each) {
            all.push([
                e,
                {
                    lp: e.dataset?.lp === undefined ? -1 : Number(e.dataset.lp),
                    ...((own || field) && {
                        color: hex(s.color),
                        size: num(s.fontSize),
                        weight: s.fontWeight,
                        family: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
                    }),
                    background: /gradient/.test(s.backgroundImage)
                        ? `gradient ${[...s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(([c]) => hex(c)).filter(Boolean).join(' ')}`
                        : bg,
                    border: line,
                    shadow: s.boxShadow === 'none' ? '' : s.boxShadow,
                    ...(boxed && {
                        radius: round || 0,
                        padding: `${num(s.paddingTop)} ${num(s.paddingLeft)}`,
                    }),
                },
            ]);
        }
        // ---- is it a component of its own?
        const mineIs = owner(i);
        const upIs = owner((e.parentElement ? place.get(e.parentElement) : undefined) ?? -1);
        const kind = kinds.find((k) => e.matches(k.match))?.kind;
        const role = e.getAttribute('role') ?? '';
        const whole = r.width * r.height > innerWidth * innerHeight * 0.7;
        const cls = [...e.classList].find((c) => !utility.test(c) &&
            !made(c.split('_').pop() ?? '') &&
            !plumbing.test(title(c)) &&
            !/active|open|current|selected|disabled/.test(c));
        let name = '';
        let from = '';
        if (kind && kind !== 'dialog') {
            name = KIND[kind] ?? title(kind);
            from = 'control';
            // A link drawn as a button is one, and one drawn as a box is what its class says.
            if (kind === 'link' && boxed) {
                name = /btn|button|cta/i.test(e.className) ? 'Button' : (cls && title(cls)) || name;
            }
            if (mineIs && mineIs !== upIs && !whole) {
                name = mineIs;
                from = 'code';
            }
        }
        else if (mineIs && mineIs !== upIs && !whole) {
            name = mineIs;
            from = 'code';
        }
        else if (ROLE[role] || PART[e.tagName]) {
            name = ROLE[role] ?? PART[e.tagName];
            from = 'part';
        }
        else if (!whole &&
            r.width >= 24 &&
            r.height >= 16 &&
            !e.matches('html,body,main,td,th,tr,thead,tbody,label,option,h1,h2,h3,h4,h5,h6,img,picture,video,code,pre,em,strong,small') &&
            (cls || e.tagName !== 'P') &&
            (line ||
                s.boxShadow !== 'none' ||
                s.backgroundImage !== 'none' ||
                (bg && bg !== hex(getComputedStyle(e.parentElement ?? e).backgroundColor)))) {
            name =
                (cls && title(cls)) ||
                    (r.height < 34 && own
                        ? 'Badge'
                        : e.querySelector('h1,h2,h3,h4,h5')
                            ? 'Card'
                            : 'Panel');
            from = 'box';
        }
        if (!name)
            return;
        let within = null;
        for (let p = e.parentElement; p; p = p.parentElement) {
            if (byElement.has(p)) {
                within = byElement.get(p).name;
                break;
            }
        }
        // What makes one look differ from another; its words and its width don't.
        const sign = [
            e.tagName === 'TEXTAREA' ? 'area' : '',
            bg,
            s.backgroundImage === 'none' ? '' : s.backgroundImage.slice(0, 80),
            line,
            s.boxShadow === 'none' ? '' : s.boxShadow,
            hex(s.color),
            round,
            from === 'control'
                ? `${num(s.fontSize)} ${s.fontWeight} ${num(s.paddingLeft)} ${num(s.paddingTop)}`
                : '',
            e.matches(':disabled,[aria-disabled=true]') ? 'off' : '',
        ].join('|');
        const c = {
            name,
            kind: kind ?? from,
            from,
            sign,
            text: words(e),
            lp: i,
            box: [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round),
            ...(within && within !== name && { within }),
            ...(known[i]?.file && { file: known[i].file, line: known[i].line || 0 }),
            ...(e.matches(':disabled,[aria-disabled=true]') && { disabled: true }),
            css: {
                color: hex(s.color),
                background: bg,
                border: line,
                radius: round,
                size: num(s.fontSize),
                weight: s.fontWeight,
                padding: `${num(s.paddingTop)} ${num(s.paddingLeft)}`,
                height: Math.round(r.height),
            },
        };
        byElement.set(e, c);
        components.push(c);
    });
    // One of each look is kept in full; of the rest, how many there are.
    const kept = new Map();
    for (const c of components) {
        const k = `${c.name}|${c.sign}`;
        const was = kept.get(k);
        if (was) {
            was.n++;
            if (c.within && !was.within)
                was.within = c.within;
        }
        else {
            kept.set(k, { ...c, n: 1 });
        }
    }
    for (const [e, x] of all) {
        let n = '';
        const head = /^H[1-6]$/.test(e.tagName) || e.closest('h1,h2,h3,h4,h5,h6');
        if (head && !byElement.has(e))
            n = 'Heading';
        for (let p = e; p && !n; p = p.parentElement) {
            if (byElement.has(p))
                n = byElement.get(p).name;
        }
        drawn.push({ ...x, name: n || (x.size ? 'Text' : 'Page') });
    }
    // ---- the names the code gives its values
    const named = new Map();
    const points = new Set();
    const times = new Map();
    const read = (rules, media) => {
        for (const raw of rules) {
            const x = raw;
            if (x.media && x.cssRules) {
                for (const [, w] of x.media.mediaText.matchAll(/(?:min|max)-width:\s*([\d.]+(?:px|em|rem))/g)) {
                    points.add(w);
                }
                read(x.cssRules, x.media.mediaText);
                continue;
            }
            if (x.cssRules?.length && !x.style) {
                read(x.cssRules, media);
                continue;
            }
            if (!x.style)
                continue;
            for (const [, d] of `${x.style.transitionDuration} ${x.style.animationDuration}`.matchAll(/([\d.]+m?s)\b/g)) {
                if (parseFloat(d))
                    times.set(d, (times.get(d) ?? 0) + 1);
            }
            if (x.selectorText &&
                /(^|,)\s*(:root|:host|html|body|\.dark|\.light|\[data-[\w-]+[^\]]*\])/.test(x.selectorText)) {
                for (const p of x.style) {
                    if (p.startsWith('--') && !/^--(tw|un|radix|swiper)-/.test(p)) {
                        const where = /dark/.test(`${media} ${x.selectorText}`) ? 'dark' : 'value';
                        named.set(p, { ...named.get(p), [where]: x.style.getPropertyValue(p).trim() });
                    }
                }
            }
        }
    };
    for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) {
        if (s.ownerNode?.id !== 'loupe-still') {
            try {
                read(s.cssRules, '');
            }
            catch { }
        }
    }
    const probe = document.createElement('i');
    probe.style.cssText = 'position:absolute;visibility:hidden';
    document.body.append(probe);
    const tokens = [...named].slice(0, 600).map(([name, v]) => {
        const now = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || v.value || v.dark || '';
        probe.style.color = '';
        let color = '';
        if (CSS.supports('color', now) && !/^(inherit|initial|unset|currentcolor)$/i.test(now)) {
            probe.style.color = now;
            color = hex(getComputedStyle(probe).color);
        }
        else if (/^[\d.]+ [\d.]+% [\d.]+%$/.test(now)) {
            probe.style.color = `hsl(${now})`;
            color = hex(getComputedStyle(probe).color);
        }
        return {
            name,
            value: now,
            ...(v.dark && v.dark !== v.value && { dark: v.dark }),
            ...(color && { color }),
        };
    });
    probe.remove();
    return {
        ...(each && { each: drawn }),
        layered: layers.length > 0,
        colors: colors.list(),
        type: type.list(),
        spacing: spacing.list(),
        radii: radii.list(),
        shadows: shadows.list(),
        components: [...kept.values()],
        tokens,
        breakpoints: [...points],
        times: [...times].map(([value, n]) => ({ value, n })),
    };
}
