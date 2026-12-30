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
import { CORNERS, DARK, FONTS, ICON, LIGHT, MARK, MENUS, TIPS as TIP_CSS, TIPS_JS, TYPE } from './lib/look.mjs'
import { standardOf } from './lib/standards.mjs'
import { errorMessage } from './lib/types.mjs'
import type { Axis, FindingStandard, FindingStatus, FindingsDoc, RunMeta, ScreenEntry, Severity } from './lib/types.mjs'

/** Open a file or URL in the user's default browser, on any platform. */
export function openInBrowser(target: string): void {
  const [cmd, args]: [string, string[]] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', target]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [target]]
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
}

/** Polls the gallery for a newer run state and reloads, keeping the scroll position — the page follows the run. Shared with gallery.mjs. */
export const LIVE = `<script>(()=>{const f=window.sidecar?.fetch?window.sidecar.fetch.bind(window.sidecar):fetch;let v=null;setInterval(async()=>{if(window.loupeBusy||document.querySelector('dialog[open]'))return;try{const t=await (await f('/__version',{cache:'no-store'})).text();if(v!==null&&t!==v){sessionStorage.setItem('loupe-y',String(scrollY));location.reload()}v=t}catch{}},1500);const y=sessionStorage.getItem('loupe-y');if(y!==null){sessionStorage.removeItem('loupe-y');addEventListener('load',()=>scrollTo(0,Number(y)))}})()</script>`

const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** HTML-escape anything inserted into a page. Shared with gallery.mjs. */
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c] ?? c)

/** Read a findings file, with an error a person can act on. */
export function loadFindings(file: string): FindingsDoc {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException)?.code
    throw new Error(`can't read ${file}: ${code === 'ENOENT' ? 'no such file' : errorMessage(e)}`)
  }
  try {
    return JSON.parse(text) as FindingsDoc
  } catch (e: unknown) {
    throw new Error(
      `${file} is not valid JSON (${errorMessage(e)}) — fix it (scripts/validate.mjs shows where) and build the report again`,
    )
  }
}

function readJson<T = Record<string, unknown>>(p: string): T | null {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T
  } catch {
    return null
  }
}

interface RunStepInput {
  name?: string
  id?: string
  status?: string
  note?: string
  [key: string]: unknown
}

interface HealthDoc {
  failed?: Array<{ status?: number; method?: string; url?: string; error?: string; blocked?: string }>
  exceptions?: unknown[]
  consoleErrors?: unknown[]
  sockets?: Array<{ event?: string; error?: string }>
  slow?: Array<{ method?: string; url?: string; seconds?: number }>
}

interface FitItem {
  severity?: string
  check?: string
  kind?: string
  name?: string
}

interface FitFileDoc {
  viewport?: string
  failures?: FitItem[]
  findings?: FitItem[]
}

interface MarkSidecarItem {
  id?: string | number | null
  x?: unknown
  y?: unknown
  w?: unknown
  h?: unknown
}

interface ReferenceInput {
  slug?: string
  path?: string
  image?: string
  name?: string
  source?: string
  for?: string[]
  borrow?: string[]
  avoid?: string[]
}

interface StateFileDoc {
  viewport?: string
  selector?: string
  shots?: unknown[] | Record<string, string | { shot?: string }>
  noVisibleChange?: string[]
}

interface ChangeEntry {
  path?: string
  why?: string
  findings?: string[]
}

interface CycleEntry {
  n?: number | string
  fixed?: string[]
  new?: string[]
}

interface ChangesDoc {
  files?: ChangeEntry[]
  checks?: Record<string, unknown>
  cycles?: CycleEntry[]
}

interface WalkthroughStep {
  action?: string
  finding?: string
  tries?: boolean
  notices?: boolean
  connects?: boolean
  progress?: boolean
}

interface WalkthroughTask {
  id?: string
  task?: string
  who?: string
  verdict?: string
  steps?: WalkthroughStep[]
}

interface WalkthroughDoc {
  tasks?: WalkthroughTask[]
}

interface StandardRead {
  url?: string
  learned?: string
}

interface StandardKind {
  kind: string
  verdict?: string
  findings?: string[]
  read?: StandardRead[]
}

interface StandardsDoc {
  kinds?: StandardKind[]
}

interface ReportFinding {
  id: string
  screen: string
  viewport?: string
  alsoAt?: string[]
  severity: Severity
  axis: Axis
  rubric?: string
  title: string
  why?: string
  who?: string
  fix?: string
  selector?: string
  component?: string | { name?: string; file?: string }
  status?: FindingStatus
  confidence?: string
  standard?: FindingStandard | null
  evidence?: {
    rubric?: string
    measured?: unknown
    rule?: string
    reference?: unknown
    source?: string
  }
  shot?: string
  detail?: string
  impact?: string
  accept?: string
  needsDecision?: boolean
  regression?: boolean
  [key: string]: unknown
}

type ReportScreen = ScreenEntry & {
  route?: string
  state?: string
  works?: string[]
  judged?: Record<string, unknown>
}

export interface PngDimensions {
  w: number
  h: number
}

