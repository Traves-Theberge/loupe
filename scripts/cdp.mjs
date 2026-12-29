#!/usr/bin/env node
// Loupe — drive a live web UI over the Chrome DevTools Protocol for visual QA.
//
// Works with anything that exposes a DevTools port: Chrome, Edge, Electron,
// or a browser this script launches for you. No dependencies (Node 22+).
//
// Target selection (flags, then env, then the project profile):
//   --port <n>        DevTools port            (LOUPE_PORT, profile cdp.port, default 9222)
//   --viewport WxH    run the command at an emulated viewport (LOUPE_VIEWPORT)
//   --page <text>     page whose title or URL contains <text> (LOUPE_PAGE,
//                     profile cdp.page; default: the first ordinary page)
// The profile is .loupe/profile.json in the working folder, with legacy .claude/loupe.json fallback;
// its safety.never labels are added to the click guard.
// Commands that print JSON also write it to a file: `--json <file>` (or a
// positional argument ending in .json). --help prints this usage; a usage
// error prints it on stderr and exits 2.
//
// Commands:
//   launch <url> [--headless] [--width W --height H] [--scale DPR] [--timeout S]
//       Start Chrome/Edge with a temporary profile and DevTools on --port,
//       open <url>. Prints the browser's PID. --scale sets the device pixel
//       ratio (1.25 reproduces an app zoomed to 125%). Refuses (exit 2) if something
//       already answers on --port. Skip if your app already exposes a port
//       (e.g. Electron started with --remote-debugging-port).
//   close                       Close the browser on --port — only one Loupe launched
//                               (exit 3 otherwise). Releases any viewport it held.
//   pages                       List debuggable pages.
//   nav <url | #hash | /path | hash:route> [--hash route]
//       Navigate. A "#…" value, `hash:route` or `--hash route` only changes the
//       hash; "/path" is resolved against the page's origin. Values Git Bash
//       rewrote (`#C:/Program Files/Git/x`) are repaired. Waits for the page to settle.
//   viewport [WxH | off] [--for <minutes>]
//       Hold the page at WxH for every following command (a background holder,
//       30 min by default) until `viewport off`; no argument shows what is held.
//       Use it for a sequence at one size — scroll, click, shot — so nothing
//       is resized between commands.
//   wait "<js condition>" [ms]  Poll until the expression is truthy — a DOM node counts (default 10 s).
//   shot <file.png> [WxH] [--full] [--clip <sel>] [--scroll top|bottom|<px>|<sel>]
//       Screenshot; with WxH the viewport is emulated for the capture (scroll
//       positions from the previous command at that size are kept). Waits for
//       fonts and lets transitions settle (600 ms). --full captures the whole
//       scrollable document; --clip crops to one element (+16px); --scroll
//       scrolls the document (or brings <sel> into view) first.
//   eval "<js>" [--out <file>] [--max N]
//                               Evaluate in the page (awaits promises), print JSON
//                               (a DOM node prints as its description). A thrown
//                               exception is printed and exits 1. Long output: see below.
//   inventory [--json out]      Map of the page: headings, landmarks, every control (role,
//                               name, size, state), forms, dialogs, tabs, and suspicious
//                               things (dead links, unnamed or duplicated controls).
//   measure <sel> [<sel> …]     Box, padding, margin, gap, font, colours, radius per element,
//                               and the gaps / left-edge deltas between consecutive ones.
//   click <sel | text=…> [--allow "<reason>"]
//       Guarded click with real mouse input: refuses consequential labels (save,
//       delete, send, pay, reset… — LOUPE_NEVER replaces the default list, the
//       profile's safety.never adds to it) and submit buttons; exit 3 when refused.
//       Two phrasings pass with a reason (`exempt`): "Send … to chat/composer/
//       prompt/clipboard" (attaches to a draft, sends nothing) and "Remove <file>" /
//       "Remove attachment" on a chip beside a draft (a textarea, contenteditable or
//       file input nearby). --allow "<reason>" presses a refused element anyway —
//       never one in the profile's safety.never — and is logged (stderr, the
//       output's `allowed`, and $TMP/loupe/allowed.jsonl). If the mouse press
//       changed nothing (no DOM change, focus or state — input a hidden window never
//       received), the pointer/mouse/click sequence and focus are dispatched on the
//       element instead; `via` and `worked` say which path did it. Waits for the
//       page to settle and reports the URL, dialogs and selected tabs after.
//   key <key> [<key> …] [--allow "<reason>"]
//       Real key presses, one after another: Tab, Shift+Tab, Enter, Space, Escape,
//       the arrows, Home, End, a letter, Ctrl+Enter… Prints what has focus after
//       each. Enter and Space are refused (exit 3) where a click would be.
//   type "<text>"
//       Type into the field that has focus; exit 1 when none has.
//   drag <from> <to> [--steps N] [--touch] [--within <sel>] [--allow "<reason>"]
//   draw "<x,y> <x,y> …" [--steps N] [--touch] [--within <sel>] [--allow "<reason>"]
//       Raw pointer input for canvases, drawing surfaces, sliders and drag-and-drop:
//       Input.dispatchMouseEvent (press, moves, release with the left button held)
//       or, with --touch, Input.dispatchTouchEvent (touchStart, touchMove, touchEnd).
//       A point is "x,y" in viewport pixels, a selector (its centre), or with
//       --within <sel> "x,y" from that element's top-left or "50%,50%" of its box
//       (it is scrolled into view first). --steps sets the moves between two points
//       (default: one per ~10px, 4–40). Refuses (exit 3) when the press lands on a
//       control the click guard refuses. If the page saw none of the input (a hidden
//       window), the same pointer (and mouse / touch) events are dispatched in the
//       page; reports `via`, the points and what the page received.
//   eval "<js>" [--out <file>] [--max N]
//       --out writes the whole result to a file (a string as-is, anything else as
//       JSON); stdout is cut at --max characters (default 12000) with a note.
//   errors [seconds] [--reload] Console errors/warnings and uncaught exceptions
//                               over a window; exit 1 if any error.
//   overflow                    Elements past the viewport, or clipped sideways (fit.mjs does
//                               this and more: page widening, dialogs, truncation, covered content).
//   reload                      Reload and wait for the load to complete.
//   a11y [--json out] [tabs=40]
//       Measured accessibility, for everything rendered (below the fold and
//       inside scrolled panels too): text contrast against the composited
//       background (WCAG 1.4.3) — measured from the rendered pixels, text
//       hidden, where the background is a gradient, image or glass —
//       controls without accessible names (4.1.2), images without alt
//       (1.1.1), targets under 24px (2.5.8), headings, landmarks, lang,
//       duplicate ids — then Tab through the page recording focus order and
//       stops with no visible focus indicator (2.4.7): a stop counts as
//       visible only when its outline or box-shadow differs from the
//       unfocused element. Tab only moves focus; nothing is activated.
//       Exit 1 if anything fails.
//   styles [--json out] [--tokens system.json]
//       Sample the computed styles in use on screen — colours, type sizes,
//       weights, line heights, radii, spacing, shadows — with counts and an
//       example selector each. With --tokens, list values off the design
//       system's scales (spacing, radii, fontSizes in px, ±0.2px; colors as
//       hex — a token at reduced alpha counts as on the palette).
//   mark <findings.json> <screen-id> <out.png> [WxH] [--scroll …]
//       Draw each finding of that screen on the live page — an outline round
//       the visible part of its `selector` element and a numbered badge,
//       coloured by severity — capture, then remove the overlay. Findings
//       sharing an element share one outline with their badges side by side;
//       badges never cover each other. A finding whose element is off screen
//       (or scrolled out of its panel) is scrolled into view afterwards and
//       marked on its own image, <out>-s<n>.png; scroll positions are put back.
//       Findings whose selector matches nothing go in a legend. Each image gets
//       a sidecar, <out>.json (…-s<n>.json): [{ id, x, y, w, h, badge: { x, y, w, h } }]
//       in image pixels, for the gallery.
//       `selector` may be CSS or `text=<exact text>` (smallest element with it).
//       Scope selectors to the screen (`main nav button[aria-current]`, not
//       `button[aria-current]`): when one matches several elements, the one on
//       screen is marked, the output says how many matched, and the sidecar
//       entry carries `ambiguous: <n>`.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoupeError, NEXT_FRAME, PAGE_HELPERS, args, askBrowser, capture, connect, decodePng, emulate, fontsReady, forgetLaunched, guardOf, guardedClick, heldSize, helpOrUsage, holdViewport, isHidden, isTouchWidth, jsonOut, launchedAlive, launchedOn, loadProfile, loaded, main, neverPattern, parseSize, profileNever, readHolders, releaseHolders, rememberLaunched, requireNode22, settle, target, unmangleMsys, usageError, wait, writeFile, writeJson, } from './lib/cdp-connect.mjs';
import { auditPage } from './lib/audit-page.mjs';
import { foundAt } from './lib/findings.mjs';
import { errorMessage } from './lib/types.mjs';
requireNode22();
const self = fileURLToPath(import.meta.url);
const usage = `usage: cdp.mjs [--port N] [--page TEXT] [--viewport WxH] <command>   (--help for details)
  launch <url> [--headless] [--width W --height H] [--scale DPR] | close | pages
  nav <url|#hash|/path|hash:route> [--hash route] | reload | wait "<js>" [ms]
  viewport [WxH|off] [--for <minutes>]
  shot <file.png> [WxH] [--full] [--clip <sel>] [--scroll top|bottom|<px>|<sel>]
  eval "<js>" [--out file] [--max N] | errors [s] [--reload] | overflow [--json out]
  drag <from> <to> | draw "<x,y> <x,y> …"   [--touch] [--steps N] [--within <sel>]
  mark <findings.json> <screen-id> <out.png> [WxH] [--scroll …]
  styles [--json out] [--tokens system.json] | a11y [--json out] [tabs]
  key <Tab|Escape|ArrowDown|j|Ctrl+Enter…> […] | type "<text>"   (into what has focus)
  any command: [--media reduced-motion|dark|light|more-contrast[,…]]
  inventory [--json out] | measure <sel>… [--json out] | click <sel|text=…> [--allow "<reason>"]`;
