// Loupe — the app board's page. Everything that comes from the project is put in as text.
// The app itself runs in frames from its own address, so it can't reach the gallery.
import { CSS, REFRESH, WHOLE, brandBar, given } from '../report.mjs'
import { ICON } from './look.mjs'

export interface BoardPageOptions {
  nav?: string
  sidecar?: boolean
  data?: unknown
}

const STYLE = `
html,body{height:100%}body{overflow:hidden}
.app{height:100vh;height:100dvh;display:grid;grid-template-columns:288px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
.app{background:var(--bg)}.app>.brand{grid-column:1/-1}
.app>.brand .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.app button,.app select,.app input{font:inherit;font-size:13px;color:var(--fg);background:var(--surface);border:1px solid var(--line2);border-radius:var(--r2);padding:5px 11px;min-height:32px}
.app button{cursor:pointer}.app button:hover{border-color:var(--mute)}.app button:disabled{color:var(--faint);cursor:default;border-color:var(--line)}
.app ::placeholder{color:var(--mute)}
.side{display:flex;flex-direction:column;min-height:0}
.find{padding:12px 12px 8px;display:flex;gap:8px}.find input{flex:1;min-width:0;min-height:38px;border:0;padding:0 16px;background:var(--sunk);border-radius:var(--r3)}#close-list{display:none;width:38px;min-width:38px;padding:0;place-items:center}#close-list svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#count{padding:0 16px 8px;font-size:12px;color:var(--mute);margin:0}
#list{overflow:auto;flex:1;min-height:0;padding:0 4px 24px 10px}
#list summary{cursor:pointer;font-weight:600;font-size:13px;padding:7px 8px;border-radius:var(--r1)}#list summary span{font-weight:400;color:var(--mute);margin-left:6px;font-variant-numeric:tabular-nums}#list summary:hover{background:var(--sunk)}
#list button{display:flex;align-items:baseline;gap:8px;width:100%;text-align:left;border:0;background:none;padding:5px 8px 5px 22px;min-height:30px;border-radius:var(--r1);color:var(--fg2)}
#list button:hover{background:var(--sunk)}#list button[aria-current=true]{background:var(--surface);box-shadow:0 0 0 1px var(--line),0 1px 3px #0000000f;color:var(--fg);font-weight:600}
#list button .n{overflow-wrap:anywhere;min-width:0}.found{margin-left:auto;flex:none;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--mute)}.found.high{color:var(--high)}.found.medium{color:var(--medium)}
#list h3{font:500 13px/1.4 var(--sans);letter-spacing:0;color:var(--fg);margin:6px 8px 1px 22px}#list button.state{padding-left:34px}
#list p{padding:8px;color:var(--mute);font-size:13px;margin:0}
.stage{display:flex;flex-direction:column;min-width:0;min-height:0;margin:0 10px 10px 0;border-radius:var(--r4);overflow:hidden;background:var(--surface);box-shadow:0 0 0 1px var(--line),0 1px 3px #0000000a}
.tools{position:relative;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:14px 20px 12px;border-bottom:1px solid var(--line)}
.tools .end{margin-left:auto;font-size:12.5px;color:var(--mute);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tools a{font-size:13px;white-space:nowrap}#open-list{display:none}
#more{display:none;width:36px;min-width:36px;padding:0;place-items:center}#more svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#board-more{position:absolute;z-index:30;top:calc(100% - 6px);right:12px;width:min(270px,calc(100% - 24px));max-height:min(520px,calc(100vh - 140px));overflow:auto;padding:8px;background:var(--surface);border-radius:var(--r3);box-shadow:0 0 0 1px var(--line2),0 18px 44px -18px #0009;opacity:0;visibility:hidden;pointer-events:none;transform:translateY(-6px) scale(.98);transform-origin:top right;transition:opacity .14s,transform .14s,visibility .14s}
#board-more.open{opacity:1;visibility:visible;pointer-events:auto;transform:translateY(0) scale(1)}
#board-more .board-more-head{display:flex;align-items:center;gap:8px;padding:2px 2px 6px 8px;color:var(--fg2);font-size:13px;font-weight:600}#board-more .board-more-head span{flex:1}#board-more .board-more-head button{width:32px;min-width:32px;min-height:32px;padding:0;display:grid;place-items:center}
#board-more button,#board-more a{display:flex;align-items:center;gap:10px;width:100%;min-height:40px;padding:6px 9px;border:0;background:none;text-align:left;text-decoration:none;border-radius:var(--r2);color:var(--fg2)}#board-more button:hover:not(:disabled),#board-more a:hover{background:var(--hover);color:var(--fg)}
#board-more button:disabled{color:var(--faint);cursor:default}#board-more svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#board-more hr{height:1px;border:0;background:var(--line2);margin:5px 8px}#board-more label{display:flex;align-items:center;gap:10px;padding:7px 9px;color:var(--mute);font-size:13px}#board-more select{flex:1;min-width:0;min-height:34px;padding:5px 8px;background:var(--bg);border:1px solid var(--line2)}
#board-more .phone-only{display:none}#board-more .more-zoom{display:flex;align-items:center;gap:4px;padding:3px 6px}#board-more .more-zoom button{width:40px;min-width:40px;justify-content:center;padding:0}#board-more .more-zoom output{flex:1;text-align:center;font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--fg2)}
.about{padding:9px 20px;font-size:13px;color:var(--mute);display:flex;flex-wrap:wrap;gap:2px 18px;align-items:baseline;border-bottom:1px solid var(--line)}
.about h1{font-size:20px;line-height:1.25;color:var(--fg);letter-spacing:-.012em}.about .finding{flex:0 1 auto;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg)}.about .dot{margin-right:7px}.about .mono{color:var(--fg2);overflow-wrap:anywhere}
#notice{margin:16px;padding:14px 16px;border:1px solid var(--line2);border-radius:var(--r3);background:var(--surface);font-size:14px;max-width:70ch}#notice p{margin:0 0 6px}#notice p:last-child{margin:0}#notice code{font-family:var(--mono);font-size:12.5px;background:var(--sunk);padding:3px 7px;border-radius:var(--r0);margin-right:8px;overflow-wrap:anywhere}
#one{flex:1;min-height:0;position:relative;overflow:auto;overscroll-behavior:contain;background:var(--sunk)}
iframe:not(.up),#one .page:not(.up){opacity:0}#one .page{position:absolute;overflow:hidden;background:#fff}#one .page.sized{box-shadow:0 0 0 1px var(--line2)}#one iframe{position:absolute;inset:0;border:0;transform-origin:0 0;background:#fff}
.zoom{display:flex;align-items:center;gap:2px}.zoom button{display:grid;place-items:center;min-width:32px;padding:5px 8px}.zoom button svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.zoom output{min-width:48px;text-align:center;font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--fg2)}.zoom .fit{margin-left:2px}
#grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card,320px)),1fr));grid-auto-rows:max-content;gap:18px;padding:18px 16px;align-content:start}
.card{border:1px solid var(--line);border-radius:var(--r3);overflow:hidden;background:var(--surface);min-width:0}.card button{display:flex;align-items:baseline;gap:8px;width:100%;border:0;border-top:1px solid var(--line);border-radius:0;text-align:left;background:none;overflow-wrap:anywhere}
.card .view{position:relative;overflow:hidden;background:var(--sunk)}.card iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0;pointer-events:none;background:#fff}
.app [hidden]{display:none!important}
@media (max-width:820px){
  .app{grid-template-columns:minmax(0,1fr)}.side{display:none}.app.listing::after{content:"";position:fixed;z-index:19;inset:0;background:#0007;backdrop-filter:blur(2px)}.app.listing .side{display:flex;position:fixed;z-index:20;inset:10px 10px 10px auto;width:min(340px,calc(100% - 20px));padding-top:8px;background:var(--bg);border-radius:var(--r4);box-shadow:0 0 0 1px var(--line),0 22px 64px #0008}.app.listing .stage{display:flex}#open-list{display:inline-block}#close-list{display:grid}
  
  .stage{margin:0 6px 6px}.app>.brand{grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:8px 12px}.app>.brand nav{grid-column:1/-1;grid-row:2}.app>.brand nav a{flex:1;text-align:center;padding:7px 10px}
  .tools{padding:8px 12px;gap:6px;flex-wrap:nowrap}.tools button,.tools select{padding:5px 9px}.about{padding:7px 12px}#list button{min-height:40px;align-items:center}
  .tools>#prev,.tools>#next,.tools>#whole,.tools>#size,.tools>#zoom-tools,.tools>#tab,.tools>#pictures,.tools>#playbook,.tools>#live{display:none!important}.tools>#open-list{margin-right:auto}.tools>#more{display:grid;margin-left:auto}
  #board-more .phone-only{display:flex}
}
@media (max-width:820px){.about .files,.about .finding~.finding{display:none}}
@media (min-width:821px) and (max-width:1152px){.tools>#tab,.tools>#pictures,.tools>#playbook,.tools>#live{display:none}.tools>#more{display:grid;margin-left:auto}}
@media (prefers-reduced-motion:reduce){#board-more{transition:none}}
`