/** Width and height of a PNG from its header; null for anything else. */
export const pngSize = (abs: string | null): PngDimensions | null => {
  if (!abs) return null
  let fd: number | undefined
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
export const LOGO = `<svg class="logo" viewBox="38 37 433 433" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${MARK}"/></svg>`

/** A page is first drawn when all of it is there, not while it is still being read. */
export const WHOLE = '<link rel="expect" href="#page-end" blocking="render">'

/** What a page starts with, sent along with it. */
export const given = (data: unknown): string =>
  data ? `<script type="application/json" id="given">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>` : ''

/** One stylesheet for the report and every gallery page. */
export const CSS = `
${FONTS}
:root{color-scheme:light dark;${LIGHT};${TYPE};--shot:0 1px 2px #0000000f,0 10px 28px -14px #0000002e;--frame:#0000000f}
@media (prefers-color-scheme:dark){:root{${DARK};--shot:0 2px 4px #0006,0 16px 38px -18px #000d;--frame:#ffffff1a}}
/* From one tab to the next, the last page stays until the new one is drawn. */
@view-transition{navigation:auto}
::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation-duration:.12s}
@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}
${CORNERS}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:24px}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 var(--sans);word-spacing:.05em;-webkit-font-smoothing:antialiased}
${MENUS}
${TIP_CSS}
a{color:inherit;text-decoration-color:var(--line2);text-underline-offset:3px}a:hover{color:var(--accent);text-decoration-color:currentColor}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:var(--r0)}
.wrap{max-width:1320px;margin:0 auto;padding:40px 40px 96px}
.brand{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:16px;color:var(--mute);font-size:13.5px;padding:10px 16px;min-width:0}
.brand .lead{display:flex;align-items:center;gap:10px;min-width:0}.brand .end{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0;font-size:12.5px}
.brand .again{flex:none;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:var(--r2);background:none;color:var(--mute);cursor:pointer}.brand .again:hover{background:var(--hover);color:var(--fg)}.brand .again svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.brand .again[aria-busy] svg{animation:again .9s linear infinite}@keyframes again{to{transform:rotate(1turn)}}@media (prefers-reduced-motion:reduce){.brand .again[aria-busy]{opacity:.5}.brand .again[aria-busy] svg{animation:none}}
.brand b{color:var(--fg);font-weight:600;font-size:14.5px;letter-spacing:-.015em}.brand .sep{color:var(--field)}
.brand .run{font-family:var(--mono);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
/* where one is: a raised piece in a sunk track, its corners inside the track's */
.brand nav{display:flex;gap:2px;padding:4px;border-radius:var(--r3);background:var(--sunk);min-width:0;overflow-x:auto;scrollbar-width:none}
.brand nav a{flex:none;padding:6px 14px;border-radius:calc(var(--r3) - 4px);font-weight:500;line-height:20px;text-decoration:none;color:var(--mute);transition:background-color .15s,color .15s}
.brand nav a:hover{color:var(--fg);background:var(--hover)}
/* on a phone all six fit, on every page that has them */
@media(max-width:480px){body:not(.sidecar) .brand nav a{padding:7px 4px!important;font-size:13px}}
.brand nav a.active,.brand nav a[aria-current]{color:var(--fg);background:var(--surface);box-shadow:0 0 0 1px var(--frame),0 1px 3px #0000001f}
@media (prefers-color-scheme:dark){.brand nav a.active,.brand nav a[aria-current]{background:var(--line2)}}
body>.brand{position:sticky;top:0;z-index:20;background:var(--bg)}
.logo{width:32px;height:32px;flex:none;color:var(--cta-fg);background:var(--cta);border-radius:var(--r1);box-shadow:inset 0 1px 0 #ffffff2e,0 1px 2px #0000002e}
.scrolls{scrollbar-gutter:stable}.scrolls::-webkit-scrollbar{width:10px}.scrolls::-webkit-scrollbar-button{display:none}.scrolls::-webkit-scrollbar-thumb{border:3px solid transparent;border-radius:9px;background:var(--line2) padding-box}.scrolls::-webkit-scrollbar-thumb:hover{background-color:var(--field)}
h1{font:400 clamp(30px,4vw,42px)/1.14 var(--serif);letter-spacing:-.022em;margin:0;max-width:44em;text-wrap:balance}
h2{font:400 27px/1.2 var(--serif);letter-spacing:-.016em;margin:0}
h3{font-size:13px;font-weight:600;color:var(--mute);margin:0 0 14px;letter-spacing:.01em}
h1,h2,h4,.mono,code{word-spacing:0}
.lede{color:var(--mute);margin:8px 0 0;max-width:60em}
.mono{font-family:var(--mono);font-size:.86em}
.mute{color:var(--mute)}.faint{color:var(--faint)}
.block{margin-top:48px}
/* where the run is */
.guide{margin-top:32px;padding:22px 24px 18px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r4)}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n,8),minmax(0,1fr))}
.steps li{position:relative;padding-top:22px;font-size:13px;color:var(--faint);white-space:nowrap}
.steps li::before{content:"";position:absolute;top:4px;left:0;right:0;height:1px;background:var(--line2)}
.steps li:last-child::before{display:none}
.steps li::after{content:"";position:absolute;top:0;left:0;width:9px;height:9px;border-radius:50%;corner-shape:round;background:var(--surface);border:1px solid var(--line2);box-sizing:border-box}
.steps .done{color:var(--mute)}.steps .done::after{background:var(--accent);border-color:var(--accent)}.steps .done::before{background:color-mix(in srgb,var(--accent) 45%,var(--line2))}
.steps .skipped{color:var(--faint)}.steps .skipped::after{border-style:dashed}
.steps .now{color:var(--fg);font-weight:600}.steps .now::after{width:13px;height:13px;top:-2px;left:-2px;background:var(--accent);border-color:var(--accent);box-shadow:0 0 0 4px var(--accent-soft)}
.steps small{display:block;font-weight:400;font-size:11.5px;color:var(--faint);overflow:hidden;text-overflow:ellipsis;padding-right:12px}
.steps .now small{color:var(--mute)}
.lines{margin:20px 0 0;padding:16px 0 0;border-top:1px solid var(--line);display:grid;gap:4px}
.lines p{margin:0;display:grid;grid-template-columns:52px 1fr;gap:12px;font-size:14px}.lines span:first-child{color:var(--faint);font-size:13px}
.lines .now-l{color:var(--fg)}.lines span{color:var(--fg2)}.lines a{font-family:var(--mono);font-size:.86em}
.lines .tip span:last-child{color:var(--mute);font-style:italic}
.guide.turn{padding:20px 24px 16px}.turn .lines{margin:0;padding:0;border:0;gap:2px}.turn .lines p{display:block}.turn .lines p>span:first-child:not(:last-child){margin-right:10px}.turn .say b{display:block;font:400 26px/1.2 var(--serif);letter-spacing:-.01em;color:var(--fg);margin-bottom:4px}.turn .lines .say span{font-size:15px;color:var(--fg2)}.turn .lines .yours span{font-size:13px;color:var(--mute)}
body.sidecar .turn .say b{font-size:19px;margin:0}body.sidecar .turn .lines .say span{font-size:13px}
body:not(.sidecar) .turn .fb-bar{border:0;padding:0;margin-top:14px}body:not(.sidecar) .fb-meta:empty,body:not(.sidecar) .fb-prog{display:none}
/* counts */
.counts{display:flex;flex-wrap:wrap;gap:12px 48px;margin:0;padding:0;list-style:none}
.counts li{display:flex;flex-direction:column}.counts b{font:400 38px/1.1 var(--serif);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.counts span{font-size:13px;color:var(--mute);display:flex;align-items:center;gap:7px}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;corner-shape:round;background:var(--faint);flex:none}
.dot.high{background:var(--high)}.dot.medium{background:var(--medium)}.dot.low{background:var(--low)}
.index{display:flex;flex-wrap:wrap;gap:8px 24px;margin:24px 0 0;padding:18px 0 0;border-top:1px solid var(--line);font-size:14px}
.index a{text-decoration:none;color:var(--fg2)}.index a:hover{color:var(--accent)}.index span{color:var(--faint);font-variant-numeric:tabular-nums;margin-left:7px;font-size:12.5px}
/* broken underneath, changes */
.rows{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.rows li{display:grid;grid-template-columns:96px minmax(0,1fr) auto;gap:16px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13.5px;align-items:baseline}
.rows .k{font-family:var(--mono);font-size:12px;color:var(--high)}.rows .k.quiet{color:var(--mute)}
.rows .v{font-family:var(--mono);font-size:12.5px;color:var(--fg2);overflow-wrap:anywhere}.rows .w{color:var(--faint);font-size:12px;text-align:right}
.rows.prose .k,.rows.prose .v{font-family:inherit}
.rows .v small{display:block;font-family:var(--sans);font-size:13px;color:var(--mute)}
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
.shot{display:block;position:relative;border-radius:var(--r3);overflow:hidden;background:var(--sunk);box-shadow:var(--shot);cursor:zoom-in;transition:box-shadow .15s}
.shot::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--frame);pointer-events:none}
.shot img{display:block;width:100%;height:auto}
figure.hl .shot{box-shadow:var(--shot),0 0 0 2px var(--accent)}
figcaption{color:var(--faint);font-size:12px;margin-top:8px;font-variant-numeric:tabular-nums}
.mk{position:absolute;border-radius:var(--r1);pointer-events:none;transition:box-shadow .15s,background .15s}
.mk.on{box-shadow:0 0 0 2px var(--accent),0 0 0 6px var(--accent-soft);background:var(--accent-soft)}
.strip{display:flex;gap:14px;overflow-x:auto;margin-top:18px;padding:2px 2px 6px;scrollbar-width:thin}
.strip figure{flex:none}
.strip .shot{height:112px;width:auto;border-radius:var(--r1)}
.strip .shot img{height:112px;width:auto;max-width:none}
.strip figcaption{margin-top:6px;font-size:11.5px;max-width:160px;overflow-wrap:anywhere}
.works{margin:0 0 32px;font-size:14px;color:var(--fg2)}
.works ul{margin:0;padding:0;list-style:none;display:grid;gap:4px}.works li{padding-left:16px;position:relative}
.works li::before{content:"";position:absolute;left:2px;top:.8em;width:6px;height:1px;background:var(--faint)}
.fl{list-style:none;margin:0;padding:0}
.f{padding:20px 0;border-top:1px solid var(--line)}.f:first-child{border-top:0;padding-top:2px}
.f.fixed{opacity:.6}
.fh{display:flex;gap:12px;align-items:baseline}
.id{flex:none;font:600 11.5px/20px var(--mono);height:20px;min-width:32px;padding:0 6px;border-radius:var(--r3);text-align:center;color:var(--mute);background:var(--sunk);position:relative;top:-1px}
.id.high{color:var(--high);background:color-mix(in srgb,var(--high) 12%,transparent)}
.id.medium{color:var(--medium);background:color-mix(in srgb,var(--medium) 14%,transparent)}
.id.low{color:var(--low);background:color-mix(in srgb,var(--low) 12%,transparent)}
.f h4{margin:0;font:500 18px/1.35 var(--serif);letter-spacing:-.008em}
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
h3.withbulk{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px}.bulk{margin-left:auto;font-weight:400;display:flex;gap:8px;flex-wrap:wrap}
.lines .yours .hint{color:var(--mute)}.lines .yours .st{color:var(--faint);font-size:12.5px}.lines code{font-family:var(--mono);font-size:12px;color:var(--fg2)}
.fb-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}
.fb-bar input{flex:1;min-width:160px;font:inherit;font-size:13px;color:var(--fg);background:var(--bg);border:1px solid var(--line2);border-radius:var(--r1);padding:6px 10px;outline:0}.fb-bar input:focus{border-color:var(--accent)}
.fb-bar button{all:unset;cursor:pointer;font-size:12.5px;line-height:20px;padding:5px 12px;border-radius:var(--r1);border:1px solid var(--line2);color:var(--fg2);white-space:nowrap}.fb-bar button:hover{color:var(--fg);border-color:var(--fg2)}.fb-bar button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.fb-bar button.pri{background:var(--cta);color:var(--cta-fg);border-color:var(--cta);font-weight:600}.fb-bar button.pri:hover{opacity:.88;color:var(--cta-fg)}
.fb-bar .fb-meta{font-size:12px;color:var(--mute);font-variant-numeric:tabular-nums;margin-right:auto}
.fb-bar .fb-st{font-size:12px;color:var(--mute)}
.fb-bar .fb-st.ok{color:var(--ok)}
/* Antigravity's side pane: the same look, in compact sizes; the pane can say light or dark */
body.sidecar{font-size:13.5px;line-height:1.5;background:var(--bg);color:var(--fg)}
body.sidecar[data-theme=light]{color-scheme:light;${LIGHT}}
body.sidecar[data-theme=dark]{color-scheme:dark;${DARK}}
body.sidecar .wrap{max-width:none;padding:0 14px calc(112px + env(safe-area-inset-bottom))}
body.sidecar .brand{display:flex;position:sticky;top:0;z-index:20;margin:0 -14px;padding:8px 14px;background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);gap:8px;font-size:12px}
body.sidecar .brand b{font-size:13px;font-weight:600;letter-spacing:-.02em}
body.sidecar .brand .sep,body.sidecar .brand .run{display:none}
body.sidecar .brand .util-btns{display:flex;align-items:center;gap:4px;margin-left:auto}
body.sidecar .brand .util-btn{all:unset;cursor:pointer;padding:3px 7px;border-radius:var(--r1);border:1px solid var(--line);background:var(--surface);color:var(--mute);font:500 11px/16px var(--mono);transition:color .12s,border-color .12s}
body.sidecar .brand .util-btn:hover{color:var(--fg);border-color:var(--line2)}
body.sidecar .brand nav{margin-left:6px;gap:2px;padding:2px;border-radius:var(--r1);background:var(--sunk);border:1px solid var(--line);overflow-x:auto;scrollbar-width:none;min-width:0}
body.sidecar .brand nav a{padding:2px 7px;border-radius:var(--r0);font-size:11.5px;font-weight:500;color:var(--mute);transition:background .12s,color .12s}
body.sidecar .brand nav a:hover{color:var(--fg)}
body.sidecar .brand nav a.active{background:var(--surface);color:var(--fg)}
body.sidecar .logo{width:24px;height:24px}body.sidecar .brand .lead{gap:7px;flex:none}
body.sidecar main>header{margin:0 -14px;padding:12px 14px 10px;border-bottom:1px solid var(--line)}
body.sidecar h1{font:500 21px/1.2 var(--serif);letter-spacing:-.014em}
body.sidecar h2{font:500 18px/1.25 var(--serif);letter-spacing:-.01em}
body.sidecar .lede{font-size:12px;margin-top:2px;color:var(--mute)}
body.sidecar .guide{margin:0 -14px;padding:8px 14px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:var(--surface);box-shadow:none}
body.sidecar .guide-toggle{all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;width:100%;font-size:12px;color:var(--fg2);font-weight:500}
body.sidecar .guide-toggle .pulse{width:6px;height:6px;border-radius:50%;corner-shape:round;background:var(--ok);box-shadow:0 0 0 3px color-mix(in srgb,var(--ok) 22%,transparent);flex:none}
body.sidecar .guide-toggle .frac{margin-left:auto;font-family:var(--mono);font-size:11px;color:var(--mute)}
body.sidecar .guide-toggle .chev{color:var(--faint);font-size:10px;transition:transform .15s}
body.sidecar .guide.collapsed .steps,body.sidecar .guide.collapsed .lines{display:none}
body.sidecar .guide:not(.collapsed) .guide-toggle{margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--line)}
body.sidecar .guide:not(.collapsed) .guide-toggle .chev{transform:rotate(180deg)}
body.sidecar .steps{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
body.sidecar .steps li{padding:2px 8px 2px 17px;min-height:0;font-size:11px;border-radius:999px;background:var(--sunk);color:var(--mute);border:1px solid var(--line)}
body.sidecar .steps li::before{display:none}
body.sidecar .steps li::after{top:50%;left:6px;transform:translateY(-50%);width:5px;height:5px}
body.sidecar .steps .now{background:var(--bg);border-color:var(--line2);color:var(--fg)}
body.sidecar .steps .now::after{width:5px;height:5px;left:6px;top:50%;transform:translateY(-50%);background:var(--ok);border-color:var(--ok);box-shadow:none}
body.sidecar .steps small{display:none}
body.sidecar .lines{margin-top:8px;padding-top:8px;gap:2px}
body.sidecar .lines p{font-size:12px;grid-template-columns:40px 1fr;gap:8px}
body.sidecar .lines span:first-child{font-size:11px;color:var(--mute)}
body.sidecar .lines .tip,body.sidecar .lines .yours{display:none}
body.sidecar .block{margin-top:0}
body.sidecar .counts{margin:0 -14px;padding:8px 14px;border-bottom:1px solid var(--line);gap:14px;align-items:center;background:var(--bg)}
body.sidecar .counts li{flex-direction:row;align-items:baseline;gap:5px;padding:0;border:0;background:transparent}
body.sidecar .counts b{font:600 13px/1 var(--sans);letter-spacing:0}
body.sidecar .counts span{font-size:11.5px;color:var(--mute);gap:5px}
body.sidecar .index{margin:0 -14px;padding:8px 14px;border-top:0;border-bottom:1px solid var(--line);gap:6px 14px;font-size:12px}
body.sidecar .index.single-screen{display:none}
body.sidecar .screen{margin:0 -14px;padding:12px 14px 0;border-top:1px solid var(--line)}
body.sidecar .screen.first{margin-top:0;border-top:0}
body.sidecar .screen>header{margin-bottom:8px;gap:4px 8px;align-items:baseline}
body.sidecar .screen>header .meta{font-size:11.5px;color:var(--mute)}
body.sidecar .ann{padding:3px 8px;border:1px solid var(--line2);border-radius:var(--r1);font-size:11.5px;font-weight:500;line-height:16px;color:var(--fg);background:var(--surface);transition:border-color .12s,background .12s}
body.sidecar .ann:hover{border-color:var(--fg2);background:var(--sunk)}
body.sidecar .ann[aria-pressed=true]{background:var(--cta);border-color:var(--cta);color:var(--cta-fg)}
body.sidecar .ann[aria-pressed=true] kbd{border-color:color-mix(in srgb,var(--cta-fg) 30%,transparent);color:var(--cta-fg)}
body.sidecar .grid,body.sidecar .grid.narrow{grid-template-columns:minmax(0,1fr);gap:0}
body.sidecar .viewer{position:static;margin:0 -14px;padding:10px 14px 12px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:var(--surface);box-shadow:none}
body.sidecar .viewer .row{margin:0}
body.sidecar .viewer .shot{border-radius:var(--r1);box-shadow:none;border:1px solid var(--line)}
body.sidecar .viewer figcaption{margin-top:5px;font-size:11px;color:var(--faint)}
body.sidecar .viewer.pinned{position:sticky!important;top:41px;z-index:15;margin:0 -14px;border-radius:0;background:color-mix(in srgb,var(--surface) 97%,transparent);backdrop-filter:blur(12px)}
body.sidecar .works{margin:0 -14px;padding:9px 14px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;font-size:12px;color:var(--mute)}
body.sidecar .works h3{color:var(--mute);margin-bottom:4px;font-size:12px}
body.sidecar .works li::before{background:var(--ok)}
body.sidecar h3{font-size:11.5px;font-weight:600;color:var(--mute);margin:12px 0 6px}
body.sidecar h3.withbulk{display:flex;flex-direction:row;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 10px;margin:12px 0 8px}
body.sidecar .bulk{margin-left:auto;gap:8px;font-size:11.5px}
body.sidecar .bulk button{padding:0;border:0;background:transparent;font-size:11.5px;font-weight:500;color:var(--fg2)}
body.sidecar .bulk button:hover{color:var(--fg);text-decoration:underline}
body.sidecar .triage-bar{background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:0 0 8px;margin:0 -14px 0;padding-left:14px;padding-right:14px;width:auto;gap:4px;justify-content:flex-start}
body.sidecar .triage-bar button{flex:0 0 auto;padding:4px 9px;font-size:11.5px;border-radius:999px;border:1px solid transparent;color:var(--mute)}
body.sidecar .triage-bar button:hover{color:var(--fg);background:var(--hover)}
body.sidecar .triage-bar button[aria-pressed=true]{background:var(--sunk);border-color:var(--line2);color:var(--fg);font-weight:600;box-shadow:none}
body.sidecar .fl{display:block;margin:0 -14px}
body.sidecar .f{position:relative;padding:12px 14px 12px 17px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;box-shadow:none;transition:background .12s,opacity .14s}
body.sidecar .f::before{content:"";position:absolute;left:0;top:12px;bottom:12px;width:2px;border-radius:2px;background:var(--line2)}
body.sidecar .f:first-child{border-top:0;padding-top:12px}
body.sidecar .f:hover{background:var(--hover)}
body.sidecar .f[data-sev=high]::before{background:var(--high)}
body.sidecar .f[data-sev=medium]::before{background:var(--medium)}
body.sidecar .f[data-sev=low]::before{background:var(--low)}
body.sidecar .f.approved{background:color-mix(in srgb,var(--ok) 4%,transparent)}
body.sidecar .f.approved::before{background:var(--ok)}
body.sidecar .f.denied{opacity:.52}
body.sidecar .f.denied::before{background:var(--faint)}
body.sidecar .f.denied:hover{opacity:.82}
body.sidecar .fh{flex-direction:row;align-items:flex-start;gap:8px}
body.sidecar .id{margin-top:1px;border:1px solid transparent;border-radius:var(--r0);min-width:28px;font-size:11px;line-height:18px;height:18px}
body.sidecar .id.high{border-color:color-mix(in srgb,var(--high) 26%,transparent)}
body.sidecar .id.medium{border-color:color-mix(in srgb,var(--medium) 26%,transparent)}
body.sidecar .id.low{border-color:color-mix(in srgb,var(--low) 26%,transparent)}
body.sidecar .f h4{font-size:13px;font-weight:600;line-height:1.4;color:var(--fg)}
body.sidecar .fb{padding-left:0}
body.sidecar .f p{font-size:12.5px;line-height:1.5;margin-top:5px;color:var(--mute)}
body.sidecar .f .fix{margin-top:7px;padding:6px 9px;border-radius:var(--r1);background:var(--surface);border:1px solid var(--line);font-size:12px;color:var(--fg2)}
body.sidecar .f .fix b{color:var(--fg);font-weight:600}
body.sidecar .tags{font-size:11px;gap:4px 6px;margin-top:5px;color:var(--mute)}
body.sidecar .tags .mono{padding:1px 5px;border-radius:var(--r0);background:var(--sunk);color:var(--fg2)}
body.sidecar .ev{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 10px;margin-top:6px;font-size:11px;padding-top:0;border-top:0}
body.sidecar .ev dt{color:var(--faint);font-weight:500}
body.sidecar .ev dd{color:var(--mute);font-family:var(--mono);font-size:11px}
body.sidecar .vd{gap:6px;margin-top:9px;padding-top:0;border-top:0}
body.sidecar .vd button[data-v]{padding:4px 10px;min-height:26px;border:1px solid var(--line2);border-radius:var(--r1);font-size:11.5px;font-weight:500;color:var(--fg2);background:var(--surface);box-sizing:border-box;transition:all .12s}
body.sidecar .vd button[data-v]:hover{color:var(--fg);border-color:var(--fg2);background:var(--sunk)}
body.sidecar .vd button[data-v=approve][aria-pressed=true]{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 65%,transparent);background:color-mix(in srgb,var(--ok) 12%,transparent)}
body.sidecar .vd button[data-v=deny][aria-pressed=true]{color:var(--fg);border-color:var(--line2);background:var(--sunk)}
body.sidecar .vd button.loc-btn{margin-left:auto;padding:4px 7px;min-height:26px;border:1px solid transparent;border-radius:var(--r1);font-size:11.5px;color:var(--mute)}
body.sidecar .vd button.loc-btn:hover{border-color:var(--line2);color:var(--fg);background:var(--sunk)}
body.sidecar .runs{border-top:0;margin:0 -14px}
body.sidecar .runs a{padding:11px 14px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;transition:background .12s}
body.sidecar .runs a:hover{background:var(--hover)}
body.sidecar .fb-bar{position:fixed;left:0;right:0;bottom:0;z-index:25;margin:0;padding:9px 14px calc(9px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg) 94%,transparent);backdrop-filter:blur(14px);border-top:1px solid var(--line);box-shadow:none;gap:6px}
body.sidecar .fb-bar .fb-prog{position:absolute;left:0;right:0;top:-1px;height:2px;background:var(--line);display:flex;overflow:hidden}
body.sidecar .fb-bar .fb-prog i{display:block;height:100%;transition:width .24s ease}
body.sidecar .fb-bar .fb-prog .p-ok{background:var(--ok)}
body.sidecar .fb-bar .fb-prog .p-no{background:var(--mute)}
body.sidecar .fb-bar input{flex:1 1 100%;font-size:12.5px;padding:6px 10px;border-radius:var(--r1);background:var(--surface);border-color:var(--line2);order:-1}
body.sidecar .fb-bar.note-closed input{display:none}
body.sidecar .fb-bar .fb-meta{font-size:11.5px;font-weight:500;color:var(--mute);white-space:nowrap}
body.sidecar .fb-bar button{padding:5px 10px;border-radius:var(--r1);font-size:11.5px;font-weight:500;background:var(--surface);border-color:var(--line2)}
body.sidecar .fb-bar button.pri{background:var(--cta);color:var(--cta-fg);border:1px solid var(--cta);font-weight:600;box-shadow:none;transition:opacity .12s}
body.sidecar .fb-bar button.pri:hover{opacity:.88;color:var(--cta-fg)}
body.sidecar .fb-bar button.note-btn[aria-pressed=true]{border-color:var(--fg);color:var(--fg);background:var(--sunk)}
body.sidecar .fb-bar button.kb-btn{padding:5px 7px;font-family:var(--mono);font-size:11px;color:var(--mute)}
body.sidecar footer{margin-top:20px;padding-top:12px;border-top:1px solid var(--line);color:var(--faint)}
.ann{margin-left:auto;font-size:13px}.ann[aria-pressed=true]{color:var(--accent);border-color:currentColor}
kbd{font:500 11px/16px var(--mono);padding:0 5px;border:1px solid var(--line2);border-radius:var(--r0);color:var(--mute);margin-left:4px}
body.annotating .viewer .row .shot{cursor:crosshair;touch-action:none}body.annotating .viewer .row .shot img{user-select:none;-webkit-user-drag:none}
.um{position:absolute;border:2px dashed #fff;border-radius:var(--r0);box-shadow:0 0 0 1px #0000008c,inset 0 0 0 1px #0000008c;background:#ffffff14;pointer-events:auto;cursor:pointer;transition:transform .12s,background .12s}
.um.k-issue{border-color:var(--high);background:color-mix(in srgb,var(--high) 14%,transparent)}.um.k-issue b{background:var(--high);color:#fff}
.um.k-idea{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent)}.um.k-idea b{background:var(--accent);color:#0b1216}
.um.k-keep{border-color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}.um.k-keep b{background:var(--ok);color:#062015}
.um b{position:absolute;left:-2px;bottom:100%;margin-bottom:3px;font:600 10.5px/17px var(--mono);padding:0 6px;border-radius:var(--r0);background:#fff;color:#18181b;box-shadow:0 1px 3px #00000070;white-space:nowrap}
.um.on{border-style:solid;background:#ffffff28}.um.draft{pointer-events:none}
.mk{pointer-events:auto;cursor:pointer}
.mk:hover{box-shadow:0 0 0 2px var(--accent),0 0 0 4px var(--accent-soft);background:var(--accent-soft)}
body.annotating .mk{pointer-events:none}
.ann-banner{display:none;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px;padding:7px 12px;border-radius:var(--r2);background:var(--accent-soft);border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);color:var(--fg);font-size:12.5px}
body.annotating .ann-banner{display:flex}
.ann-banner button{all:unset;cursor:pointer;font-size:12px;font-weight:600;color:var(--accent);padding:2px 6px;border-radius:var(--r0)}
.triage-bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:0 0 12px;padding:3px;border-radius:var(--r2);background:var(--sunk);width:fit-content;max-width:100%}
.triage-bar button{all:unset;cursor:pointer;font-size:12px;line-height:18px;padding:4px 9px;border-radius:var(--r1);color:var(--mute);transition:background .12s,color .12s}
.triage-bar button:hover{color:var(--fg)}
.triage-bar button[aria-pressed=true]{background:var(--surface);color:var(--fg);font-weight:600;box-shadow:0 1px 3px #00000030}
.triage-bar button .cnt{opacity:.75;margin-left:4px;font-variant-numeric:tabular-nums;font-size:11px}
.shot-tools{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;font-size:12px;color:var(--mute);flex-wrap:wrap}
.shot-tools .seg-z{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:var(--r1);background:var(--sunk);border:1px solid var(--line)}
.shot-tools button{all:unset;cursor:pointer;min-height:28px;padding:3px 8px;border-radius:var(--r0);font-size:11.5px;color:var(--mute);transition:background .12s,color .12s}
.shot-tools button:hover{color:var(--fg)}
.shot-tools button[aria-pressed=true]{background:var(--surface);color:var(--fg);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.18)}
.shot-tools button:disabled{cursor:default;color:var(--faint);opacity:.55}
.shot-tools .zoom-controls button{width:32px;min-width:32px;display:grid;place-items:center;padding:0}
.shot-tools .zoom-controls output{min-width:46px;text-align:center;font:500 11.5px/1 var(--mono);font-variant-numeric:tabular-nums;color:var(--fg2)}
.shot-tools .zoom-controls .fit{width:auto;padding:0 8px}
.shot-tools svg{width:16px;height:16px;display:block;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.shot-tools .ann{margin-left:4px;padding:3px 9px;border-radius:var(--r1);font-size:11.5px;line-height:18px}
.viewer.zoomed .row .shot{overflow:auto;max-height:56vh;cursor:grab;scrollbar-width:thin}
.viewer.zoomed .row .shot img{width:calc(100% * var(--shot-zoom));max-width:none}
.viewer.pinned{position:sticky!important;top:44px;z-index:15;padding:8px 14px 10px;margin:0 -14px 14px;background:color-mix(in srgb,var(--bg) 96%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.viewer.pinned .row .shot{max-height:240px;overflow:auto}
/* interactive before/after wipe slider */
.ba-wipe{position:relative;border-radius:var(--r2);overflow:hidden;border:1px solid var(--line);background:var(--sunk);user-select:none}
.ba-wipe img{display:block;width:100%;height:auto;pointer-events:none}
.ba-wipe .ba-after{position:absolute;inset:0;overflow:hidden;clip-path:inset(0 0 0 var(--pos,50%))}
.ba-wipe .ba-line{position:absolute;top:0;bottom:0;left:var(--pos,50%);width:2px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.45);pointer-events:none}
.ba-wipe .ba-knob{position:absolute;top:50%;left:var(--pos,50%);transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;corner-shape:round;background:var(--fg);color:var(--bg);border:2px solid var(--bg);display:grid;place-items:center;font-size:11px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,.45);pointer-events:none}
.ba-wipe .ba-lbl{position:absolute;top:8px;padding:2px 7px;border-radius:var(--r0);font:600 10.5px/16px var(--mono);background:rgba(0,0,0,.68);color:#fff;pointer-events:none}
.ba-wipe .ba-lbl.l{left:8px}.ba-wipe .ba-lbl.r{right:8px}
.ba-wipe input[type=range]{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}
/* command palette (Cmd+K) */
dialog.cmdk{padding:0;border:1px solid var(--line2);border-radius:var(--r3);background:var(--surface);color:var(--fg);width:min(380px,calc(100vw - 24px));box-shadow:0 20px 60px rgba(0,0,0,.55);overflow:hidden}
dialog.cmdk::backdrop{background:rgba(0,0,0,.55);backdrop-filter:blur(4px)}
dialog.cmdk .cmdk-head{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;border-bottom:1px solid var(--line)}dialog.cmdk .cmdk-head h3{flex:1;margin:0;color:var(--fg);font:600 12px/20px var(--sans)}dialog.cmdk .cmdk-head button{display:grid;place-items:center;width:28px;height:28px;padding:0;border-radius:var(--r1);color:var(--mute)}dialog.cmdk .cmdk-head button:hover{background:var(--hover);color:var(--fg)}dialog.cmdk .cmdk-head svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
dialog.cmdk .cmdk-in{display:block;width:100%;padding:12px 14px;border:0;border-bottom:1px solid var(--line);background:transparent;color:var(--fg);font:inherit;font-size:13.5px;outline:0}
dialog.cmdk .cmdk-list{list-style:none;margin:0;padding:6px;max-height:280px;overflow:auto}
dialog.cmdk .cmdk-list button{all:unset;box-sizing:border-box;width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:var(--r1);font-size:12.5px;color:var(--fg2);cursor:pointer}
dialog.cmdk .cmdk-list button:hover,dialog.cmdk .cmdk-list button.sel{background:var(--sunk);color:var(--fg)}
dialog.cmdk .cmdk-list .cmdk-tag{font-family:var(--mono);font-size:11px;color:var(--mute)}
.f.hidden-by-filter{display:none}
.f.focused{box-shadow:0 0 0 2px var(--accent)}
.filter-empty{padding:18px 0;font-size:13px;color:var(--mute);display:flex;align-items:center;gap:10px}
.filter-empty button{all:unset;cursor:pointer;color:var(--accent);font-weight:600;font-size:12.5px}
.toast{position:fixed;left:50%;bottom:104px;transform:translate(-50%,8px);z-index:40;padding:7px 14px;border-radius:999px;background:var(--fg);color:var(--bg);font-size:12.5px;font-weight:500;box-shadow:0 6px 24px #00000040;opacity:0;pointer-events:none;transition:opacity .16s,transform .16s}
.toast.show{opacity:1;transform:translate(-50%,0)}
dialog.kb-help{padding:18px 20px;border:1px solid var(--line2);border-radius:var(--r3);background:var(--surface);color:var(--fg);max-width:340px;width:calc(100vw - 32px);box-shadow:var(--shot)}
dialog.kb-help::backdrop{background:#00000070;backdrop-filter:blur(3px)}
dialog.kb-help h3{margin:0 0 12px;color:var(--fg);font-size:14px}
dialog.kb-help dl{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0;font-size:13px;align-items:center}
dialog.kb-help dt{text-align:right}dialog.kb-help dd{margin:0;color:var(--fg2)}
dialog.kb-help .kb-close{margin-top:14px;display:flex;justify-content:flex-end}
dialog.kb-help button{all:unset;cursor:pointer;font-size:12.5px;padding:5px 12px;border-radius:var(--r1);border:1px solid var(--line2);color:var(--fg2)}
.comp.clickable{cursor:pointer;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}
.comp.clickable:hover{color:var(--accent)}
.yours-list{margin-top:32px}.yours-list:empty{display:none}
.ul{list-style:none;margin:0;padding:0}.ul li{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;gap:4px 12px;align-items:baseline;padding:10px 0;border-top:1px solid var(--line);font-size:14px}
.ul .uid{font:600 11.5px/20px var(--mono);padding:0 6px;border-radius:var(--r0);background:var(--fg);color:var(--bg)}.ul .uk{font-size:12.5px;color:var(--mute)}.ul .un{color:var(--fg2)}.ul .ua{display:flex;gap:12px}
.pop{position:absolute;z-index:30;width:320px;max-width:calc(100vw - 24px);padding:14px;background:var(--surface);border:1px solid var(--line2);border-radius:var(--r3);box-shadow:var(--shot),0 2px 6px #0000001a}
.pop .ph{display:flex;align-items:center;justify-content:space-between;gap:8px;font:600 12px/1 var(--mono);color:var(--mute);margin:-4px -4px 8px 0;min-height:28px}
.pop .pc{display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--r1);background:transparent;color:var(--mute)}
.pop .pc:hover{color:var(--fg);background:var(--hover)}
.pop .pc svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.pop textarea{display:block;width:100%;min-height:76px;resize:vertical;font:inherit;font-size:14px;color:var(--fg);background:var(--bg);border:1px solid var(--line2);border-radius:var(--r2);padding:8px 10px;outline:0}.pop textarea:focus{border-color:var(--accent)}.pop textarea.need{border-color:var(--high)}
.pop .seg{display:flex;gap:4px;margin:10px 0 12px}.pop .seg button{padding:2px 10px;border:1px solid var(--line2);border-radius:999px;font-size:12.5px}.pop .seg button[aria-checked=true]{color:var(--fg);border-color:var(--fg2);font-weight:600}
.pop .pa{display:flex;gap:16px;align-items:center}.pop .pa .pri{color:var(--accent);font-weight:600}.pop .pa .del{margin-left:auto;color:var(--high)}
/* lightbox */
dialog.lb{position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:color-mix(in srgb,var(--bg) 96%,transparent);color:var(--fg);backdrop-filter:blur(10px)}
dialog.lb::backdrop{background:transparent}
.lb .stage{position:absolute;inset:0 0 calc(76px + env(safe-area-inset-bottom));overflow:auto;display:grid;place-items:start center;padding:40px 28px 32px}
.lb img{display:block;max-width:none;box-shadow:0 24px 80px -24px #000b,0 0 0 1px color-mix(in srgb,var(--fg) 14%,transparent);border-radius:var(--r2)}
.lb .bar{position:absolute;left:16px;right:16px;bottom:calc(14px + env(safe-area-inset-bottom));min-height:48px;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:16px;padding:7px 8px 7px 18px;border:1px solid var(--line2);border-radius:var(--r3);font-size:13px;color:var(--mute);background:color-mix(in srgb,var(--surface) 94%,transparent);box-shadow:0 18px 50px -24px #0009;backdrop-filter:blur(18px)}
.lb .bar .cap{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg2);font-weight:500}
.lb .pager{display:flex;align-items:center;gap:2px;padding:3px;border:1px solid var(--line);border-radius:var(--r2);background:var(--sunk)}
.lb .pager .pos{min-width:54px;text-align:center;font:500 12px/24px var(--mono);font-variant-numeric:tabular-nums;color:var(--fg2)}
.lb .close{justify-self:end;display:flex;align-items:center;gap:7px}
.lb .close span{font-size:12px;color:var(--mute)}
.lb button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;width:32px;height:32px;color:var(--fg2);border-radius:var(--r1);font-size:13px}.lb button:hover{background:var(--hover);color:var(--fg)}
.lb button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.lb button svg{width:16px;height:16px;display:block;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.lb .close button{width:auto;padding:0 10px;display:flex;gap:7px}
@media (max-width:640px){.lb .stage{inset:0 0 calc(68px + env(safe-area-inset-bottom));padding:20px 12px 20px}.lb .bar{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));gap:8px;padding-left:12px}.lb .close span{display:none}.lb .close button{width:32px;padding:0;display:grid}.lb .pager .pos{min-width:42px}}
/* gallery pages */
.runs{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.runs a{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 24px;padding:16px 0;border-bottom:1px solid var(--line);text-decoration:none}
.runs .t{font-weight:500}.runs .m{color:var(--mute);font-size:13px;grid-column:1}.runs .c{color:var(--mute);font-size:13px;text-align:right;font-variant-numeric:tabular-nums;grid-row:1/3;grid-column:2;align-self:center}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:32px 28px;margin-top:8px}
.refs{display:grid;gap:64px}
@media (max-width:1000px){.grid,.grid.narrow{grid-template-columns:minmax(0,1fr);gap:32px}.viewer{position:static}.ref{grid-template-columns:1fr}}
@media (max-width:760px){
  .wrap{padding:24px 20px 72px}body:not(.sidecar)>.brand{grid-template-columns:minmax(0,1fr) auto;gap:8px 12px;padding:8px 12px}body:not(.sidecar)>.brand nav{grid-column:1/-1;grid-row:2}body:not(.sidecar)>.brand nav a{flex:1;text-align:center;padding:7px 10px}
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
  .shot-tools{gap:8px}.shot-tools .seg-z{min-height:30px}.shot-tools button{min-height:26px}
  .ann-banner{align-items:flex-start}.ann-banner button{min-height:28px}
  .pop{padding:12px}.pop .pa{flex-wrap:wrap;gap:8px}.pop .pa .del{margin-left:0}
}
@media (max-width:480px){
  body.sidecar .brand{flex-wrap:wrap}
  body.sidecar .brand nav{flex:1 0 100%;order:3;max-width:100%;margin:0}
  body.sidecar .viewer.pinned{top:78px}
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
lb.innerHTML='<div class="stage"><img alt=""></div><div class="bar"><span class="cap"></span><div class="pager" aria-label="Screenshot navigation"><button type="button" data-d="-1" aria-label="Previous image" title="Previous image (←)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button><span class="pos" aria-live="polite"></span><button type="button" data-d="1" aria-label="Next image" title="Next image (→)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button></div><span class="close"><span>Esc</span><button type="button" data-x aria-label="Close" title="Close (Esc)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5"/></svg></button></span></div>';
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
const xfetch=window.sidecar?.fetch?window.sidecar.fetch.bind(window.sidecar):fetch;
const isSidecar=document.body.classList.contains('sidecar');
const fb={marks:Array.isArray(cfg.data.marks)?cfg.data.marks:[],verdicts:cfg.data.verdicts&&typeof cfg.data.verdicts==='object'?cfg.data.verdicts:{},note:typeof cfg.data.note==='string'?cfg.data.note:'',submittedAt:cfg.data.submittedAt||null,appliedAt:cfg.data.appliedAt||null};
const edit=!!cfg.post,now=()=>new Date().toISOString(),$=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const el=(t,a={},...k)=>{const e=document.createElement(t);for(const[n,v]of Object.entries(a))n==='text'?e.textContent=v:n.startsWith('on')?e.addEventListener(n.slice(2),v):e.setAttribute(n,v);e.append(...k);return e};
const icon=(d)=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 16 16');s.setAttribute('aria-hidden','true');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',d);s.append(p);return s};
/* micro-toast */
const toastEl=el('div',{class:'toast',role:'status','aria-live':'polite'});document.body.append(toastEl);
let toastTimer=null;const toast=(msg)=>{toastEl.textContent=msg;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),1800)};
/* collapsible pipeline strip in sidecar mode */
const guide=$('.guide');
if(isSidecar&&guide&&!guide.classList.contains('turn')){const steps=$$('.steps li',guide),doneN=steps.filter(x=>x.classList.contains('done')).length,nowLine=$('.lines .now-l',guide)?.textContent?.trim()||'Loupe';
 const tog=el('button',{type:'button',class:'guide-toggle','aria-expanded':'false'},el('span',{class:'pulse'}),el('span',{text:nowLine}),el('span',{class:'frac',text:doneN+'/'+steps.length}),el('span',{class:'chev',text:'▾'}));
 tog.addEventListener('click',()=>{const c=guide.classList.toggle('collapsed');tog.setAttribute('aria-expanded',String(!c))});
 guide.classList.add('collapsed');guide.prepend(tog)}
let timer=null;const say=(t)=>{const s=$('.yours .st');if(s)s.textContent=t};
const postFeedback=async(extra={})=>{const payload={...fb,...extra};const r=await xfetch(cfg.post,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});if(r.ok){try{const d=await r.json();if(d.submittedAt)fb.submittedAt=d.submittedAt;if(d.appliedAt)fb.appliedAt=d.appliedAt}catch{}}return r};
const save=()=>{if(!edit)return;clearTimeout(timer);say('saving…');timer=setTimeout(async()=>{try{const r=await postFeedback();say(r.ok?'saved':'not saved ('+r.status+')')}catch{say('not saved — is the gallery still running?')}},250)};
const KINDS=['issue','idea','keep'];
/* summary line & sticky dock */
const lines=$('.guide .lines');const yours=el('p',{class:'yours'},guide?.classList.contains('turn')?'':el('span',{text:'Yours'}),el('span'));if(lines)lines.append(yours);
const replyText=()=>{const v=Object.values(fb.verdicts),a=v.filter(x=>x.decision==='approve').length,d=v.filter(x=>x.decision==='deny').length,m=fb.marks.length;const parts=[];if(a)parts.push(a+' approved');if(d)parts.push(d+' denied');if(m)parts.push(m+' mark'+(m===1?'':'s')+' ('+fb.marks.map(x=>x.id).join(', ')+')');const base='Continue Loupe run '+(cfg.run||'latest')+' with my gallery feedback'+(parts.length?': '+parts.join(', '):'.');return fb.note?base+' Note: '+fb.note:base};
const paintSendState=()=>{const st=$('.fb-bar .fb-st');if(!st)return;if(fb.appliedAt&&(!fb.submittedAt||Date.parse(fb.appliedAt)>=Date.parse(fb.submittedAt))){st.textContent='applied by Loupe';st.className='fb-st ok'}else if(fb.submittedAt){st.textContent='sent — waiting for agent';st.className='fb-st ok'}else{st.textContent='';st.className='fb-st'}};
/* keyboard shortcuts dialog */
const kbDlg=el('dialog',{class:'kb-help','aria-label':'Keyboard shortcuts'},el('h3',{text:'Keyboard shortcuts'}),el('dl',{},
 el('dt',{},el('kbd',{text:'J'}),' / ',el('kbd',{text:'K'})),el('dd',{text:'Next / previous finding'}),
 el('dt',{},el('kbd',{text:'Y'})),el('dd',{text:'Approve focused finding'}),
 el('dt',{},el('kbd',{text:'N'})),el('dd',{text:'Deny focused finding'}),
 el('dt',{},el('kbd',{text:'A'})),el('dd',{text:'Toggle screenshot annotation'}),
 el('dt',{},el('kbd',{text:'Ctrl+Enter'})),el('dd',{text:'Send feedback to Loupe'}),
 el('dt',{},el('kbd',{text:'?'})),el('dd',{text:'Toggle this help'})
),el('div',{class:'kb-close'},el('button',{type:'button',text:'Close',onclick:()=>kbDlg.close()})));
kbDlg.addEventListener('click',e=>{if(e.target===kbDlg)kbDlg.close()});
document.body.append(kbDlg);
const doSend=async()=>{clearTimeout(timer);const st=$('.fb-bar .fb-st');if(st){st.textContent='sending…';st.className='fb-st'}try{const r=await postFeedback({submitted:true,submittedAt:now()});if(!r.ok){if(st)st.textContent='could not send ('+r.status+')';return}say('saved');toast('Sent feedback to Loupe');const msg=replyText();const sender=window.sidecar?.sendUserMessage||window.sidecar?.sendMessage||window.sidecar?.agent?.sendMessage;if(typeof sender==='function'){try{await sender.call(window.sidecar?.agent||window.sidecar,msg)}catch{}}paintSendState()}catch{if(st)st.textContent='could not reach gallery'}};
{const p=location.pathname;for(const a of $$('.brand nav a')){const h=a.getAttribute('href');const on=(h==='/'&&(p==='/'||p.startsWith('/run/')))||(h!=='/'&&p.startsWith(h));a.classList.toggle('active',on)}}
if(isSidecar){
 /* Geist-style theme toggle + Cmd+K button in top bar */
 const savedTheme=localStorage.getItem('loupe-theme');if(savedTheme==='dark'||savedTheme==='light')document.body.dataset.theme=savedTheme;
 const nav=$('.brand nav');if(nav){const themeBtn=el('button',{type:'button',class:'util-btn',title:'Switch theme (System / Dark / Light)',text:savedTheme==='light'?'☀':savedTheme==='dark'?'☾':'◐',onclick:()=>{const cur=document.body.dataset.theme||'';const next=cur===''?'dark':cur==='dark'?'light':'';if(next){document.body.dataset.theme=next;localStorage.setItem('loupe-theme',next)}else{delete document.body.dataset.theme;localStorage.removeItem('loupe-theme')}themeBtn.textContent=next==='light'?'☀':next==='dark'?'☾':'◐';toast('Theme: '+(next||'system'))}});
 const kBtn=el('button',{type:'button',class:'util-btn',title:'Command palette (Ctrl+K)',text:'⌘K',onclick:()=>{dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true}))}});
 nav.before(el('span',{class:'util-btns'},kBtn,themeBtn))}
}
if(isSidecar&&$$('.screen').length===1){const idx=$('.index');if(idx)idx.classList.add('single-screen')}
if(edit&&guide){const noteIn=el('input',{type:'text',placeholder:'Add a note for Loupe (optional)','aria-label':'General note for Loupe',maxlength:'4000'});noteIn.value=fb.note||'';noteIn.addEventListener('focus',()=>{window.loupeBusy=true});noteIn.addEventListener('blur',()=>{window.loupeBusy=false});noteIn.addEventListener('input',e=>{fb.note=e.target.value;save()});noteIn.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();doSend()}});
 const metaEl=el('span',{class:'fb-meta'});
 const noteBtn=el('button',{type:'button',class:'note-btn','aria-pressed':String(!!fb.note),title:'Add a general note',text:'Note',onclick:()=>{const closed=bar.classList.toggle('note-closed');noteBtn.setAttribute('aria-pressed',String(!closed));if(!closed)noteIn.focus()}});
 const sendBtn=el('button',{type:'button',class:'pri',text:isSidecar?'Send feedback':'Send feedback to Loupe',onclick:doSend});
 const copyBtn=el('button',{type:'button',text:isSidecar?'Copy':'Copy reply',title:'Copy reply summary',onclick:async()=>{try{await navigator.clipboard.writeText(replyText());toast('Copied reply to clipboard')}catch{}}});
 const kbBtn=el('button',{type:'button',class:'kb-btn',title:'Keyboard shortcuts (?)',text:'?',onclick:()=>kbDlg.showModal()});
 const prog=el('div',{class:'fb-prog'},el('i',{class:'p-ok',style:'width:0%'}),el('i',{class:'p-no',style:'width:0%'}));
 const bar=el('div',{class:'fb-bar'+(isSidecar&&!fb.note?' note-closed':'')},prog,noteIn,metaEl,isSidecar?noteBtn:'',sendBtn,copyBtn,isSidecar?kbBtn:'',el('span',{class:'fb-st'}));
 (isSidecar?document.body:guide).append(bar);paintSendState()}
/* filter state per screen */
const filterState=new Map();
const refreshFilters=()=>{for(const s of $$('.screen')){const fl=$('.fl',s);if(!fl)continue;const fs=$$('.f[id]',fl);const active=filterState.get(s)||'all';
 const counts={all:fs.length,open:fs.filter(f=>!fb.verdicts[f.id]).length,high:fs.filter(f=>f.dataset.sev==='high').length,approved:fs.filter(f=>fb.verdicts[f.id]?.decision==='approve').length,denied:fs.filter(f=>fb.verdicts[f.id]?.decision==='deny').length};
 const bar=$('.triage-bar',s);if(bar)for(const b of $$('button[data-flt]',bar)){const k=b.dataset.flt;b.setAttribute('aria-pressed',String(k===active));const c=$('.cnt',b);if(c)c.textContent=String(counts[k]??0)}
 let vis=0;for(const f of fs){const v=fb.verdicts[f.id]?.decision;const show=active==='all'||(active==='open'&&!v)||(active==='high'&&f.dataset.sev==='high')||(active==='approved'&&v==='approve')||(active==='denied'&&v==='deny');f.classList.toggle('hidden-by-filter',!show);if(show)vis++}
 let emp=$('.filter-empty',s);if(!vis&&fs.length){if(!emp){emp=el('div',{class:'filter-empty'},el('span',{text:'No findings match this filter.'}),el('button',{type:'button',text:'Show all',onclick:()=>{filterState.set(s,'all');refreshFilters()}}));fl.after(emp)}emp.hidden=false}else if(emp)emp.hidden=true}};
const summary=()=>{const allF=$$('.f[id]'),total=allF.length,v=Object.values(fb.verdicts),a=v.filter(x=>x.decision==='approve').length,d=v.filter(x=>x.decision==='deny').length,m=fb.marks.length;const s=yours.lastChild;s.textContent='';
 const meta=$('.fb-bar .fb-meta');if(meta)meta.textContent=isSidecar?(a+'✓ '+d+'✕ '+m+'U'):'';
 const pOk=$('.fb-bar .p-ok'),pNo=$('.fb-bar .p-no');if(pOk&&pNo&&total){pOk.style.width=(a/total*100)+'%';pNo.style.width=(d/total*100)+'%'}
 const sb=$('.fb-bar button.pri');if(sb){const n=a+d+m;sb.textContent=(isSidecar?'Send feedback':'Send feedback to Loupe')+(n?' ('+n+')':'')}
 if(a+d+m)s.append([a&&a+' approved',d&&d+' denied',m&&m+' mark'+(m===1?'':'s')+' of yours'].filter(Boolean).join(', ')+'. ');
 if(edit)s.append(el('span',{class:'hint',text:'Press A to mark up a screenshot. '}),el('span',{class:'st'}));
 else{if(!(a+d+m)){s.textContent='';s.append(el('span',{class:'hint',text:'To approve or deny findings and mark up the screenshots, open this run in the gallery: '}),el('code',{text:cfg.cmd}));return}s.append(el('span',{class:'hint',text:'Read-only here; to change it, open the gallery: '}),el('code',{text:cfg.cmd}));if(a+d+m){const u=URL.createObjectURL(new Blob([JSON.stringify(fb,null,2)],{type:'application/json'}));s.append(el('span',{class:'hint',text:' · '}),el('a',{href:u,download:'feedback.json',text:'Download feedback.json'}))}}
 refreshFilters()};
/* verdicts */
const paint=(f)=>{const v=fb.verdicts[f.id];const st=document.querySelector('tr[data-id="'+CSS.escape(f.id)+'"] td.st');if(st){st.dataset.orig??=st.textContent;st.textContent=v?(v.decision==='approve'?'approved':'denied'):st.dataset.orig}f.classList.toggle('approved',v?.decision==='approve');f.classList.toggle('denied',v?.decision==='deny');const box=$('.vd',f);if(!box)return;
 if(!edit){box.textContent='';if(v)box.append(el('span',{class:'vk '+v.decision,text:v.decision==='approve'?'Approved':'Denied'}),v.note?el('span',{class:'vn',text:v.note}):'');box.hidden=!v;return}
 $$('button[data-v]',box).forEach(b=>b.setAttribute('aria-pressed',String(v?.decision===b.dataset.v)));const n=$('.vn',box);n.hidden=!v;if(v&&document.activeElement!==n)n.value=v.note||''};
const setVerdict=(f,decision)=>{const cur=fb.verdicts[f.id];if(cur&&cur.decision===decision){delete fb.verdicts[f.id];toast('Cleared '+f.id)}else{fb.verdicts[f.id]={decision,note:cur?.note||'',at:now()};toast((decision==='approve'?'Approved ':'Denied ')+f.id)}paint(f);summary();save()};
for(const f of $$('.f[id]')){const box=el('div',{class:'vd'});$('.fb',f).append(box);
 if(edit){const hasMk=!!document.querySelector('.mk[data-id="'+CSS.escape(f.id)+'"]');
  box.append(el('button',{type:'button','data-v':'approve',text:isSidecar?'✓ Approve':'Approve'}),el('button',{type:'button','data-v':'deny',text:isSidecar?'✕ Deny':'Deny'}),el('input',{class:'vn',type:'text',placeholder:'Add a note (optional)','aria-label':'Note on '+f.id,maxlength:'2000'}),isSidecar&&hasMk?el('button',{type:'button',class:'loc-btn',title:'Locate on screenshot',text:'⌖ Locate',onclick:()=>{const mk=document.querySelector('.mk[data-id="'+CSS.escape(f.id)+'"]');if(mk){mk.scrollIntoView({behavior:'smooth',block:'center'});mk.classList.add('on');setTimeout(()=>mk.classList.remove('on'),1400)}}}):'');
  box.addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(!b)return;setVerdict(f,b.dataset.v)});
  const vn=$('.vn',box);vn.addEventListener('focus',()=>{window.loupeBusy=true});vn.addEventListener('blur',()=>{window.loupeBusy=false});
  vn.addEventListener('input',e=>{const v=fb.verdicts[f.id];if(v){v.note=e.target.value;v.at=now();save()}})}
 paint(f)}
/* clickable component chips */
for(const c of $$('.comp')){const file=c.title.trim();if(file&&file.includes('/')){c.classList.add('clickable');c.title='Open or copy '+file;c.addEventListener('click',async()=>{if(window.sidecar?.ui?.toggleAuxPane){try{window.sidecar.ui.toggleAuxPane({tabType:'fileView',uri:file});return}catch{}}try{await navigator.clipboard.writeText(file);toast('Copied '+file)}catch{}})}}
/* clickable screenshot hotspots (.mk) → focus & scroll to finding */
let focusedF=null;
const focusFinding=(f,scroll=true)=>{if(focusedF)focusedF.classList.remove('focused');focusedF=f;if(!f)return;f.classList.add('focused');if(scroll)f.scrollIntoView({behavior:'smooth',block:'center'});f.dispatchEvent(new Event('mouseenter'))};
for(const mk of $$('.mk[data-id]')){const target=document.getElementById(mk.dataset.id);if(target){const title=$('h4',target)?.textContent||'';mk.title=mk.dataset.id+(title?' — '+title:'');mk.addEventListener('click',e=>{if(document.body.classList.contains('annotating'))return;e.preventDefault();e.stopPropagation();const s=target.closest('.screen');if(s&&target.classList.contains('hidden-by-filter')){filterState.set(s,'all');refreshFilters()}focusFinding(target,true)})}}
/* filter bar + bulk actions, per screen */
for(const s of $$('.screen')){const fl=$('.fl',s);const h=fl?.previousElementSibling;if(!h||!fl)continue;const fs=$$('.f[id]',s);
 if(fs.length>1){const tbar=el('div',{class:'triage-bar',role:'group','aria-label':'Filter findings'},...[['all','All'],['open','Open'],['high','High'],['approved','Approved'],['denied','Denied']].map(([k,lbl])=>el('button',{type:'button','data-flt':k,'aria-pressed':String(k==='all'),onclick:()=>{filterState.set(s,k);refreshFilters()}},lbl,el('span',{class:'cnt',text:'0'}))));fl.before(tbar)}
 if(edit){const bulk=(sevs,d)=>()=>{let n=0;fs.filter(f=>sevs.includes(f.dataset.sev)).forEach(f=>{fb.verdicts[f.id]={decision:d,note:fb.verdicts[f.id]?.note||'',at:now()};paint(f);n++});summary();save();toast((d==='approve'?'Approved ':'Denied ')+n+' finding'+(n===1?'':'s'))};
  const has=(v)=>fs.some(f=>f.dataset.sev===v);const opts=[];if(has('high'))opts.push(['Approve all high',bulk(['high'],'approve')]);if(has('high')||has('medium'))opts.push(['Approve high + medium',bulk(['high','medium'],'approve')]);if(has('low'))opts.push(['Deny all low',bulk(['low'],'deny')]);
  if(opts.length){h.classList.add('withbulk');h.append(el('span',{class:'bulk'},...opts.map(([t,fn])=>el('button',{type:'button',onclick:fn,text:t}))))}}}
/* marks on screenshots */
const figs=()=>$$('figure[data-rel]');
const figFor=(m)=>figs().find(g=>g.dataset.rel===m.image&&g.closest('.viewer'))||figs().find(g=>g.dataset.rel===m.image);
const dims=(g)=>{const i=$('img',g);return{w:Number(i.getAttribute('width'))||i.naturalWidth||1,h:Number(i.getAttribute('height'))||i.naturalHeight||1}};
const pct=(b,d)=>'left:'+(b.x/d.w*100)+'%;top:'+(b.y/d.h*100)+'%;width:'+(b.w/d.w*100)+'%;height:'+(b.h/d.h*100)+'%';
const drawMarks=()=>{$$('.um').forEach(x=>x.remove());for(const m of fb.marks){for(const g of figs().filter(g=>g.dataset.rel===m.image)){const a=$('.shot',g);const u=el('span',{class:'um k-'+m.kind,style:pct(m.box,dims(g)),'data-u':m.id,title:m.id+' · '+m.kind+' — '+m.note},el('b',{text:m.id}));if(edit&&g.closest('.viewer .row'))u.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();pop(g,m)});a.append(u)}}
 for(const s of $$('.screen')){const host=$('.yours-list',s);if(!host)continue;const mine=fb.marks.filter(m=>m.screen===s.dataset.screen);host.textContent='';if(!mine.length)continue;
  host.append(el('h3',{text:'Your marks'}),el('ol',{class:'ul'},...mine.map(m=>el('li',{'data-u':m.id,onmouseenter:()=>hlU(m.id,true),onmouseleave:()=>hlU(m.id,false)},el('span',{class:'uid',text:m.id}),el('span',{class:'uk',text:m.kind}),el('span',{class:'un',text:m.note}),edit?el('span',{class:'ua'},el('button',{type:'button',text:'Edit',onclick:()=>{const g=figFor(m);if(g)pop(g,m)}}),el('button',{type:'button',text:'Delete',onclick:()=>{fb.marks=fb.marks.filter(x=>x!==m);drawMarks();summary();save();toast('Deleted '+m.id)}})):''))))}};
const hlU=(id,on)=>$$('.um[data-u="'+id+'"]').forEach(u=>u.classList.toggle('on',on));
/* the popover */
let open=null,popBack=null;const closePop=(keep)=>{const back=popBack;open?.remove();open=null;popBack=null;window.loupeBusy=false;if(keep!==true)$$('.um.draft').forEach(x=>x.remove());if(back?.isConnected)back.focus({preventScroll:true})};
const pop=(g,m,isNew)=>{closePop(true);window.loupeBusy=true;const a=$('.shot',g),r=a.getBoundingClientRect(),d=dims(g);let kind=m.kind||'issue';
 popBack=document.activeElement instanceof HTMLElement?document.activeElement:null;
 const ta=el('textarea',{placeholder:'What should change here — or what should stay?','aria-label':'Your note',maxlength:'2000',required:''});ta.value=m.note||'';
 const seg=el('div',{class:'seg',role:'radiogroup','aria-label':'Kind'},...KINDS.map(k=>el('button',{type:'button',role:'radio','aria-checked':String(k===kind),text:k,onclick:(e)=>{kind=k;$$('button',seg).forEach(b=>b.setAttribute('aria-checked',String(b===e.target)))}})));
 const ok=()=>{const note=ta.value.trim();if(!note){ta.focus();ta.classList.add('need');return}m.note=note;m.kind=kind;m.at=now();if(isNew)fb.marks.push(m);closePop();drawMarks();summary();save();toast((isNew?'Added ':'Updated ')+m.id)};
 const p=el('div',{class:'pop',role:'dialog','aria-label':isNew?'New mark':'Edit '+m.id},el('div',{class:'ph'},el('span',{text:isNew?'New mark':m.id}),el('button',{type:'button',class:'pc','aria-label':'Close note',title:'Close',onclick:()=>closePop()},icon('M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5'))),ta,seg,el('div',{class:'pa'},el('button',{type:'button',class:'pri',text:'Save',onclick:ok}),el('button',{type:'button',text:'Cancel',onclick:closePop}),isNew?'':el('button',{type:'button',class:'del',text:'Delete',onclick:()=>{fb.marks=fb.marks.filter(x=>x!==m);closePop();drawMarks();summary();save();toast('Deleted '+m.id)}})));
 p.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closePop()}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))ok()});
 document.body.append(p);const bx=r.left+m.box.x/d.w*r.width,by=r.top+(m.box.y+m.box.h)/d.h*r.height;const w=p.offsetWidth,bottom=isSidecar?Math.max(96,($('.fb-bar')?.offsetHeight||0)+12):12;
 p.style.left=Math.max(12,Math.min(bx+scrollX,scrollX+document.documentElement.clientWidth-w-12))+'px';p.style.top=(Math.max(12,Math.min(by+8,innerHeight-p.offsetHeight-bottom))+scrollY)+'px';open=p;ta.focus()};
if(edit){
 const toggle=(on)=>{document.body.classList.toggle('annotating',on);$$('.ann').forEach(b=>b.setAttribute('aria-pressed',String(on)));if(!on)closePop()};
 for(const s of $$('.screen')){const hd=$('header',s),v=$('.viewer',s);if(hd&&$('.viewer .row',s)){const annBtn=el('button',{type:'button',class:'ann','aria-pressed':'false',title:'Drag on a screenshot to mark it (A)',onclick:()=>toggle(!document.body.classList.contains('annotating'))},'Annotate ',el('kbd',{text:'A'}));if(!isSidecar)hd.append(annBtn);if(v){let zoom=1;const zoomValue=el('output',{'aria-label':'Zoom level',text:'100%'}),zoomOut=el('button',{type:'button','aria-label':'Zoom out',title:'Zoom out (-)'},icon('M6.5 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3.5 10.5 1.8 12.2M4.5 6.5h4')),zoomIn=el('button',{type:'button','aria-label':'Zoom in',title:'Zoom in (+)'},icon('M6.5 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3.5 10.5 1.8 12.2M4.5 6.5h4M6.5 4.5v4')),zoomFit=el('button',{type:'button',class:'fit',title:'Fit the preview (0)',text:'Fit'}),paintZoom=(n)=>{zoom=Math.max(1,Math.min(4,Math.round(n*100)/100));v.style.setProperty('--shot-zoom',String(zoom));v.classList.toggle('zoomed',zoom>1);zoomValue.textContent=Math.round(zoom*100)+'%';zoomOut.disabled=zoom<=1;zoomIn.disabled=zoom>=4;zoomFit.disabled=zoom===1;v.setAttribute('data-zoom',String(Math.round(zoom*100)))},zoomBy=(n)=>paintZoom(n==='fit'?1:zoom*n);zoomOut.addEventListener('click',()=>zoomBy(.8));zoomIn.addEventListener('click',()=>zoomBy(1.25));zoomFit.addEventListener('click',()=>zoomBy('fit'));paintZoom(1);v.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.002))},{passive:false});v.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey){if(!/^[+=0-]$/.test(e.key))return}else if(!/^[+=0-]$/.test(e.key))return;e.preventDefault();e.stopPropagation();e.key==='0'?zoomBy('fit'):zoomBy(e.key==='-'?.8:1.25)});const pinBtn=el('button',{type:'button','aria-pressed':'false',text:'Pin',title:'Pin screenshot while scrolling findings',onclick:()=>{const on=v.classList.toggle('pinned');pinBtn.setAttribute('aria-pressed',String(on))}});const lbBtn=el('button',{type:'button','aria-label':'Open full-screen lightbox',title:'Open full-screen lightbox',onclick:()=>{const a=$('.row a.shot',v);if(a)a.click()}},icon('M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10'));v.prepend(el('div',{class:'ann-banner'},el('span',{text:'Annotation mode — drag anywhere on the screenshot to pin a note'}),el('button',{type:'button',text:'Done (Esc)',onclick:()=>toggle(false)})),el('div',{class:'shot-tools'},el('span',{class:'seg-z zoom-controls',role:'group','aria-label':'Preview zoom'},zoomOut,zoomValue,zoomIn,zoomFit),el('span',{class:'seg-z'},isSidecar?pinBtn:'',lbBtn,isSidecar?annBtn:'')))}}}
 /* interactive before/after wipe slider */
 for(const sub of $$('.sub')){const imgs=$$('.row figure img',sub);if(imgs.length===2&&imgs[0].src&&imgs[1].src&&/before/i.test(sub.textContent)){const wipe=el('div',{class:'ba-wipe',style:'--pos:50%'},el('img',{src:imgs[0].src,alt:'Before'}),el('div',{class:'ba-after'},el('img',{src:imgs[1].src,alt:'After'})),el('span',{class:'ba-lbl l',text:'Before'}),el('span',{class:'ba-lbl r',text:'After'}),el('span',{class:'ba-line'}),el('span',{class:'ba-knob',text:'⇄'}),el('input',{type:'range',min:'0',max:'100',value:'50','aria-label':'Compare before and after',oninput:(e)=>wipe.style.setProperty('--pos',e.target.value+'%')}));$('.row',sub)?.replaceWith(wipe)}}
 /* Cmd+K command palette */
 const cmdk=el('dialog',{class:'cmdk','aria-label':'Command palette'});
 const cmdHead=el('div',{class:'cmdk-head'},el('h3',{text:'Command palette'}),el('button',{type:'button','aria-label':'Close command palette',title:'Close',onclick:()=>cmdk.close()},icon('M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5')));
 const cmdIn=el('input',{class:'cmdk-in',type:'text',placeholder:'Jump to finding or action…'});
 const cmdList=el('ul',{class:'cmdk-list'});
 cmdk.append(cmdHead,cmdIn,cmdList);cmdk.addEventListener('click',e=>{if(e.target===cmdk)cmdk.close()});document.body.append(cmdk);
 const buildCmds=()=>{const items=[
  {label:'Toggle Annotate mode',tag:'A',run:()=>toggle(!document.body.classList.contains('annotating'))},
  {label:'Send feedback to Loupe',tag:'Ctrl+Enter',run:doSend},
  {label:'Copy reply summary',tag:'Copy',run:async()=>{try{await navigator.clipboard.writeText(replyText());toast('Copied reply')}catch{}}},
  {label:'Keyboard shortcuts',tag:'?',run:()=>kbDlg.showModal()},
 ];for(const f of $$('.f[id]'))items.push({label:f.id+' — '+($('h4',f)?.textContent||''),tag:f.dataset.sev||'',run:()=>{const s=f.closest('.screen');if(s&&f.classList.contains('hidden-by-filter')){filterState.set(s,'all');refreshFilters()}focusFinding(f,true)}});return items};
 const renderCmds=(q='')=>{const ql=q.trim().toLowerCase();const hits=buildCmds().filter(x=>!ql||x.label.toLowerCase().includes(ql)||x.tag.toLowerCase().includes(ql));cmdList.textContent='';hits.slice(0,12).forEach((it,i)=>{const b=el('button',{type:'button',class:i===0?'sel':'',onclick:()=>{cmdk.close();it.run()}},el('span',{text:it.label}),el('span',{class:'cmdk-tag',text:it.tag}));cmdList.append(el('li',{},b))})};
 cmdIn.addEventListener('input',()=>renderCmds(cmdIn.value));
 cmdIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('button.sel',cmdList)?.click()}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const bs=$$('button',cmdList);if(!bs.length)return;const i=bs.findIndex(b=>b.classList.contains('sel'));bs[i]?.classList.remove('sel');bs[(i+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length].classList.add('sel')}});
 addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(cmdk.open){cmdk.close()}else{cmdIn.value='';renderCmds('');cmdk.showModal();cmdIn.focus()}return}
  if(e.target.closest('input,textarea,[contenteditable]'))return;
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();doSend();return}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='a'||e.key==='A'){toggle(!document.body.classList.contains('annotating'))}
  else if(e.key==='Escape'&&!open){toggle(false);if(kbDlg.open)kbDlg.close();if(cmdk.open)cmdk.close()}
  else if(e.key==='?'){kbDlg.open?kbDlg.close():kbDlg.showModal()}
  else if(e.key==='j'||e.key==='J'||e.key==='k'||e.key==='K'){const vis=$$('.f[id]:not(.hidden-by-filter)');if(!vis.length)return;const idx=focusedF?vis.indexOf(focusedF):-1;const next=e.key==='j'||e.key==='J'?vis[(idx+1)%vis.length]:vis[(idx-1+vis.length)%vis.length];focusFinding(next,true)}
  else if((e.key==='y'||e.key==='Y')&&focusedF){setVerdict(focusedF,'approve')}
  else if((e.key==='n'||e.key==='N')&&focusedF){setVerdict(focusedF,'deny')}});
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

/** Look again now, on every page that is served. What it does is up to the page. */
export const REFRESH =
  '<button type="button" class="again" id="refresh" title="Refresh" aria-label="Refresh"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 8a5.2 5.2 0 1 1-1.6-3.8M13.2 2v2.9h-2.9"/></svg></button>'
const RELOAD = `<script>document.getElementById('refresh').onclick=(e)=>{const b=e.currentTarget;b.setAttribute('aria-busy','true');(function go(){if(window.loupeBusy)return setTimeout(go,150);sessionStorage.setItem('loupe-y',String(scrollY));location.reload()})()}</script>`

export interface BrandBarOptions {
  crumb?: string
  nav?: string
  end?: string
}

/** The header every page has: where one is, the places to go, and what there is to say. */
export const brandBar = ({ crumb = '', nav = '', end = '' }: BrandBarOptions = {}): string =>
  `<div class="brand"><span class="lead">${LOGO}<b>Loupe</b>${crumb ? `<span class="sep">/</span>${crumb}` : ''}</span>${nav ? `<nav aria-label="Loupe">${nav}</nav>` : ''}<span class="end">${end}</span></div>
<script>addEventListener('DOMContentLoaded',()=>{${TIPS_JS}})</script>
`

export interface ShellOptions {
  live?: boolean
  crumb?: string
  nav?: string
  tail?: string
  sidecar?: boolean
}

/** A whole page: brand line, body, optional live reload. Shared with gallery.mjs. */
export function shell(
  title: string,
  body: string,
  { live = false, crumb = '', nav = '', tail = '', sidecar = false }: ShellOptions = {},
): string {
  const bar = brandBar({ crumb, nav, end: live ? REFRESH : '' })
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark">${WHOLE}<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${ICON}<style>${CSS}</style></head><body${sidecar ? ' class="sidecar"' : ''}>${sidecar ? '' : bar}<div class="wrap">${sidecar ? bar : ''}
<main>${body}</main>
</div>${PAGE_JS}${tail}${live ? LIVE + RELOAD : ''}<i id="page-end" hidden></i></body></html>`
}

