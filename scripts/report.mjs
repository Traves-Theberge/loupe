#!/usr/bin/env node
// Loupe — build report.html from a run's findings.json.
//
//   node scripts/report.mjs <run>/findings.json [out.html] [--open]
//
// One self-contained page (no fonts, scripts or styles from elsewhere), light
// or dark with the system. Top to bottom:
//   - where the run is: its steps from run.json `stage` / `steps` (Onboard ·
//     Discover · Review · Critique · Summary · Elicit · Fix · Handoff), one
//     "now" line, one "next" line, the findings waiting on a decision, and the
//     tip last shown;
//   - the counts by severity;
//   - "Broken underneath": failed requests, sockets, exceptions and console
//     errors from <run>/health-*.json, when there are any;
//   - "Fits": a grid of screens by sizes from <run>/fit-, controls- and
//     tooltips-<screen-id>-<w>.json — high and medium issues per cell, clean
//     cells ticked — and one line of totals per size, when Review wrote them;
//   - what Fix changed (changes.json): files, cycles, checks;
//   - each screen: its marked screenshots — every viewport side by side at
//     equal height (marked/<screen-id>-<width>.png, else the plain shot), the
//     other views (scroll positions shots/<id>-scroll-<w>-<area>-<n>.png,
//     marked/<id>-<w>-s<n>.png, extra parts) as a filmstrip — beside its
//     findings (rubric id, axis, component, evidence, source, fix,
//     needs-decision, regression, status); component states from states/;
//     "Before → after" where Fix left shots/<screen-id>-c<N>-<width>.png;
//     a reference panel for each run.json reference with an image;
//   - every finding in one table.
// Clicking a screenshot opens it at 100% (Esc closes, arrow keys step through
// the screen's images); hovering a finding highlights the image it was seen
// on and, when marked/<image>.json lists badge boxes ({id,x,y,w,h} in image
// pixels), the mark itself.
// Images are referenced by relative path, so keep the report inside the run
// folder. --open shows it in the default browser — the way the user actually
// sees Loupe's images, since a terminal can't draw them. For a live view that
// updates as a run goes, use scripts/gallery.mjs.
import { spawn } from 'node:child_process'
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Open a file or URL in the user's default browser, on any platform. */
export function openInBrowser(target) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', target]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [target]]
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
}

/** Polls the gallery for a newer run state and reloads, keeping the scroll position — the page follows the run. Shared with gallery.mjs. */
export const LIVE = `<script>(()=>{let v=null;setInterval(async()=>{if(window.loupeBusy||document.querySelector('dialog[open]'))return;try{const t=await (await fetch('/__version',{cache:'no-store'})).text();if(v!==null&&t!==v){sessionStorage.setItem('loupe-y',String(scrollY));location.reload()}v=t}catch{}},1500);const y=sessionStorage.getItem('loupe-y');if(y!==null){sessionStorage.removeItem('loupe-y');addEventListener('load',()=>scrollTo(0,Number(y)))}})()</script>`

/** HTML-escape anything inserted into a page. Shared with gallery.mjs. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** Read a findings file, with an error a person can act on. */
export function loadFindings(file) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (e) {
    throw new Error(`can't read ${file}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`)
  }
  try {
    return JSON.parse(text)
  } catch (e) {
    throw new Error(`${file} is not valid JSON (${e.message}) — fix it (scripts/validate.mjs shows where) and build the report again`)
  }
}

const readJson = (p) => {
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null }
}

