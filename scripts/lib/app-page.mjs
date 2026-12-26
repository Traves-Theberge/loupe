// Loupe — the app board's page. Everything that comes from the project is put in as text.
// The app itself runs in frames from its own address, so it can't reach the gallery.
import { CSS, LOGO } from '../report.mjs'

const STYLE = `
html,body{height:100%}body{overflow:hidden}
.app{height:100vh;height:100dvh;display:grid;grid-template-columns:288px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
.app>.brand{grid-column:1/-1;margin:0;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--surface)}
.app>.brand .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.app>.brand nav a[aria-current]{color:var(--fg);font-weight:600}
.app button,.app select,.app input{font:inherit;font-size:13px;color:var(--fg);background:var(--surface);border:1px solid var(--line2);border-radius:7px;padding:5px 11px;min-height:32px}
.app button{cursor:pointer}.app button:hover{border-color:var(--mute)}.app button:disabled{color:var(--faint);cursor:default;border-color:var(--line)}
.app ::placeholder{color:var(--mute)}
.side{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line);background:var(--surface)}
.find{padding:12px 12px 8px;display:flex;gap:8px}.find input{flex:1;min-width:0}#close-list{display:none}
#count{padding:0 16px 8px;font-size:12px;color:var(--mute);margin:0}
#list{overflow:auto;flex:1;min-height:0;padding:0 8px 24px;scrollbar-width:thin}
#list summary{cursor:pointer;font-weight:600;font-size:13px;padding:7px 8px;border-radius:6px}#list summary span{font-weight:400;color:var(--mute);margin-left:6px;font-variant-numeric:tabular-nums}#list summary:hover{background:var(--sunk)}
#list button{display:flex;align-items:baseline;gap:8px;width:100%;text-align:left;border:0;background:none;padding:5px 8px 5px 22px;min-height:30px;border-radius:6px;color:var(--fg2)}
#list button:hover{background:var(--sunk)}#list button[aria-current=true]{background:var(--fg);color:var(--bg);font-weight:500}
#list button .n{overflow-wrap:anywhere;min-width:0}#list .found{margin-left:auto;flex:none;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--mute)}#list .found.high{color:var(--high)}#list .found.medium{color:var(--medium)}#list [aria-current=true] .found{color:inherit}
#list p{padding:8px;color:var(--mute);font-size:13px;margin:0}
.stage{display:flex;flex-direction:column;min-width:0;min-height:0}
.tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line)}
.tools .end{margin-left:auto;font-size:12.5px;color:var(--mute);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tools a{font-size:13px;white-space:nowrap}#open-list{display:none}
.about{padding:9px 16px;font-size:13px;color:var(--mute);display:flex;flex-wrap:wrap;gap:2px 18px;align-items:baseline;border-bottom:1px solid var(--line)}
.about h1{font-size:14px;color:var(--fg)}.about .finding{flex:0 1 auto;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg)}.about .dot{margin-right:7px}.about .mono{color:var(--fg2);overflow-wrap:anywhere}
#notice{margin:16px;padding:14px 16px;border:1px solid var(--line2);border-radius:10px;background:var(--surface);font-size:14px;max-width:70ch}#notice p{margin:0 0 6px}#notice p:last-child{margin:0}#notice code{font-family:var(--mono);font-size:12.5px;background:var(--sunk);padding:3px 7px;border-radius:5px;margin-right:8px;overflow-wrap:anywhere}
#one{flex:1;min-height:0;position:relative;overflow:hidden;background:var(--sunk)}
#one .page{position:absolute;overflow:hidden;background:#fff}#one .page.sized{box-shadow:0 0 0 1px var(--line2)}#one iframe{position:absolute;inset:0;border:0;transform-origin:0 0;background:#fff}
#grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card,320px)),1fr));grid-auto-rows:max-content;gap:18px;padding:18px 16px;align-content:start}
.card{border:1px solid var(--line2);border-radius:9px;overflow:hidden;background:var(--surface);min-width:0}.card button{display:block;width:100%;border:0;border-top:1px solid var(--line);border-radius:0;text-align:left;background:none;overflow-wrap:anywhere}
.card .view{position:relative;overflow:hidden;background:var(--sunk)}.card iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0;pointer-events:none;background:#fff}
.app [hidden]{display:none!important}
@media (max-width:820px){
  .app{grid-template-columns:minmax(0,1fr)}.side{display:none}.app.listing .side{display:flex}.app.listing .stage{display:none}#open-list,#close-list{display:inline-block}
  .app>.brand{flex-wrap:wrap;gap:4px 10px;padding:8px 12px}.app>.brand nav{gap:14px}
  .tools{padding:8px 12px;gap:6px}.tools button,.tools select{padding:5px 9px}.about{padding:7px 12px}#list button{min-height:40px;align-items:center}
}
@media (max-width:820px){.about .files,.about .finding~.finding{display:none}}
`