// ---------------------------------------------------------------- where the run is

/** The pipeline, in order: id, label, what it does, what it asks you (null = asks nothing). */
export const STAGES: ReadonlyArray<readonly [string, string, string, string | null]> = [
  ['onboard', 'Onboard', 'learning the project — the task, the screens, the feel you want', 'about the task, the screens and the feel you want'],
  ['discover', 'Discover', 'finding the screens and states in scope', 'to confirm the screens and states in scope'],
  ['review', 'Review', 'capturing every screen at desktop and mobile, in each state', null],
  ['critique', 'Critique', 'judging each capture on nine axes and marking the shots', null],
  ['summary', 'Summary', 'building the report and this gallery', null],
  ['elicit', 'Elicit', 'waiting on you: which findings to fix, which direction to take', 'which findings to fix and which direction to take'],
  ['fix', 'Fix', 'applying what you approved, re-capturing until the screens are clean', null],
  ['handoff', 'Handoff', 'writing it up for the people who own the code', 'how you want the hand-off delivered'],
]

/** Where a review stands, for someone who doesn't know the stages. */
const STANDING: Record<string, string> = {
  onboard: 'getting to know the project',
  discover: 'finding the screens',
  review: 'taking pictures',
  critique: 'looking for problems',
  summary: 'being written up',
  elicit: 'waiting for your answers',
  fix: 'being fixed',
  handoff: 'being handed over',
}

