#!/usr/bin/env node
// Loupe — build report.html from a run's findings.json.
//
//   node scripts/report.mjs <run>/findings.json [out.html] [--open]
//
// One self-contained page: counts by severity, a table of every finding, then
// each screen with its marked screenshot (marked/<screen-id>-<width>.png,
// falling back to the plain shot) beside its numbered findings and their
// evidence (rubric id, measurement, source, needs-decision). Where Fix left
// re-captures (shots/<screen-id>-c<N>-<width>.png) the newest one is shown
// beside the first under "Before → after"; where run.json lists a reference
// with an image for that screen, it is shown in a "Reference" panel with its
// borrow and avoid lists. Images are referenced by relative path, so keep the
// report inside the run folder. --open shows it in the default browser — the
// way the user actually sees Loupe's images, since a terminal can't draw
// them. For a live view that updates as a run goes, use scripts/gallery.mjs.
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Open a file or URL in the user's default browser, on any platform. */
export function openInBrowser(target) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', target]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [target]]
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
}

/** Polls the gallery for a newer run state and reloads — the page follows the run. Shared with gallery.mjs. */
export const LIVE = `<script>(()=>{let v=null;setInterval(async()=>{try{const t=await (await fetch('/__version',{cache:'no-store'})).text();if(v!==null&&t!==v)location.reload();v=t}catch{}},1500)})()</script>`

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

/**
 * The report for a findings file, as HTML.
 *   out   where the page will live (image paths are made relative to it)
 *   live  add the gallery's auto-refresh
 *   url   (absolute file path) → href, for pages served elsewhere (the gallery); null hides the image
 *   data  the parsed findings, when the caller already has them
 */
