// Loupe — /app/playbook: how the app works, beside the board. The design system, the journeys,
// the documents app.json lists (read fresh each time) and the checks, as text to copy.
import { readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, posix } from 'node:path'
import { esc, shell } from '../report.mjs'
import { markdown, operations } from './app-docs.mjs'
import { insideProject } from './app-list.mjs'
import type { AppSpec, LoadedApp } from './app-list.mjs'

export interface PlaybookLook {
  nav?: string
  sidecar?: boolean
}

const MOST = 2 * 1024 * 1024
const STYLE = `<style>
.pb{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:36px 64px;margin-top:36px;align-items:start}.pb>*{min-width:0}.pb h2,.doc h2{font-size:18px}.pb ul,.pb ol{margin:10px 0 0;padding-left:20px}.pb .plain{list-style:none;padding:0}.pb .plain li{padding:9px 0;border-top:1px solid var(--line)}.pb .plain small{color:var(--mute);margin-left:10px;overflow-wrap:anywhere}
.journey{margin-top:14px}.journey+.journey{margin-top:22px}.journey h3{color:var(--fg);font-size:15px;margin:0}.journey p{margin:8px 0 0;font-size:14px}
.check{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px}.check code{font-family:var(--mono);font-size:13px;background:var(--sunk);padding:4px 8px;border-radius:var(--r0);overflow-wrap:anywhere}.check button{font:inherit;font-size:13px;color:var(--fg);background:var(--surface);border:1px solid var(--line2);border-radius:var(--r1);padding:4px 11px;min-height:32px;cursor:pointer}.check button:hover{border-color:var(--mute)}
.doc{max-width:860px;margin-top:28px;overflow-wrap:anywhere}.doc h3{color:var(--fg);font-size:16px;margin:28px 0 8px}.doc :is(h4,h5,h6){font-size:14px;margin:22px 0 6px}.doc code{font-family:var(--mono);font-size:.88em;background:var(--sunk);padding:1px 5px;border-radius:var(--r0)}.doc pre{background:var(--sunk);padding:14px 16px;border-radius:var(--r2);overflow:auto;font-size:13px;line-height:1.55}.doc pre code{background:none;padding:0;font-size:inherit;overflow-wrap:normal}.doc .tw{margin:16px 0}.doc blockquote{margin:16px 0;padding:0 0 0 16px;border-left:2px solid var(--line2);color:var(--mute)}.doc :is(th,td):last-child{text-align:left}
.ops td:nth-child(-n+2){font-family:var(--mono);font-size:12.5px}.ops td:first-child{white-space:nowrap;color:var(--mute)}.ops td:nth-child(2){overflow-wrap:anywhere}.ops :is(th,td):last-child{text-align:left}
@media (max-width:900px){.pb{grid-template-columns:minmax(0,1fr);gap:32px}}
@media (max-width:640px){.wrap{padding:20px 16px 72px}.brand{flex-wrap:wrap;margin-bottom:24px}.pb{margin-top:24px}.check{align-items:flex-start}.check code{max-width:100%}.check button{margin-left:auto}.ops tr{display:block;padding:8px 0;border-bottom:1px solid var(--line)}.ops thead{display:none}.ops td{display:block;border:0;padding:1px 0}}
</style>`
const COPY = `<script>for(const b of document.querySelectorAll('.check button'))b.onclick=async()=>{try{await navigator.clipboard.writeText(b.dataset.text);b.textContent='Copied'}catch{b.textContent='Select it and copy'}}</script>`

const page = (
  app: Pick<AppSpec, 'name'>,
  title: string,
  body: string,
  { nav, sidecar }: PlaybookLook,
  back = '',
): string =>
  shell(`${title}, ${app.name}`, `${STYLE}<header>${back}<h1>${esc(title)}</h1></header>${body}`, {
    crumb: `<a href="/app">${esc(app.name)}</a>`,
    nav,
    sidecar,
    tail: COPY,
  })

/** Loupe's own model of the design system, when app.json names none. */
const learned = (project: string): boolean => {
  try {
    return statSync(join(project, '.loupe', 'system.md')).isFile()
  } catch {
    return false
  }
}