/** Tips by id (docs/summary-format.md §0): the one last shown is repeated quietly under the stepper. */
export const TIPS: Record<string, string> = {
  'onboard.auto': 'Say "just do it" any time and Loupe infers the brief and works without stopping.',
  'onboard.refs': 'Add one later with /loupe:add-reference <url or image>.',
  'discover.attach': "Paste a link or image with any request to use it as this run's reference.",
  'discover.narrow': 'Name a part ("Settings › Keys") to keep a run short.',
  'review.watch': "Shots appear in the gallery as they're taken.",
  'review.stories': 'Stories for disabled, loading and error states let Loupe capture them too.',
  'critique.system': '/loupe:learn-system makes findings cite your own tokens.',
  'summary.explain': '/loupe:explain F3 shows the component behind a finding — file, props, call sites.',
  'summary.rubric': "Each id (L2, D7) is a check in Loupe's rubric, so runs judge the same way.",
  'elicit.ids': 'Answer by id: "fix F1–F4, skip F7".',
  'elicit.remember': 'Say "always" or "never" and Loupe will remember it for next time.',
  'fix.verify': 'After your own changes, /loupe:verify compares with this run.',
  'handoff.replies': 'Owners can reply "1a, 2b"; Loupe reads the answers into decisions next run.',
}