export function renderReport(file, { out, live = false, url, data } = {}) {
  data = data ?? loadFindings(file)
  const dir = dirname(resolve(file))
  out = out ?? join(dir, 'report.html')
  const href = url ?? ((abs) => relative(dirname(resolve(out)), abs).replaceAll('\\', '/'))
  const findings = data.findings ?? []
  const screens = data.screens ?? []
  const SEV = ['high', 'medium', 'low']
  const count = (pred) => findings.filter(pred).length
  const shotsDir = join(dir, 'shots')
  const shotFiles = existsSync(shotsDir) ? readdirSync(shotsDir) : []

  // Project root: the run folder is <root>/.loupe/runs/<run>/.
  const projectRoot = resolve(dir, '..', '..', '..')
  const run = readJson(join(dir, 'run.json')) ?? {}

  const asset = (abs) => (abs && existsSync(abs) ? href(abs) : null)

  const image = (screen, width) => {
    for (const rel of [`marked/${screen.id}-${width}.png`, screen.shots?.[width]]) {
      const src = rel && asset(join(dir, rel))
      if (src) return src
    }
    return null
  }

  // Fix cycles re-capture as shots/<screen-id>-c<N>-<width>.png; the newest cycle is the "after".
  const after = (screen, width) => {
    const re = new RegExp(`^${String(screen.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-c(\\d+)-${width}\\.png$`)
    const hits = shotFiles.map((f) => [f, re.exec(f)]).filter(([, m]) => m).sort((a, b) => Number(b[1][1]) - Number(a[1][1]))
    return hits.length ? { src: asset(join(shotsDir, hits[0][0])), cycle: Number(hits[0][1][1]) } : null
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
      return { name: r.name ?? ref.name ?? r.slug ?? 'reference', source: r.source ?? ref.source, for: r.for ?? ref.for ?? [], borrow: r.borrow ?? ref.borrow ?? [], avoid: r.avoid ?? ref.avoid ?? [], src: asset(abs) }
    })
    .filter((r) => r && r.src)
  const refsFor = (s) =>
    references.filter((r) => !r.for.length || r.for.some((t) => [s.id, s.name ?? ''].some((v) => String(v).toLowerCase().includes(String(t).toLowerCase()))))

  const chips = (f) => {
    const ev = f.evidence ?? {}
    return [
      `<span class="chip sev">${esc(f.severity)}</span>`,
      `<span class="chip">${esc(f.axis)}</span>`,
      ev.rubric ? `<span class="chip rub">${esc(ev.rubric)}</span>` : '',
      f.status && f.status !== 'open' ? `<span class="chip st">${esc(f.status)}</span>` : '',
      f.needsDecision ? '<span class="chip dec">needs decision</span>' : '',
      f.regression ? '<span class="chip reg">regression</span>' : '',
    ].join('')
  }

  const evidence = (f) => {
    const ev = f.evidence ?? {}
    const bits = []
    if (ev.measured != null && ev.measured !== '') bits.push(`<b>Measured</b> ${esc(typeof ev.measured === 'string' ? ev.measured : JSON.stringify(ev.measured))}`)
    if (ev.rule) bits.push(`<b>Rule</b> ${esc(ev.rule)}`)
    if (ev.reference) bits.push(`<b>Reference</b> ${esc(ev.reference)}`)
    if (ev.source) bits.push(/^https?:\/\//.test(ev.source) ? `<a href="${esc(ev.source)}" target="_blank" rel="noopener">source</a>` : `<b>Source</b> ${esc(ev.source)}`)
    return bits.length ? `<p class="ev">${bits.join(' · ')}</p>` : ''
  }

  const card = (f) => `
      <li class="f ${esc(f.severity)} ${f.status === 'fixed' ? 'done' : ''}" id="${esc(f.id)}">
        <div class="fh"><span class="n">${esc(f.id)}</span><span class="t">${esc(f.title)}</span>${chips(f)}</div>
        ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}
        ${evidence(f)}
        ${f.fix ? `<p class="fix"><b>Fix</b> ${esc(f.fix)}</p>` : ''}
      </li>`

  const figure = (src, alt, caption) => `<figure><a href="${esc(src)}"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy"></a><figcaption>${caption}</figcaption></figure>`
  const list = (label, xs) => (xs.length ? `<p><b>${label}</b></p><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '')

  const section = (s) => {
    const mine = findings.filter((f) => f.screen === s.id).sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity))
    const widths = Object.keys(s.shots ?? {})
    const imgs = widths.map((w) => [w, image(s, w)]).filter(([, src]) => src)
    const pairs = widths.map((w) => [w, image(s, w), after(s, w)]).filter(([, before, a]) => before && a?.src)
    const name = s.name ?? s.id
    return `
  <section class="screen" id="screen-${esc(s.id)}">
    <header><h2>${esc(name)}</h2><span class="meta">${esc(s.route ?? '')} ${s.state ? '· ' + esc(s.state) : ''} · ${mine.length} finding${mine.length === 1 ? '' : 's'}</span></header>
    <div class="grid">
      <div class="shots">${imgs.map(([w, src]) => figure(src, `${name} at ${w}px`, `${esc(w)}px`)).join('') || '<p class="empty">No screenshot.</p>'}</div>
      <div>
        ${s.works?.length ? `<div class="works"><b>Works</b><ul>${s.works.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        <ol class="fl">${mine.map(card).join('') || '<li class="empty">Nothing found.</li>'}</ol>
      </div>
    </div>
    ${pairs.length ? `<h3>Before → after</h3>${pairs.map(([w, before, a]) => `<div class="pair">${figure(before, `${name} before, ${w}px`, `before · ${esc(w)}px`)}${figure(a.src, `${name} after cycle ${a.cycle}, ${w}px`, `after · cycle ${a.cycle} · ${esc(w)}px`)}</div>`).join('')}` : ''}
    ${refsFor(s).map((r) => `<div class="ref"><h3>Reference — ${esc(r.name)}</h3><div class="pair">${figure(r.src, r.name, r.source ? esc(r.source) : 'reference')}<div>${list('Borrow', r.borrow)}${list('Avoid', r.avoid)}</div></div></div>`).join('')}
  </section>`
  }

  const screenName = Object.fromEntries(screens.map((s) => [s.id, s.name ?? s.id]))
  const rows = [...findings]
    .sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity))
    .map((f) => `<tr class="${esc(f.severity)}"><td><a href="#${esc(f.id)}">${esc(f.id)}</a></td><td>${esc(screenName[f.screen] ?? f.screen)}</td><td>${esc(f.severity)}</td><td>${esc(f.axis)}</td><td>${esc(f.evidence?.rubric ?? '')}</td><td>${esc(f.title)}${f.needsDecision ? ' <span class="chip dec">needs decision</span>' : ''}</td><td>${esc(f.status ?? 'open')}</td></tr>`)
    .join('')
  const table = findings.length ? `<table class="sum"><thead><tr><th>#</th><th>Screen</th><th>Severity</th><th>Axis</th><th>Rubric</th><th>Finding</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>` : ''

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Loupe — ${esc(data.run ?? 'report')}</title>
<style>
:root{--bg:#0b0d12;--panel:#12151d;--line:#232837;--fg:#e8ebf2;--mute:#8b93a7;--high:#ef4444;--medium:#f59e0b;--low:#3b82f6;--ok:#22c55e;--accent:#22d3ee}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(1200px 600px at 10% -10%,#16314033,transparent),var(--bg);color:var(--fg);font:14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:#67e8f9}
.wrap{max-width:1280px;margin:0 auto;padding:40px 28px 80px}
.top{display:flex;align-items:center;gap:14px;margin-bottom:28px}.logo{width:40px;height:40px}
h1{margin:0;font-size:22px;letter-spacing:-.01em}.sub{color:var(--mute);margin:2px 0 0}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:0 0 24px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px}.stat b{display:block;font-size:26px;letter-spacing:-.02em}.stat span{color:var(--mute);font-size:12px}
.stat.high b{color:var(--high)}.stat.medium b{color:var(--medium)}.stat.low b{color:var(--low)}.stat.ok b{color:var(--ok)}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 24px}nav a{color:var(--mute);text-decoration:none;border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:12px}nav a:hover{color:var(--fg);border-color:#3a4256}
.sum{width:100%;border-collapse:collapse;margin:0 0 32px;font-size:13px;background:var(--panel);border:1px solid var(--line)}
.sum th,.sum td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}.sum th{color:var(--mute);font-weight:500;font-size:12px}
.sum tr.high td:nth-child(3){color:var(--high)}.sum tr.medium td:nth-child(3){color:var(--medium)}.sum tr.low td:nth-child(3){color:var(--low)}
.screen{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:22px;margin-bottom:22px}
.screen header{display:flex;align-items:baseline;gap:12px;margin-bottom:16px}.screen h2{margin:0;font-size:16px}.screen h3{margin:22px 0 10px;font-size:13px;color:var(--mute);font-weight:600}.meta{color:var(--mute);font-size:12px}
.grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:22px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:12px}.ref ul{margin:4px 0 10px;padding-left:18px;color:#c2c8d6}.ref p{margin:0}
@media(max-width:900px){.grid,.pair{grid-template-columns:1fr}}
.shots{display:grid;gap:12px}figure{margin:0}figure img{width:100%;border-radius:12px;border:1px solid var(--line);display:block}figcaption{color:var(--mute);font-size:11px;margin-top:4px}
.works{background:#0f1a14;border:1px solid #1d3326;border-radius:12px;padding:10px 14px;margin-bottom:12px}.works b{color:var(--ok);font-size:12px}.works ul{margin:4px 0 0;padding-left:18px;color:#b9c7bd}
.fl{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.f{border:1px solid var(--line);border-left:3px solid var(--mute);border-radius:12px;padding:10px 14px;background:#0f121a}.f.high{border-left-color:var(--high)}.f.medium{border-left-color:var(--medium)}.f.low{border-left-color:var(--low)}.f.done{opacity:.55}
.fh{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.n{min-width:26px;height:20px;border-radius:10px;background:#2a3040;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;padding:0 6px}
.f.high .n{background:var(--high)}.f.medium .n{background:var(--medium)}.f.low .n{background:var(--low)}
.t{font-weight:600;flex:1;min-width:200px}.chip{font-size:11px;color:var(--mute);border:1px solid var(--line);border-radius:999px;padding:1px 8px}.chip.st{color:var(--ok);border-color:#1d3326}.chip.reg{color:var(--high)}.chip.rub{color:var(--fg)}.chip.dec{color:var(--medium);border-color:#4a3a12}
.f p{margin:6px 0 0;color:#c2c8d6}.f .ev{font-size:12px;color:var(--mute)}.f .ev b{color:#c2c8d6;font-weight:600}.f .fix{color:#a5f3fc}.f .fix b{color:var(--accent);margin-right:4px}
.empty{color:var(--mute)}footer{color:var(--mute);font-size:12px;margin-top:40px;text-align:center}
</style></head><body><div class="wrap">
<div class="top"><svg class="logo" viewBox="0 0 48 48"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs><circle cx="20" cy="20" r="13" fill="none" stroke="url(#g)" stroke-width="4"/><path d="M30 30l10 10" stroke="url(#g)" stroke-width="5" stroke-linecap="round"/><circle cx="20" cy="20" r="5" fill="url(#g)" opacity=".6"/></svg>
<div><h1>Loupe report</h1><p class="sub">${esc(data.mode ?? 'audit')} · ${esc(data.run ?? '')}${data.request ? ' · “' + esc(data.request) + '”' : ''}</p></div></div>
<div class="stats">
  <div class="stat"><b>${screens.length}</b><span>screens</span></div>
  ${SEV.map((s) => `<div class="stat ${s}"><b>${count((f) => f.severity === s)}</b><span>${s}</span></div>`).join('')}
  <div class="stat ok"><b>${count((f) => f.status === 'fixed')}</b><span>fixed</span></div>
</div>
<nav>${screens.map((s) => `<a href="#screen-${esc(s.id)}">${esc(s.name ?? s.id)}</a>`).join('')}</nav>
${table}
${screens.map(section).join('')}
<footer>Generated by Loupe · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}</footer>
</div>${live ? LIVE : ''}</body></html>`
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
