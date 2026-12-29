// Loupe — the kinds of interactive component, how to recognise one, and the
// published standard each is held to. `components sweep` finds one of each on
// screen, `components standards` turns the kinds a run met into a checklist.
//
//   match    CSS that recognises the kind, most specific kind first — an
//            element belongs to the first kind it matches
//   states   what must be designed; sweep forces the first five, the rest are
//            prop-driven (Storybook, or reached safely)
//   keys     what the keyboard must do (ARIA Authoring Practices)
//   rules    what good looks like, each with where it comes from (null: Loupe's own judgement)
const APG = 'https://www.w3.org/WAI/ARIA/apg/patterns/';
const WCAG = 'https://www.w3.org/WAI/WCAG22/Understanding/';
const NNG = 'https://www.nngroup.com/articles/';
const GOV = 'https://design-system.service.gov.uk/components/';
const FORCED = ['default', 'hover', 'focus', 'focus-visible', 'active'];
const TARGET = {
    text: 'target at least 24×24 CSS px, or spaced so a 24px circle on it touches no other target; aim for 44×44 on phones',
    source: `${WCAG}target-size-minimum.html`,
};
export const KINDS = [
    // The box itself: judged as a whole, no hover or press.
    {
        kind: 'dialog',
        whole: true,
        match: 'dialog[open], [role=dialog], [role=alertdialog]',
        states: ['default'],
        sources: [`${APG}dialog-modal/`],
        keys: 'focus moves inside when it opens; Tab stays inside; Escape closes; focus returns to what opened it — try it with cdp key',
        rules: [
            { text: 'it has a name, and what is behind it is dimmed and out of reach (showModal, or aria-modal with inert)', source: `${APG}dialog-modal/` },
            { text: 'one clear main action, and a visible way out', source: null },
            { text: 'it sits by what it is about, and covers no more than it must', source: null },
        ],
    },
    {
        kind: 'switch',
        match: '[role=switch]',
        states: [...FORCED, 'on', 'disabled'],
        sources: [`${APG}switch/`],
        keys: 'Space toggles; Enter may too',
        rules: [
            { text: 'role switch with aria-checked; the label stays the same when it flips', source: `${APG}switch/` },
            { text: 'on and off differ by more than colour', source: `${WCAG}use-of-color.html` },
            TARGET,
        ],
    },
    {
        kind: 'slider',
        match: '[role=slider], input[type=range]',
        states: [...FORCED, 'disabled'],
        sources: [`${APG}slider/`],
        keys: 'arrows step, Home and End go to the ends',
        rules: [
            { text: 'the value is exposed (aria-valuenow, with aria-valuetext when a number alone is unclear)', source: `${APG}slider/` },
            { text: 'works with a single click or tap, not only by dragging', source: `${WCAG}dragging-movements.html` },
            TARGET,
        ],
    },
    {
        kind: 'tab',
        match: '[role=tab]',
        states: [...FORCED, 'selected', 'disabled'],
        sources: [`${APG}tabs/`],
        keys: 'Tab enters on the active tab; Left and Right move between tabs and wrap',
        rules: [
            { text: 'aria-selected marks the active tab, which controls a role=tabpanel', source: `${APG}tabs/` },
            { text: 'the selected tab is obvious at a glance and not by colour alone', source: `${WCAG}use-of-color.html` },
            TARGET,
        ],
    },
    {
        kind: 'combobox',
        match: '[role=combobox]',
        states: [...FORCED, 'open', 'empty', 'error', 'disabled'],
        sources: [`${APG}combobox/`],
        keys: 'Down moves into the list, Enter accepts, Escape closes',
        rules: [
            { text: 'aria-expanded and aria-controls follow the popup; the highlighted option is announced', source: `${APG}combobox/` },
            { text: 'a visible label, not only a placeholder', source: `${NNG}form-design-placeholders/` },
            TARGET,
        ],
    },
    {
        kind: 'menu-button',
        match: '[aria-haspopup=menu], [aria-haspopup=true]',
        states: [...FORCED, 'open', 'disabled'],
        sources: [`${APG}menu-button/`],
        keys: 'Enter or Space opens on the first item; Escape closes and returns focus',
        rules: [
            { text: 'aria-haspopup and aria-expanded are set', source: `${APG}menu-button/` },
            { text: 'looks like it opens something (a chevron or a familiar ⋯)', source: null },
            TARGET,
        ],
    },
    {
        kind: 'dialog-button',
        match: '[aria-haspopup=dialog]',
        states: [...FORCED, 'disabled'],
        sources: [`${APG}dialog-modal/`],
        keys: 'opening moves focus inside; Tab stays inside; Escape closes; focus returns to this button',
        rules: [
            { text: 'the dialog has a name and one clear main action', source: `${APG}dialog-modal/` },
            TARGET,
        ],
    },
    {
        kind: 'disclosure',
        match: 'summary, button[aria-expanded], [role=button][aria-expanded]',
        states: [...FORCED, 'open'],
        sources: [`${APG}disclosure/`, `${APG}accordion/`],
        keys: 'Enter and Space open and close it',
        rules: [
            { text: 'aria-expanded follows the state, and an icon shows it', source: `${APG}disclosure/` },
            TARGET,
        ],
    },
    {
        kind: 'checkbox',
        match: 'input[type=checkbox], [role=checkbox]',
        states: [...FORCED, 'checked', 'mixed', 'disabled'],
        sources: [`${APG}checkbox/`],
        keys: 'Space toggles',
        rules: [
            { text: 'the label is clickable and toggles it', source: `${WCAG}labels-or-instructions.html` },
            { text: 'a partly selected group shows the mixed state', source: `${APG}checkbox/` },
            TARGET,
        ],
    },
    {
        kind: 'radio',
        match: 'input[type=radio], [role=radio]',
        states: [...FORCED, 'checked', 'disabled'],
        sources: [`${APG}radio/`],
        keys: 'Tab enters on the checked one; arrows move and check',
        rules: [
            { text: 'grouped under a name that asks the question', source: `${APG}radio/` },
            TARGET,
        ],
    },
    {
        kind: 'select',
        match: 'select, [aria-haspopup=listbox]',
        states: [...FORCED, 'open', 'error', 'disabled'],
        sources: [`${APG}listbox/`],
        keys: 'arrows move, Enter chooses, Escape closes',
        rules: [
            { text: 'a visible label; the current value is readable in full', source: `${WCAG}labels-or-instructions.html` },
            TARGET,
        ],
    },
    {
        kind: 'input',
        match: 'input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]):not([type=file]):not([type=color]), textarea, [contenteditable=true], [role=textbox], [role=searchbox]',
        states: [...FORCED, 'filled', 'error', 'disabled'],
        sources: [`${GOV}text-input/`, `${GOV}error-message/`],
        keys: 'Tab reaches it in reading order',
        rules: [
            { text: 'a visible label above it; a placeholder never replaces the label', source: `${NNG}form-design-placeholders/` },
            { text: 'width hints at the length of the answer', source: `${GOV}text-input/` },
            { text: 'an error is next to the field, in words, and what was typed is kept', source: `${GOV}error-message/` },
            { text: 'autocomplete is set on fields about the user', source: `${WCAG}identify-input-purpose.html` },
        ],
    },
    {
        kind: 'row-action',
        match: 'tr button, tr a[href], [role=row] button, [role=row] a[href], li button',
        states: [...FORCED, 'disabled', 'loading'],
        sources: [`${APG}button/`, `${APG}table/`],
        keys: 'reachable with Tab, without hovering the row first',
        rules: [
            { text: 'its name says which row it acts on', source: `${WCAG}headings-and-labels.html` },
            { text: 'visible on touch, not only when the row is hovered', source: null },
            TARGET,
        ],
    },
    {
        kind: 'button',
        match: 'button, [role=button], input[type=button], input[type=submit], input[type=reset]',
        states: [...FORCED, 'disabled', 'loading'],
        sources: [`${APG}button/`, `${NNG}button-states-communicate-interaction/`, `${GOV}button/`],
        keys: 'Enter and Space press it',
        rules: [
            { text: 'the label says what happens, in sentence case', source: `${GOV}button/` },
            { text: 'enabled, hover, focus, pressed and disabled each look different', source: `${NNG}button-states-communicate-interaction/` },
            { text: 'one main button per view; the others are quieter', source: 'https://www.carbondesignsystem.com/building-blocks/core/components/button/guidelines' },
            { text: 'feedback within 0.1 s; past 1 s it shows that it is working', source: `${NNG}response-times-3-important-limits/` },
            TARGET,
        ],
    },
    {
        kind: 'nav-link',
        match: 'nav a[href], [role=navigation] a[href], [role=menuitem], [role=treeitem]',
        states: [...FORCED, 'current'],
        sources: [`${APG}link/`, `${APG}breadcrumb/`],
        keys: 'Enter follows it',
        rules: [
            { text: 'the current page is marked with aria-current and visibly', source: `${APG}breadcrumb/` },
            TARGET,
        ],
    },
    {
        kind: 'link',
        match: 'a[href], [role=link]',
        states: [...FORCED],
        sources: [`${APG}link/`],
        keys: 'Enter follows it',
        rules: [
            { text: 'the text makes sense on its own — never "click here"', source: 'https://primer.style/product/getting-started/foundations/content/' },
            { text: 'inside a paragraph it differs from the text by more than colour', source: `${WCAG}use-of-color.html` },
        ],
    },
];
export const FORCED_STATES = FORCED;
export const kindOf = (name) => KINDS.find((k) => k.kind === String(name).replace(/-\d+$/, ''));
// Runs in the page: one representative of each kind (and of each clearly
// different look within a kind), marked data-loupe-kind="<id>". Only what can
// be seen and used counts; a disabled twin is marked data-loupe-kind-disabled.
export function pickKinds(kinds, variants) {
    const seen = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || el.closest('[aria-hidden=true],[inert]'))
            return false;
        for (let e = el; e; e = e.parentElement) {
            const cs = getComputedStyle(e);
            if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0)
                return false;
        }
        // Off the left edge or above the page is parked there on purpose (skip links, closed drawers).
        return r.right > 0 && r.bottom + scrollY > 0 && r.left < Math.max(innerWidth, document.documentElement.scrollWidth);
    };
    const off = (el) => el.matches(':disabled,[aria-disabled=true]');
    const name = (el) => (el.getAttribute('aria-label') ||
        el.labels?.[0]?.textContent ||
        textOf(el) ||
        el.getAttribute('placeholder') ||
        el.getAttribute('title') ||
        el.name ||
        '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
    const look = (el) => {
        const cs = getComputedStyle(el);
        return [
            el.tagName === 'TEXTAREA' ? 'area' : '',
            cs.backgroundColor,
            cs.borderTopWidth,
            cs.borderTopColor,
            cs.color,
            cs.fontSize,
            cs.borderRadius,
            /[\p{L}\p{N}]/u.test(el.textContent) ? 't' : 'i',
        ].join('|');
    };
    // Native checkboxes and radios are often hidden behind a styled label: use what the user sees.
    const shown = (el) => {
        if (seen(el))
            return el;
        const label = el.matches('input[type=checkbox],input[type=radio]') ? el.labels?.[0] : null;
        return label && seen(label) ? label : null;
    };
    for (const e of document.querySelectorAll('[data-loupe-kind],[data-loupe-kind-disabled]')) {
        e.removeAttribute('data-loupe-kind');
        e.removeAttribute('data-loupe-kind-disabled');
    }
    // Behind an open modal nothing can be used: look inside the top one only.
    const modal = [...document.querySelectorAll('dialog:modal,[aria-modal=true]')].filter(seen).pop();
    // What the element is in right now — a selected tab, a checked box — so those states count as seen.
    const now = (el) => [
        ['selected', '[aria-selected=true]'],
        ['checked', ':checked:not(option):not(select),[aria-checked=true]'],
        ['on', '[role=switch][aria-checked=true]'],
        ['mixed', '[aria-checked=mixed]'],
        ['current', '[aria-current]:not([aria-current=false])'],
        ['open', '[aria-expanded=true]'],
        ['error', '[aria-invalid=true]'],
        ['loading', '[aria-busy=true]'],
    ]
        .filter(([, q]) => el.matches(q))
        .map(([n]) => n)
        .concat(el.matches('input,textarea') &&
        !el.matches('[type=checkbox],[type=radio],[type=range]') &&
        el.value
        ? ['filled']
        : []);
    const groups = new Map();
    const all = kinds.map((k) => k.match).join(',');
    // One that something else covers can't be photographed: prefer one that is in the open.
    const open = (el) => {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const hit = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : el;
        return !hit || el.contains(hit) || hit.contains(el);
    };
    for (const el of [...(modal?.matches(all) ? [modal] : []), ...(modal ?? document).querySelectorAll(all)]) {
        const kind = kinds.find((k) => el.matches(k.match)).kind;
        const vis = shown(el);
        if (!vis)
            continue;
        const g = groups.get(kind) ?? { kind, count: 0, looks: new Map(), disabled: null };
        groups.set(kind, g);
        g.count++;
        if (off(el)) {
            g.disabled ??= vis;
            continue;
        }
        const is = now(el);
        const l = look(vis) + is.join(',');
        const entry = g.looks.get(l);
        if (entry) {
            entry.count++;
            if (!entry.open && open(vis))
                Object.assign(entry, { el: vis, name: name(el), open: true });
        }
        else {
            g.looks.set(l, { el: vis, count: 1, name: name(el), is, open: open(vis) });
        }
    }
    const out = [];
    for (const g of groups.values()) {
        // The most used looks first; the rest are counted, never dropped in silence.
        const looks = [...g.looks.values()].sort((a, b) => b.count - a.count);
        looks.slice(0, variants).forEach((v, i) => {
            const id = i ? `${g.kind}-${i + 1}` : g.kind;
            v.el.setAttribute('data-loupe-kind', id);
            out.push({
                id,
                kind: g.kind,
                name: v.name,
                count: v.count,
                is: v.is,
                selector: selectorFor(v.el),
                moreLooks: i === 0 ? Math.max(0, looks.length - variants) : undefined,
            });
        });
        if (g.disabled) {
            const id = looks.length ? g.kind : `${g.kind}-disabled`;
            g.disabled.setAttribute('data-loupe-kind-disabled', id);
            if (looks.length) {
                out.find((o) => o.id === g.kind).disabled = selectorFor(g.disabled);
            }
            else {
                out.push({
                    id,
                    kind: g.kind,
                    name: name(g.disabled),
                    count: 1,
                    is: ['disabled'],
                    selector: selectorFor(g.disabled),
                    onlyDisabled: true,
                });
            }
        }
    }
    return out;
}
export const unpickKinds = () => {
    for (const e of document.querySelectorAll('[data-loupe-kind],[data-loupe-kind-disabled]')) {
        e.removeAttribute('data-loupe-kind');
        e.removeAttribute('data-loupe-kind-disabled');
    }
};
