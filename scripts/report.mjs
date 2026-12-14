#!/usr/bin/env node
// loupe — build report.html from a run's findings.json.
//
//   node scripts/report.mjs <run>/findings.json [out.html] [--open]
//
// One self-contained page: a summary (counts by severity), then each screen
// with its marked screenshot (marked/<screen>-<width>.png, falling back to the
// plain shot) beside its numbered findings. Images are referenced by relative
// path, so keep the report inside the run folder. --open shows it in the
// default browser — the way the user actually sees Loupe's images, since a
// terminal can't draw them. For a live view that updates as a run goes, use
// scripts/gallery.mjs instead.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Open a file or URL in the user's default browser, on any platform. */
export function openInBrowser(target) {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '""', target] : [target]
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref()
}

/** The report for a findings file, as HTML. `live` adds the gallery's auto-refresh. */
export function renderReport(file, { out, live = false } = {}) {
const data = JSON.parse(readFileSync(file, 'utf8'))
const dir = dirname(file)
out = out ?? join(dir, 'report.html')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const findings = data.findings ?? []
const screens = data.screens ?? []
const SEV = ['high', 'medium', 'low']
const count = (pred) => findings.filter(pred).length
const axes = [...new Set(findings.map((f) => f.axis))]

const image = (screen, width) => {
  for (const rel of [`marked/${screen.id}-${width}.png`, screen.shots?.[width]]) {
    if (rel && existsSync(join(dir, rel))) return relative(dirname(out), join(dir, rel)).replaceAll('\\', '/')
  }
  return null
}

const card = (f) => `
  <li class="f ${esc(f.severity)} ${f.status === 'fixed' ? 'done' : ''}">
    <div class="fh"><span class="n">${esc(f.id)}</span><span class="t">${esc(f.title)}</span>
      <span class="chip sev">${esc(f.severity)}</span><span class="chip">${esc(f.axis)}</span>${f.status && f.status !== 'open' ? `<span class="chip st">${esc(f.status)}</span>` : ''}${f.regression ? '<span class="chip reg">regression</span>' : ''}</div>
    ${f.detail ? `<p>${esc(f.detail)}</p>` : ''}
    ${f.fix ? `<p class="fix"><b>Fix</b> ${esc(f.fix)}</p>` : ''}
  </li>`

const section = (s) => {
  const mine = findings.filter((f) => f.screen === s.id).sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity))
  const widths = Object.keys(s.shots ?? {})
  const imgs = widths.map((w) => [w, image(s, w)]).filter(([, src]) => src)
  return `
  <section class="screen" id="${esc(s.id)}">
    <header><h2>${esc(s.name ?? s.id)}</h2><span class="meta">${esc(s.route ?? '')} ${s.state ? '· ' + esc(s.state) : ''} · ${mine.length} finding${mine.length === 1 ? '' : 's'}</span></header>
    <div class="grid">
      <div class="shots">${imgs.map(([w, src]) => `<figure><a href="${esc(src)}"><img src="${esc(src)}" alt="${esc(s.name)} at ${esc(w)}px" loading="lazy"></a><figcaption>${esc(w)}px</figcaption></figure>`).join('') || '<p class="empty">No screenshot.</p>'}</div>
      <div>
        ${s.works?.length ? `<div class="works"><b>Works</b><ul>${s.works.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        <ol class="fl">${mine.map(card).join('') || '<li class="empty">Nothing found.</li>'}</ol>
      </div>
    </div>
  </section>`
}

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Loupe — ${esc(data.run ?? 'report')}</title>
<style>
:root{--bg:#0b0d12;--panel:#12151d;--line:#232837;--fg:#e8ebf2;--mute:#8b93a7;--high:#ef4444;--medium:#f59e0b;--low:#3b82f6;--ok:#22c55e;--accent:#22d3ee}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(1200px 600px at 10% -10%,#16314033,transparent),var(--bg);color:var(--fg);font:14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1280px;margin:0 auto;padding:40px 28px 80px}
.top{display:flex;align-items:center;gap:14px;margin-bottom:28px}.logo{width:40px;height:40px}
h1{margin:0;font-size:22px;letter-spacing:-.01em}.sub{color:var(--mute);margin:2px 0 0}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:0 0 36px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px}.stat b{display:block;font-size:26px;letter-spacing:-.02em}.stat span{color:var(--mute);font-size:12px}
.stat.high b{color:var(--high)}.stat.medium b{color:var(--medium)}.stat.low b{color:var(--low)}.stat.ok b{color:var(--ok)}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:-20px 0 32px}nav a{color:var(--mute);text-decoration:none;border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:12px}nav a:hover{color:var(--fg);border-color:#3a4256}
.screen{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:22px;margin-bottom:22px}
.screen header{display:flex;align-items:baseline;gap:12px;margin-bottom:16px}.screen h2{margin:0;font-size:16px}.meta{color:var(--mute);font-size:12px}
.grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:22px}@media(max-width:900px){.grid{grid-template-columns:1fr}}
.shots{display:grid;gap:12px}figure{margin:0}figure img{width:100%;border-radius:12px;border:1px solid var(--line);display:block}figcaption{color:var(--mute);font-size:11px;margin-top:4px}
.works{background:#0f1a14;border:1px solid #1d3326;border-radius:12px;padding:10px 14px;margin-bottom:12px}.works b{color:var(--ok);font-size:12px}.works ul{margin:4px 0 0;padding-left:18px;color:#b9c7bd}
.fl{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.f{border:1px solid var(--line);border-left:3px solid var(--mute);border-radius:12px;padding:10px 14px;background:#0f121a}.f.high{border-left-color:var(--high)}.f.medium{border-left-color:var(--medium)}.f.low{border-left-color:var(--low)}.f.done{opacity:.55}
.fh{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.n{min-width:26px;height:20px;border-radius:10px;background:#2a3040;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;padding:0 6px}
.f.high .n{background:var(--high)}.f.medium .n{background:var(--medium)}.f.low .n{background:var(--low)}
.t{font-weight:600;flex:1;min-width:200px}.chip{font-size:11px;color:var(--mute);border:1px solid var(--line);border-radius:999px;padding:1px 8px}.chip.st{color:var(--ok);border-color:#1d3326}.chip.reg{color:var(--high)}
.f p{margin:6px 0 0;color:#c2c8d6}.f .fix{color:#a5f3fc}.f .fix b{color:var(--accent);margin-right:4px}
.empty{color:var(--mute)}footer{color:var(--mute);font-size:12px;margin-top:40px;text-align:center}
</style></head><body><div class="wrap">
<div class="top"><svg class="logo" viewBox="0 0 48 48"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs><circle cx="20" cy="20" r="13" fill="none" stroke="url(#g)" stroke-width="4"/><path d="M30 30l10 10" stroke="url(#g)" stroke-width="5" stroke-linecap="round"/><circle cx="20" cy="20" r="5" fill="url(#g)" opacity=".6"/></svg>
<div><h1>Loupe report</h1><p class="sub">${esc(data.mode ?? 'audit')} · ${esc(data.run ?? '')}${data.request ? ' · “' + esc(data.request) + '”' : ''}</p></div></div>
<div class="stats">
  <div class="stat"><b>${screens.length}</b><span>screens</span></div>
  ${SEV.map((s) => `<div class="stat ${s}"><b>${count((f) => f.severity === s)}</b><span>${s}</span></div>`).join('')}
  <div class="stat ok"><b>${count((f) => f.status === 'fixed')}</b><span>fixed</span></div>
</div>
<nav>${screens.map((s) => `<a href="#${esc(s.id)}">${esc(s.name ?? s.id)}</a>`).join('')}${axes.length ? ' ' : ''}</nav>
${screens.map(section).join('')}
<footer>Generated by Loupe · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}</footer>
</div></body></html>`

return html.replace('</body>', live ? LIVE + '</body>' : '</body>')
}

/** Polls the gallery for a newer run state and reloads — the page follows the run. */
const LIVE = `<script>(()=>{let v=null;setInterval(async()=>{try{const r=await fetch('/__version',{cache:'no-store'});const t=await r.text();if(v!==null&&t!==v)location.reload();v=t}catch{}},1500)})()</script>`

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const open = args.includes('--open')
  const [file, outArg] = args.filter((a) => a !== '--open')
  if (!file) {
    console.error('usage: report.mjs <findings.json> [out.html] [--open]')
    process.exit(2)
  }
  const out = outArg ?? join(dirname(file), 'report.html')
  const data = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(out, renderReport(file, { out }))
  console.log('wrote', out, `(${(data.screens ?? []).length} screens, ${(data.findings ?? []).length} findings)`)
  console.log('open:', pathToFileURL(resolve(out)).href)
  if (open) openInBrowser(resolve(out))
}