/** Width and height of a PNG from its header; null for anything else. */
export const pngSize = (abs) => {
  let fd
  try {
    fd = openSync(abs, 'r')
    const b = Buffer.alloc(24)
    readSync(fd, b, 0, 24, 0)
    return b.toString('ascii', 12, 16) === 'IHDR' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null
  } catch {
    return null
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

// ---------------------------------------------------------------- the page shell

/** Loupe's mark: a ring with a handle. Shared with gallery.mjs. */
export const LOGO = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="lg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs><circle cx="20" cy="20" r="13" fill="none" stroke="url(#lg)" stroke-width="4.5"/><path d="M30 30l10 10" stroke="url(#lg)" stroke-width="5.5" stroke-linecap="round"/></svg>`

/** One stylesheet for the report and every gallery page. */
export const CSS = `
:root{color-scheme:light dark;
  --bg:#fafafa;--surface:#fff;--sunk:#f1f1f3;--fg:#18181b;--fg2:#3f3f46;--mute:#66666e;--faint:#8a8a93;--line:#e6e6ea;--line2:#d4d4d9;
  --accent:#0e7490;--accent-soft:#0e74901f;--high:#d92d20;--medium:#b54708;--low:#1d5fd1;--ok:#067647;
  --mono:ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace;--shot:0 1px 2px #0000000f,0 10px 28px -14px #0000002e;--frame:#0000000f}
@media (prefers-color-scheme:dark){:root{
  --bg:#0d0d0f;--surface:#151518;--sunk:#1b1b1f;--fg:#ececee;--fg2:#c3c3c9;--mute:#8d8d96;--faint:#6f6f78;--line:#232327;--line2:#34343a;
  --accent:#67d4e6;--accent-soft:#67d4e61f;--high:#f97066;--medium:#fdb022;--low:#84adff;--ok:#47cd89;--shot:0 1px 2px #0006,0 14px 36px -18px #000d;--frame:#ffffff14}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:24px}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration-color:var(--line2);text-underline-offset:3px}a:hover{color:var(--accent);text-decoration-color:currentColor}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
.wrap{max-width:1320px;margin:0 auto;padding:40px 40px 96px}
.brand{display:flex;align-items:center;gap:10px;color:var(--mute);font-size:13px;margin:0 0 40px;min-width:0}
.brand b{color:var(--fg);font-weight:600;letter-spacing:-.01em}.brand .sep{color:var(--faint)}
.brand .run{font-family:var(--mono);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.brand nav{margin-left:auto;display:flex;gap:20px;flex:none}.brand nav a{text-decoration:none}
.logo{width:22px;height:22px;flex:none}
h1{font-size:24px;line-height:1.3;font-weight:600;letter-spacing:-.018em;margin:0;max-width:44em;text-wrap:balance}
h2{font-size:20px;line-height:1.3;font-weight:600;letter-spacing:-.01em;margin:0}
h3{font-size:13px;font-weight:600;color:var(--mute);margin:0 0 14px;letter-spacing:.01em}
.lede{color:var(--mute);margin:8px 0 0;max-width:60em}
.mono{font-family:var(--mono);font-size:.86em}
.mute{color:var(--mute)}.faint{color:var(--faint)}
.block{margin-top:48px}
/* where the run is */
.guide{margin-top:32px;padding:22px 24px 18px;background:var(--surface);border:1px solid var(--line);border-radius:14px}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n,8),minmax(0,1fr))}
.steps li{position:relative;padding-top:22px;font-size:13px;color:var(--faint);white-space:nowrap}
.steps li::before{content:"";position:absolute;top:4px;left:0;right:0;height:1px;background:var(--line2)}
.steps li:last-child::before{display:none}
.steps li::after{content:"";position:absolute;top:0;left:0;width:9px;height:9px;border-radius:50%;background:var(--surface);border:1px solid var(--line2);box-sizing:border-box}
.steps .done{color:var(--mute)}.steps .done::after{background:var(--mute);border-color:var(--mute)}.steps .done::before{background:var(--mute)}
.steps .skipped{color:var(--faint)}.steps .skipped::after{border-style:dashed}
.steps .now{color:var(--fg);font-weight:600}.steps .now::after{width:13px;height:13px;top:-2px;left:-2px;background:var(--accent);border-color:var(--accent);box-shadow:0 0 0 4px var(--accent-soft)}
.steps small{display:block;font-weight:400;font-size:11.5px;color:var(--faint);overflow:hidden;text-overflow:ellipsis;padding-right:12px}
.steps .now small{color:var(--mute)}
.lines{margin:20px 0 0;padding:16px 0 0;border-top:1px solid var(--line);display:grid;gap:4px}
.lines p{margin:0;display:grid;grid-template-columns:52px 1fr;gap:12px;font-size:14px}.lines span:first-child{color:var(--faint);font-size:13px}
.lines .now-l{color:var(--fg)}.lines span{color:var(--fg2)}.lines a{font-family:var(--mono);font-size:.86em}
.lines .tip span:last-child{color:var(--mute);font-style:italic}
/* counts */
.counts{display:flex;flex-wrap:wrap;gap:12px 48px;margin:0;padding:0;list-style:none}
.counts li{display:flex;flex-direction:column}.counts b{font-size:30px;line-height:1.15;font-weight:500;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.counts span{font-size:13px;color:var(--mute);display:flex;align-items:center;gap:7px}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--faint);flex:none}
.dot.high{background:var(--high)}.dot.medium{background:var(--medium)}.dot.low{background:var(--low)}
.index{display:flex;flex-wrap:wrap;gap:8px 24px;margin:24px 0 0;padding:18px 0 0;border-top:1px solid var(--line);font-size:14px}
.index a{text-decoration:none;color:var(--fg2)}.index a:hover{color:var(--accent)}.index span{color:var(--faint);font-variant-numeric:tabular-nums;margin-left:7px;font-size:12.5px}
/* broken underneath, changes */
.rows{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.rows li{display:grid;grid-template-columns:96px minmax(0,1fr) auto;gap:16px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13.5px;align-items:baseline}
.rows .k{font-family:var(--mono);font-size:12px;color:var(--high)}.rows .k.quiet{color:var(--mute)}
.rows .v{font-family:var(--mono);font-size:12.5px;color:var(--fg2);overflow-wrap:anywhere}.rows .w{color:var(--faint);font-size:12px;text-align:right}
.rows .v small{display:block;font-family:system-ui,sans-serif;font-size:13px;color:var(--mute)}
.checks{display:flex;flex-wrap:wrap;gap:4px 24px;margin:14px 0 0;font-size:13px;color:var(--mute)}.checks b{font-weight:500;color:var(--fg2)}
/* a screen */
.screen{margin-top:72px;padding-top:36px;border-top:1px solid var(--line)}
.screen.first{margin-top:56px;padding-top:0;border-top:0}
.screen>header{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 16px;margin-bottom:24px}
.screen>header .meta{color:var(--mute);font-size:13px}.screen>header .meta .mono{color:var(--faint)}
.grid{display:grid;grid-template-columns:minmax(0,3fr) minmax(340px,2fr);gap:56px;align-items:start}
.grid.narrow{grid-template-columns:minmax(0,390px) minmax(0,1fr);gap:64px}
.viewer{position:sticky;top:24px}.viewer.tall{position:static}
figure{margin:0;min-width:0}
.row{display:flex;gap:20px;align-items:flex-start}
.row figure{flex:var(--a,1) 1 0%}.row figure:only-child{flex:0 1 auto;width:100%}
.shot{display:block;position:relative;border-radius:8px;overflow:hidden;background:var(--sunk);box-shadow:var(--shot);cursor:zoom-in;transition:box-shadow .15s}
.shot::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--frame);pointer-events:none}
.shot img{display:block;width:100%;height:auto}
figure.hl .shot{box-shadow:var(--shot),0 0 0 2px var(--accent)}
figcaption{color:var(--faint);font-size:12px;margin-top:8px;font-variant-numeric:tabular-nums}
.mk{position:absolute;border-radius:6px;pointer-events:none;transition:box-shadow .15s,background .15s}
.mk.on{box-shadow:0 0 0 2px var(--accent),0 0 0 6px var(--accent-soft);background:var(--accent-soft)}
.strip{display:flex;gap:14px;overflow-x:auto;margin-top:18px;padding:2px 2px 6px;scrollbar-width:thin}
.strip figure{flex:none}
.strip .shot{height:112px;width:auto;border-radius:6px}
.strip .shot img{height:112px;width:auto;max-width:none}
.strip figcaption{margin-top:6px;font-size:11.5px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.works{margin:0 0 32px;font-size:14px;color:var(--fg2)}
.works ul{margin:0;padding:0;list-style:none;display:grid;gap:4px}.works li{padding-left:16px;position:relative}
.works li::before{content:"";position:absolute;left:2px;top:.8em;width:6px;height:1px;background:var(--faint)}
.fl{list-style:none;margin:0;padding:0}
.f{padding:20px 0;border-top:1px solid var(--line)}.f:first-child{border-top:0;padding-top:2px}
.f.fixed{opacity:.6}
.fh{display:flex;gap:12px;align-items:baseline}
.id{flex:none;font:600 11.5px/20px var(--mono);height:20px;min-width:32px;padding:0 6px;border-radius:10px;text-align:center;color:var(--mute);background:var(--sunk);position:relative;top:-1px}
.id.high{color:var(--high);background:color-mix(in srgb,var(--high) 12%,transparent)}
.id.medium{color:var(--medium);background:color-mix(in srgb,var(--medium) 14%,transparent)}
.id.low{color:var(--low);background:color-mix(in srgb,var(--low) 12%,transparent)}
.f h4{margin:0;font-size:15px;line-height:1.45;font-weight:600;letter-spacing:-.005em}
.fb{padding-left:44px}
.tags{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px;margin:6px 0 0;font-size:12.5px;color:var(--mute)}
.tags .mono{color:var(--fg2)}.tags .flag{color:var(--accent);font-weight:500}.tags .flag.reg{color:var(--high)}.tags .flag.ok{color:var(--ok)}
.comp{font-family:var(--mono);font-size:12px}.comp b{font-weight:600;color:var(--fg2)}
.f p{margin:10px 0 0;font-size:14px;color:var(--fg2);max-width:68ch}
.f .fix{color:var(--fg)}.f .fix b{color:var(--accent);font-weight:600;margin-right:6px}
.ev{display:grid;grid-template-columns:72px minmax(0,1fr);gap:3px 12px;margin:12px 0 0;font-size:12.5px}
.ev dt{color:var(--faint)}.ev dd{margin:0;color:var(--mute);overflow-wrap:anywhere}
.empty{color:var(--mute);font-size:14px}
.sub{margin-top:56px}
.sub .row{max-width:100%}
.ref{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:32px;align-items:start}
.ref ul{margin:4px 0 14px;padding-left:18px;color:var(--fg2);font-size:14px}.ref p{margin:0;font-size:13px;color:var(--mute)}
.states{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.states li{display:grid;grid-template-columns:180px minmax(0,1fr);gap:20px;padding:14px 0;border-bottom:1px solid var(--line);align-items:start}
.states .nm{font-size:14px;color:var(--fg2)}.states .nm small{display:block;font-family:var(--mono);font-size:11.5px;color:var(--faint);overflow-wrap:anywhere}
.states .strip{margin:0;padding-top:0}.states .strip .shot,.states .strip .shot img{height:auto;max-height:56px;cursor:zoom-in}
.states .note{grid-column:2;font-size:12.5px;color:var(--mute);margin:-6px 0 0}
/* fits: screens by sizes */
.fits table{width:auto}.fits td,.fits th{text-align:center;padding:8px 14px;min-width:64px;font-variant-numeric:tabular-nums}.fits th:last-child,.fits td:last-child{text-align:center;padding-right:14px}.fits th:first-child,.fits td:first-child{text-align:left;padding-left:0;min-width:160px}
.fits td.ok{color:var(--faint)}.fits td.bad b{color:var(--high);font-weight:600}.fits td.none{color:var(--faint)}
.fits .line{font-size:13.5px;color:var(--mute);margin:-6px 0 14px;font-variant-numeric:tabular-nums}
/* table */
.tw{overflow-x:auto;border-top:1px solid var(--line)}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th,td{text-align:left;padding:10px 18px 10px 0;border-bottom:1px solid var(--line);vertical-align:baseline}
th:last-child,td:last-child{padding-right:0;text-align:right}
th{color:var(--faint);font-weight:500;font-size:12px}
td.n{font-family:var(--mono);font-size:12px;white-space:nowrap;width:48px}td.n a{text-decoration:none}
td.s{white-space:nowrap;color:var(--mute);width:110px}td.s .dot{margin-right:8px;position:relative;top:-1px}
td.r{font-family:var(--mono);font-size:12px;color:var(--mute);width:64px}td.ax{color:var(--mute);width:120px}td.sc{color:var(--mute);width:200px}td.st{color:var(--mute);white-space:nowrap;width:80px}
td .flag{color:var(--accent);font-size:12px;margin-left:10px;white-space:nowrap}
tr.fixed td{color:var(--faint)}
footer{color:var(--faint);font-size:12px;margin-top:72px}
/* the user's feedback */
.vd{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;margin:14px 0 0;font-size:12.5px;color:var(--mute)}
.vd[hidden]{display:none}
.vd button,.bulk button,.ann,.ul button,.pop button{all:unset;cursor:pointer;color:var(--mute);font-size:12.5px;line-height:20px;border-bottom:1px solid transparent}
.vd button:hover,.bulk button:hover,.ann:hover,.ul button:hover{color:var(--fg)}
.vd button[aria-pressed=true]{font-weight:600;border-color:currentColor}.vd button[data-v=approve][aria-pressed=true]{color:var(--ok)}.vd button[data-v=deny][aria-pressed=true]{color:var(--fg)}
.vd button:focus-visible,.bulk button:focus-visible,.ann:focus-visible,.ul button:focus-visible,.pop button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.vd .vn{flex:1;min-width:140px;font:inherit;font-size:12.5px;color:var(--fg2);background:transparent;border:0;border-bottom:1px dashed var(--line2);padding:2px 0;outline:0}.vd .vn:focus{border-bottom-color:var(--accent)}.vd .vn[hidden]{display:none}
.vd .vk{font-weight:600;color:var(--fg2)}.vd .vk.approve{color:var(--ok)}.vd span.vn{color:var(--mute);border:0}
.f.approved h4::before{content:"✓";color:var(--ok);font-weight:600;margin-right:8px}
.f.denied :is(.fh,.tags,p,.ev){opacity:.5}
h3.withbulk{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px}.bulk{margin-left:auto;font-weight:400;display:flex;gap:8px;flex-wrap:wrap}.bulk .sep{color:var(--faint)}
.lines .yours .hint{color:var(--mute)}.lines .yours .st{color:var(--faint);font-size:12.5px}.lines code{font-family:var(--mono);font-size:12px;color:var(--fg2)}
.ann{margin-left:auto;font-size:13px}.ann[aria-pressed=true]{color:var(--accent);border-color:currentColor}
kbd{font:500 11px/16px var(--mono);padding:0 5px;border:1px solid var(--line2);border-radius:4px;color:var(--mute);margin-left:4px}
body.annotating .viewer .row .shot{cursor:crosshair;touch-action:none}body.annotating .viewer .row .shot img{user-select:none;-webkit-user-drag:none}
.um{position:absolute;border:1.5px dashed #fff;border-radius:4px;box-shadow:0 0 0 1px #0000008c,inset 0 0 0 1px #0000008c;background:#ffffff10;pointer-events:auto;cursor:pointer}
.um b{position:absolute;left:-1.5px;bottom:100%;margin-bottom:3px;font:600 10.5px/17px var(--mono);padding:0 5px;border-radius:4px;background:#fff;color:#18181b;box-shadow:0 0 0 1px #0000008c;white-space:nowrap}
.um.on{border-style:solid;background:#ffffff24}.um.draft{pointer-events:none}
.yours-list{margin-top:32px}.yours-list:empty{display:none}
.ul{list-style:none;margin:0;padding:0}.ul li{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;gap:4px 12px;align-items:baseline;padding:10px 0;border-top:1px solid var(--line);font-size:14px}
.ul .uid{font:600 11.5px/20px var(--mono);padding:0 6px;border-radius:4px;background:var(--fg);color:var(--bg)}.ul .uk{font-size:12.5px;color:var(--mute)}.ul .un{color:var(--fg2)}.ul .ua{display:flex;gap:12px}
.pop{position:absolute;z-index:30;width:320px;max-width:calc(100vw - 24px);padding:14px;background:var(--surface);border:1px solid var(--line2);border-radius:12px;box-shadow:var(--shot),0 2px 6px #0000001a}
.pop .ph{font:600 12px/1 var(--mono);color:var(--mute);margin-bottom:10px}
.pop textarea{display:block;width:100%;min-height:76px;resize:vertical;font:inherit;font-size:14px;color:var(--fg);background:var(--bg);border:1px solid var(--line2);border-radius:8px;padding:8px 10px;outline:0}.pop textarea:focus{border-color:var(--accent)}.pop textarea.need{border-color:var(--high)}
.pop .seg{display:flex;gap:4px;margin:10px 0 12px}.pop .seg button{padding:2px 10px;border:1px solid var(--line2);border-radius:999px;font-size:12.5px}.pop .seg button[aria-checked=true]{color:var(--fg);border-color:var(--fg2);font-weight:600}
.pop .pa{display:flex;gap:16px;align-items:center}.pop .pa .pri{color:var(--accent);font-weight:600}.pop .pa .del{margin-left:auto;color:var(--high)}
/* lightbox */
dialog.lb{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:color-mix(in srgb,var(--bg) 94%,transparent);color:var(--fg);backdrop-filter:blur(6px)}
dialog.lb::backdrop{background:transparent}
.lb .stage{position:absolute;inset:0 0 52px;overflow:auto;display:grid;place-items:start center;padding:32px 24px 0}
.lb img{display:block;max-width:none;box-shadow:var(--shot);border-radius:6px}
.lb .bar{position:absolute;left:0;right:0;bottom:0;height:52px;display:flex;align-items:center;gap:16px;padding:0 20px;border-top:1px solid var(--line);font-size:13px;color:var(--mute);background:var(--bg)}
.lb .bar .cap{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lb button{all:unset;cursor:pointer;color:var(--fg2);padding:6px 10px;border-radius:6px;font-size:13px}.lb button:hover{background:var(--sunk);color:var(--fg)}
.lb button:focus-visible{outline:2px solid var(--accent)}
/* gallery pages */
.runs{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.runs a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 24px;padding:16px 0;border-bottom:1px solid var(--line);text-decoration:none}
.runs .t{font-weight:500}.runs .m{color:var(--mute);font-size:13px;grid-column:1}.runs .c{color:var(--mute);font-size:13px;text-align:right;font-variant-numeric:tabular-nums;grid-row:1/3;grid-column:2;align-self:center}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:32px 28px;margin-top:8px}
.refs{display:grid;gap:64px}
@media (max-width:1000px){.grid,.grid.narrow{grid-template-columns:minmax(0,1fr);gap:32px}.viewer{position:static}.ref{grid-template-columns:1fr}}
@media (max-width:760px){
  .wrap{padding:24px 20px 72px}.brand{margin-bottom:28px}.brand nav{gap:14px}
  h1{font-size:21px;line-height:1.3}h2{font-size:18px}
  .guide{padding:18px 18px 14px;margin-top:24px}
  .steps{grid-template-columns:minmax(0,1fr)}
  .steps li{padding:0 0 0 24px;min-height:25px}
  .steps li::before{top:9px;bottom:-5px;left:4px;right:auto;width:1px;height:auto}
  .steps li::after{top:5px}.steps .now::after{top:3px}
  .steps small{display:inline;margin-left:8px}
  .lines p{grid-template-columns:46px 1fr}
  .counts{gap:14px 28px}.counts b{font-size:24px}
  .screen{margin-top:56px;padding-top:28px}.screen.first{margin-top:44px}
  .row{flex-direction:column;gap:24px}.row figure{flex:none;width:100%}
  .fb{padding-left:0}.fh{flex-direction:column;gap:6px}
  .rows li{grid-template-columns:1fr;gap:2px}.rows .w{text-align:left}
  .states li{grid-template-columns:1fr;gap:8px}.states .note{grid-column:1;margin:0}
  .ev{grid-template-columns:64px minmax(0,1fr)}
  td.sc,th.sc,td.ax,th.ax,td.st,th.st{display:none}th:nth-last-child(2),td:nth-last-child(2){padding-right:0}
}
@media print{.guide,dialog{display:none}.viewer{position:static}}
`

/**
 * The page's behaviour, all optional (without JS the images are plain links):
 *  - a lightbox at 100% for every screenshot (Esc closes, ←/→ step through the screen's images);
 *  - the viewer stops being sticky when it is taller than the window;
 *  - hovering or focusing a finding highlights the image it was seen on, and its mark when known.
 */
const PAGE_JS = `<script>(()=>{
const lb=document.createElement('dialog');lb.className='lb';lb.setAttribute('aria-label','Screenshot at full size');
lb.innerHTML='<div class="stage"><img alt=""></div><div class="bar"><span class="cap"></span><button type="button" data-d="-1" aria-label="Previous image">←</button><span class="pos"></span><button type="button" data-d="1" aria-label="Next image">→</button><button type="button" data-x aria-label="Close">Close · Esc</button></div>';
document.body.append(lb);const img=lb.querySelector('img'),cap=lb.querySelector('.cap'),pos=lb.querySelector('.pos'),stage=lb.querySelector('.stage');let set=[],i=0;
const show=()=>{const a=set[i];img.src=a.href;img.alt=a.querySelector('img')?.alt||'';cap.textContent=a.dataset.cap||img.alt;pos.textContent=set.length>1?(i+1)+' / '+set.length:'';stage.scrollTo(0,0)};
document.addEventListener('click',e=>{const a=e.target.closest('a.shot');if(a&&document.body.classList.contains('annotating')&&a.closest('.viewer .row')){e.preventDefault();return}if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.button)return;e.preventDefault();set=[...(a.closest('[data-set]')||document).querySelectorAll('a.shot')];i=set.indexOf(a);show();lb.showModal()});
lb.addEventListener('click',e=>{const b=e.target.closest('button');if(b){if(b.dataset.x!==undefined)lb.close();else{i=(i+Number(b.dataset.d)+set.length)%set.length;show()}}else if(e.target===lb||e.target===stage)lb.close()});
lb.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();i=(i+(e.key==='ArrowRight'?1:-1)+set.length)%set.length;show()}});
const fit=()=>{for(const v of document.querySelectorAll('.viewer'))v.classList.toggle('tall',v.offsetHeight>innerHeight-48)};addEventListener('load',fit);addEventListener('resize',fit);
const hl=(f,on)=>{const s=f.closest('.screen');if(!s)return;const sh=f.dataset.shot,vw=f.dataset.vw;let figs=sh?[...s.querySelectorAll('figure[data-abs]')].filter(g=>g.dataset.abs===sh):[];if(!figs.length&&vw)figs=[...s.querySelectorAll('.viewer .row figure[data-vw="'+vw+'"]')];figs.forEach(g=>g.classList.toggle('hl',on));s.querySelectorAll('.mk[data-id="'+CSS.escape(f.id)+'"]').forEach(m=>m.classList.toggle('on',on))};
for(const f of document.querySelectorAll('.f[id]')){f.addEventListener('mouseenter',()=>hl(f,true));f.addEventListener('mouseleave',()=>hl(f,false));f.addEventListener('focusin',()=>hl(f,true));f.addEventListener('focusout',()=>hl(f,false))}
})()</script>`

/**
 * The user's own feedback: approve / deny each finding (with a note), bulk per screen, and
 * marks drawn on the screenshots (U1, U2… — issue / idea / keep). Editable when the page is
 * served by the gallery (it saves to <run>/feedback.json); read-only in report.html.
 */
const FEEDBACK_JS = String.raw`<script>(()=>{
const cfg=JSON.parse(document.getElementById('loupe-fb').textContent);
const fb={marks:Array.isArray(cfg.data.marks)?cfg.data.marks:[],verdicts:cfg.data.verdicts&&typeof cfg.data.verdicts==='object'?cfg.data.verdicts:{}};
const edit=!!cfg.post,now=()=>new Date().toISOString(),$=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const el=(t,a={},...k)=>{const e=document.createElement(t);for(const[n,v]of Object.entries(a))n==='text'?e.textContent=v:n.startsWith('on')?e.addEventListener(n.slice(2),v):e.setAttribute(n,v);e.append(...k);return e};
let timer=null;const say=(t)=>{const s=$('.yours .st');if(s)s.textContent=t};
const save=()=>{if(!edit)return;clearTimeout(timer);say('saving…');timer=setTimeout(async()=>{try{const r=await fetch(cfg.post,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fb)});say(r.ok?'saved':'not saved ('+r.status+')')}catch{say('not saved — is the gallery still running?')}},250)};
const KINDS=['issue','idea','keep'];
/* summary line */
const lines=$('.guide .lines');const yours=el('p',{class:'yours'},el('span',{text:'Yours'}),el('span'));if(lines)lines.append(yours);
const summary=()=>{const v=Object.values(fb.verdicts),a=v.filter(x=>x.decision==='approve').length,d=v.filter(x=>x.decision==='deny').length,m=fb.marks.length;const s=yours.lastChild;s.textContent='';
 s.append(a+' approved · '+d+' denied · '+m+' mark'+(m===1?'':'s')+' of yours');
 if(edit)s.append(el('span',{class:'hint',text:' — approve or deny below; press A to mark up a screenshot. '}),el('span',{class:'st'}));
 else{if(!(a+d+m)){s.textContent='';s.append(el('span',{class:'hint',text:'To approve or deny findings and mark up the screenshots, open this run in the gallery: '}),el('code',{text:cfg.cmd}));return}s.append(el('span',{class:'hint',text:' — read-only here; to change it, open the gallery: '}),el('code',{text:cfg.cmd}));if(a+d+m){const u=URL.createObjectURL(new Blob([JSON.stringify(fb,null,2)],{type:'application/json'}));s.append(el('span',{class:'hint',text:' · '}),el('a',{href:u,download:'feedback.json',text:'Download feedback.json'}))}}};
/* verdicts */
const paint=(f)=>{const v=fb.verdicts[f.id];const st=document.querySelector('tr[data-id="'+CSS.escape(f.id)+'"] td.st');if(st){st.dataset.orig??=st.textContent;st.textContent=v?(v.decision==='approve'?'approved':'denied'):st.dataset.orig}f.classList.toggle('approved',v?.decision==='approve');f.classList.toggle('denied',v?.decision==='deny');const box=$('.vd',f);if(!box)return;
 if(!edit){box.textContent='';if(v)box.append(el('span',{class:'vk '+v.decision,text:v.decision==='approve'?'Approved':'Denied'}),v.note?el('span',{class:'vn',text:v.note}):'');box.hidden=!v;return}
 $$('button[data-v]',box).forEach(b=>b.setAttribute('aria-pressed',String(v?.decision===b.dataset.v)));const n=$('.vn',box);n.hidden=!v;if(v&&document.activeElement!==n)n.value=v.note||''};
for(const f of $$('.f[id]')){const box=el('div',{class:'vd'});$('.fb',f).append(box);
 if(edit){box.append(el('button',{type:'button','data-v':'approve',text:'Approve'}),el('button',{type:'button','data-v':'deny',text:'Deny'}),el('input',{class:'vn',type:'text',placeholder:'Add a note (optional)','aria-label':'Note on '+f.id,maxlength:'2000'}));
  box.addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(!b)return;const cur=fb.verdicts[f.id];if(cur&&cur.decision===b.dataset.v)delete fb.verdicts[f.id];else fb.verdicts[f.id]={decision:b.dataset.v,note:cur?.note||'',at:now()};paint(f);summary();save()});
  $('.vn',box).addEventListener('input',e=>{const v=fb.verdicts[f.id];if(v){v.note=e.target.value;v.at=now();save()}})}
 paint(f)}
/* bulk, per screen */
if(edit)for(const s of $$('.screen')){const h=$('.fl',s)?.previousElementSibling;if(!h)continue;const fs=$$('.f[id]',s);const bulk=(sevs,d)=>()=>{fs.filter(f=>sevs.includes(f.dataset.sev)).forEach(f=>{fb.verdicts[f.id]={decision:d,note:fb.verdicts[f.id]?.note||'',at:now()};paint(f)});summary();save()};
 const has=(v)=>fs.some(f=>f.dataset.sev===v);const opts=[];if(has('high'))opts.push(['Approve all high',bulk(['high'],'approve')]);if(has('high')||has('medium'))opts.push(['Approve high + medium',bulk(['high','medium'],'approve')]);if(has('low'))opts.push(['Deny all low',bulk(['low'],'deny')]);
 if(opts.length){h.classList.add('withbulk');h.append(el('span',{class:'bulk'},...opts.flatMap(([t,fn],i)=>[i?el('span',{class:'sep',text:'·'}):'',el('button',{type:'button',onclick:fn,text:t})])))}}
/* marks on screenshots */
const figs=()=>$$('figure[data-rel]');
const figFor=(m)=>figs().find(g=>g.dataset.rel===m.image&&g.closest('.viewer'))||figs().find(g=>g.dataset.rel===m.image);
const dims=(g)=>{const i=$('img',g);return{w:Number(i.getAttribute('width'))||i.naturalWidth||1,h:Number(i.getAttribute('height'))||i.naturalHeight||1}};
const pct=(b,d)=>'left:'+(b.x/d.w*100)+'%;top:'+(b.y/d.h*100)+'%;width:'+(b.w/d.w*100)+'%;height:'+(b.h/d.h*100)+'%';
const drawMarks=()=>{$$('.um').forEach(x=>x.remove());for(const m of fb.marks){for(const g of figs().filter(g=>g.dataset.rel===m.image)){const a=$('.shot',g);const u=el('span',{class:'um k-'+m.kind,style:pct(m.box,dims(g)),'data-u':m.id,title:m.id+' · '+m.kind+' — '+m.note},el('b',{text:m.id}));if(edit&&g.closest('.viewer .row'))u.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();pop(g,m)});a.append(u)}}
 for(const s of $$('.screen')){const host=$('.yours-list',s);if(!host)continue;const mine=fb.marks.filter(m=>m.screen===s.dataset.screen);host.textContent='';if(!mine.length)continue;
  host.append(el('h3',{text:'Your marks'}),el('ol',{class:'ul'},...mine.map(m=>el('li',{'data-u':m.id,onmouseenter:()=>hlU(m.id,true),onmouseleave:()=>hlU(m.id,false)},el('span',{class:'uid',text:m.id}),el('span',{class:'uk',text:m.kind}),el('span',{class:'un',text:m.note}),edit?el('span',{class:'ua'},el('button',{type:'button',text:'Edit',onclick:()=>{const g=figFor(m);if(g)pop(g,m)}}),el('button',{type:'button',text:'Delete',onclick:()=>{fb.marks=fb.marks.filter(x=>x!==m);drawMarks();summary();save()}})):''))))}};
const hlU=(id,on)=>$$('.um[data-u="'+id+'"]').forEach(u=>u.classList.toggle('on',on));
/* the popover */
let open=null;const closePop=(keep)=>{open?.remove();open=null;window.loupeBusy=false;if(keep!==true)$$('.um.draft').forEach(x=>x.remove())};
const pop=(g,m,isNew)=>{closePop(true);window.loupeBusy=true;const a=$('.shot',g),r=a.getBoundingClientRect(),d=dims(g);let kind=m.kind||'issue';
 const ta=el('textarea',{placeholder:'What should change here — or what should stay?','aria-label':'Your note',maxlength:'2000',required:''});ta.value=m.note||'';
 const seg=el('div',{class:'seg',role:'radiogroup','aria-label':'Kind'},...KINDS.map(k=>el('button',{type:'button',role:'radio','aria-checked':String(k===kind),text:k,onclick:(e)=>{kind=k;$$('button',seg).forEach(b=>b.setAttribute('aria-checked',String(b===e.target)))}})));
 const ok=()=>{const note=ta.value.trim();if(!note){ta.focus();ta.classList.add('need');return}m.note=note;m.kind=kind;m.at=now();if(isNew)fb.marks.push(m);closePop();drawMarks();summary();save()};
 const p=el('div',{class:'pop',role:'dialog','aria-label':isNew?'New mark':'Edit '+m.id},el('div',{class:'ph',text:isNew?'New mark':m.id}),ta,seg,el('div',{class:'pa'},el('button',{type:'button',class:'pri',text:'Save',onclick:ok}),el('button',{type:'button',text:'Cancel',onclick:closePop}),isNew?'':el('button',{type:'button',class:'del',text:'Delete',onclick:()=>{fb.marks=fb.marks.filter(x=>x!==m);closePop();drawMarks();summary();save()}})));
 p.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closePop()}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))ok()});
 document.body.append(p);const bx=r.left+m.box.x/d.w*r.width,by=r.top+(m.box.y+m.box.h)/d.h*r.height;const w=p.offsetWidth;
 p.style.left=Math.max(12,Math.min(bx+scrollX,scrollX+document.documentElement.clientWidth-w-12))+'px';p.style.top=(Math.min(by+8,innerHeight-p.offsetHeight-12)+scrollY)+'px';open=p;ta.focus()};
if(edit){
 const toggle=(on)=>{document.body.classList.toggle('annotating',on);$$('.ann').forEach(b=>b.setAttribute('aria-pressed',String(on)));if(!on)closePop()};
 for(const s of $$('.screen')){const hd=$('header',s);if(hd&&$('.viewer .row',s))hd.append(el('button',{type:'button',class:'ann','aria-pressed':'false',title:'Drag on a screenshot to mark it (A)',onclick:()=>toggle(!document.body.classList.contains('annotating'))},'Annotate ',el('kbd',{text:'A'})))}
 addEventListener('keydown',e=>{if(e.target.closest('input,textarea,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='a'||e.key==='A'){toggle(!document.body.classList.contains('annotating'))}else if(e.key==='Escape'&&!open)toggle(false)});
 let drag=null;
 document.addEventListener('pointerdown',e=>{if(!document.body.classList.contains('annotating'))return;const a=e.target.closest('.viewer .row a.shot');if(!a||e.target.closest('.um'))return;e.preventDefault();closePop();const g=a.closest('figure'),r=a.getBoundingClientRect(),d=dims(g);const sx=e.clientX,sy=e.clientY;const box=el('span',{class:'um draft'});a.append(box);
  drag={a,g,r,d,box,sx,sy,b:null};a.setPointerCapture(e.pointerId)});
 document.addEventListener('pointermove',e=>{if(!drag)return;const{r,d,sx,sy}=drag;const cl=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));const x1=cl(Math.min(sx,e.clientX),r.left,r.right),x2=cl(Math.max(sx,e.clientX),r.left,r.right),y1=cl(Math.min(sy,e.clientY),r.top,r.bottom),y2=cl(Math.max(sy,e.clientY),r.top,r.bottom);
  const k=d.w/r.width;drag.b={x:Math.round((x1-r.left)*k),y:Math.round((y1-r.top)*k),w:Math.round((x2-x1)*k),h:Math.round((y2-y1)*k)};drag.box.setAttribute('style',pct(drag.b,d))});
 document.addEventListener('pointerup',()=>{if(!drag)return;const{g,b,box,r,d}=drag;drag=null;if(!b||b.w*r.width/d.w<6||b.h*r.height/d.h<6){box.remove();return}
  const n=fb.marks.reduce((x,m)=>Math.max(x,Number(String(m.id).slice(1))||0),0)+1;const s=g.closest('.screen');
  pop(g,{id:'U'+n,screen:s?.dataset.screen||'',viewport:g.dataset.vw||'',image:g.dataset.rel,box:b,kind:'issue',note:''},true)});
 document.addEventListener('pointerdown',e=>{if(open&&!e.target.closest('.pop')&&!e.target.closest('.viewer .row a.shot'))closePop()},true)}
summary();drawMarks();
})()</script>`

/** A whole page: brand line, body, optional live reload. Shared with gallery.mjs. */
export function shell(title, body, { live = false, crumb = '', nav = '', tail = '' } = {}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body><div class="wrap">
<div class="brand">${LOGO}<b>Loupe</b>${crumb ? `<span class="sep">/</span>${crumb}` : ''}${nav ? `<nav>${nav}</nav>` : ''}</div>
<main>${body}</main>
</div>${PAGE_JS}${tail}${live ? LIVE : ''}</body></html>`
}

// ---------------------------------------------------------------- where the run is

/** The pipeline, in order: id, label, what it does, what it asks you (null = asks nothing). */
export const STAGES = [
  ['onboard', 'Onboard', 'learning the project — the task, the screens, the feel you want', 'about the task, the screens and the feel you want'],
  ['discover', 'Discover', 'finding the screens and states in scope', 'to confirm the screens and states in scope'],
  ['review', 'Review', 'capturing every screen at desktop and mobile, in each state', null],
  ['critique', 'Critique', 'judging each capture on nine axes and marking the shots', null],
  ['summary', 'Summary', 'building the report and this gallery', null],
  ['elicit', 'Elicit', 'waiting on you: which findings to fix, which direction to take', 'which findings to fix and which direction to take'],
  ['fix', 'Fix', 'applying what you approved, re-capturing until the screens are clean', null],
  ['handoff', 'Handoff', 'writing it up for the people who own the code', 'how you want the hand-off delivered'],
]

/** Tips by id (docs/summary-format.md §0): the one last shown is repeated quietly under the stepper. */
export const TIPS = {
  'onboard.auto': 'Say "just do it" any time and Loupe infers the brief and works without stopping.',
  'onboard.refs': 'Add one later with /loupe:add-reference <url or image>.',
  'discover.attach': "Paste a link or image with any request to use it as this run's reference.",
  'discover.narrow': 'Name a part ("Settings › Keys") to keep a run short.',
  'review.watch': "Shots appear in the gallery as they're taken.",
  'review.stories': 'Stories for disabled, loading and error states let Loupe capture them too.',
  'critique.system': '/loupe:learn-system makes findings cite your own tokens.',
  'summary.explain': '/loupe:explain F3 shows the component behind a finding — file, props, call sites.',
  'summary.rubric': 'Each id (L2, D7) is a check in Loupe\'s rubric, so runs judge the same way.',
  'elicit.ids': 'Answer by id: "fix F1–F4, skip F7".',
  'elicit.remember': 'Say "always" or "never" and Loupe will remember it for next time.',
  'fix.verify': 'After your own changes, /loupe:verify compares with this run.',
  'handoff.replies': 'Owners can reply "1a, 2b"; Loupe reads the answers into decisions next run.',
}

const stageId = (s) => {
  const v = String(s ?? '').toLowerCase().replace(/^(loupe:)?stage-/, '').trim()
  return { discovery: 'discover', onboarding: 'onboard', 'hand-off': 'handoff' }[v] ?? v
}

/**
 * Where a run is: the run's steps (its plan from run.json, else all eight), each with a
 * status, the current one, and the "now" / "next" lines. Inferred from what exists when
 * run.json says nothing.
 */
export function progress(run = {}, data = null) {
  run = run ?? {}
  // A step is named by `name`; `id` is accepted too (workers have written it — validate warns).
  const planned = (Array.isArray(run.steps) ? run.steps : []).map((s) => [stageId(s?.name ?? s?.id), s ?? {}]).filter(([id]) => STAGES.some(([x]) => x === id))
  const steps = new Map(planned)
  const order = STAGES.filter(([id]) => !steps.size || steps.has(id))
  const ids = order.map(([id]) => id)
  const stage = stageId(run.stage)
  let current = ids.includes(stage) ? stage : [...steps].find(([, s]) => s.status === 'running')?.[0]
  if (!ids.includes(current) && stage !== 'done') {
    const fixed = (data?.findings ?? []).some((f) => f.status === 'fixed')
    current = steps.size ? [...steps].find(([, s]) => s.status === 'pending')?.[0] : data ? (fixed ? 'fix' : 'summary') : 'review'
  }
  const at = ids.includes(current) ? ids.indexOf(current) : ids.length
  const list = order.map(([id, label, does, asks], i) => {
    const s = steps.get(id)
    let status = s?.status ?? (i < at ? 'done' : i === at ? 'running' : 'pending')
    if (!s && run.autonomous && id === 'elicit') status = 'skipped'
    return { id, label, does, asks: run.autonomous ? null : asks, status, note: s?.note ?? '' }
  })
  const finished = at >= list.length || list.every((s) => s.status === 'done' || s.status === 'skipped')
  const now = finished ? null : list[at]
  const ahead = finished ? [] : list.slice(at + 1).filter((s) => s.status !== 'done' && s.status !== 'skipped')
  const ask = ahead.findIndex((s) => s.asks)
  let next
  if (finished) next = 'nothing — this run is complete.'
  else if (ask === 0) next = `${ahead[0].label} — you'll be asked ${ahead[0].asks}.`
  else if (ask > 0) next = `${ahead.slice(0, ask).map((s) => s.label).join(', ')}, then you'll be asked ${ahead[ask].asks}.`
  else if (ahead.length) next = `${ahead.map((s) => s.label).join(', ')} — nothing more to answer.`
  else next = 'nothing more to answer — this is the last step.'
  return { list, now, finished, nowLine: finished ? 'done.' : `${now.label} — ${now.note || now.does}`, next }
}

/** The step indicator with its "now" and "next" lines (and any extra lines). Shared with gallery.mjs. */
export function stepper(run, data = null, extra = '') {
  const p = progress(run, data)
  const items = p.list
    .map((s) => {
      const cls = s === p.now ? 'now' : s.status === 'done' ? 'done' : s.status === 'skipped' ? 'skipped' : ''
      const note = s.status === 'skipped' ? s.note || 'skipped' : s.note
      return `<li class="${cls}"${cls === 'now' ? ' aria-current="step"' : ''} title="${esc(note || s.does)}">${esc(s.label)}${note ? `<small>${esc(note)}</small>` : ''}</li>`
    })
    .join('')
  const tipId = (Array.isArray(run?.tips) ? run.tips : []).filter((t) => TIPS[t]).at(-1)
  const tip = tipId && !run?.autonomous ? `<p class="tip"><span>Tip</span><span>${esc(TIPS[tipId])}</span></p>` : ''
  return `<section class="guide" aria-label="Where this run is"><ol class="steps" style="--n:${p.list.length}">${items}</ol>
<div class="lines"><p><span>Now</span><span class="now-l">${esc(p.nowLine)}</span></p><p><span>Next</span><span>${esc(p.next)}</span></p>${extra}${tip}</div></section>`
}

// ---------------------------------------------------------------- the report

/** Failed requests, sockets, exceptions and console errors from <run>/health-*.json, one row each. */
export function healthOf(dir) {
  let files = []
  try { files = readdirSync(dir).filter((f) => /^health(-.*)?\.json$/.test(f)).sort() } catch {}
  const path = (u) => { try { const x = new URL(u); return x.pathname + (/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(x.host) ? '' : ` · ${x.host}`) } catch { return String(u ?? '') } }
  const rows = []
  for (const f of files) {
    const h = readJson(join(dir, f))
    if (!h) continue
    const where = f.replace(/^health-?/, '').replace(/\.json$/, '').replace(/-c(\d+)$/, ' · after cycle $1')
    for (const r of h.failed ?? []) rows.push({ k: r.status ? String(r.status) : 'failed', v: `${r.method ?? 'GET'} ${path(r.url)}`, w: [r.error, r.blocked].filter(Boolean).join(' · '), title: r.url, where })
    for (const e of h.exceptions ?? []) rows.push({ k: 'exception', v: e, where })
    for (const e of h.consoleErrors ?? []) rows.push({ k: 'console', v: e, where })
    for (const s of h.sockets ?? []) rows.push({ k: 'socket', v: s.event ?? 'closed', w: s.error, where })
    for (const s of h.slow ?? []) rows.push({ k: 'slow', v: `${s.method ?? 'GET'} ${path(s.url)}`, w: `${s.seconds} s`, title: s.url, where, quiet: true })
  }
  return rows
}

/**
 * The per-size checks Review wrote: <run>/fit-, controls- and tooltips-<screen-id>-<w>.json.
 * Returns { sizes: [key…] widest-first per width, cells: { <screen-id>: { <key>: { fit, controls, tooltips, notes } } }, line }
 * where each count is the high and medium issues in that file (null when the file is missing).
 */
export function fitsOf(dir, screenIds = []) {
  let files = []
  try { files = readdirSync(dir).filter((f) => /^(fit|controls|tooltips)-.+-\d+(x\d+)?\.json$/.test(f)) } catch {}
  const cells = {}
  const sizes = new Map()
  // The longest screen id that prefixes the name wins, so "settings-keys" isn't read as "settings".
  const ids = [...screenIds].sort((a, b) => String(b).length - String(a).length)
  for (const f of files) {
    const m = /^(fit|controls|tooltips)-(.+)-(\d+(?:x\d+)?)\.json$/.exec(f)
    const known = ids.find((id) => f.startsWith(`${m[1]}-${id}-`) && /^\d+(x\d+)?\.json$/.test(f.slice(`${m[1]}-${id}-`.length)))
    const screen = known ?? m[2]
    const sizeKey = known ? f.slice(`${m[1]}-${known}-`.length, -5) : m[3]
    const j = readJson(join(dir, f))
    if (!j) continue
    const list = m[1] === 'controls' ? j.failures ?? [] : j.findings ?? []
    const serious = list.filter((x) => x.severity === 'high' || x.severity === 'medium')
    const cell = ((cells[screen] ??= {})[sizeKey] ??= { fit: null, controls: null, tooltips: null, notes: [] })
    cell[m[1]] = serious.length
    for (const x of serious.slice(0, 6)) cell.notes.push(`${m[1]}: ${x.check ?? x.kind} ${x.name ? `· ${String(x.name).slice(0, 40)}` : ''}`.trim())
    sizes.set(sizeKey, j.viewport ?? sizeKey)
  }
  const order = [...sizes.keys()].sort((a, b) => parseInt(a) - parseInt(b) || (b.includes('x') ? -1 : 1))
  const total = (k) => Object.values(cells).reduce((n, c) => n + (c[k] ? (c[k].fit ?? 0) + (c[k].controls ?? 0) + (c[k].tooltips ?? 0) : 0), 0)
  const line = order.map((k) => { const n = total(k); return `${k} · ${n ? `${n} issue${n === 1 ? '' : 's'}` : 'clean'}` }).join(' · ')
  return { sizes: order, viewports: Object.fromEntries(sizes), cells, line }
}

/**
 * The report for a findings file, as HTML.
 *   out   where the page will live (image paths are made relative to it)
 *   live  add the gallery's auto-refresh
 *   url   (absolute file path) → href, for pages served elsewhere (the gallery); null hides the image
 *   data  the parsed findings, when the caller already has them
 *   nav   extra links for the top bar (the gallery's)
 *   feedback  URL to POST the user's feedback to (the gallery); without it, feedback.json is shown read-only
 */
export function renderReport(file, { out, live = false, url, data, nav = '', feedback = null } = {}) {
  data = data ?? loadFindings(file)
  const dir = dirname(resolve(file))
  out = out ?? join(dir, 'report.html')
  const href = url ?? ((abs) => relative(dirname(resolve(out)), abs).replaceAll('\\', '/'))
  const findings = data.findings ?? []
  const screens = data.screens ?? []
  const SEV = ['high', 'medium', 'low']
  const sevRank = (f) => (SEV.includes(f.severity) ? SEV.indexOf(f.severity) : 3)
  const count = (pred) => findings.filter(pred).length
  const ls = (d) => (existsSync(d) ? readdirSync(d) : [])
  const shotsDir = join(dir, 'shots')
  const markedDir = join(dir, 'marked')
  const statesDir = join(dir, 'states')
  const shotFiles = ls(shotsDir)
  const markedFiles = ls(markedDir)
  const stateFiles = ls(statesDir)

  // Project root: the run folder is <root>/.loupe/runs/<run>/.
  const projectRoot = resolve(dir, '..', '..', '..')
  const run = readJson(join(dir, 'run.json')) ?? {}
  const changes = readJson(join(dir, 'changes.json'))

  const asset = (abs) => (abs && existsSync(abs) ? href(abs) : null)
  const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const key = (abs) => resolve(abs).toLowerCase()
  const screenName = Object.fromEntries(screens.map((s) => [s.id, s.name ?? s.id]))
  const str = (v) => (typeof v === 'string' ? v : JSON.stringify(v))
  const shortFile = (p) => String(p).replaceAll('\\', '/').split('/').slice(-2).join('/')
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

  // Files named <screen-id>-… belong to that screen unless a longer screen id claims them.
  const ownedBy = (s, f) => f.startsWith(`${s.id}-`) && !screens.some((o) => o.id !== s.id && String(o.id).startsWith(`${s.id}-`) && f.startsWith(`${o.id}-`))

  // A badge box sidecar for a marked image (marked/<name>.json: [{id,x,y,w,h}] or {marks:[…]}), if one was written.
  const marksFor = (abs) => {
    const j = readJson(abs.replace(/\.png$/i, '.json'))
    const list = Array.isArray(j) ? j : Array.isArray(j?.marks) ? j.marks : []
    return list.filter((m) => m && m.id != null && [m.x, m.y, m.w, m.h].every(Number.isFinite))
  }

  /** Every image of a screen: { abs, src, vw, part, marked, size } — marked versions replace their plain shots. */
  const imagesOf = (s) => {
    const out = []
    const seen = new Set()
    const add = (abs, vw, part, marked) => {
      if (!abs || seen.has(key(abs)) || !existsSync(abs)) return
      seen.add(key(abs))
      out.push({ abs, src: asset(abs), vw: Number(vw) || 0, part, marked, size: pngSize(abs) })
    }
    const plainOf = new Set()
    for (const [k, rel] of Object.entries(s.shots ?? {})) {
      const [w, ...rest] = String(k).split('-')
      const part = rest.join(' ')
      const tries = [`${s.id}-${k}.png`, rest.length && `${s.id}-${rest.join('-')}-${w}.png`, rel && basename(rel)].filter(Boolean)
      const m = tries.map((f) => join(markedDir, f)).find((p) => markedFiles.includes(basename(p)))
      if (m) { add(m, w, part, true); if (rel) plainOf.add(key(join(dir, rel))) } else if (rel) add(join(dir, rel), w, part, false)
    }
    // Marks the shot keys didn't reach: <id>-<w>.png, <id>-<w>-s<n>.png (after scrolling), <id>-<part>-<w>.png.
    for (const f of markedFiles.filter((f) => f.endsWith('.png') && ownedBy(s, f))) {
      const rest = f.slice(String(s.id).length + 1, -4)
      let m
      if ((m = /^(\d+)$/.exec(rest))) add(join(markedDir, f), m[1], '', true)
      else if ((m = /^(\d+)-s(\d+)$/.exec(rest))) add(join(markedDir, f), m[1], `scroll ${m[2]}`, true)
      else if ((m = /^(.+)-(\d+)$/.exec(rest)) && !/^c\d+$/.test(m[1])) add(join(markedDir, f), m[2], m[1].replaceAll('-', ' '), true)
    }
    // The first view at each width, when nothing above covered it: shots/<id>-<w>.png.
    for (const f of shotFiles) {
      const m = new RegExp(`^${reEsc(s.id)}-(\\d+)\\.png$`).exec(f)
      if (m && !out.some((x) => x.vw === Number(m[1]) && !x.part)) add(join(shotsDir, f), m[1], '', false)
    }
    // Scroll positions: shots/<id>-scroll-<w>-<area>-<n>.png (the trailing n is the step, not a width).
    const scroll = []
    for (const f of shotFiles) {
      const m = new RegExp(`^${reEsc(s.id)}-scroll-(\\d+)-(.+)-(\\d+)\\.png$`).exec(f)
      if (m) scroll.push([Number(m[1]), m[2], Number(m[3]), f])
    }
    scroll.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]) || a[2] - b[2])
    for (const [w, area, n, f] of scroll) add(join(shotsDir, f), w, `${area.replaceAll('-', ' ')} ${n}`, false)
    return out.filter((x) => !(plainOf.has(key(x.abs)) && !x.marked))
  }

  // Fix cycles re-capture as shots/<screen-id>-c<N>-<width>.png; the newest cycle is the "after".
  const after = (s, width) => {
    const re = new RegExp(`^${reEsc(s.id)}-c(\\d+)-${reEsc(width)}\\.png$`)
    const hits = shotFiles.map((f) => [f, re.exec(f)]).filter(([, m]) => m).sort((a, b) => Number(b[1][1]) - Number(a[1][1]))
    return hits.length ? { abs: join(shotsDir, hits[0][0]), cycle: Number(hits[0][1][1]) } : null
  }

  // References from run.json whose image exists, matched to screens by `for` (none = every screen).
  const references = (Array.isArray(run.references) ? run.references : [])
    .map((r) => (typeof r === 'string' ? { slug: r } : r ?? {}))
    .map((r) => {
      const base = r.path ?? (r.slug ? `.loupe/references/${r.slug}` : null)
      const candidates = [r.image, base && (/\.(png|jpe?g|webp)$/i.test(base) ? base : `${base}/desktop.png`)].filter(Boolean)
      const abs = candidates.map((p) => (isAbsolute(p) ? p : join(projectRoot, p))).find((p) => existsSync(p) && statSync(p).isFile())
      if (!abs) return null
      const ref = readJson(join(dirname(abs), 'ref.json')) ?? {}
      return { name: r.name ?? ref.name ?? r.slug ?? 'reference', source: r.source ?? ref.source, for: r.for ?? ref.for ?? [], borrow: r.borrow ?? ref.borrow ?? [], avoid: r.avoid ?? ref.avoid ?? [], abs, src: asset(abs) }
    })
    .filter((r) => r && r.src)
  const refsFor = (s) =>
    references.filter((r) => !r.for.length || r.for.some((t) => [s.id, s.name ?? ''].some((v) => String(v).toLowerCase().includes(String(t).toLowerCase()))))

  // Component states: states/<screen-id>-<component>.json → { selector, shots, changes, noVisibleChange }.
  const statesOf = (s) =>
    stateFiles
      .filter((f) => f.endsWith('.json') && ownedBy(s, f))
      .map((f) => {
        const j = readJson(join(statesDir, f))
        if (!j) return null
        const name = f.slice(String(s.id).length + 1, -5)
        const shots = (Array.isArray(j.shots) ? j.shots : Object.values(j.shots ?? {}).map((v) => v?.shot ?? v))
          .filter((p) => typeof p === 'string')
          .map((p) => [p, isAbsolute(p) ? p : existsSync(join(dir, p)) ? join(dir, p) : join(statesDir, basename(p))])
          .filter(([, abs]) => existsSync(abs))
          .map(([p, abs]) => ({ abs, src: asset(abs), state: basename(p, '.png').replace(`${s.id}-${name}-`, '') }))
        return { name, selector: j.selector, shots, quiet: Array.isArray(j.noVisibleChange) ? j.noVisibleChange : [] }
      })
      .filter(Boolean)

  // ---- pieces

  const frame = (im, { cap, cls = '', marks = [] } = {}) => {
    const a = im.size ? im.size.w / im.size.h : 1.6
    const style = `--a:${a.toFixed(4)}${im.size ? `;max-width:${im.size.w}px` : ''}`
    const label = cap ?? ''
    const mk = marks.length && im.size
      ? marks.map((m) => `<span class="mk" data-id="${esc(m.id)}" style="left:${((m.x / im.size.w) * 100).toFixed(3)}%;top:${((m.y / im.size.h) * 100).toFixed(3)}%;width:${((m.w / im.size.w) * 100).toFixed(3)}%;height:${((m.h / im.size.h) * 100).toFixed(3)}%"></span>`).join('')
      : ''
    return `<figure class="${cls}" style="${style}" data-vw="${esc(im.vw || '')}" data-abs="${esc(key(im.abs))}" data-rel="${esc(relative(dir, im.abs).replaceAll('\\', '/'))}"><a class="shot" href="${esc(im.src)}" target="_blank" rel="noopener" data-cap="${esc(im.alt ?? label)}"><img src="${esc(im.src)}" alt="${esc(im.alt ?? label)}"${im.size ? ` width="${im.size.w}" height="${im.size.h}"` : ''} loading="lazy">${mk}</a>${label ? `<figcaption>${esc(label)}</figcaption>` : ''}</figure>`
  }
  const vwLabel = (im) => [im.vw ? String(im.vw) : '', im.part].filter(Boolean).join(' · ') + (im.marked ? '' : ' · not marked')

  const tags = (f) => {
    const ev = f.evidence ?? {}
    const c = f.component && typeof f.component === 'object' ? f.component : f.component ? { name: String(f.component) } : null
    return [
      `<span>${esc(f.severity ?? 'unrated')}</span>`,
      ev.rubric ? `<span class="mono">${esc(ev.rubric)}</span>` : '',
      f.axis ? `<span>${esc(f.axis)}</span>` : '',
      f.viewport ? `<span class="mono">at ${esc(String(f.viewport))}</span>` : '',
      c && (c.name || c.file) ? `<span class="comp" title="${esc(c.file ?? '')}">${c.name ? `<b>&lt;${esc(c.name)}&gt;</b>` : ''}${c.file ? ` ${esc(shortFile(c.file))}` : ''}</span>` : '',
      f.needsDecision ? '<span class="flag">needs your decision</span>' : '',
      f.regression ? '<span class="flag reg">regression</span>' : '',
      f.status === 'fixed' || f.status === 'approved' ? `<span class="flag ok">${esc(f.status)}</span>` : f.status && f.status !== 'open' ? `<span>${esc(f.status)}</span>` : '',
    ].join('')
  }

  const evidence = (f) => {
    const ev = f.evidence ?? {}
    const rows = []
    if (ev.measured != null && ev.measured !== '') rows.push(['Measured', esc(str(ev.measured))])
    if (ev.rule) rows.push(['Rule', esc(ev.rule)])
    if (ev.reference) rows.push(['Reference', esc(str(ev.reference))])
    if (ev.source) rows.push(['Source', /^https?:\/\//.test(ev.source) ? `<a href="${esc(ev.source)}" target="_blank" rel="noopener">${esc(ev.source.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : esc(ev.source)])
    return rows.length ? `<dl class="ev">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''
  }

  // The image a finding was first seen on (finding.shot), as the key figures carry.
  const seenOn = (f) => {
    if (!f.shot) return ''
    const abs = isAbsolute(f.shot) ? f.shot : join(dir, f.shot)
    const marked = join(markedDir, basename(abs))
    return key(existsSync(marked) ? marked : abs)
  }

  const card = (f) => `
      <li class="f${f.status === 'fixed' ? ' fixed' : ''}${f.status === 'declined' ? ' denied' : ''}${f.status === 'approved' ? ' approved' : ''}" id="${esc(f.id)}" data-sev="${esc(f.severity)}" data-vw="${esc(String(f.viewport ?? '').replace(/\D.*$/, ''))}" data-shot="${esc(seenOn(f))}">
        <div class="fh"><span class="id ${esc(f.severity)}">${esc(f.id)}</span><h4>${esc(f.title)}</h4></div>
        <div class="fb">
          <div class="tags">${tags(f)}</div>
          ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}
          ${f.fix ? `<p class="fix"><b>Fix</b>${esc(f.fix)}</p>` : ''}
          ${evidence(f)}
        </div>
      </li>`

  const list = (label, xs) => (xs.length ? `<p>${label}</p><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '')

  const changeRows = (files) =>
    `<ul class="rows">${files
      .map((c) => `<li><span class="k quiet">${(c.findings ?? []).map((id) => `<a href="#${esc(id)}">${esc(id)}</a>`).join(' ') || 'file'}</span><span class="v">${esc(c.path ?? '')}${c.why ? `<small>${esc(c.why)}</small>` : ''}</span><span class="w"></span></li>`)
      .join('')}</ul>`

  const section = (s, first) => {
    const name = s.name ?? s.id
    const mine = findings.filter((f) => f.screen === s.id).sort((a, b) => sevRank(a) - sevRank(b))
    const imgs = imagesOf(s).map((im) => ({ ...im, alt: `${name}, ${vwLabel(im)}` }))
    // The hero row: the first view at each width (marked if it can be), widest first, side by side at equal height.
    const widths = [...new Set(imgs.map((im) => im.vw))].sort((a, b) => b - a)
    const tall = (im) => im.size && im.size.h / im.size.w > 2.4
    let hero = widths.map((w) => imgs.filter((im) => im.vw === w).sort((a, b) => Number(!!a.part) - Number(!!b.part) || Number(b.marked) - Number(a.marked))[0]).filter(Boolean)
    // Only the widest view is the hero, at the full column; narrower viewports join the filmstrip.
    hero = hero.slice(0, 1)
    const rest = imgs.filter((im) => !hero.includes(im))
    const narrow = hero.length === 1 && hero[0].size && hero[0].size.w < 800
    const viewer = hero.length
      ? `<div class="row">${hero.map((im) => frame(im, { cap: vwLabel(im), marks: im.marked ? marksFor(im.abs) : [] })).join('')}</div>${
          rest.length ? `<div class="strip" aria-label="More views">${rest.map((im) => frame(im, { cap: vwLabel(im) })).join('')}</div>` : ''}`
      : '<p class="empty">No screenshot yet.</p>'

    const pairs = widths
      .map((w) => [imgs.find((im) => im.vw === w && !im.part), after(s, w)])
      .filter(([b, a]) => b && a)
      .map(([b, a]) => [b, { abs: a.abs, src: asset(a.abs), vw: b.vw, part: '', marked: false, size: pngSize(a.abs), cycle: a.cycle, alt: `${name}, ${b.vw} after cycle ${a.cycle}` }])
    const myFiles = (changes?.files ?? []).filter((c) => (c.findings ?? []).some((id) => mine.some((f) => f.id === id)))
    const states = statesOf(s)
    const sev = SEV.map((v) => [v, mine.filter((f) => f.severity === v).length]).filter(([, n]) => n)
    return `
  <section class="screen${first ? ' first' : ''}" id="screen-${esc(s.id)}" data-screen="${esc(s.id)}" data-set>
    <header><h2>${esc(name)}</h2><span class="meta">${s.route ? `<span class="mono">${esc(s.route)}</span> · ` : ''}${s.state ? `${esc(s.state)} · ` : ''}${mine.length ? sev.map(([v, n]) => `${n} ${v}`).join(', ') : 'nothing found'}</span></header>
    <div class="grid${narrow ? ' narrow' : ''}">
      <div class="viewer">${viewer}</div>
      <div>
        ${s.works?.length ? `<div class="works"><h3>What works</h3><ul>${s.works.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        ${mine.length ? `<h3>Findings</h3><ol class="fl">${mine.map(card).join('')}</ol>` : '<p class="empty">Nothing found on this screen.</p>'}
        <div class="yours-list"></div>
      </div>
    </div>
    ${states.length ? `<div class="sub"><h3>Component states</h3><ul class="states">${states.map((c) => `<li><span class="nm">${esc(c.name.replaceAll('-', ' '))}${c.selector ? `<small>${esc(c.selector)}</small>` : ''}</span><div class="strip">${c.shots.map((x) => frame({ ...x, vw: 0, part: x.state, marked: true, size: pngSize(x.abs), alt: `${c.name} ${x.state}` }, { cap: x.state })).join('')}</div>${c.quiet.length ? `<p class="note">No visible change on ${esc(c.quiet.join(', '))}.</p>` : ''}</li>`).join('')}</ul></div>` : ''}
    ${pairs.length || myFiles.length ? `<div class="sub" data-set><h3>Before → after</h3>${pairs.map(([b, a]) => `<div class="row">${frame(b, { cap: `before · ${b.vw}` })}${frame(a, { cap: `after · cycle ${a.cycle} · ${a.vw}` })}</div>`).join('<div style="height:28px"></div>')}${myFiles.length ? `<div style="margin-top:24px">${changeRows(myFiles)}</div>` : ''}</div>` : ''}
    ${refsFor(s).map((r) => `<div class="sub" data-set><h3>Reference · ${esc(r.name)}</h3><div class="ref"><div class="row">${frame({ abs: r.abs, src: r.src, vw: 0, part: '', marked: true, size: pngSize(r.abs), alt: r.name }, { cap: r.source ?? '' })}</div><div>${list('Borrow', r.borrow)}${list('Avoid', r.avoid)}</div></div></div>`).join('')}
  </section>`
  }

  const oneScreen = screens.length <= 1
  const rows = [...findings]
    .sort((a, b) => sevRank(a) - sevRank(b))
    .map((f) => `<tr class="${f.status === 'fixed' ? 'fixed' : ''}" data-id="${esc(f.id)}"><td class="n"><a href="#${esc(f.id)}">${esc(f.id)}</a></td><td class="s"><span class="dot ${esc(f.severity)}"></span>${esc(f.severity)}</td><td class="r">${esc(f.evidence?.rubric ?? '')}</td><td class="ax">${esc(f.axis ?? '')}</td>${oneScreen ? '' : `<td class="sc">${esc(screenName[f.screen] ?? f.screen)}</td>`}<td>${esc(f.title)}${f.needsDecision ? '<span class="flag">needs your decision</span>' : ''}</td><td class="st">${esc(f.status ?? 'open')}</td></tr>`)
    .join('')
  const table = findings.length
    ? `<section class="block" id="all"><h3>All findings</h3><div class="tw"><table><thead><tr><th>#</th><th>Severity</th><th>Rubric</th><th class="ax">Axis</th>${oneScreen ? '' : '<th class="sc">Screen</th>'}<th>Finding</th><th class="st">Status</th></tr></thead><tbody>${rows}</tbody></table></div></section>`
    : ''

  const broken = healthOf(dir)
  const brokenHtml = broken.length
    ? `<section class="block" id="broken"><h3>Broken underneath</h3><p class="lede" style="margin:-6px 0 14px;font-size:14px">What failed behind the screens while Loupe watched. Each one is a candidate for rubric D8.</p><ul class="rows">${broken
        .map((r) => `<li><span class="k${r.quiet ? ' quiet' : ''}">${esc(r.k)}</span><span class="v"${r.title ? ` title="${esc(r.title)}"` : ''}>${esc(r.v)}</span><span class="w">${esc([r.w, r.where].filter(Boolean).join(' · '))}</span></li>`)
        .join('')}</ul></section>`
    : ''

  const fits = fitsOf(dir, screens.map((s) => s.id))
  const fitRows = Object.keys(fits.cells).sort((a, b) => screens.findIndex((s) => s.id === a) - screens.findIndex((s) => s.id === b))
  const fitsHtml = fits.sizes.length
    ? `<section class="block fits" id="fits"><h3>Fits</h3><p class="line">${esc(fits.line)}</p><div class="tw"><table><thead><tr><th>Screen</th>${fits.sizes.map((k) => `<th title="${esc(fits.viewports[k])}">${esc(k)}</th>`).join('')}</tr></thead><tbody>${fitRows
        .map((id) => `<tr><td>${screenName[id] ? `<a href="#screen-${esc(id)}">${esc(screenName[id])}</a>` : esc(id)}</td>${fits.sizes
          .map((k) => {
            const c = fits.cells[id][k]
            if (!c) return '<td class="none">–</td>'
            const n = (c.fit ?? 0) + (c.controls ?? 0) + (c.tooltips ?? 0)
            const what = ['fit', 'controls', 'tooltips'].filter((t) => c[t] != null).map((t) => `${t} ${c[t]}`).join(' · ')
            return n ? `<td class="bad" title="${esc([what, ...c.notes].join('\n'))}"><b>${n}</b></td>` : `<td class="ok" title="${esc(what)}">✓</td>`
          })
          .join('')}</tr>`)
        .join('')}</tbody></table></div></section>`
    : ''

  const checks = changes?.checks && typeof changes.checks === 'object' ? Object.entries(changes.checks) : []
  const cycles = Array.isArray(changes?.cycles) ? changes.cycles : []
  const changesHtml = changes && (changes.files?.length || checks.length || cycles.length)
    ? `<section class="block" id="changes"><h3>What the fix changed</h3>${changes.files?.length ? changeRows(changes.files) : ''}<div class="checks">${cycles.map((c) => `<span>Cycle ${esc(c.n)}: <b>${esc((c.fixed ?? []).join(', ') || 'nothing')}</b> fixed${c.new?.length ? `, ${esc(c.new.join(', '))} new` : ''}</span>`).join('')}${checks.map(([k, v]) => `<span>${esc(k)} <b>${esc(str(v))}</b></span>`).join('')}</div></section>`
    : ''

  const decide = findings.filter((f) => f.needsDecision && f.status !== 'fixed')
  const decideLine = decide.length
    ? `<p><span>Decide</span><span>${decide.map((f) => `<a href="#${esc(f.id)}">${esc(f.id)}</a>`).join(', ')} — ${decide.length === 1 ? 'a judgement call' : 'judgement calls'} only you can make.</span></p>`
    : ''

  const fixed = count((f) => f.status === 'fixed')
  const failures = broken.filter((r) => !r.quiet).length
  const counts = `<ul class="counts" aria-label="Counts">
  <li><b>${findings.length}</b><span>findings</span></li>
  ${SEV.map((s) => `<li><b>${count((f) => f.severity === s)}</b><span><i class="dot ${s}"></i>${s}</span></li>`).join('')}
  ${fixed ? `<li><b>${fixed}</b><span>fixed</span></li>` : ''}
  ${failures ? `<li><b>${failures}</b><span><a href="#broken">broken underneath</a></span></li>` : ''}
  ${fits.sizes.length ? `<li><b>${fits.sizes.length}</b><span><a href="#fits">sizes checked</a></span></li>` : ''}
</ul>`
  const index = screens.length
    ? `<nav class="index" aria-label="Screens">${screens.map((s) => `<a href="#screen-${esc(s.id)}">${esc(s.name ?? s.id)}<span>${findings.filter((f) => f.screen === s.id).length}</span></a>`).join('')}${findings.length ? '<a href="#all" class="mute">All findings</a>' : ''}</nav>`
    : ''

  const body = `
<header>
  <h1>${esc(data.request ?? data.run ?? 'Report')}</h1>
  <p class="lede">${esc(data.mode ?? 'audit')}${run.autonomous ? ' · autonomous' : ''} · ${plural(screens.length, 'screen')}</p>
</header>
${stepper(run, data, decideLine)}
<section class="block" aria-label="Summary">${counts}${index}</section>
${brokenHtml}
${fitsHtml}
${changesHtml}
${screens.map((s, i) => section(s, i === 0 && !brokenHtml && !changesHtml && !fitsHtml)).join('')}
${table}
<footer>Generated by Loupe · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</footer>`
  const fbData = readJson(join(dir, 'feedback.json')) ?? {}
  const fbCfg = { post: feedback, data: { marks: Array.isArray(fbData.marks) ? fbData.marks : [], verdicts: fbData.verdicts && typeof fbData.verdicts === 'object' ? fbData.verdicts : {} }, cmd: 'node scripts/gallery.mjs .loupe' }
  const tail = `<script type="application/json" id="loupe-fb">${JSON.stringify(fbCfg).replace(/</g, '\\u003c')}</script>${FEEDBACK_JS}`
  return shell(`Loupe — ${data.run ?? 'report'}`, body, { live, crumb: `<span class="run">${esc(data.run ?? '')}</span>`, nav, tail })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const open = args.includes('--open')
  const [file, outArg] = args.filter((a) => a !== '--open')
  const usage = 'usage: report.mjs <findings.json> [out.html] [--open]'
  if (args.includes('--help')) {
    console.log(usage)
    process.exit(0)
  }
  if (!file) {
    console.error(usage)
    process.exit(2)
  }
  const out = outArg ?? join(dirname(file), 'report.html')
  let data
  try {
    data = loadFindings(file)
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
  writeFileSync(out, renderReport(file, { out, data }))
  console.log('wrote', out, `(${(data.screens ?? []).length} screens, ${(data.findings ?? []).length} findings)`)
  console.log('open:', pathToFileURL(resolve(out)).href)
  if (open) openInBrowser(resolve(out))
}