const stageId = (s: unknown): string => {
  const v = String(s ?? '')
    .toLowerCase()
    .replace(/^(loupe:)?stage-/, '')
    .trim()
  const aliases: Record<string, string> = { discovery: 'discover', onboarding: 'onboard', 'hand-off': 'handoff' }
  return aliases[v] ?? v
}

export interface ProgressStep {
  id: string
  label: string
  does: string
  asks: string | null
  status: string
  note: string
}

export interface ProgressResult {
  list: ProgressStep[]
  now: ProgressStep | null
  finished: boolean
  standing: string
  nowLine: string
  next: string
}

/**
 * Where a run is: the run's steps (its plan from run.json, else all eight), each with a
 * status, the current one, and the "now" / "next" lines. Inferred from what exists when
 * run.json says nothing.
 */
export function progress(run: RunMeta | null | undefined = {}, data: FindingsDoc | null = null): ProgressResult {
  const r: RunMeta = run ?? {}
  // A step is named by `name`; `id` is accepted too (workers have written it — validate warns).
  const rawSteps: RunStepInput[] = Array.isArray(r.steps) ? (r.steps as RunStepInput[]) : []
  const planned: Array<[string, RunStepInput]> = rawSteps
    .map((s): [string, RunStepInput] => [stageId(s?.name ?? s?.id), s ?? {}])
    .filter(([id]) => STAGES.some(([x]) => x === id))
  const steps = new Map<string, RunStepInput>(planned)
  const order = STAGES.filter(([id]) => !steps.size || steps.has(id))
  const ids = order.map(([id]) => id)
  const stage = stageId(r.stage)
  let current: string | undefined = ids.includes(stage)
    ? stage
    : [...steps].find(([, s]) => s.status === 'running')?.[0]
  if ((!current || !ids.includes(current)) && stage !== 'done') {
    const fixed = (data?.findings ?? []).some((f) => f.status === 'fixed')
    current = steps.size
      ? [...steps].find(([, s]) => s.status === 'pending')?.[0]
      : data
        ? fixed
          ? 'fix'
          : 'summary'
        : 'review'
  }
  const at = current && ids.includes(current) ? ids.indexOf(current) : ids.length
  const list: ProgressStep[] = order.map(([id, label, does, asks], i) => {
    const s = steps.get(id)
    let status = String(s?.status ?? (i < at ? 'done' : i === at ? 'running' : 'pending'))
    if (!s && r.autonomous && id === 'elicit') status = 'skipped'
    return { id, label, does, asks: r.autonomous ? null : asks, status, note: String(s?.note ?? '') }
  })
  const finished = at >= list.length || list.every((s) => s.status === 'done' || s.status === 'skipped')
  const now = finished ? null : list[at]
  const ahead = finished ? [] : list.slice(at + 1).filter((s) => s.status !== 'done' && s.status !== 'skipped')
  const ask = ahead.findIndex((s) => s.asks)
  let next: string
  if (finished) next = 'nothing — this run is complete.'
  else if (ask === 0) next = `${ahead[0].label} — you'll be asked ${ahead[0].asks}.`
  else if (ask > 0) next = `${ahead.slice(0, ask).map((s) => s.label).join(', ')}, then you'll be asked ${ahead[ask].asks}.`
  else if (ahead.length) next = `${ahead.map((s) => s.label).join(', ')} — nothing more to answer.`
  else next = 'nothing more to answer — this is the last step.'
  return {
    list,
    now,
    finished,
    standing: finished ? 'done' : STANDING[now!.id] ?? '',
    nowLine: finished ? 'done.' : `${now!.label} — ${now!.note || now!.does}`,
    next,
  }
}