const SCRIPT = String.raw`
const $ = (id) => document.getElementById(id), ask = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids.filter((x) => x != null)); return e }
const get = async (path) => { const r = await ask(path, { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); return r.json() }
const app = document.querySelector('.app')
const gone = () => !!problem && problem.code !== 'slow'
let data = { screens: [], errors: [], warnings: [], sizes: [] }, at = 0, group = false, size = '', zoom = 1, problem = null, seen = null

// ---- the place, in the address: #screen=<id>&view=group&size=390x844
const zoomOf = (v) => Math.min(4, Math.max(1, Math.round((Number(v) || 100) / 5) * 5 / 100))
const readPlace = () => { const q = new URLSearchParams(location.hash.slice(1)); return { id: q.get('screen'), group: q.get('view') === 'group', size: q.get('size') ?? '', zoom: zoomOf(q.get('zoom')) } }
const place = () => { const q = new URLSearchParams(); if (data.screens[at]) q.set('screen', data.screens[at].id); if (group) q.set('view', 'group'); if (size) q.set('size', size); if (!group && zoom !== 1) q.set('zoom', String(Math.round(zoom * 100))); return '#' + q }
const keep = (push) => { if (place() !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', place()) }

// ---- the list
const found = () => { const words = $('q').value.toLowerCase().split(/\s+/).filter(Boolean); return data.screens.map((s, i) => i).filter((i) => { const t = (data.screens[i].group + ' ' + data.screens[i].name).toLowerCase(); return words.every((w) => t.includes(w)) }) }
function drawList() {
  const hits = found(), by = new Map(), searching = $('q').value.trim() !== ''
  for (const i of hits) by.set(data.screens[i].group, [...(by.get(data.screens[i].group) ?? []), i])
  $('count').textContent = searching ? hits.length + ' of ' + data.screens.length + ' screens' : data.screens.length + (data.screens.length === 1 ? ' screen' : ' screens') + (data.guessed ? ', guessed from the routes' : '')
  $('list').replaceChildren(...[...by].map(([name, list]) => {
    const d = el('details', { open: searching || list.includes(at) }, el('summary', {}, name, el('span', { textContent: list.length })))
    // A screen with several states is named once, its states below it.
    const by = new Map(); for (const i of list) { const t = data.screens[i].title ?? data.screens[i].name; by.set(t, [...(by.get(t) ?? []), i]) }
    for (const [title, own] of by) { if (own.length === 1) { d.append(row(own[0])); continue } d.append(el('h3', { textContent: title })); for (const i of own) d.append(row(i, [data.screens[i].state, data.screens[i].theme].filter(Boolean).join(', ') || 'Usual')) }
    return d
  }))
  if (!hits.length && data.screens.length) $('list').append(el('p', { textContent: 'No screen has those words.' }))
  showRow()
}
function row(i, state) { const s = data.screens[i]; return el('button', { type: 'button', className: state ? 'state' : '', ...(state ? { 'aria-label': s.name } : {}), 'data-id': s.id, 'aria-current': String(i === at), ...foundWords(s), onclick: () => { app.classList.remove('listing'); $('open-list').setAttribute('aria-expanded', 'false'); go(i) } }, el('span', { className: 'n', textContent: state || s.name }), foundCount(s)) }
const caption = (b, s) => { b.replaceChildren(...[el('span', { className: 'n', textContent: s.name }), foundCount(s)].filter(Boolean)); b.removeAttribute('aria-label'); for (const [k, v] of Object.entries(foundWords(s))) b.setAttribute(k, v); return b }
const foundWords = (s) => (open(s).length ? { 'aria-label': s.name + ', ' + many(open(s).length) } : {})
const foundCount = (s) => (open(s).length ? el('span', { className: 'found ' + open(s)[0].severity, textContent: open(s).length }) : null)
const open = (s) => s.review?.open ?? [], many = (n) => n + (n === 1 ? ' open finding' : ' open findings')
const showRow = () => { const r = $('list').querySelector('[aria-current=true]'); if (r && r.offsetParent) { const a = r.getBoundingClientRect(), b = $('list').getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) $('list').scrollTop += a.top - b.top - b.height / 3 } }

// ---- a page of the app, drawn at a size and scaled to its box
/** It is seen once it is drawn, or when it takes long; until then what was there stays. */
const frame = (s, then) => {
  const f = el('iframe', { title: s.name, src: s.url, sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads', referrerPolicy: 'no-referrer' })
  let done = false
  const show = () => { if (done) return; done = true; f.classList.add('up'); then?.() }
  f.addEventListener('load', () => requestAnimationFrame(() => requestAnimationFrame(show))); setTimeout(show, 1500)
  return f
}
const wh = (v) => v.split('x').map(Number)
function fitOne() {
  for (const page of $('one').children) fitPage(page)
}
function fitPage(page) {
  const box = $('one').getBoundingClientRect()
  const [w, h] = size ? wh(size) : [box.width, box.height], pad = size ? 24 : 0
  const base = size ? Math.min(1, (box.width - pad) / w, (box.height - pad) / h) : 1, k = base * zoom
  page.classList.toggle('sized', !!size)
  Object.assign(page.style, { width: w * k + 'px', height: h * k + 'px', left: Math.max(0, (box.width - w * k) / 2) + 'px', top: Math.max(0, size ? (box.height - h * k) / 2 : 0) + 'px' })
  for (const f of page.children) Object.assign(f.style, { width: w + 'px', height: h + 'px', transform: 'scale(' + k + ')' })
}
function zoomBy(v) {
  if (group || !data.screens.length) return
  const box = $('one'), page = box.firstElementChild, before = page?.getBoundingClientRect(), b = box.getBoundingClientRect()
  const x = before ? (b.left + b.width / 2 - before.left) / zoom : 0, y = before ? (b.top + b.height / 2 - before.top) / zoom : 0
  zoom = zoomOf(Math.round((typeof v === 'number' ? zoom * v : 1) * 100))
  keep(false); fitOne(); drawZoom()
  if (page && before) {
    const after = page.getBoundingClientRect()
    box.scrollLeft = Math.max(0, after.left - b.left + x * zoom - b.width / 2)
    box.scrollTop = Math.max(0, after.top - b.top + y * zoom - b.height / 2)
  }
}
function drawZoom() {
  $('zoom-out').disabled = group || zoom <= 1; $('zoom-in').disabled = group || zoom >= 4
  $('zoom-fit').disabled = group || zoom === 1; $('zoom-value').textContent = Math.round(zoom * 100) + '%'
  $('zoom-tools').hidden = group || !data.screens.length
  $('more-zoom-out').disabled = group || zoom <= 1; $('more-zoom-in').disabled = group || zoom >= 4
  $('more-zoom-fit').disabled = group || zoom === 1; $('more-zoom-value').textContent = Math.round(zoom * 100) + '%'
}
function drawOne() {
  const last = [...$('one').children]; for (const f of $('one').querySelectorAll('iframe')) f.dataset.old = '1'
  const page = el('div', { className: 'page' }, frame(data.screens[at], () => { page.classList.add('up'); for (const x of last) x.remove() }))
  $('one').prepend(page); fitOne()
}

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
    return [el('div', { className: 'card' }, view, caption(el('button', { type: 'button', onclick: () => { group = false; go(i) } }), s))]
  }))
  // Where it was, or at the screen it was opened from.
  if (scrolled.group === data.screens[at].group) $('grid').scrollTop = scrolled.top
  else { const card = $('grid').querySelector('[data-at="' + at + '"]').parentElement; $('grid').scrollTop = 0; if (card.offsetTop + card.offsetHeight > $('grid').offsetTop + $('grid').clientHeight) $('grid').scrollTop = card.offsetTop - $('grid').offsetTop - 18 }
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
  if (problem?.code === 'not-running') $('notice').append(...(data.start ? [el('p', { textContent: 'Start it, and the screens appear here:' }), command(data.start)] : [el('p', { textContent: 'Start it the way you usually do. Put the command in .loupe/profile.json as start.command and it shows here.' })]))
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
  drawNotice(); drawList(); drawZoom(); drawBoardMore()
  if (!some) { drawn = ''; $('one').replaceChildren(); return $('grid').replaceChildren() }
  $('tab').href = data.screens[at].url
  drawAbout()
  const want = showing(), same = want === drawn
  drawn = want
  // The frames stay; what is said of each may be new.
  if (same && group) for (const c of $('grid').children) caption(c.querySelector('button'), data.screens[c.querySelector('.view').dataset.at])
  if (same && !always) return false
  if (gone()) { watcher?.disconnect(); $('one').replaceChildren(); return $('grid').replaceChildren() }
  if (group) { $('one').replaceChildren(); drawGrid() } else { watcher?.disconnect(); $('grid').replaceChildren(); drawOne() }
}
function go(i, push = true) { const n = data.screens.length; if (!n) return; at = (i + n) % n; keep(push); draw(); look() }
function goTo({ id, group: g, size: s, zoom: z }) { group = g; size = data.sizes.includes(s) ? s : ''; zoom = group ? 1 : z ?? 1; $('size').value = size; at = Math.max(0, data.screens.findIndex((x) => x.id === id)) }

function take(next) {
  const was = data.screens[at]
  data = next
  $('name').textContent = data.name ?? ''; document.title = (data.name ? data.name + ', ' : '') + 'Loupe app board'
  $('size').replaceChildren(new Option('Fill the window', ''), ...data.sizes.map((s) => new Option(s.replace('x', ' × '), s)))
  $('more-size').replaceChildren(new Option('Fill the window', ''), ...data.sizes.map((s) => new Option(s.replace('x', ' × '), s)))
  goTo(was ? { id: was.id, group, size, zoom } : readPlace())
  // The same screen under a new name keeps the place too.
  if (was && data.screens[at]?.id !== was.id) at = Math.max(0, data.screens.findIndex((s) => s.url === was.url))
  if (data.screens.length) keep(false)
  return draw(false) !== false
}
function drawBoardMore() {
  $('more-prev').disabled = $('prev').disabled; $('more-next').disabled = $('next').disabled
  $('more-whole').disabled = $('whole').disabled; $('more-whole').querySelector('span').textContent = group ? 'Show one screen' : 'Show whole group'
  $('more-size').disabled = $('size').disabled; $('more-size').value = size
  $('board-more').querySelector('.more-zoom').hidden = group || !data.screens.length
  $('more-tab').href = $('tab').href
}
function closeBoardMore(back = false) {
  $('board-more').classList.remove('open'); $('board-more').setAttribute('aria-hidden', 'true')
  $('more').setAttribute('aria-expanded', 'false')
  if (back) $('more').focus()
}
function toggleBoardMore() {
  const open = !$('board-more').classList.contains('open')
  if (!open) return closeBoardMore(true)
  drawBoardMore(); $('board-more').classList.add('open'); $('board-more').setAttribute('aria-hidden', 'false'); $('more').setAttribute('aria-expanded', 'true')
  ([...$('board-more').querySelectorAll('button.phone-only:not(:disabled),select#more-size')].find((x) => x.offsetParent) ?? $('more-tab') ?? $('close-board-more')).focus()
}
const given = () => { const g = $('given'); if (!g) return null; g.remove(); return JSON.parse(g.textContent) }
const load = async () => take(given() ?? await get('/app/data.json')) // true when the frames were drawn anew

// ---- live: a changed file loads the app again, at the same place. The new page is swapped in
// once it has loaded, so nothing blinks.
function reload() {
  if (gone()) return
  for (const old of document.querySelectorAll('#one iframe, #grid iframe')) {
    const s = data.screens[group ? old.parentElement.dataset.at : at], box = old.parentElement
    if (old.dataset.old) { if (box.children.length > 1) old.remove(); continue }
    const next = frame(s, () => { box.classList.add('up'); old.remove(); group ? next.parentElement && fill(box) : fitOne() })
    old.dataset.old = '1'; next.style.cssText = old.style.cssText
    box.prepend(next)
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
    $('live').textContent = (now.last ? 'Last change ' + new Date(now.last.at).toLocaleTimeString() + ', ' + now.last.file : '')
    $('live').title = $('live').textContent
  } catch { if (me === looking) $('live').textContent = $('live').title = "Not live: the gallery isn't answering. Start it again to go on." }
  if (me === looking) setTimeout(() => me === looking && look(), 1000)
}

/** The list and the screens again, now. */
$('refresh').onclick = async () => {
  const b = $('refresh'); if (b.getAttribute('aria-busy')) return
  b.setAttribute('aria-busy', 'true')
  try { if (!await load()) reload(); await new Promise((r) => setTimeout(r, 500)) } catch {}
  b.removeAttribute('aria-busy'); look()
}
$('grid').onscroll = () => { if ($('grid').firstChild) scrolled = { group: data.screens[at].group, top: $('grid').scrollTop } }
$('q').oninput = drawList
$('q').onkeydown = (e) => { if (e.key === 'Enter') { const [first] = found(); if (first !== undefined) { app.classList.remove('listing'); $('open-list').setAttribute('aria-expanded', 'false'); go(first) } } }
$('prev').onclick = () => go(at - 1); $('next').onclick = () => go(at + 1)
$('whole').onclick = () => { group = !group; if (group) zoom = 1; go(at) }
$('size').onchange = (e) => { size = e.target.value; keep(false); draw() }
$('zoom-out').onclick = () => zoomBy(0.8)
$('zoom-in').onclick = () => zoomBy(1.25)
$('zoom-fit').onclick = () => zoomBy('fit')
$('more').onclick = toggleBoardMore
$('close-board-more').onclick = () => closeBoardMore(true)
for (const [id, action] of [['more-prev', 'prev'], ['more-next', 'next'], ['more-whole', 'whole'], ['more-zoom-out', 'zoom-out'], ['more-zoom-in', 'zoom-in'], ['more-zoom-fit', 'zoom-fit']]) $(id).onclick = () => { $(action).click(); closeBoardMore(true) }
$('more-size').onchange = (e) => { $('size').value = e.target.value; $('size').onchange({ target: $('size') }); closeBoardMore(true) }
$('open-list').onclick = () => { app.classList.toggle('listing'); const open = app.classList.contains('listing'); $('open-list').setAttribute('aria-expanded', String(open)); if (open) { showRow(); $('q').focus() } else $('open-list').focus() }
$('close-list').onclick = () => { app.classList.remove('listing'); $('open-list').setAttribute('aria-expanded', 'false'); $('open-list').focus() }
addEventListener('popstate', () => { goTo(readPlace()); draw(); look() })
addEventListener('hashchange', () => { if (location.hash !== place()) { goTo(readPlace()); draw() } })
addEventListener('resize', () => { closeBoardMore(); fitOne(); document.querySelectorAll('#grid .view').forEach(fill) })
$('board-more').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeBoardMore(true); return } const all = [...$('board-more').querySelectorAll('button:not(:disabled),a,select')].filter((x) => x.offsetParent), i = all.indexOf(document.activeElement), by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); all[(i + by + all.length) % all.length].focus() } })
addEventListener('pointerdown', (e) => { if (!$('board-more').contains(e.target) && !$('more').contains(e.target)) closeBoardMore(); if (app.classList.contains('listing') && !document.querySelector('.side').contains(e.target) && !$('open-list').contains(e.target)) { app.classList.remove('listing'); $('open-list').setAttribute('aria-expanded', 'false'); $('open-list').focus() } })
$('one').addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey || group) return
  e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.002))
}, { passive: false })
addEventListener('keydown', (e) => {
  if (e.altKey) return
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) { if (e.key === 'Escape') { if ($('board-more').classList.contains('open')) closeBoardMore(true); else if (app.classList.contains('listing')) { app.classList.remove('listing'); $('open-list').setAttribute('aria-expanded', 'false'); $('open-list').focus() } else e.target.blur() } return }
  if (e.key === 'Escape') { if ($('board-more').classList.contains('open')) { e.preventDefault(); closeBoardMore(true) } else if (app.classList.contains('listing')) { e.preventDefault(); app.classList.remove('listing'); $('open-list').setAttribute('aria-expanded', 'false'); $('open-list').focus() } return }
  if ((e.ctrlKey || e.metaKey) && !group && /^[+=0-]$/.test(e.key)) {
    e.preventDefault(); e.key === '0' ? zoomBy('fit') : zoomBy(e.key === '-' ? 0.8 : 1.25); return
  }
  if (e.ctrlKey || e.metaKey) return
  if (!group && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) { e.preventDefault(); e.key === '0' ? zoomBy('fit') : zoomBy(e.key === '-' ? 0.8 : 1.25) }
  else if (e.key === '/') { e.preventDefault(); if (!$('list').offsetParent) { app.classList.add('listing'); $('open-list').setAttribute('aria-expanded', 'true') } $('q').focus(); $('q').select() }
  else if (e.key === 'j' || e.key === 'ArrowRight') go(at + 1)
  else if (e.key === 'k' || e.key === 'ArrowLeft') go(at - 1)
})
load().catch(() => {}).then(look)
`