export function playbookPage(
  app: AppSpec & Partial<Pick<LoadedApp, 'file'>>,
  project: string,
  look: PlaybookLook,
): string {
  const doc = (href: string, title: string, note: string): string =>
    `<li><a href="${href}">${esc(title)}</a><small>${esc(note)}</small></li>`
  const onBoard = (url: string): string | null => {
    const s = app.screens.find((x) => x.url === url)
    return s ? `/app#screen=${encodeURIComponent(s.id)}` : null
  }
  const system = app.system?.url
    ? `<p><a href="${esc(app.system.url)}" target="_blank" rel="noopener">Open the design system</a> <span class="mute">a page of the app</span></p>`
    : app.system?.file
      ? `<p><a href="/app/playbook/system">${esc(app.system.file)}</a></p>`
      : learned(project)
        ? '<p><a href="/app/playbook/system">What Loupe learned of it</a> <span class="mute">.loupe/system.md</span></p>'
        : ''
  const parts = [
    system && `<section class="system"><h2>Design system</h2>${system}</section>`,
    app.journeys.length &&
      `<section><h2>Journeys</h2>${app.journeys
        .map((j) => {
          const at = j.start && onBoard(j.start)
          return `<div class="journey"><h3>${esc(j.name)}</h3>${j.steps.length ? `<ol>${j.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}${j.start ? `<p><a href="${esc(at ?? j.start)}"${at ? '' : ' target="_blank" rel="noopener"'}>${at ? 'See where it starts' : 'Open where it starts'}</a></p>` : ''}</div>`
        })
        .join('')}</section>`,
    app.playbook.length &&
      `<section><h2>Documents</h2><ul class="plain">${app.playbook.map((d, i) => doc(`/app/playbook/${i + 1}`, d.title, d.file)).join('')}</ul></section>`,
    app.checks.length &&
      `<section><h2>Checks</h2><p class="mute">Loupe never runs these. Copy one into a terminal at the project's folder.</p><ul class="plain">${app.checks.map((c) => `<li class="check"><span>${esc(c.name)}</span><code>${esc(c.command)}</code><button type="button" data-text="${esc(c.command)}">Copy</button></li>`).join('')}</ul></section>`,
  ].filter(Boolean)
  const empty =
    app.journeys.length || app.playbook.length || app.checks.length
      ? ''
      : `<p class="empty">Add "journeys", "playbook" and "checks" to ${esc(app.file ?? '.loupe/app.json')}, and how the app works is kept here beside its screens.</p>`
  return page(app, 'Playbook', `<div class="pb">${parts.join('')}${empty}</div>`, look)
}

/** One listed document: { code, html }, or null when the playbook has no such number. */
export function documentPage(
  app: AppSpec,
  project: string,
  which: string,
  look: PlaybookLook,
): { code: number; html: string } | null {
  const listed =
    which === 'system'
      ? app.system?.file
        ? { title: 'Design system', file: app.system.file }
        : !app.system && learned(project)
          ? { title: 'Design system', file: '.loupe/system.md' }
          : null
      : /^[1-9]\d{0,3}$/.test(which)
        ? (app.playbook[Number(which) - 1] ?? null)
        : null
  if (!listed) return null
  const back = '<p class="lede"><a href="/app/playbook">Playbook</a></p>'
  const say = (code: number, body: string): { code: number; html: string } => ({
    code,
    html: page(app, listed.title, `<div class="doc">${body}</div>`, look, back),
  })
  // Checked again now: a link may have been put there since the list was read.
  const abs = insideProject(project, listed.file)
  if (!abs) return say(404, `<p>${esc(listed.file)} isn't there.</p>`)
  let text: string
  try {
    if (statSync(abs).size > MOST) {
      return say(413, `<p>${esc(listed.file)} is too big to show here (over 2 MB).</p>`)
    }
    text = readFileSync(abs, 'utf8')
  } catch {
    return say(404, `<p>${esc(listed.file)} isn't there.</p>`)
  }
  const kind = extname(listed.file).toLowerCase()
  if (/^\.mdx?$/.test(kind)) {
    const link = (to: string): string | null => {
      if (/^#[\w-]+$/.test(to)) return to
      const file = posix.normalize(posix.join(dirname(listed.file).replaceAll('\\', '/'), to.replace(/#.*$/, '')))
      const i = app.playbook.findIndex((d) => posix.normalize(d.file) === file)
      return i < 0 ? null : `/app/playbook/${i + 1}`
    }
    return say(200, markdown(text, { link }))
  }
  const ops = /^\.(ya?ml|json)$/.test(kind) ? operations(text) : null
  if (ops) {
    return say(
      200,
      `<p class="mute">${ops.length} operation${ops.length === 1 ? '' : 's'}, from ${esc(listed.file)}</p><div class="tw"><table class="ops"><thead><tr><th>Method</th><th>Path</th><th>What it does</th></tr></thead><tbody>${ops.map((o) => `<tr><td>${o.method}</td><td>${esc(o.path)}</td><td>${esc(o.summary)}${o.deprecated ? ' <span class="mute">(deprecated)</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`,
    )
  }
  return say(200, `<pre><code>${esc(text)}</code></pre>`)
}