/** The step indicator with its "now" and "next" lines (and any extra lines). Shared with gallery.mjs. */
export function stepper(run: RunMeta | null | undefined, data: FindingsDoc | null = null, extra = ''): string {
  const p = progress(run, data)
  const items = p.list
    .map((s) => {
      const cls = s === p.now ? 'now' : s.status === 'done' ? 'done' : s.status === 'skipped' ? 'skipped' : ''
      const note = s.status === 'skipped' ? s.note || 'skipped' : s.note
      return `<li class="${cls}"${cls === 'now' ? ' aria-current="step"' : ''} title="${esc(note || s.does)}">${esc(s.label)}${note ? `<small>${esc(note)}</small>` : ''}</li>`
    })
    .join('')
  const rawTips = run?.tips
  const tipId = (Array.isArray(rawTips) ? rawTips : []).filter((t): t is string => typeof t === 'string' && Boolean(TIPS[t])).at(-1)
  const tip =
    tipId && !run?.autonomous
      ? `<p class="tip"><span>Tip</span><span>${esc(TIPS[tipId])}</span></p>`
      : ''
  // Whose turn it is matters then, not how it got there.
  if (p.now?.id === 'elicit' || p.finished) {
    return `<section class="guide turn" aria-label="Where this run is"><div class="lines"><p class="say"><b>${p.finished ? 'Done' : 'Your turn'}</b><span class="now-l">${p.finished ? 'This review is finished.' : 'Approve or deny what was found, then send.'}</span></p>${extra}${tip}</div></section>`
  }
  return `<section class="guide" aria-label="Where this run is"><ol class="steps" style="--n:${p.list.length}">${items}</ol>
<div class="lines"><p><span>Now</span><span class="now-l">${esc(p.nowLine.replaceAll(' · ', ', '))}</span></p><p><span>Next</span><span>${esc(p.next)}</span></p>${extra}${tip}</div></section>`
}

// ---------------------------------------------------------------- the report

export interface HealthRow {
  k: string
  v: string
  w?: string
  title?: string
  where: string
  quiet?: boolean
}

/** Failed requests, sockets, exceptions and console errors from <run>/health-*.json, one row each. */
export function healthOf(dir: string): HealthRow[] {
  let files: string[] = []
  try {
    files = readdirSync(dir).filter((f) => /^health(-.*)?\.json$/.test(f)).sort()
  } catch {}
  const pathOf = (u: unknown): string => {
    try {
      const x = new URL(String(u))
      return x.pathname + (/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(x.host) ? '' : ` on ${x.host}`)
    } catch {
      return String(u ?? '')
    }
  }
  const rows: HealthRow[] = []
  for (const f of files) {
    const h = readJson<HealthDoc>(join(dir, f))
    if (!h) continue
    const where = f.replace(/^health-?/, '').replace(/\.json$/, '').replace(/-c(\d+)$/, ', after cycle $1')
    for (const r of h.failed ?? []) {
      rows.push({
        k: r.status ? String(r.status) : 'failed',
        v: `${r.method ?? 'GET'} ${pathOf(r.url)}`,
        w: [r.error, r.blocked].filter(Boolean).join(', '),
        title: r.url,
        where,
      })
    }
    for (const e of h.exceptions ?? []) rows.push({ k: 'exception', v: String(e), where })
    for (const e of h.consoleErrors ?? []) rows.push({ k: 'console', v: String(e), where })
    for (const s of h.sockets ?? []) rows.push({ k: 'socket', v: s.event ?? 'closed', w: s.error, where })
    for (const s of h.slow ?? []) {
      rows.push({
        k: 'slow',
        v: `${s.method ?? 'GET'} ${pathOf(s.url)}`,
        w: `${s.seconds} s`,
        title: s.url,
        where,
        quiet: true,
      })
    }
  }
  return rows
}

export interface FitCell {
  fit: number | null
  controls: number | null
  tooltips: number | null
  notes: string[]
}

export interface FitsResult {
  sizes: string[]
  viewports: Record<string, string>
  cells: Record<string, Record<string, FitCell>>
  line: string
}

/**
 * The per-size checks Review wrote: <run>/fit-, controls- and tooltips-<screen-id>-<w>.json.
 * Returns { sizes: [key…] widest-first per width, cells: { <screen-id>: { <key>: { fit, controls, tooltips, notes } } }, line }
 * where each count is the high and medium issues in that file (null when the file is missing).
 */
export function fitsOf(dir: string, screenIds: string[] = []): FitsResult {
  let files: string[] = []
  try {
    files = readdirSync(dir).filter((f) => /^(fit|controls|tooltips)-.+-\d+(x\d+)?\.json$/.test(f))
  } catch {}
  const cells: Record<string, Record<string, FitCell>> = {}
  const sizes = new Map<string, string>()
  // The longest screen id that prefixes the name wins, so "settings-keys" isn't read as "settings".
  const ids = [...screenIds].sort((a, b) => String(b).length - String(a).length)
  for (const f of files) {
    const m = /^(fit|controls|tooltips)-(.+)-(\d+(?:x\d+)?)\.json$/.exec(f)
    if (!m) continue
    const kind = m[1] as 'fit' | 'controls' | 'tooltips'
    const known = ids.find(
      (id) => f.startsWith(`${kind}-${id}-`) && /^\d+(x\d+)?\.json$/.test(f.slice(`${kind}-${id}-`.length)),
    )
    const screen = known ?? m[2]
    const sizeKey = known ? f.slice(`${kind}-${known}-`.length, -5) : m[3]
    const j = readJson<FitFileDoc>(join(dir, f))
    if (!j) continue
    const list: FitItem[] = kind === 'controls' ? j.failures ?? [] : j.findings ?? []
    const serious = list.filter((x) => x.severity === 'high' || x.severity === 'medium')
    const cell = ((cells[screen] ??= {})[sizeKey] ??= { fit: null, controls: null, tooltips: null, notes: [] })
    cell[kind] = serious.length
    for (const x of serious.slice(0, 6)) {
      cell.notes.push(`${kind}: ${x.check ?? x.kind} ${x.name ? `on ${String(x.name).slice(0, 40)}` : ''}`.trim())
    }
    sizes.set(sizeKey, j.viewport ?? sizeKey)
  }
  const order = [...sizes.keys()].sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || (b.includes('x') ? -1 : 1))
  const total = (k: string): number =>
    Object.values(cells).reduce(
      (n, c) => n + (c[k] ? (c[k].fit ?? 0) + (c[k].controls ?? 0) + (c[k].tooltips ?? 0) : 0),
      0,
    )
  const line = order
    .map((k) => {
      const n = total(k)
      return `${k}: ${n ? `${n} issue${n === 1 ? '' : 's'}` : 'clean'}`
    })
    .join(', ')
  return { sizes: order, viewports: Object.fromEntries(sizes), cells, line }
}

export interface RenderReportOptions {
  out?: string
  live?: boolean
  url?: (abs: string) => string | null
  data?: FindingsDoc
  nav?: string
  feedback?: string | null
  sidecar?: boolean
  board?: ((screen: ScreenEntry) => string | null) | null
}

interface ScreenImage {
  abs: string
  src: string | null
  vw: number
  part: string
  marked: boolean
  size: PngDimensions | null
  alt?: string
  cycle?: number
}

interface MarkBoxEntry {
  id: string | number
  x: number
  y: number
  w: number
  h: number
}

/**
 * The report for a findings file, as HTML.
 *   out   where the page will live (image paths are made relative to it)
 *   live  add the gallery's auto-refresh
 *   url   (absolute file path) → href, for pages served elsewhere (the gallery); null hides the image
 *   data  the parsed findings, when the caller already has them
 *   nav   extra links for the top bar (the gallery's)
 *   board  where a screen is on the app board: (screen) => URL or null (the gallery)
 *   feedback  URL to POST the user's feedback to (the gallery); without it, feedback.json is shown read-only
 */