export const boardPage = ({ nav = '', sidecar = false, data = null }: BoardPageOptions = {}): string =>
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark">${WHOLE}<meta name="viewport" content="width=device-width,initial-scale=1"><title>Loupe app board</title>${ICON}<style>${CSS}${STYLE}</style></head>
<body><div class="app">
${brandBar({ crumb: '<span class="name" id="name"></span>', nav, end: REFRESH })}
<div class="side"><div class="find"><input id="q" type="search" placeholder="Find a screen" aria-label="Find a screen" autocomplete="off"><button type="button" id="close-list" aria-label="Close screens" title="Close screens"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5"/></svg></button></div><p id="count" role="status"></p><div id="list" class="scrolls"></div></div>
<main class="stage"><div class="tools"><button type="button" id="open-list" aria-haspopup="true" aria-expanded="false" aria-controls="list">Screens</button><button type="button" id="prev">Previous</button><button type="button" id="next">Next</button><button type="button" id="whole">Show whole group</button><select id="size" aria-label="Size"></select><div class="zoom" id="zoom-tools" role="group" aria-label="Preview zoom"><button type="button" id="zoom-out" aria-label="Zoom out" title="Zoom out (-)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4zM11 11l3.5 3.5M4.8 7h4.4"/></svg></button><output id="zoom-value" aria-label="Zoom level">100%</output><button type="button" id="zoom-in" aria-label="Zoom in" title="Zoom in (+)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4zM11 11l3.5 3.5M4.8 7h4.4M7 4.8v4.4"/></svg></button><button type="button" id="zoom-fit" class="fit" title="Fit the preview (0)">Fit</button></div><a id="tab" target="_blank" rel="noopener">Open in a tab</a><a id="pictures" href="/app/pictures">Pictures</a><a id="playbook" href="/app/playbook">Playbook</a><span class="end" id="live" role="status"></span><button type="button" id="more" aria-label="More tools" title="More tools" aria-haspopup="dialog" aria-expanded="false" aria-controls="board-more"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h.01M8 8h.01M12.5 8h.01"/></svg></button><div id="board-more" role="dialog" aria-label="Board tools" aria-hidden="true"><div class="board-more-head"><span>Tools</span><button type="button" id="close-board-more" aria-label="Close tools" title="Close tools"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5"/></svg></button></div><button type="button" id="more-prev" class="phone-only"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg><span>Previous</span></button><button type="button" id="more-next" class="phone-only"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg><span>Next</span></button><button type="button" id="more-whole" class="phone-only"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z"/></svg><span>Show whole group</span></button><label class="phone-only">Size <select id="more-size" aria-label="Size"></select></label><div class="more-zoom phone-only" role="group" aria-label="Preview zoom"><button type="button" id="more-zoom-out" aria-label="Zoom out" title="Zoom out"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4zM11 11l3.5 3.5M4.8 7h4.4"/></svg></button><output id="more-zoom-value" aria-label="Zoom level">100%</output><button type="button" id="more-zoom-in" aria-label="Zoom in" title="Zoom in"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4zM11 11l3.5 3.5M4.8 7h4.4M7 4.8v4.4"/></svg></button><button type="button" id="more-zoom-fit" aria-label="Fit preview" title="Fit preview"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg></button></div><hr><a id="more-tab" target="_blank" rel="noopener"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3h7v7M13 3 5 11M11 13H3V5"/></svg><span>Open in a tab</span></a><a href="/app/pictures"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3h11v10h-11zM2.8 11l3-3.2 2.4 2.4 2-1.9 3 2.8M10.4 6.1h.1"/></svg><span>Pictures</span></a><a href="/app/playbook"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h8l2 2v9H3zM5 6h5M5 9h5M5 12h3"/></svg><span>Playbook</span></a></div></div>
<div class="about" id="about"></div><div id="notice" hidden></div><div id="one"></div><div id="grid" hidden></div></main>
</div>${given(data)}<script>${SCRIPT}</script><i id="page-end" hidden></i></body></html>`.replace(
    '<body>',
    () => (sidecar ? '<body data-sidecar>' : '<body>'),
  )