// The holder process behind `viewport`: keeps one session open with the override.
if (process.argv[2] === '__hold') {
    const [, , , wsUrl, size, minutes] = process.argv;
    const [width, height] = parseSize(size);
    const ws = new WebSocket(wsUrl);
    // Then page scale 1: a mobile override can otherwise inherit a zoomed-in page scale from the real window (seen in Electron).
    ws.addEventListener('open', () => {
        ws.send(JSON.stringify({
            id: 1,
            method: 'Emulation.setDeviceMetricsOverride',
            params: { width, height, deviceScaleFactor: 1, mobile: isTouchWidth(width) },
        }));
        ws.send(JSON.stringify({ id: 2, method: 'Emulation.setPageScaleFactor', params: { pageScaleFactor: 1 } }));
    });
    ws.addEventListener('close', () => process.exit(0));
    ws.addEventListener('error', () => process.exit(1));
    setTimeout(() => process.exit(0), Number(minutes) * 60000);
}
else {
    await main(run);
}
// `cdp <command> --help`: that command's part of the text at the top of this file.
function helpFor(argv) {
    const lines = readFileSync(self, 'utf8').split(/\r?\n/);
    const block = lines
        .slice(lines.indexOf('// Commands:') + 1, lines.findIndex((l) => l.startsWith('import ')))
        .map((l) => l.slice(2));
    const starts = (l) => /^ {3}\w/.test(l);
    for (const word of argv) {
        let from = block.findIndex((l) => starts(l) && l.trim().split(' ')[0] === word);
        if (from < 0)
            continue;
        while (from > 0 && starts(block[from - 1]) && !/ {3,}\S/.test(block[from - 1].trim()))
            from--; // drag and draw share their text
        let to = from + 1;
        while (to < block.length && (!starts(block[to]) || (starts(block[to - 1]) && !/ {3,}\S/.test(block[to - 1].trim())))) {
            to++;
        }
        return block.slice(from, to).join('\n');
    }
    return '';
}
async function run() {
    const a = args();
    if (a.argv.some((x) => x === '--help' || x === '-h')) {
        const text = helpFor(a.argv);
        if (text) {
            console.log(text);
            return;
        }
    }
    helpOrUsage(a, usage);
    const profile = loadProfile();
    const { port, pageMatch } = target(a, profile);
    const headless = a.has('headless');
    const full = a.has('full');
    const reloadFirst = a.has('reload');
    const clipSel = String(a.flag('clip', ''));
    const scrollTo = String(a.flag('scroll', ''));
    const hashFlag = String(a.flag('hash', ''));
    const holdFor = Number(a.flag('for', 30));
    const mediaFlag = String(a.flag('media', ''));
    const viewportFlag = String(a.flag('viewport', process.env.LOUPE_VIEWPORT ?? ''));
    const tokensFile = String(a.flag('tokens', ''));
    const width = Number(a.flag('width', 1440));
    const height = Number(a.flag('height', 900));
    const scale = String(a.flag('scale', ''));
    const launchWait = Number(a.flag('timeout', 45));
    const allow = a.flag('allow', null);
    const fileOut = String(a.flag('out', ''));
    const maxOut = String(a.flag('max', '12000'));
    const steps = String(a.flag('steps', ''));
    const within = String(a.flag('within', ''));
    const touch = a.has('touch');
    const COMMANDS = [
        'launch',
        'close',
        'pages',
        'nav',
        'viewport',
        'reload',
        'wait',
        'shot',
        'eval',
        'errors',
        'overflow',
        'mark',
        'styles',
        'a11y',
        'inventory',
        'measure',
        'click',
        'drag',
        'draw',
        'key',
        'type',
    ];
    const mode = a.argv[0];
    if (!mode || !COMMANDS.includes(mode))
        usageError(usage, mode ? `unknown command "${mode}"` : '');
    // mark's findings file is an input, not an output — read --json only for the others.
    const outFile = mode === 'mark' ? '' : jsonOut(a);
    const rest = a.argv.slice(1);
    // Commands that need an argument say so before anything connects.
    const needs = {
        nav: 'nav needs a URL, a #hash, /path or hash:route',
        eval: 'eval needs a JavaScript expression',
        wait: 'wait needs a JavaScript condition, e.g. wait "document.querySelector(\'main\')"',
        shot: 'shot needs a file name',
        click: 'click needs a selector or text=…',
        key: 'key needs one or more keys, e.g. key Tab Tab Enter',
        type: 'type needs the text',
        measure: 'measure needs one or more selectors (CSS or text=…)',
        mark: 'mark needs <findings.json> <screen-id> <out.png>',
        drag: 'drag needs <from> <to> — each "x,y" or a selector',
        draw: 'draw needs a path of points, e.g. draw "10,10 80,40 150,10" --within canvas',
    };
    if (needs[mode] && !rest[0] && !(mode === 'nav' && hashFlag))
        usageError(usage, needs[mode]);
    if (mode === 'mark' && (!rest[1] || !rest[2]))
        usageError(usage, needs.mark);
    if (viewportFlag && !parseSize(viewportFlag))
        usageError(usage, `--viewport must be WxH, e.g. 390x844`);
    if (allow !== null && !String(allow).trim()) {
        usageError(usage, '--allow needs a reason, e.g. --allow "only attaches the file to the draft"');
    }
    if (!/^\d+$/.test(maxOut))
        usageError(usage, '--max must be a whole number of characters');
    if (steps && !/^\d+$/.test(steps))
        usageError(usage, '--steps must be a whole number');
    if (mode === 'drag' && !rest[1])
        usageError(usage, 'drag needs <from> <to> — each "x,y" or a selector');
    // Whole result to --json / --out; stdout cut at --max characters, with a note saying where the rest is.
    const print = (value, brief) => {
        if (outFile)
            writeJson(outFile, value);
        if (fileOut)
            writeFile(fileOut, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
        const text = JSON.stringify(outFile && brief ? brief : value, null, 1) ?? 'null';
        const max = Number(maxOut);
        console.log(text.length > max ? text.slice(0, max) : text);
        if (text.length > max) {
            console.error(`note: output cut at ${max} of ${text.length} characters — ${fileOut || outFile ? `the whole result is in ${fileOut || outFile}` : 'add --out <file> for all of it, or --max <N>'}`);
        }
    };
    // An --allow override, said out loud and kept: stderr, and a line in $TMP/loupe/allowed.jsonl.
    const logAllowed = (r, what) => {
        if (!r?.allowed)
            return;
        console.error(`allowed by --allow: ${what} "${r.label}" — would have been refused (${r.wouldRefuse}); reason: ${r.allowed}`);
        try {
            mkdirSync(join(tmpdir(), 'loupe'), { recursive: true });
            appendFileSync(join(tmpdir(), 'loupe', 'allowed.jsonl'), JSON.stringify({
                at: new Date().toISOString(),
                port,
                command: what,
                label: r.label,
                refusedFor: r.wouldRefuse,
                reason: r.allowed,
                url: r.after?.url ?? r.url ?? '',
            }) + '\n');
        }
        catch { }
    };
    const guardOpts = { allow: allow ? String(allow).trim() : '', profileNever: profileNever(profile) };
    if (scale && !(Number(scale) > 0))
        usageError(usage, '--scale must be a number, e.g. 1.25');
    if (mode === 'launch')
        return launch(rest[0] ?? 'about:blank', { port, headless, width, height, scale, timeout: launchWait });
    if (mode === 'close')
        return close(port);
    const MEDIA = {
        'reduced-motion': ['prefers-reduced-motion', 'reduce'],
        dark: ['prefers-color-scheme', 'dark'],
        light: ['prefers-color-scheme', 'light'],
        'more-contrast': ['prefers-contrast', 'more'],
    };
    const media = mediaFlag
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    if (media.some((x) => !MEDIA[x]))
        usageError(usage, `--media takes ${Object.keys(MEDIA).join(', ')}`);
    const conn = await connect({ port, pageMatch });
    // For this command only: the emulation ends with its session.
    if (media.length) {
        await conn.call('Emulation.setEmulatedMedia', {
            features: media.map((x) => ({ name: MEDIA[x][0], value: MEDIA[x][1] })),
        });
        await wait(150);
    }
    if (mode === 'pages') {
        for (const p of conn.ordinary)
            console.log(`${p.title || '(untitled)'}  —  ${p.url}`);
        return conn.close();
    }
    // --viewport WxH: run the command at an emulated size (restored afterwards).
    // shot and mark take their own WxH; --viewport is their default.
    const own = (mode === 'shot' || mode === 'mark' ? rest.find((x) => Boolean(parseSize(x))) ?? viewportFlag : viewportFlag) ||
        // Measured at a size the project is used at, not at whatever the window happens to be.
        (['a11y', 'styles', 'inventory'].includes(mode) && !heldSize(conn) && parseSize(profile.viewports?.desktop)
            ? profile.viewports.desktop
            : '');
    let emu = null;
    try {
        if (own && mode !== 'viewport')
            emu = await emulate(conn, own);
        if (mode === 'viewport') {
            const want = rest[0];
            if (!want) {
                const h = readHolders().filter((x) => Number(x.port) === port);
                console.log(h.length
                    ? h.map((x) => `held at ${x.size} on ${x.url} (pid ${x.pid}, until ${x.until})`).join('\n')
                    : `nothing held on port ${port}`);
            }
            else if (want === 'off') {
                const gone = releaseHolders(port, conn.page.id);
                if (!gone.length)
                    console.log('nothing was held');
                else {
                    // The override goes when the holder's session closes: re-read until the size moves off the held one (or 2 s pass).
                    const was = gone.map((x) => x.size);
                    let now = '';
                    for (let i = 0; i < 10; i++) {
                        await wait(200);
                        now = await conn.evaluate('innerWidth + "x" + innerHeight');
                        if (!was.includes(now))
                            break;
                    }
                    const hidden = await isHidden(conn);
                    const same = was.includes(now);
                    console.log(`released ${was.join(', ')} — now ${now}${same ? ' (still the held size' + (hidden ? ': the window is hidden, so it may not re-lay out until it is on screen)' : ' — the window may be that size itself)') : hidden ? ' (the window is hidden — this is its last laid-out size)' : ''}`);
                }
            }
            else {
                const parsed = parseSize(want);
                if (!parsed)
                    usageError(usage, 'viewport needs WxH or off');
                releaseHolders(port, conn.page.id);
                await wait(200);
                const h = await holdViewport(conn, want, holdFor, self);
                let now = '';
                for (let i = 0; i < 25; i++) {
                    await wait(200);
                    now = await conn.evaluate('innerWidth + "x" + innerHeight');
                    if (now.startsWith(want.split('x')[0] + 'x') || (i > 7 && parsed[0] < 600))
                        break;
                }
                console.log(`holding ${want} (pid ${h.pid}, until ${h.until}) — page reports ${now}. Release with: cdp.mjs viewport off`);
            }
        }
        else if (mode === 'inventory') {
            // A map of the page: what a reviewer would otherwise piece together with eval.
            const r = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${inventoryPage.toString()})() })()`);
            print(r, {
                url: r.url,
                headings: r.headings,
                landmarks: r.landmarks,
                counts: r.counts,
                suspicious: r.suspicious,
                dialogs: r.dialogs,
                tabs: r.tabs,
            });
        }
        else if (mode === 'measure') {
            // Box, spacing, type and colour for each selector, and the gaps between them in order.
            print(await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${measureElements.toString()})(${JSON.stringify(rest)}) })()`));
        }
        else if (mode === 'click') {
            const r = await guardedClick(conn, rest[0], neverPattern(profile), guardOpts);
            logAllowed(r, 'click');
            print(r);
            if (r.refused)
                process.exitCode = 3;
            else if (!r.clicked)
                process.exitCode = 1;
        }
        else if (mode === 'key') {
            const out = [];
            for (const k of rest) {
                const r = await pressKey(conn, k, neverPattern(profile), guardOpts);
                logAllowed(r, 'key');
                out.push(r);
                if (r.refused) {
                    process.exitCode = 3;
                    break;
                }
            }
            print(out);
        }
        else if (mode === 'type') {
            const into = await conn.evaluate(`(() => { ${PAGE_HELPERS} const e = document.activeElement; return e && ((e instanceof HTMLElement && e.isContentEditable) || e.matches('input,textarea')) ? selectorFor(e) : '' })()`);
            if (!into) {
                console.error('nothing that takes text has focus — click a field or press Tab first');
                process.exitCode = 1;
            }
            else {
                await conn.call('Input.insertText', { text: rest.join(' ') });
                await wait(60);
                print({ typed: rest.join(' ').length, into });
            }
        }
        else if (mode === 'a11y') {
            await a11y(conn, Number(rest.find((x) => /^\d+$/.test(x)) ?? 40), outFile);
        }
        else if (mode === 'styles') {
            // Sample the computed styles actually in use on screen; with --tokens,
            // flag the values that are not on the design system's scales.
            const sample = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${sampleStyles.toString()})() })()`);
            const result = { url: await conn.evaluate('location.href'), ...sample };
            if (tokensFile)
                result.offScale = offScale(sample, JSON.parse(readFileSync(tokensFile, 'utf8')));
            print(result, summariseStyles(result));
        }
        else if (mode === 'mark') {
            const [file, screen, out] = rest;
            const data = JSON.parse(readFileSync(file, 'utf8'));
            const size = own || heldSize(conn);
            const items = (data.findings ?? [])
                .filter((f) => f.screen === screen && foundAt(f, size))
                .map((f) => ({ id: f.id, severity: f.severity, title: f.title, selector: f.selector ?? '' }));
            await loaded(conn);
            await fontsReady(conn);
            if (scrollTo)
                await scrollPage(conn, scrollTo);
            // Pass 0 marks what is on screen now. Each later pass scrolls the next
            // off-screen finding's element into view (inner panels too), marks what
            // is visible then, and saves <out>-s<n>.png. Scroll positions are put back.
            await conn.evaluate(`(() => { const l = []; const d = document.scrollingElement || document.documentElement; for (const el of [d, ...document.querySelectorAll('body *')]) if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) l.push([el, el.scrollTop, el.scrollLeft]); window.__loupeMarkScroll = l; return l.length })()`);
            let remaining = items;
            const lines = [];
            const files = [];
            try {
                for (let pass = 0; pass < 10 && remaining.length; pass++) {
                    if (pass > 0) {
                        const next = remaining[0];
                        await conn.evaluate(`(() => { ${PAGE_HELPERS} const el = findElement(${JSON.stringify(next.selector)}); if (el) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }) })()`);
                        await wait(300);
                    }
                    const last = pass === 9;
                    // The same view without marks: the side panels draw their own, so the open finding stands out.
                    const clean = await capture(conn);
                    const res = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${overlay.toString()})(${JSON.stringify(remaining)}, ${JSON.stringify({ defer: !last, legend: pass === 0 || last })}) })()`);
                    if (pass > 0 && !res.marked.length) {
                        // Scrolling didn't reveal it — say so in a legend on the first image's terms: listed, not drawn.
                        await conn.evaluate("document.getElementById('loupe-overlay')?.remove()");
                        lines.push(`${remaining[0].id}: off screen, hidden or covered, and scrolling did not reveal it`);
                        remaining = remaining.slice(1);
                        continue;
                    }
                    await wait(150);
                    let png;
                    try {
                        png = await capture(conn);
                    }
                    finally {
                        await conn.evaluate("document.getElementById('loupe-overlay')?.remove()").catch(() => { });
                    }
                    const outPng = pass === 0 ? out : out.replace(/(\.png)?$/i, `-s${pass}.png`);
                    writeFile(outPng, png);
                    writeFile(join(dirname(outPng), 'clean', basename(outPng)), clean);
                    // Sidecar for the gallery: marked/<image>.json — each finding's outline and badge in image pixels.
                    writeJson(outPng.replace(/\.png$/i, '') + '.json', res.boxes);
                    files.push(outPng);
                    lines.push(...res.report.map((x) => (pass ? `${x} [s${pass}]` : x)));
                    remaining = remaining.filter((it) => res.deferred.includes(it.id));
                    if (pass === 0 && !remaining.length)
                        break;
                }
            }
            finally {
                await conn
                    .evaluate('(() => { for (const [el, t, l] of window.__loupeMarkScroll || []) if (el.isConnected) { el.scrollTop = t; el.scrollLeft = l } delete window.__loupeMarkScroll })()')
                    .catch(() => { });
            }
            console.log('saved', files.join(', '), size ?? '', '—', lines.join(', ') || 'no findings for this screen');
        }
        else if (mode === 'eval') {
            const r = await conn.call('Runtime.evaluate', {
                expression: rest[0],
                awaitPromise: true,
                returnByValue: false,
                objectGroup: 'loupe-eval',
            });
            if (r.exceptionDetails) {
                console.error(`page exception: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
                process.exitCode = 1;
            }
            else if (r.error) {
                throw new Error(`DevTools: ${r.error.message}`);
            }
            else {
                const v = r.result ?? {};
                let value;
                if (v.type === 'object' && v.subtype === 'node')
                    value = `<${v.description}>`;
                else if (v.type === 'object' && v.objectId) {
                    value =
                        (await conn.call('Runtime.callFunctionOn', {
                            objectId: v.objectId,
                            functionDeclaration: 'function () { return this }',
                            returnByValue: true,
                        })).result?.value ?? v.description;
                }
                else {
                    value = v.unserializableValue ?? v.value ?? null;
                }
                await conn.call('Runtime.releaseObjectGroup', { objectGroup: 'loupe-eval' });
                print(value ?? null);
            }
        }
        else if (mode === 'nav') {
            await nav(conn, hashFlag ? `hash:${hashFlag}` : rest[0]);
        }
        else if (mode === 'reload') {
            await conn.call('Page.reload');
            await wait(300);
            console.log((await loaded(conn)) ? 'reloaded' : 'reload did not finish in 15 s');
        }
        else if (mode === 'wait') {
            const ms = Number(rest[1] ?? 10000);
            const until = Date.now() + ms;
            let ok = false;
            let lastError = '';
            // A condition that throws (the element isn't there yet) counts as not ready.
            const checkCond = async () => {
                try {
                    return await conn.truthy(rest[0]);
                }
                catch (e) {
                    lastError = errorMessage(e);
                    return false;
                }
            };
            while (Date.now() < until && !(ok = await checkCond()))
                await wait(250);
            console.log(ok ? 'ready' : `timed out after ${ms} ms${lastError ? ` — last error: ${lastError}` : ''}`);
            if (!ok)
                process.exitCode = 1;
        }
        else if (mode === 'shot') {
            const file = rest[0];
            await loaded(conn);
            await fontsReady(conn);
            if (scrollTo)
                await scrollPage(conn, scrollTo);
            await wait(600);
            let clip;
            if (clipSel) {
                // Crop to one element (plus 16px), so a detail check reads a small image instead of the whole screen.
                // Scrolled into view instantly (a page's smooth scrolling would move it after we measure), then measured in document pixels.
                if (!(await conn.evaluate(`(() => { ${PAGE_HELPERS} const el = findElement(${JSON.stringify(clipSel)}); if (!el) return false; el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); return true })()`))) {
                    throw new Error(`--clip: nothing matches ${clipSel}`);
                }
                await conn.evaluate(NEXT_FRAME);
                clip = {
                    ...(await conn.evaluate(`(() => { ${PAGE_HELPERS} return clipOf(findElement(${JSON.stringify(clipSel)}), 16) })()`)),
                    scale: 1,
                };
            }
            else if (full) {
                const d = await conn.evaluate('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })');
                clip = { x: 0, y: 0, width: d.w, height: d.h, scale: 1 };
            }
            writeFile(file, await capture(conn, clip ? { clip, captureBeyondViewport: full } : {}));
            const at = await conn.evaluate('({ href: location.href, size: innerWidth + "x" + innerHeight, scrollY: Math.round(scrollY) })');
            console.log('saved', file, at.size, at.scrollY ? `scrollY ${at.scrollY}` : '', '—', at.href);
        }
        else if (mode === 'errors') {
            const seconds = Number(rest.find((x) => /^\d+$/.test(x)) ?? 4);
            const found = [];
            conn.listen((m) => {
                if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(m.params?.type)) {
                    found.push(`${m.params.type}: ${m.params.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 300)}`);
                }
                if (m.method === 'Runtime.exceptionThrown') {
                    const d = m.params?.exceptionDetails;
                    found.push(`exception: ${String(d?.exception?.description ?? d?.text ?? '').slice(0, 300)}`);
                }
                if (m.method === 'Log.entryAdded' && m.params?.entry?.level === 'error') {
                    found.push(`log: ${String(m.params.entry.text ?? '').slice(0, 300)}`);
                }
            });
            await conn.call('Runtime.enable');
            await conn.call('Log.enable');
            if (reloadFirst)
                await conn.call('Page.reload');
            await wait(seconds * 1000);
            console.log(found.length ? found.join('\n') : 'no console errors or warnings');
            if (found.some((f) => !f.startsWith('warning')))
                process.exitCode = 1;
        }
        else if (mode === 'overflow') {
            print(await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${overflowPage.toString()})() })()`));
        }
        else if (mode === 'drag' || mode === 'draw') {
            const specs = mode === 'drag' ? rest.slice(0, 2) : rest.join(' ').split(/[\s;]+/).filter(Boolean);
            if (specs.length < 2)
                usageError(usage, `${mode} needs at least two points`);
            const r = await pointerPath(conn, mode, specs, {
                touch,
                steps: steps ? Number(steps) : 0,
                within,
                never: neverPattern(profile),
                guard: guardOpts,
            });
            logAllowed(r, mode);
            print(r);
            if (r.refused)
                process.exitCode = 3;
            else if (!r[mode === 'drag' ? 'dragged' : 'drawn'])
                process.exitCode = 1;
        }
    }
    finally {
        if (emu)
            await emu.release().catch(() => { });
        conn.close();
    }
}
// ------------------------------------------------------------------ drag / draw
// Runs in the page: turn the point specs into viewport pixels — "x,y", "x%,y%" (of --within's
// box), or a selector's centre — and ask the click guard about the control under the first one.
function pathPoints(specs, within, never, opts) {
    let box = null;
    if (within) {
        const w = findElement(within);
        if (!w)
            return { error: `--within: nothing matches ${within}` };
        w.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        box = w.getBoundingClientRect();
    }
    const pts = [];
    for (const spec of specs) {
        const m = spec.match(/^(-?[\d.]+)(%?),(-?[\d.]+)(%?)$/);
        if (m) {
            const x = Number(m[1]);
            const y = Number(m[3]);
            if (m[2] || m[4]) {
                if (!box)
                    return { error: `"${spec}": a percentage needs --within <sel>` };
            }
            pts.push(box ? [box.left + (m[2] ? (box.width * x) / 100 : x), box.top + (m[4] ? (box.height * y) / 100 : y)] : [x, y]);
            continue;
        }
        const el = findElement(spec);
        if (!el)
            return { error: `no element matches ${spec}` };
        if (!pts.length && !box)
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        pts.push([r.left + r.width / 2, r.top + r.height / 2]);
    }
    const [x0, y0] = pts[0];
    const hit = document.elementFromPoint(x0, y0);
    if (!hit) {
        return { error: `the first point (${Math.round(x0)}, ${Math.round(y0)}) is outside the window (${innerWidth}×${innerHeight})` };
    }
    const ctl = hit.closest('a[href],button,[role=button],[role=link],[role=menuitem],[role=option],[role=switch],[role=checkbox],input[type=submit],input[type=button]');
    const g = ctl ? guardOf(ctl, never, opts) : { refused: false, label: '' };
    // What the page receives, counted on window in the capture phase.
    const seen = {
        pointerdown: 0,
        pointermove: 0,
        pointerup: 0,
        mousedown: 0,
        mousemove: 0,
        mouseup: 0,
        touchstart: 0,
        touchmove: 0,
        touchend: 0,
        pointerType: '',
    };
    const count = (e) => {
        seen[e.type]++;
        if ('pointerType' in e && e.pointerType)
            seen.pointerType = e.pointerType;
    };
    for (const t of Object.keys(seen).filter((k) => k !== 'pointerType'))
        window.addEventListener(t, count, true);
    window.__loupePath = { seen, count, start: hit };
    return {
        points: pts,
        start: selectorFor(hit),
        label: g.label,
        refused: g.refused,
        reason: g.reason,
        ...(g.exempt ? { exempt: g.exempt } : {}),
        ...(g.allowed ? { allowed: g.allowed, wouldRefuse: g.wouldRefuse } : {}),
    };
}
// Runs in the page: what arrived, and stop counting.
function pathSeen(stop) {
    const p = window.__loupePath;
    if (!p)
        return null;
    const out = { ...p.seen };
    if (stop) {
        for (const t of Object.keys(p.seen).filter((k) => k !== 'pointerType'))
            window.removeEventListener(t, p.count, true);
        delete window.__loupePath;
    }
    return out;
}
// Runs in the page: the same path as events, for a window that never delivered the real input.
// Moves and the release go to the element holding pointer capture (setPointerCapture), else the
// one under the pointer; touch events always go to where the touch began, as a browser does.
function pathEvents(pts, touch) {
    const start = window.__loupePath?.start || document.elementFromPoint(pts[0][0], pts[0][1]);
    if (!start)
        return false;
    const base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        pointerId: touch ? 2 : 1,
        pointerType: touch ? 'touch' : 'mouse',
        isPrimary: true,
        width: 1,
        height: 1,
    };
    const at = (x, y, extra) => ({
        ...base,
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        ...extra,
    });
    const touchAt = (type, x, y, tgt) => {
        const t = new Touch({
            identifier: 1,
            target: tgt,
            clientX: x,
            clientY: y,
            screenX: x,
            screenY: y,
            radiusX: 1,
            radiusY: 1,
            force: 1,
        });
        tgt.dispatchEvent(new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches: type === 'touchend' ? [] : [t],
            targetTouches: type === 'touchend' ? [] : [t],
            changedTouches: [t],
        }));
    };
    const [x0, y0] = pts[0];
    start.dispatchEvent(new PointerEvent('pointerdown', at(x0, y0, { button: 0, buttons: 1, pressure: 0.5 })));
    if (touch)
        touchAt('touchstart', x0, y0, start);
    else
        start.dispatchEvent(new MouseEvent('mousedown', at(x0, y0, { button: 0, buttons: 1, detail: 1 })));
    const targetAt = (x, y) => start.hasPointerCapture?.(base.pointerId) ? start : document.elementFromPoint(x, y) || start;
    for (const [x, y] of pts.slice(1)) {
        const t = targetAt(x, y);
        t.dispatchEvent(new PointerEvent('pointermove', at(x, y, { button: -1, buttons: 1, pressure: 0.5 })));
        if (touch)
            touchAt('touchmove', x, y, start);
        else
            t.dispatchEvent(new MouseEvent('mousemove', at(x, y, { button: 0, buttons: 1 })));
    }
    const [xn, yn] = pts[pts.length - 1];
    const end = targetAt(xn, yn);
    end.dispatchEvent(new PointerEvent('pointerup', at(xn, yn, { button: 0, buttons: 0, pressure: 0 })));
    if (touch)
        touchAt('touchend', xn, yn, start);
    else
        end.dispatchEvent(new MouseEvent('mouseup', at(xn, yn, { button: 0, buttons: 0, detail: 1 })));
    return true;
}
// drag / draw: raw input along a path — the mouse with its left button held, or one finger.
async function pointerPath(conn, mode, specs, { touch, steps, within, never, guard }) {
    const p = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${pathPoints.toString()})(${JSON.stringify(specs)}, ${JSON.stringify(within)}, ${JSON.stringify(never)}, ${JSON.stringify(guard)}) })()`);
    if (p.error)
        throw new LoupeError(`${mode}: ${p.error}`, 1);
    const done = mode === 'drag' ? 'dragged' : 'drawn';
    if (p.refused) {
        await conn.evaluate(`(${pathSeen.toString()})(true)`);
        return { [done]: false, refused: true, label: p.label, reason: p.reason, start: p.start };
    }
    // Every point, with moves in between: --steps per segment, else one per ~10px (4–40).
    const rawPts = p.points ?? [];
    const path = [rawPts[0]];
    for (let i = 1; i < rawPts.length; i++) {
        const [ax, ay] = rawPts[i - 1];
        const [bx, by] = rawPts[i];
        const n = steps || Math.min(40, Math.max(4, Math.ceil(Math.hypot(bx - ax, by - ay) / 10)));
        for (let k = 1; k <= n; k++)
            path.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
    }
    let via = touch ? 'touch' : 'mouse';
    let failed = '';
    const send = async (method, params) => {
        if (failed)
            return;
        const r = await conn.call(method, params, 4000);
        if (r?.error)
            failed = r.error.message ?? 'error';
    };
    const [x0, y0] = path[0];
    const [xn, yn] = path[path.length - 1];
    if (touch) {
        const pt = (x, y) => [{ x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 }];
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
        for (const [x, y] of path.slice(1)) {
            await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x, y) });
            await wait(8);
        }
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    else {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0, buttons: 0 });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
        await wait(30);
        for (const [x, y] of path.slice(1)) {
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
            await wait(8);
        }
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: xn, y: yn, button: 'left', buttons: 0, clickCount: 1 });
    }
    await wait(60);
    let seen = await conn.evaluate(`(${pathSeen.toString()})(false)`);
    const arrived = (s) => Boolean(s && (s.pointerdown || s.mousedown || s.touchstart));
    let why = '';
    if (failed || !arrived(seen)) {
        why = failed
            ? `input not answered (${failed})`
            : 'the page received none of the input — real input may not reach a hidden window';
        via = 'dom-events';
        await conn.evaluate(`(${pathEvents.toString()})(${JSON.stringify(path)}, ${touch})`);
        seen = await conn.evaluate(`(${pathSeen.toString()})(false)`);
    }
    await conn.evaluate(`(${pathSeen.toString()})(true)`).catch(() => { });
    await settle(conn, 200, 1500);
    const r = (n) => Math.round(n);
    return {
        [done]: arrived(seen),
        via,
        ...(why ? { why } : {}),
        label: p.label,
        start: p.start,
        points: rawPts.map(([x, y]) => [r(x), r(y)]),
        moves: path.length - 1,
        received: Object.fromEntries(Object.entries(seen ?? {}).filter(([, v]) => v)),
        ...(p.exempt ? { exempt: p.exempt } : {}),
        ...(p.allowed ? { allowed: p.allowed, wouldRefuse: p.wouldRefuse } : {}),
        url: await conn.evaluate('location.href'),
    };
}
// ------------------------------------------------------------------ launch / close
async function launch(url, { port, headless, width, height, scale, timeout, }) {
    const candidates = process.platform === 'win32'
        ? [
            `${process.env['PROGRAMFILES']}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['LOCALAPPDATA']}\\Google\\Chrome\\Application\\chrome.exe`,
            `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
            `${process.env['PROGRAMFILES']}\\Microsoft\\Edge\\Application\\msedge.exe`,
        ]
        : process.platform === 'darwin'
            ? [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/Applications/Chromium.app/Contents/MacOS/Chromium',
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            ]
            : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
    const bin = process.env.LOUPE_BROWSER ?? candidates.find((c) => c && existsSync(c));
    if (!bin)
        throw new LoupeError('No Chrome/Chromium/Edge found. Set LOUPE_BROWSER to the browser executable.', 2);
    // Something already on the port would answer the readiness probe below and look like success.
    const taken = await fetch(`http://127.0.0.1:${port}/json/version`).then(() => true, () => false);
    if (taken)
        throw new LoupeError(`port ${port} already has a browser — use it or pick --port`, 2);
    const userDir = mkdtempSync(join(tmpdir(), 'loupe-'));
    // Compositing on the GPU makes each headless screenshot wait up to a second for a frame; in software it takes ~60 ms.
    const child = spawn(bin, [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${userDir}`,
        `--window-size=${width},${height}`,
        '--no-first-run',
        '--no-default-browser-check',
        ...(headless ? ['--headless=new', '--disable-gpu-compositing'] : []),
        ...(scale ? [`--force-device-scale-factor=${scale}`] : []),
        url,
    ], { detached: true, stdio: 'ignore' });
    child.unref();
    let gone = child.pid ? 0 : Date.now();
    child.on('error', () => {
        gone ||= Date.now();
    });
    child.on('exit', () => {
        gone ||= Date.now();
    });
    // Recorded before it answers: one that comes up late must still be closable.
    if (child.pid) {
        rememberLaunched({
            pid: child.pid,
            port,
            profile: userDir,
            url,
            project: process.cwd(),
            at: new Date().toISOString(),
        });
    }
    // A busy machine can take far longer than the usual second. An ended process may have handed over to another: a little longer.
    for (const end = Date.now() + timeout * 1000; Date.now() < end && !(gone && Date.now() - gone > 5000);) {
        try {
            await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(5000) });
            console.log(`launched ${bin} (pid ${child.pid}) on port ${port} → ${url}`);
            return;
        }
        catch {
            await wait(200);
        }
    }
    if (!gone)
        child.kill();
    forgetLaunched(port);
    throw new LoupeError(`the browser did not answer on port ${port} ${gone ? 'and has ended' : `within ${timeout}s, so it was closed`} — try again, or allow longer with --timeout <seconds>`, 2);
}
// Shut down the whole browser on --port through DevTools (Browser.close) —
// killing the launch pid isn't enough: on Windows Chrome hands off to a new process.
async function close(port) {
    // Only ever close a browser Loupe launched itself. A port is just a number:
    // the browser on it may be the user's app (an Electron window, their own
    // Chrome) — closing that is never Loupe's call. Proven the hard way: a
    // defaulted port once closed a live app.
    if (!launchedOn(port)) {
        throw new LoupeError(`refused: the browser on port ${port} was not launched by Loupe (cdp.mjs launch) — not closing it`, 3);
    }
    releaseHolders(port);
    try {
        const v = (await askBrowser(port, '/json/version'));
        const bws = new WebSocket(v.webSocketDebuggerUrl);
        await new Promise((r, j) => {
            bws.addEventListener('open', () => r());
            bws.addEventListener('error', (ev) => j(ev));
        });
        bws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
        // A busy machine can take many seconds. Until it has ended, keep its record, or nothing could ever close it.
        const answers = () => fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
        let there = true;
        for (const end = Date.now() + 20000; there && Date.now() < end;) {
            await wait(200);
            there = launchedAlive(port) || (await answers());
        }
        if (there) {
            throw new LoupeError(`the browser on port ${port} was asked to close and is still running — run close again`, 2);
        }
        console.log(`closed the browser on port ${port}`);
    }
    catch (e) {
        if (e instanceof LoupeError)
            throw e;
        // Still running but not answering: keep its record, or nothing could ever close it.
        if (launchedAlive(port)) {
            throw new LoupeError(`the browser on port ${port} is running but did not answer — run close again`, 2);
        }
        console.log(`nothing on port ${port}`);
    }
    try {
        forgetLaunched(port);
    }
    catch { }
}
// ------------------------------------------------------------------ nav and scrolling
async function nav(conn, raw) {
    const fixed = unmangleMsys(raw);
    let to = fixed.value;
    if (fixed.mangled) {
        console.error(`note: Git Bash rewrote "${raw}" — using "${to}" (MSYS_NO_PATHCONV=1, hash:route or --hash avoid it)`);
    }
    if (to.startsWith('hash:'))
        to = '#' + (to.slice(5).startsWith('/') ? '' : '/') + to.slice(5).replace(/^#/, '');
    const before = await conn.evaluate('location.href');
    if (to.startsWith('#')) {
        await conn.evaluate(`location.hash = ${JSON.stringify(to)}`);
    }
    else {
        if (to.startsWith('/'))
            to = new URL(to, before).href;
        await conn.call('Page.navigate', { url: to });
        await wait(300);
        await loaded(conn);
    }
    await settle(conn);
    const at = await conn.evaluate('location.href');
    console.log('at', at);
    if (to.startsWith('#') && !at.endsWith(to)) {
        console.error(`note: asked for ${to}, the app now shows ${at.replace(/^[^#]*/, '') || '(no hash)'} — it may redirect or ignore unknown routes`);
    }
    if (at === before && !to.startsWith('#'))
        console.error('note: the URL did not change');
}
async function scrollPage(conn, where) {
    const r = await conn.evaluate(`(() => { ${PAGE_HELPERS}
    const w = ${JSON.stringify(where)}, doc = document.scrollingElement || document.documentElement
    // Instant, whatever the page's scroll-behavior: a smooth scroll would still be moving at the capture.
    if (w === 'top') doc.scrollTo({ top: 0, behavior: 'instant' })
    else if (w === 'bottom') doc.scrollTo({ top: doc.scrollHeight, behavior: 'instant' })
    else if (/^\\d+$/.test(w)) doc.scrollTo({ top: Number(w), behavior: 'instant' })
    else { const el = findElement(w); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }) }
    return Math.round(doc.scrollTop)
  })()`);
    if (r === null)
        throw new Error(`--scroll: nothing matches ${where}`);
    await wait(250);
}
// ------------------------------------------------------------------ keys
// One real key press, and where the keyboard is after it. Enter and Space press what has
// focus, so they are refused where a click would be; Enter in a form's field sends the form.
async function pressKey(conn, name, never, opts) {
    const parts = name === '+' ? ['+'] : name.split('+');
    const key0 = parts.pop() ?? '';
    const MOD_MAP = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, shift: 8 };
    const mods = parts.reduce((n, m) => n | (MOD_MAP[m.toLowerCase()] ?? 0), 0);
    const CODES = {
        Tab: 9,
        Enter: 13,
        Escape: 27,
        Space: 32,
        PageUp: 33,
        PageDown: 34,
        End: 35,
        Home: 36,
        ArrowLeft: 37,
        ArrowUp: 38,
        ArrowRight: 39,
        ArrowDown: 40,
        Backspace: 8,
        Delete: 46,
    };
    const ALIASES = {
        esc: 'escape',
        up: 'arrowup',
        down: 'arrowdown',
        left: 'arrowleft',
        right: 'arrowright',
    };
    const known = Object.keys(CODES).find((k) => k.toLowerCase() === (ALIASES[key0.toLowerCase()] ?? key0.toLowerCase()));
    if (!known && [...key0].length !== 1) {
        throw new Error(`no such key: ${name} — a single character, or ${Object.keys(CODES).join(', ')}, with Ctrl+, Shift+, Alt+ or Meta+ in front`);
    }
    let wasAllowed = null;
    if (known === 'Enter' || known === 'Space') {
        const g = await conn.evaluate(`(() => { ${PAGE_HELPERS} const e = document.activeElement; if (!e || e === document.body) return { refused: false }
      const field = e.matches('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]')
      if (field) return ${known === 'Enter'} && e.tagName === 'INPUT' && e.form && !${JSON.stringify(Boolean(opts.allow))} ? { refused: true, label: textOf(e.form).slice(0, 40), reason: 'Enter here submits its form' } : { refused: false }
      return guardOf(e, ${JSON.stringify(never)}, ${JSON.stringify(opts)}) })()`);
        if (g.refused)
            return { key: name, refused: true, label: g.label, reason: g.reason };
        if (g.allowed)
            wasAllowed = g;
    }
    const char = known === 'Space' ? ' ' : known === 'Enter' ? '\r' : known ? '' : key0;
    const vk = (known ? CODES[known] : undefined) ?? key0.toUpperCase().charCodeAt(0);
    const base = {
        key: known === 'Space' ? ' ' : known ?? key0,
        code: known ?? (/[a-z]/i.test(key0) ? 'Key' + key0.toUpperCase() : /\d/.test(key0) ? 'Digit' + key0 : ''),
        windowsVirtualKeyCode: vk,
        modifiers: mods,
    };
    await conn.call('Input.dispatchKeyEvent', {
        type: char && !(mods & 7) ? 'keyDown' : 'rawKeyDown',
        ...base,
        ...(char && !(mods & 7) ? { text: char } : {}),
    });
    await conn.call('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await settle(conn, 120, 800);
    const at = await conn.evaluate(`(() => { ${PAGE_HELPERS} const e = document.activeElement; if (!e || e === document.body) return null; return { selector: selectorFor(e), name: (e.getAttribute('aria-label') || textOf(e) || e.getAttribute('placeholder') || '').slice(0, 60), ...(e.hasAttribute('aria-expanded') ? { expanded: e.getAttribute('aria-expanded') } : {}) } })()`);
    return {
        key: name,
        focus: at ?? 'nothing (the page body)',
        ...(wasAllowed ? { allowed: wasAllowed.allowed, wouldRefuse: wasAllowed.wouldRefuse, label: wasAllowed.label } : {}),
    };
}
// ------------------------------------------------------------------ a11y
async function a11y(conn, tabs, outFile) {
    // Measured accessibility: contrast, names, alt text, target size,
    // headings and landmarks, language, duplicate ids — then keyboard focus
    // order and visibility by pressing Tab (moves focus only; activates nothing).
    const report = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${auditPage.toString()})() })()`);
    // A layout viewport this small is a hidden or collapsed window (a 40×60 tray
    // window), not a screen anyone uses: every control shrinks to fit it, so
    // target sizes measured here mean nothing. Say so, and don't report them.
    const { w: vw, h: vh } = report.viewport;
    if (vw < 200 || vh < 200) {
        const why = `the layout viewport is ${vw}×${vh} CSS px — a hidden or collapsed window, not a real screen; target sizes are not measured. Hold a real size first: cdp.mjs viewport 1440x900 (and 390x844 for mobile)`;
        console.error(`WARNING: ${why}`);
        report.targetsSkipped = why;
        report.targets = [];
    }
    // Text on a gradient, image or glass: capture with the text shown, hide all
    // text, capture again, and measure against the pixels actually behind each
    // line (the 10th-percentile worst).
    if (report.unknownBackground.length) {
        // The page's text is hidden only for this one capture, and always put back —
        // even if the capture fails (a hidden window), it's someone's live app.
        let png = null;
        const withText = await capture(conn).catch(() => null);
        try {
            await conn.evaluate(`(() => { document.getElementById('loupe-hide-text')?.remove(); const s = document.createElement('style'); s.id = 'loupe-hide-text'; s.textContent = '*, *::before, *::after, ::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; text-decoration-color: transparent !important; transition: none !important }'; document.head.append(s) })()`);
            await conn.evaluate(NEXT_FRAME);
            png = await capture(conn).catch(() => null);
        }
        finally {
            await conn.evaluate("document.querySelectorAll('#loupe-hide-text').forEach((s) => s.remove())").catch(() => { });
        }
        const img = png ? decodePng(png) : null;
        const shown = withText ? decodePng(withText) : null;
        const comparable = Boolean(img && shown && img.width === shown.width && img.height === shown.height);
        // A capture that isn't this page as laid out is no measurement: one flat
        // colour (a window that painted nothing), or a frame of another size
        // (the window's own, not the held viewport's).
        let unusable = '';
        if (img && uniform(shown ?? img))
            unusable = 'the capture is one flat colour (the window painted nothing)';
        else if (img && Math.abs(img.width / img.height - vw / vh) > 0.03) {
            unusable = `the capture is ${img.width}×${img.height}, not the ${vw}×${vh} viewport (a stale or hidden window's frame)`;
        }
        const still = [];
        const unknownItems = report.unknownBackground;
        const measured = img && !unusable ? unknownItems.map((u) => [u, pixelContrast(img, img.width / vw, u)]) : [];
        // Every run at ~1:1 means the frame still shows the text itself (a stale
        // frame from a window that didn't repaint) — that is no measurement at all.
        const stale = measured.filter(([, m]) => m).length > 1 && measured.every(([, m]) => !m || m.ratio < 1.05);
        for (const [u, m] of measured.length ? measured : unknownItems.map((u) => [u, null])) {
            // The text's own pixels must show in the capture with text and be gone
            // from the one without; if the two are the same there, the text never
            // reached the capture (blank, stale) or hiding it changed nothing
            // (gradient-clipped text) — a ratio from that would be a made-up 1:1.
            const notInCapture = Boolean(m && comparable && !textDiffers(shown, img, img.width / vw, u.rects));
            if (!m || stale || notInCapture || unusable) {
                const why = unusable ||
                    (stale
                        ? 'the capture showed the text itself (stale frame)'
                        : notInCapture
                            ? "the text's own pixels are not in the capture (blank or stale frame, or text painted by its background)"
                            : '');
                still.push(why ? { ...u, why: `${u.why} — ${why}` } : u);
                continue;
            }
            const entry = {
                path: u.path,
                text: u.text,
                ratio: m.ratio,
                need: u.need,
                size: u.size,
                sc: '1.4.3',
                measuredFrom: `pixels (${u.why})`,
                background: m.background,
            };
            if (m.ratio < u.need)
                report.contrast.push(entry);
            else
                (report.contrastFromPixels ??= []).push(entry);
        }
        report.unknownBackground = still.map(({ rects: _r, fg: _fg, ...rest }) => rest);
    }
    // From the top of the page, wherever focus was left; a page that isn't the front window still gets Tab.
    await conn.call('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => { });
    await conn.evaluate(`(() => { const s = document.createElement('span'); s.tabIndex = -1; document.body.prepend(s); s.focus({ preventScroll: true }); s.remove() })()`);
    const reachable = await conn.evaluate(`(() => {
    const scope = [...document.querySelectorAll('dialog:modal,[aria-modal=true]')].filter((d) => d.getBoundingClientRect().width).pop() ?? document
    const radios = new Set()
    return [...scope.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]')].filter((e) => {
      const r = e.getBoundingClientRect()
      if (e.tabIndex < 0 || e.matches(':disabled') || e.closest('[inert]') || !r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return false
      if (e.type === 'radio') { const g = e.name + '|' + (e.form ? [...document.forms].indexOf(e.form) : ''); if (radios.has(g)) return false; radios.add(g) }
      return true
    }).length
  })()`);
    const focus = [];
    for (let i = 0; i < tabs; i++) {
        await conn.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await conn.call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await wait(60);
        // Back at the first control itself: repeated cards and rows share a path.
        const f = await conn.evaluate(`(() => { ${PAGE_HELPERS} const f = (${focusInfo.toString()})(); if (f) { if (${i === 0}) window.__loupeFirstStop = document.activeElement; f.first = window.__loupeFirstStop === document.activeElement } return f })()`);
        if (!f)
            break;
        if (focus.length && f.first) {
            focus.push({ ...f, wrapped: true });
            break;
        }
        focus.push(f);
    }
    await conn.evaluate('delete window.__loupeFirstStop; document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    // Too few stops is a walk that failed or a trap, never a clean page.
    const stops = focus.filter((f) => !f.wrapped).length;
    report.focus = {
        stops: focus.length,
        reachable,
        ...(stops < Math.min(reachable, tabs)
            ? {
                incomplete: `Tab reached ${stops} of ${reachable} controls${focus.length ? ` and ended at ${focus.at(-1).path}` : ''} — run it again, then look for a keyboard trap`,
            }
            : {}),
        order: focus.map((f) => `${f.name || '(no name)'} — ${f.path}${f.visible ? '' : f.cut ? '  [FOCUS RING CUT OFF]' : '  [NO VISIBLE FOCUS]'}${f.offscreen ? '  [OFF-SCREEN]' : ''}`),
        invisible: focus.filter((f) => !f.visible && !f.wrapped).map((f) => f.path),
        offscreen: focus.filter((f) => f.offscreen).map((f) => f.path),
    };
    report.summary = {
        contrastFailures: report.contrast.length,
        contrastUnmeasured: report.unknownBackground.length,
        unnamedControls: report.names.length,
        imagesWithoutAlt: report.alt.length,
        smallTargets: report.targets.length,
        focusWithoutIndicator: report.focus.invisible.length,
        focusUnreached: report.focus.incomplete ? reachable - stops : 0,
        faintEdges: report.edges.length,
        media: report.media.length,
        personalFields: report.fields.length,
        structure: report.structure.length,
    };
    if (outFile)
        writeJson(outFile, report);
    console.log(JSON.stringify(outFile
        ? {
            at: `${vw}x${vh}`,
            summary: report.summary,
            ...(report.focus.incomplete ? { focus: report.focus.incomplete } : {}),
            ...(report.edges.length ? { edges: report.edges.slice(0, 8) } : {}),
            ...(report.targetsSkipped ? { targetsSkipped: report.targetsSkipped } : {}),
            contrast: report.contrast.slice(0, 8),
            names: report.names.slice(0, 8),
            focusInvisible: report.focus.invisible.slice(0, 8),
            ...(report.media.length ? { media: report.media } : {}),
            ...(report.fields.length ? { fields: report.fields } : {}),
            structure: report.structure,
        }
        : report, null, 1).slice(0, 12000));
    const { contrastUnmeasured: _u, ...failures } = report.summary;
    if (Object.values(failures).some((n) => n > 0))
        process.exitCode = 1;
}
// Node side: the contrast of one text run against the pixels behind it.
function pixelContrast(img, scale, u) {
    const lum = (r, g, b) => {
        const f = (v) => {
            v /= 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const [fr, fg, fb, fa] = u.fg;
    const ratios = [];
    let light = null;
    let dark = null;
    for (const r of u.rects) {
        const x0 = Math.max(0, Math.floor(r.x * scale));
        const y0 = Math.max(0, Math.floor(r.y * scale));
        const x1 = Math.min(img.width, Math.ceil((r.x + r.w) * scale));
        const y1 = Math.min(img.height, Math.ceil((r.y + r.h) * scale));
        const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000)));
        for (let y = y0; y < y1; y += step) {
            for (let x = x0; x < x1; x += step) {
                const i = (y * img.width + x) * img.bpp;
                const br = img.px[i];
                const bg = img.px[i + 1];
                const bb = img.px[i + 2];
                // The text colour as painted over this pixel.
                const tr = fr * fa + br * (1 - fa);
                const tg = fg * fa + bg * (1 - fa);
                const tb = fb * fa + bb * (1 - fa);
                const L1 = lum(tr, tg, tb);
                const L2 = lum(br, bg, bb);
                ratios.push((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05));
                const l = L2;
                if (!light || l > light.l)
                    light = { l, c: [br, bg, bb] };
                if (!dark || l < dark.l)
                    dark = { l, c: [br, bg, bb] };
            }
        }
    }
    if (!ratios.length || !light || !dark)
        return null;
    ratios.sort((p, q) => p - q);
    const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    return {
        ratio: Math.round(ratios[Math.floor(ratios.length * 0.1)] * 100) / 100,
        background: light.l - dark.l > 0.02 ? `${hex(dark.c)} … ${hex(light.c)}` : hex(light.c),
    };
}
// Node side: one flat colour across the whole image (sampled on a grid).
function uniform(img) {
    const lo = [255, 255, 255];
    const hi = [0, 0, 0];
    const step = Math.max(1, Math.floor(Math.sqrt((img.width * img.height) / 20000)));
    for (let y = 0; y < img.height; y += step) {
        for (let x = 0; x < img.width; x += step) {
            const i = (y * img.width + x) * img.bpp;
            for (let c = 0; c < 3; c++) {
                lo[c] = Math.min(lo[c], img.px[i + c]);
                hi[c] = Math.max(hi[c], img.px[i + c]);
            }
        }
    }
    return hi.every((v, c) => v - lo[c] <= 3);
}
// Node side: do the text's line boxes look different with the text shown than
// hidden? (At least 0.5% of their pixels change by more than a hair.)
function textDiffers(a, b, scale, rects) {
    let total = 0;
    let changed = 0;
    for (const r of rects) {
        const x0 = Math.max(0, Math.floor(r.x * scale));
        const y0 = Math.max(0, Math.floor(r.y * scale));
        const x1 = Math.min(a.width, Math.ceil((r.x + r.w) * scale));
        const y1 = Math.min(a.height, Math.ceil((r.y + r.h) * scale));
        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
                const i = (y * a.width + x) * a.bpp;
                total++;
                if (Math.abs(a.px[i] - b.px[i]) > 8 ||
                    Math.abs(a.px[i + 1] - b.px[i + 1]) > 8 ||
                    Math.abs(a.px[i + 2] - b.px[i + 2]) > 8) {
                    changed++;
                }
            }
        }
    }
    return total > 0 && changed / total >= 0.005;
}
// Runs in the page (with PAGE_HELPERS): outline each finding's element with a
// numbered badge. Only the part of the element really on screen is outlined —
// clipped by every scrolling or overflow-hidden ancestor and by the viewport —
// so an element scrolled out of its panel goes to the legend instead. Findings
// on the same element share one outline and sit side by side; a badge that
// would cover another moves until it doesn't. Returns what it placed.
function overlay(items, opts = {}) {
    const colour = { high: '#ef4444', medium: '#f59e0b', low: '#3b82f6' };
    const rank = { high: 3, medium: 2, low: 1 };
    // Behind something solid (an open dialog, a sticky bar) at five points: an outline there would point at the wrong thing.
    const coveredAt = (el, cs, L, T, R, B) => {
        if (cs.pointerEvents === 'none' || el.getRootNode() !== document)
            return false;
        const solid = (a) => /^(IMG|CANVAS|VIDEO|IFRAME)$/.test(a.tagName) ||
            (() => {
                const c = getComputedStyle(a);
                const m = /^rgba?\(([^)]+)\)$/.exec(c.backgroundColor);
                return parseFloat(c.opacity) > 0.9 && (m ? Number(m[1].split(/[\s,/]+/)[3] ?? 1) > 0.9 : c.backgroundColor !== 'transparent');
            })();
        return [
            [0.5, 0.5],
            [0.1, 0.1],
            [0.9, 0.1],
            [0.1, 0.9],
            [0.9, 0.9],
        ].every(([fx, fy]) => {
            const x = L + (R - L) * fx;
            const y = T + (B - T) * fy;
            for (let a = document.elementFromPoint(x, y); a && !a.contains(el) && !el.contains(a); a = a.parentElement) {
                const r = a.getBoundingClientRect();
                if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && solid(a))
                    return true;
            }
            return false;
        });
    };
    const onScreen = (el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height)
            return null;
        const cs0 = getComputedStyle(el);
        if (cs0.visibility === 'hidden' || cs0.display === 'none')
            return null;
        let seen = 1;
        for (let a = el; a && a.nodeType === 1; a = a.parentElement)
            seen *= parseFloat(getComputedStyle(a).opacity);
        if (seen < 0.05)
            return null;
        let L = r.left;
        let T = r.top;
        let R = r.right;
        let B = r.bottom;
        let fixed = cs0.position === 'fixed';
        for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement && !fixed; a = a.parentElement) {
            const cs = getComputedStyle(a);
            if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
                const ar = a.getBoundingClientRect();
                if (cs.overflowX !== 'visible') {
                    L = Math.max(L, ar.left);
                    R = Math.min(R, ar.right);
                }
                if (cs.overflowY !== 'visible') {
                    T = Math.max(T, ar.top);
                    B = Math.min(B, ar.bottom);
                }
            }
            if (cs.position === 'fixed')
                fixed = true;
        }
        L = Math.max(L, 0);
        T = Math.max(T, 0);
        R = Math.min(R, innerWidth);
        B = Math.min(B, innerHeight);
        if (R - L < 4 || B - T < 4 || coveredAt(el, cs0, L, T, R, B))
            return null;
        return {
            left: L,
            top: T,
            width: R - L,
            height: B - T,
            cut: L > r.left + 1 || T > r.top + 1 || R < r.right - 1 || B < r.bottom - 1,
        };
    };
    document.getElementById('loupe-overlay')?.remove();
    const layer = document.createElement('div');
    layer.id = 'loupe-overlay';
    // On a phone or a side panel a full-size badge hides what it points at.
    const tiny = innerWidth < 480;
    layer.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:2147483647;font:600 ${tiny ? 10 : 12}px/1 system-ui,sans-serif`;
    document.body.append(layer);
    const legend = [];
    const report = [];
    const deferred = [];
    const marked = [];
    const boxes = [];
    const dpr = devicePixelRatio || 1;
    const px = (r) => ({
        x: Math.round(r.left * dpr),
        y: Math.round(r.top * dpr),
        w: Math.round((r.right - r.left) * dpr),
        h: Math.round((r.bottom - r.top) * dpr),
    });
    // Group by element: several findings on one element share an outline.
    const groups = new Map();
    // A broad selector can match several elements (a header logo and the nav item
    // both "button[aria-current]"): prefer the match really on screen now, and say
    // how many there were, so the finding's selector gets scoped.
    const pick = (sel) => {
        if (!sel || sel.startsWith('text='))
            return { el: findElement(sel), count: sel ? 1 : 0 };
        let all;
        try {
            all = [...document.querySelectorAll(sel)].filter((e) => !e.closest('#loupe-overlay'));
        }
        catch {
            return { el: null, count: 0 };
        }
        return { el: all.find((e) => onScreen(e)) ?? findElement(sel), count: all.length };
    };
    items.forEach((it, i) => {
        const n = it.id || String(i + 1);
        const { el, count } = pick(it.selector);
        const many = count > 1 ? ` (selector matches ${count} elements — scope it to the screen)` : '';
        const box = el && onScreen(el);
        if (!box && el && opts.defer) {
            deferred.push(n);
            return;
        }
        if (!box) {
            if (opts.legend !== false) {
                legend.push({ n, c: colour[it.severity] || '#a855f7', t: it.title });
                report.push(`${n}: legend${el ? ' (off screen, hidden or covered)' : it.selector ? ' (no match)' : ''}${many}`);
            }
            return;
        }
        if (!groups.has(el))
            groups.set(el, { box, items: [] });
        groups.get(el).items.push({ ...it, n, count, many });
    });
    const placed = [];
    const hits = (a) => placed.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
    for (const { box, items: its } of groups.values()) {
        its.sort((a, b) => (rank[b.severity] || 0) - (rank[a.severity] || 0));
        const c = colour[its[0].severity] || '#a855f7';
        const frame = document.createElement('div');
        frame.style.cssText = `position:fixed;left:${box.left - 3}px;top:${box.top - 3}px;width:${box.width + 6}px;height:${box.height + 6}px;border:2px ${box.cut ? 'dashed' : 'solid'} ${c};border-radius:6px;box-shadow:0 0 0 2px rgba(0,0,0,.35)`;
        layer.append(frame);
        const row = document.createElement('div');
        row.style.cssText = 'position:fixed;display:flex;gap:3px;left:0;top:0';
        for (const it of its) {
            const tag = document.createElement('div');
            tag.textContent = it.n;
            tag.style.cssText = `min-width:${tiny ? 16 : 22}px;height:${tiny ? 16 : 22}px;padding:0 ${tiny ? 4 : 6}px;border-radius:11px;background:${colour[it.severity] || '#a855f7'};color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.5)`;
            row.append(tag);
        }
        layer.append(row);
        const w = row.getBoundingClientRect().width;
        const h = tiny ? 16 : 22;
        // Above-left of the outline first (never over the element), then the other corners, then inside.
        const L = box.left - 3;
        const T = box.top - 3;
        const R = box.left + box.width + 3;
        const B = box.top + box.height + 3;
        const spots = [
            [L, T - h - 2],
            [R - w, T - h - 2],
            [L, B + 2],
            [R - w, B + 2],
            [L - w - 2, T],
            [R + 2, T],
            [L + 2, T + 2],
        ];
        let at = null;
        for (const [x, y] of spots) {
            const cand = { left: x, top: y, right: x + w, bottom: y + h };
            if (x >= 2 && y >= 2 && x + w <= innerWidth - 2 && y + h <= innerHeight - 2 && !hits(cand)) {
                at = cand;
                break;
            }
        }
        // Everything taken: walk right from the first spot, then down, until clear.
        if (!at) {
            let x = Math.max(2, Math.min(L, innerWidth - w - 2));
            let y = Math.max(2, T - h - 2);
            for (let k = 0; k < 60; k++) {
                const cand = { left: x, top: y, right: x + w, bottom: y + h };
                if (!hits(cand)) {
                    at = cand;
                    break;
                }
                x += 26;
                if (x + w > innerWidth - 2) {
                    x = 2;
                    y += h + 3;
                }
            }
            at ??= { left: x, top: y, right: x + w, bottom: y + h };
        }
        row.style.left = at.left + 'px';
        row.style.top = at.top + 'px';
        placed.push(at);
        for (const it of its)
            marked.push(it.n);
        // Image pixels for the gallery: the outline, and this finding's own badge.
        its.forEach((it, k) => {
            const b = row.children[k].getBoundingClientRect();
            boxes.push({
                id: it.n,
                ...px({ left: box.left - 3, top: box.top - 3, right: box.left + box.width + 3, bottom: box.top + box.height + 3 }),
                badge: px(b),
                ...(box.cut ? { cut: true } : {}),
                ...(it.count > 1 ? { ambiguous: it.count } : {}),
            });
        });
        for (const it of its) {
            report.push(`${it.n}: marked${its.length > 1 ? ` (shares its element with ${its.filter((o) => o !== it).map((o) => o.n).join(', ')})` : ''}${box.cut ? ' (partly scrolled out — dashed)' : ''}${it.many}`);
        }
    }
    if (legend.length) {
        const l = document.createElement('div');
        l.style.cssText =
            'position:fixed;right:12px;bottom:12px;max-width:340px;background:rgba(10,10,12,.92);color:#fff;border-radius:10px;padding:10px 12px;display:grid;gap:6px;font-weight:500';
        for (const x of legend) {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:8px;align-items:flex-start';
            const badge = document.createElement('span');
            badge.textContent = x.n;
            badge.style.cssText = `flex:none;min-width:22px;height:18px;border-radius:9px;background:${x.c};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px`;
            const t = document.createElement('span');
            t.textContent = x.t;
            row.append(badge, t);
            l.append(row);
        }
        layer.append(l);
    }
    return { report, marked, deferred, boxes };
}
// Runs in the page (with PAGE_HELPERS): elements past the viewport, or clipped sideways.
function overflowPage() {
    const vw = document.documentElement.clientWidth;
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#loupe-overlay'))
            continue;
        const b = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (!b.width || cs.position === 'fixed')
            continue;
        const clipped = el.scrollWidth > el.clientWidth + 1 &&
            ['hidden', 'clip'].includes(cs.overflowX) &&
            el.clientWidth > 40 &&
            cs.textOverflow !== 'ellipsis';
        if (b.right > vw + 1 || clipped) {
            out.push(`${b.right > vw + 1 ? 'past viewport' : 'clipped'} ${elementPath(el)} ${Math.round(b.width)}px`);
        }
    }
    return { viewport: vw, pageScrollsSideways: document.documentElement.scrollWidth > vw, offenders: out.slice(0, 30) };
}
// Runs in the page: every visible element's colours, type, radii, spacing and
// shadows, counted, each value with an example selector.
function sampleStyles() {
    const seen = {
        color: {},
        background: {},
        border: {},
        fontSize: {},
        fontWeight: {},
        lineHeight: {},
        fontFamily: {},
        radius: {},
        spacing: {},
        shadow: {},
    };
    const path = elementPath;
    const add = (bucket, value, el) => {
        if (value === undefined || value === null || value === '' || value === 'none' || value === 'normal')
            return;
        const key = String(value);
        const b = seen[bucket];
        if (!b[key])
            b[key] = { n: 0, example: path(el) };
        b[key].n++;
    };
    const px = (v) => (v && v.endsWith('px') ? Math.round(parseFloat(v) * 10) / 10 : null);
    // Any CSS colour (oklch, color-mix, named…) → #rrggbb plus alpha, by painting
    // one pixel and reading it back — the only conversion every browser agrees on.
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const memo = {};
    // rgb()/rgba()/color(srgb …) are read exactly; the canvas (premultiplied, so
    // lossy at low alpha) only for everything else.
    const exact = (c) => {
        let m = /^rgba?\(([^)]+)\)$/.exec(c);
        if (m) {
            const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
            return [p[0], p[1], p[2], p[3] ?? 1];
        }
        m = /^color\(srgb ([^)]+)\)$/.exec(c);
        if (m) {
            const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
            return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1];
        }
        return null;
    };
    const hex = (c) => {
        if (memo[c])
            return memo[c];
        let v = exact(c);
        if (!v) {
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = '#000';
            ctx.fillStyle = c;
            ctx.fillRect(0, 0, 1, 1);
            const d = ctx.getImageData(0, 0, 1, 1).data;
            v = [d[0], d[1], d[2], d[3] / 255];
        }
        const h = '#' +
            v
                .slice(0, 3)
                .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'))
                .join('');
        return (memo[c] = v[3] >= 0.995 ? h : h + ' / ' + v[3].toFixed(2));
    };
    const vw = innerWidth;
    const vh = innerHeight;
    for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#loupe-overlay'))
            continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw)
            continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0)
            continue;
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
        if (hasText) {
            add('color', hex(cs.color), el);
            add('fontSize', px(cs.fontSize), el);
            add('fontWeight', cs.fontWeight, el);
            add('lineHeight', cs.lineHeight === 'normal' ? null : px(cs.lineHeight), el);
            add('fontFamily', cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), el);
        }
        if (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor))
            add('background', hex(cs.backgroundColor), el);
        for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
            const bw = cs[`border${side}Width`];
            const bc = cs[`border${side}Color`];
            if (parseFloat(bw) > 0 && !/rgba\(0, 0, 0, 0\)/.test(bc)) {
                add('border', hex(bc), el);
                break;
            }
        }
        const rad = px(cs.borderTopLeftRadius);
        if (rad)
            add('radius', rad >= Math.min(r.width, r.height) / 2 ? 'pill' : rad, el);
        for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
            const v = px(cs[p]);
            if (v && v > 0)
                add('spacing', v, el);
        }
        if (cs.boxShadow && cs.boxShadow !== 'none')
            add('shadow', cs.boxShadow, el);
    }
    const top = (b) => Object.entries(b)
        .sort((a, c) => c[1].n - a[1].n)
        .map(([value, v]) => ({ value, n: v.n, example: v.example }));
    const out = {};
    for (const k of Object.keys(seen))
        out[k] = top(seen[k]);
    return out;
}
// Node side: compare a sample with a tokens file. Scales are numbers (px,
// ±0.2 — sub-pixel noise only, so 13.5 is not 13); colours are hex or rgb
// strings, a colour within ~2% of a token counts as on it, and so does a
// token at reduced alpha (Tailwind's /50, color-mix with transparent).
function offScale(sample, tokens) {
    // [r, g, b, alpha] from #rgb, #rrggbb, #rrggbbaa, rgb()/rgba(), or a sample's "#rrggbb / 0.40".
    const rgb = (raw) => {
        const c = String(raw).trim();
        const slash = /^(#[0-9a-f]{3,8})\s*\/\s*([\d.]+)$/i.exec(c);
        if (slash) {
            const base = rgb(slash[1]);
            return base ? [...base.slice(0, 3), Number(slash[2])] : null;
        }
        if (c.startsWith('#')) {
            const h = c.length <= 5 ? c.slice(1).split('').map((x) => x + x).join('') : c.slice(1);
            return [0, 2, 4]
                .map((i) => parseInt(h.slice(i, i + 2), 16))
                .concat(h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1);
        }
        const m = c.match(/[\d.]+%?/g);
        if (!m || m.length < 3)
            return null;
        const al = m[3] ? (m[3].endsWith('%') ? parseFloat(m[3]) / 100 : Number(m[3])) : 1;
        return m.slice(0, 3).map(Number).concat(al);
    };
    const near = (a, b) => Boolean(a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 9);
    const palette = (tokens.colors ?? []).map(rgb).filter((x) => Boolean(x));
    const onScale = (list, scale, tol = 0.2) => (list ?? []).filter((x) => x.value !== 'pill' && !scale.some((s) => Math.abs(Number(x.value) - s) <= tol));
    const onPalette = (v) => Boolean(v && palette.some((p) => near(v, p) && (Math.abs((v[3] ?? 1) - (p[3] ?? 1)) < 0.04 || (v[3] ?? 1) < 1)));
    const colourMiss = (list) => palette.length ? (list ?? []).filter((x) => !onPalette(rgb(x.value))) : [];
    return {
        spacing: tokens.spacing ? onScale(sample.spacing, tokens.spacing) : [],
        radius: tokens.radii ? onScale(sample.radius, tokens.radii) : [],
        fontSize: tokens.fontSizes ? onScale(sample.fontSize, tokens.fontSizes) : [],
        color: colourMiss(sample.color),
        background: colourMiss(sample.background),
        border: colourMiss(sample.border),
    };
}
// A readable digest when the full sample went to a file.
function summariseStyles(r) {
    const head = (l, n = 8) => (l ?? []).slice(0, n).map((x) => `${x.value} x${x.n}`);
    const s = {
        url: r.url,
        fontSize: head(r.fontSize),
        spacing: head(r.spacing, 12),
        radius: head(r.radius),
        color: head(r.color),
        background: head(r.background),
    };
    if (r.offScale) {
        s.offScale = Object.fromEntries(Object.entries(r.offScale).map(([k, v]) => [k, v.slice(0, 10).map((x) => `${x.value} x${x.n} (${x.example})`)]));
    }
    return s;
}
// Runs in the page after each Tab: what has focus, whether a focus indicator shows.
function focusInfo() {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement)
        return null;
    const path = elementPath;
    // A persistent ring is not a focus indicator: compare the element focused
    // (as Tab left it) with the same element blurred, then give focus back.
    // Transitions are paused for the reads so each one sees its end state.
    // The ring may be drawn on the element's ::before or ::after (over a picture, say).
    const ringOf = (pseudo) => {
        const cs = getComputedStyle(el, pseudo);
        if (pseudo && (cs.content === 'none' || cs.content === 'normal' || cs.display === 'none'))
            return { key: '', shows: false };
        return {
            key: [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.outlineOffset, cs.boxShadow].join('|'),
            shows: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (Boolean(cs.boxShadow) && cs.boxShadow !== 'none'),
        };
    };
    const look = () => ({ ...ringOf(), over: ['::before', '::after'].map((p) => ringOf(p)) });
    const inline = el.style ? el.style.transition : '';
    if (el.style)
        el.style.transition = 'none';
    const focused = look();
    const seen = ringSeen(el);
    el.blur();
    const unfocused = look();
    el.focus({ preventScroll: true });
    if (el.style)
        el.style.transition = inline;
    const r = el.getBoundingClientRect();
    const drawnOver = focused.over.some((p, i) => p.shows && p.key !== unfocused.over[i].key);
    return {
        path: path(el),
        name: ((el.getAttribute('aria-labelledby') || '')
            .split(/\s+/)
            .map((id) => (id && document.getElementById(id)?.textContent) || '')
            .join(' ')
            .trim() ||
            el.getAttribute('aria-label') ||
            [...(el.labels ?? [])]
                .map((l) => l.textContent)
                .join(' ')
                .trim() ||
            textOf(el) ||
            el.getAttribute('placeholder') ||
            '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40),
        visible: drawnOver || (focused.shows && focused.key !== unfocused.key && seen),
        ...(!drawnOver && focused.shows && focused.key !== unfocused.key && !seen ? { cut: true } : {}),
        offscreen: r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || !r.width,
    };
}
// Runs in the page: headings, landmarks, controls (role, name, size, state),
// forms and their labels, dialogs, tabs, and suspicious things (dead links,
// unnamed controls, the same control twice on screen).
function inventoryPage() {
    const vis = (el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const path = elementPath;
    const name = (el) => (el.getAttribute('aria-label') ||
        (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) ||
        el.closest('label')?.textContent ||
        el.textContent ||
        el.getAttribute('title') ||
        el.getAttribute('placeholder') ||
        el.getAttribute('alt') ||
        '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')]
        .filter(vis)
        .map((h) => `${h.tagName === 'DIV' ? 'h' + (h.getAttribute('aria-level') || '?') : h.tagName.toLowerCase()} ${(h.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)}`);
    const landmarks = [
        ...document.querySelectorAll('header,nav,main,aside,footer,[role=banner],[role=navigation],[role=main],[role=complementary],[role=contentinfo],[role=search]'),
    ]
        .filter(vis)
        .map((l) => l.getAttribute('role') || l.tagName.toLowerCase());
    const controls = [
        ...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=combobox],[contenteditable=true]'),
    ]
        .filter(vis)
        .map((el) => {
        const r = el.getBoundingClientRect();
        const inp = el;
        return {
            role: el.getAttribute('role') ||
                (el.tagName === 'A' ? 'link' : el.tagName === 'INPUT' ? 'input:' + (inp.type || 'text') : el.tagName.toLowerCase()),
            name: name(el),
            selector: path(el),
            size: `${Math.round(r.width)}×${Math.round(r.height)}`,
            at: `${Math.round(r.left)},${Math.round(r.top)}`,
            disabled: inp.disabled || el.getAttribute('aria-disabled') === 'true' || undefined,
            pressed: el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected') ?? el.getAttribute('aria-checked') ?? undefined,
            href: el.tagName === 'A' ? el.getAttribute('href') : undefined,
        };
    });
    const suspicious = [];
    for (const c of controls) {
        if (c.role === 'link' && (!c.href || c.href === '#' || c.href.startsWith('javascript:'))) {
            suspicious.push({ issue: 'link goes nowhere', ...c });
        }
        if (!c.name)
            suspicious.push({ issue: 'no name', ...c });
    }
    const seen = {};
    for (const c of controls) {
        const k = c.role + '|' + c.name.toLowerCase();
        if (c.name)
            seen[k] = (seen[k] || 0) + 1;
    }
    for (const [k, n] of Object.entries(seen)) {
        if (n > 1 && !/^(link|tab)\|/.test(k)) {
            suspicious.push({ issue: `same control ${n}× on screen`, control: k.replace('|', ' “') + '”' });
        }
    }
    const forms = [...document.querySelectorAll('form, [role=form]')]
        .filter(vis)
        .map((f) => ({
        selector: path(f),
        fields: [...f.querySelectorAll('input:not([type=hidden]),select,textarea')].map((i) => {
            const field = i;
            return {
                name: name(i),
                type: field.type || i.tagName.toLowerCase(),
                required: field.required || undefined,
            };
        }),
    }));
    const dialogs = [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')]
        .filter(vis)
        .map((d) => (d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role=heading]')?.textContent || 'dialog').trim().slice(0, 60));
    const tabs = [...document.querySelectorAll('[role=tab]')]
        .filter(vis)
        .map((t) => `${t.getAttribute('aria-selected') === 'true' ? '●' : '○'} ${(t.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)}`);
    return {
        url: location.href,
        title: document.title,
        headings,
        landmarks: [...new Set(landmarks)],
        counts: {
            controls: controls.length,
            links: controls.filter((c) => c.role === 'link').length,
            buttons: controls.filter((c) => /button/.test(c.role)).length,
            inputs: controls.filter((c) => /^(input|select|textarea|combobox)/.test(c.role)).length,
        },
        controls,
        forms,
        dialogs,
        tabs,
        suspicious,
    };
}
// Runs in the page: geometry and style for each selector, plus gaps between consecutive ones.
function measureElements(sels) {
    const find = findElement;
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const hex = (c) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return '#' + [d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join('') + (d[3] < 255 ? ` / ${(d[3] / 255).toFixed(2)}` : '');
    };
    const four = (cs, p) => ['Top', 'Right', 'Bottom', 'Left']
        .map((s) => parseFloat(cs[`${p}${s}`]) || 0)
        .join(' ');
    const out = [];
    let prev = null;
    for (const sel of sels) {
        const el = find(sel);
        if (!el) {
            out.push({ selector: sel, found: false });
            continue;
        }
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const m = {
            selector: sel,
            found: true,
            box: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
            padding: four(cs, 'padding'),
            margin: four(cs, 'margin'),
            gap: cs.display.includes('flex') || cs.display.includes('grid') ? cs.gap : undefined,
            font: `${cs.fontSize}/${cs.lineHeight} ${cs.fontWeight}`,
            color: hex(cs.color),
            background: hex(cs.backgroundColor),
            radius: cs.borderRadius,
            border: parseFloat(cs.borderTopWidth) ? `${cs.borderTopWidth} ${hex(cs.borderTopColor)}` : undefined,
        };
        if (prev) {
            m.fromPrevious = {
                vertical: Math.round(r.top - prev.bottom),
                horizontal: Math.round(r.left - prev.right),
                leftEdgeDelta: Math.round(r.left - prev.left),
            };
        }
        out.push(m);
        prev = r;
    }
    return out;
}