export function renderReport(
  file: string,
  { out, live = false, url, data, nav = '', feedback = null, sidecar = false, board = null }: RenderReportOptions = {},
): string {
  const doc = data ?? loadFindings(file)
  const dir = dirname(resolve(file))
  const outPath = out ?? join(dir, 'report.html')
  const href = url ?? ((abs: string) => relative(dirname(resolve(outPath)), abs).replaceAll('\\', '/'))
  const findings: ReportFinding[] = (doc.findings ?? []) as ReportFinding[]
  const screens: ReportScreen[] = (doc.screens ?? []) as ReportScreen[]
  const SEV = ['high', 'medium', 'low'] as const
  const sevRank = (f: ReportFinding): number => {
    const idx = SEV.indexOf(f.severity)
    return idx >= 0 ? idx : 3
  }
  const count = (pred: (f: ReportFinding) => boolean): number => findings.filter(pred).length
  const ls = (d: string): string[] => (existsSync(d) ? readdirSync(d) : [])
  const shotsDir = join(dir, 'shots')
  const markedDir = join(dir, 'marked')
  const statesDir = join(dir, 'states')
  const shotFiles = ls(shotsDir)
  const markedFiles = ls(markedDir)
  const stateFiles = ls(statesDir)

  // Project root: the run folder is <root>/.loupe/runs/<run>/.
  const projectRoot = resolve(dir, '..', '..', '..')
  const run = readJson<RunMeta>(join(dir, 'run.json')) ?? {}
  const changes = readJson<ChangesDoc>(join(dir, 'changes.json'))

  const asset = (abs: string | null | undefined): string | null => (abs && existsSync(abs) ? href(abs) : null)
  const reEsc = (s: unknown): string => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const key = (abs: string): string => resolve(abs).toLowerCase()
  const screenName: Record<string, string> = Object.fromEntries(screens.map((s) => [s.id, s.name ?? s.id]))
  const str = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v))
  const shortFile = (p: unknown): string => String(p).replaceAll('\\', '/').split('/').slice(-2).join('/')
  const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`

  // Files named <screen-id>-… belong to that screen unless a longer screen id claims them.
  const ownedBy = (s: ReportScreen, f: string): boolean =>
    f.startsWith(`${s.id}-`) &&
    !screens.some((o) => o.id !== s.id && String(o.id).startsWith(`${s.id}-`) && f.startsWith(`${o.id}-`))

  // A badge box sidecar for a marked image (marked/<name>.json: [{id,x,y,w,h}] or {marks:[…]}), if one was written.
  const marksFor = (abs: string): MarkBoxEntry[] => {
    const j = readJson<MarkSidecarItem[] | { marks?: MarkSidecarItem[] }>(abs.replace(/\.png$/i, '.json'))
    const list: MarkSidecarItem[] = Array.isArray(j) ? j : Array.isArray(j?.marks) ? j.marks : []
    return list.filter(
      (m): m is MarkBoxEntry => Boolean(m && m.id != null && [m.x, m.y, m.w, m.h].every(Number.isFinite)),
    )
  }

  /** Every image of a screen: { abs, src, vw, part, marked, size } — marked versions replace their plain shots. */
  const imagesOf = (s: ReportScreen): ScreenImage[] => {
    const outImgs: ScreenImage[] = []
    const seen = new Set<string>()
    const add = (abs: string | null | undefined, vw: string | number, part: string, marked: boolean): void => {
      if (!abs || seen.has(key(abs)) || !existsSync(abs)) return
      seen.add(key(abs))
      outImgs.push({ abs, src: asset(abs), vw: Number(vw) || 0, part, marked, size: pngSize(abs) })
    }
    const plainOf = new Set<string>()
    for (const [k, rel] of Object.entries((s.shots ?? {}) as Record<string, string>)) {
      const [w, ...rest] = String(k).split('-')
      const part = rest.join(' ')
      const tries = [`${s.id}-${k}.png`, rest.length ? `${s.id}-${rest.join('-')}-${w}.png` : '', rel ? basename(rel) : ''].filter(
        Boolean,
      )
      const m = tries.map((f) => join(markedDir, f)).find((p) => markedFiles.includes(basename(p)))
      if (m) {
        add(m, w, part, true)
        if (rel) plainOf.add(key(join(dir, rel)))
      } else if (rel) {
        add(join(dir, rel), w, part, false)
      }
    }
    // Marks the shot keys didn't reach: <id>-<w>.png, <id>-<w>-s<n>.png (after scrolling), <id>-<part>-<w>.png.
    for (const f of markedFiles.filter((f) => f.endsWith('.png') && ownedBy(s, f))) {
      const rest = f.slice(String(s.id).length + 1, -4)
      let m: RegExpExecArray | null
      if ((m = /^(\d+)$/.exec(rest))) add(join(markedDir, f), m[1], '', true)
      else if ((m = /^(\d+)-s(\d+)$/.exec(rest))) add(join(markedDir, f), m[1], `scroll ${m[2]}`, true)
      else if ((m = /^(.+)-(\d+)$/.exec(rest)) && !/^c\d+$/.test(m[1])) {
        add(join(markedDir, f), m[2], m[1].replaceAll('-', ' '), true)
      }
    }
    // The first view at each width, when nothing above covered it: shots/<id>-<w>.png.
    for (const f of shotFiles) {
      const m = new RegExp(`^${reEsc(s.id)}-(\\d+)\\.png$`).exec(f)
      if (m && !outImgs.some((x) => x.vw === Number(m[1]) && !x.part)) add(join(shotsDir, f), m[1], '', false)
    }
    // Scroll positions: shots/<id>-scroll-<w>-<area>-<n>.png (the trailing n is the step, not a width).
    const scroll: Array<[number, string, number, string]> = []
    for (const f of shotFiles) {
      const m = new RegExp(`^${reEsc(s.id)}-scroll-(\\d+)-(.+)-(\\d+)\\.png$`).exec(f)
      if (m) scroll.push([Number(m[1]), m[2], Number(m[3]), f])
    }
    scroll.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]) || a[2] - b[2])
    for (const [w, area, n, f] of scroll) add(join(shotsDir, f), w, `${area.replaceAll('-', ' ')} ${n}`, false)
    return outImgs.filter((x) => !(plainOf.has(key(x.abs)) && !x.marked))
  }

  // Fix cycles re-capture as shots/<screen-id>-c<N>-<width>.png; the newest cycle is the "after".
  const after = (s: ReportScreen, width: number): { abs: string; cycle: number } | null => {
    const re = new RegExp(`^${reEsc(s.id)}-c(\\d+)-${reEsc(width)}\\.png$`)
    const hits = shotFiles
      .map((f): [string, RegExpExecArray | null] => [f, re.exec(f)])
      .filter((pair): pair is [string, RegExpExecArray] => Boolean(pair[1]))
      .sort((a, b) => Number(b[1][1]) - Number(a[1][1]))
    return hits.length ? { abs: join(shotsDir, hits[0][0]), cycle: Number(hits[0][1][1]) } : null
  }

  interface ResolvedReference {
    name: string
    source?: string
    for: string[]
    borrow: string[]
    avoid: string[]
    abs: string
    src: string
  }

  // References from run.json whose image exists, matched to screens by `for` (none = every screen).
  const references: ResolvedReference[] = (Array.isArray(run.references) ? run.references : [])
    .map((r: unknown): ReferenceInput => (typeof r === 'string' ? { slug: r } : ((r ?? {}) as ReferenceInput)))
    .map((r: ReferenceInput): ResolvedReference | null => {
      const base = r.path ?? (r.slug ? `.loupe/references/${r.slug}` : null)
      const candidates = [
        r.image,
        base && (/\.(png|jpe?g|webp)$/i.test(base) ? base : `${base}/desktop.png`),
      ].filter((p): p is string => Boolean(p))
      const abs = candidates
        .map((p) => (isAbsolute(p) ? p : join(projectRoot, p)))
        .find((p) => existsSync(p) && statSync(p).isFile())
      if (!abs) return null
      const src = asset(abs)
      if (!src) return null
      const ref = readJson<ReferenceInput>(join(dirname(abs), 'ref.json')) ?? {}
      return {
        name: r.name ?? ref.name ?? r.slug ?? 'reference',
        source: r.source ?? ref.source,
        for: r.for ?? ref.for ?? [],
        borrow: r.borrow ?? ref.borrow ?? [],
        avoid: r.avoid ?? ref.avoid ?? [],
        abs,
        src,
      }
    })
    .filter((r: ResolvedReference | null): r is ResolvedReference => Boolean(r))

  const refsFor = (s: ReportScreen): ResolvedReference[] =>
    references.filter(
      (r) =>
        !r.for.length ||
        r.for.some((t) => [s.id, s.name ?? ''].some((v) => String(v).toLowerCase().includes(String(t).toLowerCase()))),
    )

  interface ComponentStateEntry {
    name: string
    selector?: string
    shots: Array<{ abs: string; src: string | null; state: string }>
    quiet: string[]
  }

  // Component states: states/<screen-id>-<component>.json → { selector, shots, changes, noVisibleChange }.
  const statesOf = (s: ReportScreen): ComponentStateEntry[] =>
    stateFiles
      .filter((f) => f.endsWith('.json') && ownedBy(s, f))
      .map((f): ComponentStateEntry | null => {
        const j = readJson<StateFileDoc>(join(statesDir, f))
        if (!j) return null
        const name = f.slice(String(s.id).length + 1, -5)
        const rawShots: unknown[] = Array.isArray(j.shots)
          ? j.shots
          : Object.values(j.shots ?? {}).map((v) => (v && typeof v === 'object' ? v.shot : v))
        const shots = rawShots
          .filter((p): p is string => typeof p === 'string')
          .map((p): [string, string] => [
            p,
            isAbsolute(p) ? p : existsSync(join(dir, p)) ? join(dir, p) : join(statesDir, basename(p)),
          ])
          .filter(([, abs]) => existsSync(abs))
          .map(([p, abs]) => ({ abs, src: asset(abs), state: basename(p, '.png').replace(`${s.id}-${name}-`, '') }))
        // Plain :focus with nothing drawn is right when :focus-visible has it covered.
        const same: string[] = Array.isArray(j.noVisibleChange) ? j.noVisibleChange : []
        return {
          name: j.viewport ? `${name.replace(/-\d{3,}(x\d+)?$/, '')} at ${j.viewport}` : name,
          selector: j.selector,
          shots,
          quiet: same.filter((x) => x !== 'focus' || same.includes('focus-visible')),
        }
      })
      .filter((x): x is ComponentStateEntry => Boolean(x))

  // ---- pieces

  const frame = (
    im: ScreenImage,
    { cap, cls = '', marks = [] }: { cap?: string; cls?: string; marks?: MarkBoxEntry[] } = {},
  ): string => {
    const a = im.size ? im.size.w / im.size.h : 1.6
    const style = `--a:${a.toFixed(4)}${im.size ? `;max-width:${im.size.w}px` : ''}`
    const label = cap ?? ''
    const mk =
      marks.length && im.size
        ? marks
            .map(
              (m) =>
                `<span class="mk" data-id="${esc(m.id)}" style="left:${((m.x / im.size!.w) * 100).toFixed(3)}%;top:${((m.y / im.size!.h) * 100).toFixed(3)}%;width:${((m.w / im.size!.w) * 100).toFixed(3)}%;height:${((m.h / im.size!.h) * 100).toFixed(3)}%"></span>`,
            )
            .join('')
        : ''
    return `<figure class="${cls}" style="${style}" data-vw="${esc(im.vw || '')}" data-abs="${esc(key(im.abs))}" data-rel="${esc(relative(dir, im.abs).replaceAll('\\', '/'))}"><a class="shot" href="${esc(im.src)}" target="_blank" rel="noopener" data-cap="${esc(im.alt ?? label)}"><img src="${esc(im.src)}" alt="${esc(im.alt ?? label)}"${im.size ? ` width="${im.size.w}" height="${im.size.h}"` : ''} loading="lazy">${mk}</a>${label ? `<figcaption>${esc(label)}</figcaption>` : ''}</figure>`
  }
  const vwLabel = (im: ScreenImage): string =>
    [im.vw ? String(im.vw) : '', im.part].filter(Boolean).join(', ') + (im.marked ? '' : ', not marked')

  const boardOf = new Map<string, string | null>(board ? screens.map((s) => [s.id, board(s)]) : [])
  const tags = (f: ReportFinding): string => {
    const ev = f.evidence ?? {}
    const std = standardOf(f)
    const c = f.component && typeof f.component === 'object' ? f.component : f.component ? { name: String(f.component) } : null
    return [
      `<span>${esc(f.severity ?? 'unrated')}</span>`,
      ev.rubric ? `<span class="mono">${esc(ev.rubric)}</span>` : '',
      f.axis ? `<span>${esc(f.axis)}</span>` : '',
      std
        ? `<span title="${esc(std.says)}"><a href="${esc(std.url)}" target="_blank" rel="noopener">${esc(std.name)}</a></span>`
        : '',
      f.confidence ? `<span>${esc(f.confidence)}</span>` : '',
      f.viewport
        ? `<span class="mono">at ${esc([f.viewport, ...(Array.isArray(f.alsoAt) ? f.alsoAt : [])].join(', '))}</span>`
        : '',
      c && (c.name || c.file)
        ? `<span class="comp" title="${esc(c.file ?? '')}">${c.name ? `<b>&lt;${esc(c.name)}&gt;</b>` : ''}${c.file ? ` ${esc(shortFile(c.file))}` : ''}</span>`
        : '',
      f.needsDecision ? '<span class="flag">needs your decision</span>' : '',
      f.regression ? '<span class="flag reg">regression</span>' : '',
      f.status === 'fixed' || f.status === 'approved'
        ? `<span class="flag ok">${esc(f.status)}</span>`
        : f.status && f.status !== 'open'
          ? `<span>${esc(f.status)}</span>`
          : '',
      boardOf.get(f.screen) ? `<a class="on-board" href="${esc(boardOf.get(f.screen))}">See the screen in the app</a>` : '',
    ].join('')
  }

  const evidence = (f: ReportFinding): string => {
    const ev = f.evidence ?? {}
    const rows: Array<[string, string]> = []
    if (ev.measured != null && ev.measured !== '') rows.push(['Measured', esc(str(ev.measured))])
    if (ev.rule) rows.push(['Rule', esc(ev.rule)])
    if (ev.reference) rows.push(['Reference', esc(str(ev.reference))])
    if (ev.source) {
      rows.push([
        'Source',
        /^https?:\/\//.test(ev.source)
          ? `<a href="${esc(ev.source)}" target="_blank" rel="noopener">${esc(ev.source.replace(/^https?:\/\/(www\.)?/, ''))}</a>`
          : esc(ev.source),
      ])
    }
    return rows.length ? `<dl class="ev">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''
  }

  // The image a finding was first seen on (finding.shot), as the key figures carry.
  const seenOn = (f: ReportFinding): string => {
    if (!f.shot) return ''
    const abs = isAbsolute(f.shot) ? f.shot : join(dir, f.shot)
    const marked = join(markedDir, basename(abs))
    return key(existsSync(marked) ? marked : abs)
  }

  const card = (f: ReportFinding): string => `
      <li class="f${f.status === 'fixed' ? ' fixed' : ''}${f.status === 'declined' ? ' denied' : ''}${f.status === 'approved' ? ' approved' : ''}" id="${esc(f.id)}" data-sev="${esc(f.severity)}" data-vw="${esc(String(f.viewport ?? '').replace(/\D.*$/, ''))}" data-shot="${esc(seenOn(f))}">
        <div class="fh"><span class="id ${esc(f.severity)}">${esc(f.id)}</span><h4>${esc(f.title)}</h4></div>
        <div class="fb">
          <div class="tags">${tags(f)}</div>
          ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}
          ${f.impact ? `<p class="fix"><b>Why it matters</b>${esc(f.impact)}</p>` : ''}
          ${f.fix ? `<p class="fix"><b>Fix</b>${esc(f.fix)}</p>` : ''}
          ${f.accept ? `<p class="fix"><b>Done when</b>${esc(f.accept)}</p>` : ''}
          ${evidence(f)}
        </div>
      </li>`

  const list = (label: string, xs: string[]): string =>
    xs.length ? `<p>${label}</p><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''

  const changeRows = (files: ChangeEntry[]): string =>
    `<ul class="rows">${files
      .map(
        (c) =>
          `<li><span class="k quiet">${(c.findings ?? []).map((id: string) => `<a href="#${esc(id)}">${esc(id)}</a>`).join(' ') || 'file'}</span><span class="v">${esc(c.path ?? '')}${c.why ? `<small>${esc(c.why)}</small>` : ''}</span><span class="w"></span></li>`,
      )
      .join('')}</ul>`

  const section = (s: ReportScreen, first: boolean): string => {
    const name = s.name ?? s.id
    const mine = findings.filter((f) => f.screen === s.id).sort((a, b) => sevRank(a) - sevRank(b))
    const imgs = imagesOf(s).map((im) => ({ ...im, alt: `${name}, ${vwLabel(im)}` }))
    // The hero row: the first view at each width (marked if it can be), widest first, side by side at equal height.
    const widths = [...new Set(imgs.map((im) => im.vw))].sort((a, b) => b - a)
    let hero = widths
      .map(
        (w) =>
          imgs
            .filter((im) => im.vw === w)
            .sort((a, b) => Number(Boolean(a.part)) - Number(Boolean(b.part)) || Number(b.marked) - Number(a.marked))[0],
      )
      .filter((im): im is ScreenImage & { alt: string } => Boolean(im))
    // Only the widest view is the hero, at the full column; narrower viewports join the filmstrip.
    hero = hero.slice(0, 1)
    const rest = imgs.filter((im) => !hero.includes(im))
    const narrow = hero.length === 1 && Boolean(hero[0].size && hero[0].size.w < 800)
    const viewer = hero.length
      ? `<div class="row">${hero.map((im) => frame(im, { cap: vwLabel(im), marks: im.marked ? marksFor(im.abs) : [] })).join('')}</div>${
          rest.length ? `<div class="strip" aria-label="More views">${rest.map((im) => frame(im, { cap: vwLabel(im) })).join('')}</div>` : ''
        }`
      : '<p class="empty">No screenshot yet.</p>'

    const pairs = widths
      .map((w): [ScreenImage | undefined, { abs: string; cycle: number } | null] => [
        imgs.find((im) => im.vw === w && !im.part),
        after(s, w),
      ])
      .filter((pair): pair is [ScreenImage, { abs: string; cycle: number }] => Boolean(pair[0] && pair[1]))
      .map(([b, a]): [ScreenImage, ScreenImage] => [
        b,
        {
          abs: a.abs,
          src: asset(a.abs),
          vw: b.vw,
          part: '',
          marked: false,
          size: pngSize(a.abs),
          cycle: a.cycle,
          alt: `${name}, ${b.vw} after cycle ${a.cycle}`,
        },
      ])
    const myFiles = (changes?.files ?? []).filter((c: ChangeEntry) =>
      (c.findings ?? []).some((id: string) => mine.some((f) => f.id === id)),
    )
    const states = statesOf(s)
    const sev = SEV.map((v): [string, number] => [v, mine.filter((f) => f.severity === v).length]).filter(([, n]) => n)
    return `
  <section class="screen${first ? ' first' : ''}" id="screen-${esc(s.id)}" data-screen="${esc(s.id)}" data-set>
    <header><h2>${esc(name)}</h2><span class="meta">${s.route ? `<span class="mono">${esc(s.route)}</span> ` : ''}${s.state ? `${esc(s.state)}, ` : ''}${mine.length ? sev.map(([v, n]) => `${n} ${v}`).join(', ') : 'nothing found'}</span></header>
    <div class="grid${narrow ? ' narrow' : ''}">
      <div class="viewer">${viewer}</div>
      <div>
        ${s.works?.length ? `<div class="works"><h3>What works</h3><ul>${s.works.map((w: string) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        ${s.judged && Object.keys(s.judged).length ? `<div class="works"><h3>At each size</h3><ul>${Object.entries(s.judged).map(([k, v]) => `<li><b class="mono">${esc(k)}</b> ${esc(String(v))}</li>`).join('')}</ul></div>` : ''}
        ${mine.length ? `<h3>Findings</h3><ol class="fl">${mine.map(card).join('')}</ol>` : '<p class="empty">Nothing found on this screen.</p>'}
        <div class="yours-list"></div>
      </div>
    </div>
    ${states.length ? `<div class="sub"><h3>Component states</h3><ul class="states">${states.map((c) => `<li><span class="nm">${esc(c.name.replaceAll('-', ' '))}${c.selector ? `<small>${esc(c.selector)}</small>` : ''}</span><div class="strip">${c.shots.map((x) => frame({ ...x, vw: 0, part: x.state, marked: true, size: pngSize(x.abs), alt: `${c.name} ${x.state}` }, { cap: x.state })).join('')}</div>${c.quiet.length ? `<p class="note">No visible change on ${esc(c.quiet.join(', '))}.</p>` : ''}</li>`).join('')}</ul></div>` : ''}
    ${pairs.length || myFiles.length ? `<div class="sub" data-set><h3>Before → after</h3>${pairs.map(([b, a]) => `<div class="row">${frame(b, { cap: `before, ${b.vw}` })}${frame(a, { cap: `after cycle ${a.cycle}, ${a.vw}` })}</div>`).join('<div style="height:28px"></div>')}${myFiles.length ? `<div style="margin-top:24px">${changeRows(myFiles)}</div>` : ''}</div>` : ''}
    ${refsFor(s).map((r) => `<div class="sub" data-set><h3>Reference: ${esc(r.name)}</h3><div class="ref"><div class="row">${frame({ abs: r.abs, src: r.src, vw: 0, part: '', marked: true, size: pngSize(r.abs), alt: r.name }, { cap: r.source ?? '' })}</div><div>${list('Borrow', r.borrow)}${list('Avoid', r.avoid)}</div></div></div>`).join('')}
  </section>`
  }

  const oneScreen = screens.length <= 1
  const rows = [...findings]
    .sort((a, b) => sevRank(a) - sevRank(b))
    .map(
      (f) =>
        `<tr class="${f.status === 'fixed' ? 'fixed' : ''}" data-id="${esc(f.id)}"><td class="n"><a href="#${esc(f.id)}">${esc(f.id)}</a></td><td class="s"><span class="dot ${esc(f.severity)}"></span>${esc(f.severity)}</td><td class="r">${esc(f.evidence?.rubric ?? '')}</td><td class="ax">${esc(f.axis ?? '')}</td>${oneScreen ? '' : `<td class="sc">${esc(screenName[f.screen] ?? f.screen)}</td>`}<td>${esc(f.title)}${f.needsDecision ? '<span class="flag">needs your decision</span>' : ''}</td><td class="st">${esc(f.status ?? 'open')}</td></tr>`,
    )
    .join('')
  const table = findings.length
    ? `<section class="block" id="all"><h3>All findings</h3><div class="tw"><table><thead><tr><th>#</th><th>Severity</th><th>Rubric</th><th class="ax">Axis</th>${oneScreen ? '' : '<th class="sc">Screen</th>'}<th>Finding</th><th class="st">Status</th></tr></thead><tbody>${rows}</tbody></table></div></section>`
    : ''

  const broken = healthOf(dir)
  const brokenHtml = broken.length
    ? `<section class="block" id="broken"><h3>Broken underneath</h3><p class="lede" style="margin:-6px 0 14px;font-size:14px">What failed behind the screens while Loupe watched. Each one is a candidate for rubric D8.</p><ul class="rows">${broken
        .map(
          (r) =>
            `<li><span class="k${r.quiet ? ' quiet' : ''}">${esc(r.k)}</span><span class="v"${r.title ? ` title="${esc(r.title)}"` : ''}>${esc(r.v)}</span><span class="w">${esc([r.w, r.where].filter(Boolean).join(', '))}</span></li>`,
        )
        .join('')}</ul></section>`
    : ''

  // Each of the user's tasks, walked step by step (walkthrough.json, written in Critique).
  const walks: WalkthroughTask[] = (readJson<WalkthroughDoc>(join(dir, 'walkthrough.json'))?.tasks ?? []).filter(
    (t): t is WalkthroughTask => Boolean(t?.verdict),
  )
  const tasksHtml = walks.length
    ? `<section class="block" id="tasks"><h3>Tasks, step by step</h3><ul class="rows prose">${walks
        .map((t) => {
          const steps: WalkthroughStep[] = t.steps ?? []
          const stuck = steps.filter((st) =>
            (['tries', 'notices', 'connects', 'progress'] as const).some((q) => st?.[q] === false),
          )
          return `<li><span class="k${stuck.length ? '' : ' quiet'}">${stuck.length ? `${stuck.length} of ${steps.length} steps fail` : `${plural(steps.length, 'step')}, all clear`}</span><span class="v"><b>${esc(t.task ?? t.id)}</b><br>${esc(t.verdict)}<small>${stuck.map((st) => `${esc(st.action ?? '')}${st.finding ? ` <a href="#${esc(st.finding)}">${esc(st.finding)}</a>` : ''}`).join('<br>')}</small></span><span class="w">${esc(t.who ?? '')}</span></li>`
        })
        .join('')}</ul></section>`
    : ''

  // Each kind of control against its published standard (components standards, judged in Critique).
  const kinds: StandardKind[] = (readJson<StandardsDoc>(join(dir, 'standards.json'))?.kinds ?? []).filter(
    (k): k is StandardKind => Boolean(k.verdict),
  )
  const standardsHtml = kinds.length
    ? `<section class="block" id="standards"><h3>Components against their standard</h3><ul class="rows prose">${kinds
        .map(
          (k) =>
            `<li><span class="k quiet">${esc(String(k.kind).replaceAll('-', ' '))}</span><span class="v">${esc(k.verdict)} ${(k.findings ?? []).map((id: string) => `<a href="#${esc(id)}">${esc(id)}</a>`).join(' ')}<small>${(k.read ?? []).filter((r): r is StandardRead & { url: string } => /^https?:/.test(r?.url ?? '')).map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url.replace(/^https?:\/\/(www\.)?/, ''))}</a>`).join(', ')}</small></span><span class="w"></span></li>`,
        )
        .join('')}</ul></section>`
    : ''

  const fits = fitsOf(dir, screens.map((s) => s.id))
  const fitRows = Object.keys(fits.cells).sort(
    (a, b) => screens.findIndex((s) => s.id === a) - screens.findIndex((s) => s.id === b),
  )
  const fitsHtml = fits.sizes.length
    ? `<section class="block fits" id="fits"><h3>Fits</h3><p class="line">${esc(fits.line)}</p><div class="tw"><table><thead><tr><th>Screen</th>${fits.sizes.map((k) => `<th title="${esc(fits.viewports[k])}">${esc(k)}</th>`).join('')}</tr></thead><tbody>${fitRows
        .map(
          (id) =>
            `<tr><td>${screenName[id] ? `<a href="#screen-${esc(id)}">${esc(screenName[id])}</a>` : esc(id)}</td>${fits.sizes
              .map((k) => {
                const c = fits.cells[id][k]
                if (!c) return '<td class="none">–</td>'
                const n = (c.fit ?? 0) + (c.controls ?? 0) + (c.tooltips ?? 0)
                const what = (['fit', 'controls', 'tooltips'] as const)
                  .filter((t) => c[t] != null)
                  .map((t) => `${t} ${c[t]}`)
                  .join(', ')
                return n
                  ? `<td class="bad" title="${esc([what, ...c.notes].join('\n'))}"><b>${n}</b></td>`
                  : `<td class="ok" title="${esc(what)}">✓</td>`
              })
              .join('')}</tr>`,
        )
        .join('')}</tbody></table></div></section>`
    : ''

  const checks = changes?.checks && typeof changes.checks === 'object' ? Object.entries(changes.checks) : []
  const cycles: CycleEntry[] = Array.isArray(changes?.cycles) ? changes.cycles : []
  const changesHtml =
    changes && (changes.files?.length || checks.length || cycles.length)
      ? `<section class="block" id="changes"><h3>What the fix changed</h3>${changes.files?.length ? changeRows(changes.files) : ''}<div class="checks">${cycles
          .map(
            (c) =>
              `<span>Cycle ${esc(c.n)}: <b>${esc((c.fixed ?? []).join(', ') || 'nothing')}</b> fixed${c.new?.length ? `, ${esc(c.new.join(', '))} new` : ''}</span>`,
          )
          .join('')}${checks.map(([k, v]) => `<span>${esc(k)} <b>${esc(str(v))}</b></span>`).join('')}</div></section>`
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
  // In a line, what the numbers say; in the narrow pane they stand by themselves.
  const says = [
    `${plural(screens.length, 'screen')}, ${plural(findings.length, 'finding')}${findings.length ? `: ${SEV.map((s): [number, string] => [count((f) => f.severity === s), s]).filter(([n]) => n).map(([n, s]) => `${n} ${s}`).join(', ')}` : ''}`,
    fixed ? `${fixed} fixed` : '',
    failures ? `<a href="#broken">${failures} broken underneath</a>` : '',
    fits.sizes.length ? `<a href="#fits">${plural(fits.sizes.length, 'size')} checked</a>` : '',
  ]
    .filter(Boolean)
    .join(', ')
  const index =
    screens.length > (sidecar ? 0 : 1)
      ? `<nav class="index" aria-label="Screens">${screens.map((s) => `<a href="#screen-${esc(s.id)}">${esc(s.name ?? s.id)}<span>${findings.filter((f) => f.screen === s.id).length}</span></a>`).join('')}${findings.length ? '<a href="#all" class="mute">All findings</a>' : ''}</nav>`
      : ''

  const body = `