const SCRIPT = String.raw`
const $ = (id) => document.getElementById(id), ask = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids.filter((x) => x != null)); return e }
const get = async (path) => { const r = await ask(path, { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); return r.json() }
const app = document.querySelector('.app')
const gone = () => !!problem && problem.code !== 'slow'
let data = { screens: [], errors: [], warnings: [], sizes: [] }, at = 0, group = false, size = '', problem = null, seen = null

// ---- the place, in the address: #screen=<id>&view=group&size=390x844
const readPlace = () => { const q = new URLSearchParams(location.hash.slice(1)); return { id: q.get('screen'), group: q.get('view') === 'group', size: q.get('size') ?? '' } }
const place = () => { const q = new URLSearchParams(); if (data.screens[at]) q.set('screen', data.screens[at].id); if (group) q.set('view', 'group'); if (size) q.set('size', size); return '#' + q }
const keep = (push) => { if (place() !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', place()) }

// ---- the list
const found = () => { const words = $('q').value.toLowerCase().split(/\s+/).filter(Boolean); return data.screens.map((s, i) => i).filter((i) => { const t = (data.screens[i].group + ' ' + data.screens[i].name).toLowerCase(); return words.every((w) => t.includes(w)) }) }
function drawList() {
  const hits = found(), by = new Map(), searching = $('q').value.trim() !== ''
  for (const i of hits) by.set(data.screens[i].group, [...(by.get(data.screens[i].group) ?? []), i])
  $('count').textContent = searching ? hits.length + ' of ' + data.screens.length + ' screens' : data.screens.length + (data.screens.length === 1 ? ' screen' : ' screens') + (data.guessed ? ', guessed from the routes' : '')
  $('list').replaceChildren(...[...by].map(([name, list]) => {
    const d = el('details', { open: searching || list.includes(at) }, el('summary', {}, name, el('span', { textContent: list.length })))
    for (const i of list) d.append(row(i))
    return d
  }))
  if (!hits.length && data.screens.length) $('list').append(el('p', { textContent: 'No screen has those words.' }))
  showRow()
}
function row(i) { const s = data.screens[i]; return el('button', { type: 'button', 'data-id': s.id, 'aria-current': String(i === at), ...(open(s).length ? { 'aria-label': s.name + ', ' + many(open(s).length) } : {}), onclick: () => { app.classList.remove('listing'); go(i) } }, el('span', { className: 'n', textContent: s.name }), open(s).length ? el('span', { className: 'found ' + open(s)[0].severity, textContent: open(s).length }) : null) }
const open = (s) => s.review?.open ?? [], many = (n) => n + (n === 1 ? ' open finding' : ' open findings')
const showRow = () => { const r = $('list').querySelector('[aria-current=true]'); if (r && r.offsetParent) { const a = r.getBoundingClientRect(), b = $('list').getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) $('list').scrollTop += a.top - b.top - b.height / 3 } }

// ---- a page of the app, drawn at a size and scaled to its box
const frame = (s) => el('iframe', { title: s.name, src: s.url, sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads', referrerPolicy: 'no-referrer' })
const wh = (v) => v.split('x').map(Number)
function fitOne() {
  const page = $('one').querySelector('.page'); if (!page) return
  const box = $('one').getBoundingClientRect()
  const [w, h] = size ? wh(size) : [box.width, box.height], pad = size ? 24 : 0
  const k = size ? Math.min(1, (box.width - pad) / w, (box.height - pad) / h) : 1
  page.classList.toggle('sized', !!size)
  Object.assign(page.style, { width: w * k + 'px', height: h * k + 'px', left: (box.width - w * k) / 2 + 'px', top: size ? (box.height - h * k) / 2 + 'px' : '0' })
  for (const f of page.children) Object.assign(f.style, { width: w + 'px', height: h + 'px', transform: 'scale(' + k + ')' })
}
function drawOne() { $('one').replaceChildren(el('div', { className: 'page' }, frame(data.screens[at]))); fitOne() }

// ---- a whole group: a frame only while its card is near what is seen
let watcher = null
const fill = (view) => { const [w, h] = wh(size || '1440x900'); for (const f of view.children) Object.assign(f.style, { width: w + 'px', height: h + 'px', transform: 'scale(' + view.clientWidth / w + ')' }) }
let scrolled = { group: '', top: 0 }
function drawGrid() {
  watcher?.disconnect()
  const [w, h] = wh(size || '1440x900')
  $('grid').style.setProperty('--card', w < 600 ? '210px' : '320px')
  watcher = new IntersectionObserver((seen) => { for (const e of seen) { const s = data.screens[e.target.dataset.at]; if (e.isIntersecting && !e.target.firstChild) { e.target.append(frame(s)); fill(e.target) } else if (!e.isIntersecting) e.target.replaceChildren() } }, { root: $('grid'), rootMargin: '150px 0px' })
  $('grid').replaceChildren(...data.screens.flatMap((s, i) => {
    if (s.group !== data.screens[at].group) return []
    const view = el('div', { className: 'view', 'data-at': i }); view.style.aspectRatio = w + '/' + h
    return [el('div', { className: 'card' }, view, el('button', { type: 'button', textContent: s.name, onclick: () => { group = false; go(i) } }))]
  }))
  $('grid').scrollTop = scrolled.group === data.screens[at].group ? scrolled.top : 0
  for (const v of $('grid').querySelectorAll('.view')) watcher.observe(v)
}

function drawAbout() {
  const s = data.screens[at]
  $('about').replaceChildren(el('h1', { textContent: group ? s.group : s.group + ' › ' + s.name }))
  if (!group && s.files.length) $('about').append(el('span', { className: 'files' }, 'From ', el('span', { className: 'mono', textContent: s.files.join(', ') })))
  if (!group) {
    const day = s.review?.at && new Date(s.review.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
    $('about').append(s.review ? el('span', {}, 'Reviewed ', el('a', { href: '/run/' + encodeURIComponent(s.review.run) + '/', textContent: day || 'before' }), open(s).length ? ', ' + open(s).length + ' open' : ', nothing open') : el('span', { textContent: 'Not reviewed yet' }))
    for (const f of open(s).slice(0, 3)) $('about').append(el('a', { className: 'finding', title: f.title, href: '/run/' + encodeURIComponent(f.run) + '/#' + encodeURIComponent(f.id) }, el('span', { className: 'dot ' + f.severity }), f.title))
    if (open(s).length > 3) $('about').append(el('a', { href: '/run/' + encodeURIComponent(s.review.run) + '/', textContent: 'and ' + (open(s).length - 3) + ' more' }))
  }
  if (data.guessed) $('about').append(el('span', { textContent: 'Guessed from the routes. Write .loupe/app.json to list what the app really has.' }))
}
const command = (text) => { const b = el('button', { type: 'button', textContent: 'Copy', onclick: async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied' } catch { b.textContent = 'Select it and copy' } } }); return el('p', {}, el('code', { textContent: text }), b) }
function drawNotice() {
  const say = data.errors.map((e) => e.message)
  if (problem) say.push(problem.message)
  if (data.pending) say.push('Reading the list of screens from the app…')
  $('notice').hidden = !say.length
  $('notice').replaceChildren(...say.map((t) => el('p', { textContent: t })))
  if (problem?.code === 'not-running') $('notice').append(...(data.start ? [el('p', { textContent: 'Start it, and the screens appear here:' }), command(data.start)] : [el('p', { textContent: 'Start it the way you usually do. Put the command in .claude/loupe.json as start.command and it shows here.' })]))
}
// What the frames show. News about anything else (a finding, a new screen) leaves them alone.
let drawn = ''
const showing = () => JSON.stringify(gone() ? null : group ? [size, data.screens.flatMap((s, i) => (s.group === data.screens[at].group ? [i, s.url, s.name] : []))] : data.screens[at].url)
function draw(always = true) {
  const some = data.screens.length > 0
  for (const id of ['prev', 'next', 'whole', 'size']) $(id).disabled = !some
  $('tab').hidden = $('about').hidden = !some
  $('one').hidden = !some || group || gone(); $('grid').hidden = !some || !group || gone()
  $('whole').textContent = group ? 'Show one screen' : 'Show whole group'
  drawNotice(); drawList()
  if (!some) { drawn = ''; $('one').replaceChildren(); return $('grid').replaceChildren() }
  $('tab').href = data.screens[at].url
  drawAbout()
  const want = showing(), same = want === drawn
  drawn = want
  if (same && !always) return false
  if (gone()) { watcher?.disconnect(); $('one').replaceChildren(); return $('grid').replaceChildren() }
  if (group) { $('one').replaceChildren(); drawGrid() } else { watcher?.disconnect(); $('grid').replaceChildren(); drawOne() }
}
function go(i, push = true) { const n = data.screens.length; if (!n) return; at = (i + n) % n; keep(push); draw(); look() }
function goTo({ id, group: g, size: s }) { group = g; size = data.sizes.includes(s) ? s : ''; $('size').value = size; at = Math.max(0, data.screens.findIndex((x) => x.id === id)) }

function take(next) {
  const was = data.screens[at]
  data = next
  $('name').textContent = data.name ?? ''; document.title = (data.name ? data.name + ', ' : '') + 'Loupe app board'
  $('size').replaceChildren(new Option('Fill the window', ''), ...data.sizes.map((s) => new Option(s.replace('x', ' × '), s)))
  goTo(was ? { id: was.id, group, size } : readPlace())
  // The same screen under a new name keeps the place too.
  if (was && data.screens[at]?.id !== was.id) at = Math.max(0, data.screens.findIndex((s) => s.url === was.url))
  if (data.screens.length) keep(false)
  return draw(false) !== false
}
const load = async () => take(await get('/app/data.json')) // true when the frames were drawn anew

// ---- live: a changed file loads the app again, at the same place. The new page is swapped in
// once it has loaded, so nothing blinks.
function reload() {
  if (gone()) return
  for (const old of document.querySelectorAll('#one iframe, #grid iframe')) {
    const s = data.screens[group ? old.parentElement.dataset.at : at], next = frame(s), box = old.parentElement
    if (old.dataset.old) { old.remove(); continue }
    old.dataset.old = '1'; next.style.cssText = old.style.cssText; next.style.visibility = 'hidden'
    const swap = () => { next.style.visibility = ''; old.remove(); group ? next.parentElement && fill(box) : fitOne() }
    next.onload = swap; setTimeout(swap, 5000)
    box.append(next)
  }
}
let looking = 0
async function look() {
  const me = ++looking
  try {
    const now = await get('/app/now.json?screen=' + encodeURIComponent(data.screens[at]?.id ?? ''))
    if (me !== looking) return
    const was = problem, hid = gone(); problem = now.problem
    let fresh = false
    if (now.list !== data.list) fresh = await load()
    else if (hid !== gone()) { draw(); fresh = true } else if (was?.message !== problem?.message) drawNotice()
    if (!fresh && seen !== null && seen !== now.stamp) reload()
    seen = now.stamp
    $('live').textContent = 'Live' + (now.last ? '. Last change ' + new Date(now.last.at).toLocaleTimeString() + ', ' + now.last.file : '')
    $('live').title = $('live').textContent
  } catch { if (me === looking) $('live').textContent = $('live').title = "Not live: the gallery isn't answering. Start it again to go on." }
  if (me === looking) setTimeout(() => me === looking && look(), 1000)
}

$('grid').onscroll = () => { if ($('grid').firstChild) scrolled = { group: data.screens[at].group, top: $('grid').scrollTop } }
$('q').oninput = drawList
$('q').onkeydown = (e) => { if (e.key === 'Enter') { const [first] = found(); if (first !== undefined) { app.classList.remove('listing'); go(first) } } }
$('prev').onclick = () => go(at - 1); $('next').onclick = () => go(at + 1)
$('whole').onclick = () => { group = !group; go(at) }
$('size').onchange = (e) => { size = e.target.value; keep(false); draw() }
$('open-list').onclick = () => { app.classList.toggle('listing'); if (app.classList.contains('listing')) { showRow(); $('q').focus() } }
$('close-list').onclick = () => { app.classList.remove('listing'); $('open-list').focus() }
addEventListener('popstate', () => { goTo(readPlace()); draw(); look() })
addEventListener('hashchange', () => { if (location.hash !== place()) { goTo(readPlace()); draw() } })
addEventListener('resize', () => { fitOne(); document.querySelectorAll('#grid .view').forEach(fill) })
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { if (e.key === 'Escape') e.target.blur(); return }
  if (e.key === '/') { e.preventDefault(); if (!$('list').offsetParent) app.classList.add('listing'); $('q').focus(); $('q').select() }
  else if (e.key === 'j' || e.key === 'ArrowRight') go(at + 1)
  else if (e.key === 'k' || e.key === 'ArrowLeft') go(at - 1)
})
load().catch(() => {}).then(look)
`

export const boardPage = ({ nav = '', sidecar = false } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Loupe app board</title><style>${CSS}${STYLE}</style></head>
<body><div class="app">
<div class="brand">${LOGO}<b>Loupe</b><span class="sep">/</span><span class="name" id="name"></span><nav>${nav}</nav></div>
<div class="side"><div class="find"><input id="q" type="search" placeholder="Find a screen" aria-label="Find a screen" autocomplete="off"><button type="button" id="close-list">Close</button></div><p id="count" role="status"></p><div id="list"></div></div>
<main class="stage"><div class="tools"><button type="button" id="open-list">Screens</button><button type="button" id="prev">Previous</button><button type="button" id="next">Next</button><button type="button" id="whole">Show whole group</button><select id="size" aria-label="Size"></select><a id="tab" target="_blank" rel="noopener">Open in a tab</a><a id="playbook" href="/app/playbook">Playbook</a><span class="end" id="live" role="status"></span></div>
<div class="about" id="about"></div><div id="notice" hidden></div><div id="one"></div><div id="grid" hidden></div></main>
</div><script>${SCRIPT}</script></body></html>`.replace('<body>', () => (sidecar ? '<body data-sidecar>' : '<body>'))