<header>
  <h1>${esc(doc.request ?? doc.run ?? 'Report')}</h1>
  <p class="lede">${sidecar ? plural(screens.length, 'screen') : says}</p>
</header>
${stepper(run, doc, decideLine)}
${sidecar || index ? `<section class="block" aria-label="Summary">${sidecar ? counts : ''}${index}</section>` : ''}
${brokenHtml}
${fitsHtml}
${tasksHtml}
${standardsHtml}
${changesHtml}
${screens.map((s, i) => section(s, i === 0 && !brokenHtml && !changesHtml && !fitsHtml)).join('')}
${table}
<footer>Generated by Loupe, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</footer>`
  const fbData = readJson(join(dir, 'feedback.json')) ?? {}
  const fbCfg = {
    run: doc.run ?? '',
    post: feedback,
    data: {
      marks: Array.isArray(fbData.marks) ? fbData.marks : [],
      verdicts: fbData.verdicts && typeof fbData.verdicts === 'object' ? fbData.verdicts : {},
      note: typeof fbData.note === 'string' ? fbData.note : '',
      submittedAt: fbData.submittedAt ?? null,
      appliedAt: fbData.appliedAt ?? null,
    },
    cmd: 'node scripts/gallery.mjs .loupe',
  }
  const tail = `<script type="application/json" id="loupe-fb">${JSON.stringify(fbCfg).replace(/</g, '\\u003c')}</script>${FEEDBACK_JS}`
  return shell(`Loupe — ${doc.run ?? 'report'}`, body, {
    live,
    crumb: `<span class="run">${esc(doc.run ?? '')}</span>`,
    nav,
    tail,
    sidecar,
  })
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
  let data: FindingsDoc
  try {
    data = loadFindings(file)
  } catch (e: unknown) {
    console.error(errorMessage(e))
    process.exit(1)
  }
  writeFileSync(out, renderReport(file, { out, data }))
  console.log('wrote', out, `(${(data.screens ?? []).length} screens, ${(data.findings ?? []).length} findings)`)
  console.log('open:', pathToFileURL(resolve(out)).href)
  if (open) openInBrowser(resolve(out))
}
