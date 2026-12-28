// Loupe — what runs inside a page of the booklet: choosing elements, drawing an area, typing on
// the page, and the marks on it. The page has an address of its own to the browser (it is
// sandboxed), so it only talks with the booklet around it, by message.
export function inside() {
  const say = (kind, more = {}) => parent.postMessage({ loupe: kind, ...more }, '*')
  let mode = 'use', marks = [], k = 1, chosen = null, over = null, typing = null, drag = null, ready = false
  const host = document.createElement('loupe-tools')
  host.style.cssText = 'all:initial;position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none'
  const top = host.attachShadow({ mode: 'closed' })
  top.innerHTML = `<style>
  :host{--pen:#d8432b;--k:1}
  *{corner-shape:squircle}
  .box{position:absolute;box-sizing:border-box;outline:calc(1.5px*var(--k)) solid var(--pen);pointer-events:none}
  .box.over{outline-style:dashed;outline-width:calc(1px*var(--k))}
  .box i{position:absolute;width:calc(7px*var(--k));height:calc(7px*var(--k));background:#fff;outline:calc(1.5px*var(--k)) solid var(--pen);margin:calc(-3.5px*var(--k))}
  .tag{position:absolute;left:calc(-1.5px*var(--k));bottom:100%;margin-bottom:calc(3px*var(--k));white-space:nowrap;font:600 calc(11.5px*var(--k))/1.5 "Loupe Sans",system-ui,sans-serif;color:#fff;background:var(--pen);padding:0 calc(6px*var(--k));border-radius:calc(7px*var(--k))}
  .tag.low{bottom:auto;top:100%;margin:calc(3px*var(--k)) 0 0}
  .pin{position:absolute;pointer-events:auto;cursor:pointer;all:unset;position:absolute;box-sizing:border-box;min-width:calc(24px*var(--k));height:calc(24px*var(--k));padding:0 calc(5px*var(--k));border-radius:calc(11px*var(--k));background:var(--pen);color:#fff;font:600 calc(12px*var(--k))/calc(24px*var(--k)) "Loupe Sans",system-ui,sans-serif;text-align:center;box-shadow:0 0 0 calc(2px*var(--k)) #fff,0 calc(2px*var(--k)) calc(8px*var(--k)) #0004;pointer-events:auto;cursor:pointer}
  .pin.done{background:#345a3d}.pin:focus-visible{outline:calc(2px*var(--k)) solid #000}
  .pin::after{content:attr(data-t);position:absolute;right:0;top:calc(100% + 7px*var(--k));width:max-content;max-width:calc(260px*var(--k));padding:calc(7px*var(--k)) calc(12px*var(--k));border-radius:calc(14px*var(--k));background:#212420;color:#f9f9f7;font:500 calc(12.5px*var(--k))/1.45 "Loupe Sans",system-ui,sans-serif;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;opacity:0;visibility:hidden;transition:opacity .12s .2s,visibility 0s .32s;pointer-events:none;z-index:2}.pin:hover,.pin:focus-visible{z-index:3}.pin:hover::after,.pin:focus-visible::after{opacity:1;visibility:visible;transition-delay:.2s,.2s}
  .area{position:absolute;box-sizing:border-box;border:calc(2px*var(--k)) solid var(--pen);border-radius:calc(12px*var(--k));background:#d8432b14}
  .area.done{border-color:#345a3d;background:none}
  </style><div id="m"></div><div id="o"></div><div id="c"></div><div id="d"></div>`
  const layer = (id) => top.getElementById(id)
  const put = () => { if (!host.isConnected) document.documentElement.append(host) }
  const by = (lp) => document.querySelector(`[data-lp="${Number(lp)}"]`)
  /** The part of it that shows: a picture larger than its frame is outlined at the frame. */
  const boxOf = (e) => {
    const r = e.getBoundingClientRect(); let [l, t, x, y] = [r.left, r.top, r.right, r.bottom]
    if (getComputedStyle(e).position !== 'fixed') for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflow !== 'visible') { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); x = Math.min(x, q.right); y = Math.min(y, q.bottom) } if (s.position === 'fixed') break }
    if (x <= l || y <= t) [l, t, x, y] = [r.left, r.top, r.right, r.bottom]
    return { x: l + scrollX, y: t + scrollY, w: x - l, h: y - t }
  }
  /** Words as they are written in the code: one run of text, not several put together. */
  const piece = (e) => { const w = document.createTreeWalker(e, 4); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.data.replace(/\s+/g, ' ').trim(); if (t.length > 3) return t.slice(0, 90) } return '' }
  const spot = (e, b) => Object.assign(e.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' })
  const NAMES = { a: 'Link', button: 'Button', input: 'Field', textarea: 'Field', select: 'Choice', img: 'Picture', svg: 'Icon', table: 'Table', tr: 'Row', td: 'Cell', th: 'Heading cell', li: 'List item', ul: 'List', ol: 'List', nav: 'Navigation', header: 'Header', footer: 'Footer', form: 'Form', dialog: 'Dialog', main: 'Main part', aside: 'Side part', section: 'Section', label: 'Label', body: 'Page', p: 'Text', span: 'Text' }
  const what = (e) => { const t = e.localName, r = e.getAttribute('role'); return r && !/presentation|none/.test(r) ? r[0].toUpperCase() + r.slice(1) : /^h[1-6]$/.test(t) ? 'Heading' : NAMES[t] ?? (own(e) ? 'Text' : 'Group') }
  const own = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())
  const plain = (e) => ![...e.children].some((c) => c.localName !== 'br') && !/^(input|textarea|select|img|svg|canvas|video)$/.test(e.localName)
  const words = (e) => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  const pathOf = (e) => { const out = []; for (let x = e; x && x !== document.documentElement && out.length < 5; x = x.parentElement) { if (x.id) { out.unshift('#' + CSS.escape(x.id)); break } const c = [...x.classList].filter((n) => n.length < 40).slice(0, 2).map((n) => '.' + CSS.escape(n)).join(''), same = x.parentElement ? [...x.parentElement.children].filter((s) => s.localName === x.localName) : []; out.unshift(x.localName + c + (same.length > 1 ? `:nth-of-type(${same.indexOf(x) + 1})` : '')) } return out.join(' > ') }
  const LOOK = ['color', 'background-color', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'gap', 'border-radius', 'display', 'flex-direction', 'justify-content', 'align-items', 'font-family']
  const about = (e) => {
    const s = getComputedStyle(e), chain = []
    for (let x = e; x; x = x.parentElement) if (x.dataset.lp) chain.push(Number(x.dataset.lp), ...(x.dataset.lpOf ? [Number(x.dataset.lpOf)] : []))
    const kin = (x) => (x?.dataset?.lp ? Number(x.dataset.lp) : null), r = e.getBoundingClientRect()
    return { lp: Number(e.dataset.lp), chain, what: what(e), text: words(e), selector: pathOf(e), classes: [...e.classList].slice(0, 8), id: e.id, near: e.id ? '' : e.closest('[id]')?.id ?? '', piece: piece(e), plain: plain(e), before: kin(e.previousElementSibling), after: kin(e.nextElementSibling), box: boxOf(e), seen: [r.left, r.top, r.width, r.height], look: Object.fromEntries(LOOK.map((p) => [p, s.getPropertyValue(p)])) }
  }
  // ---- drawn over the page
  const frame = (e, cls) => { const b = document.createElement('div'); b.className = 'box ' + cls; spot(b, boxOf(e)); if (cls === 'sel') for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = document.createElement('i'); i.style.cssText = `left:${x * 100}%;top:${y * 100}%`; b.append(i) } const t = document.createElement('span'), r = e.getBoundingClientRect(); t.className = 'tag' + (r.top < 24 * k ? ' low' : ''); t.textContent = e.dataset.lpName || what(e); b.append(t); return b }
  function paint() {
    put()
    top.host.style.setProperty('--k', k)
    layer('o').replaceChildren(...(over && over !== chosen && over.isConnected && !typing ? [frame(over, 'over')] : []))
    layer('c').replaceChildren(...(chosen?.isConnected && !typing ? [frame(chosen, 'sel')] : []))
    const used = []
    layer('m').replaceChildren(...marks.flatMap((m) => {
      const e = m.lp != null ? by(m.lp) ?? (m.selector ? (() => { try { return document.querySelector(m.selector) } catch { return null } })() : null) : null
      const b = e && e.getClientRects().length ? boxOf(e) : m.area ? { x: m.area[0], y: m.area[1], w: m.area[2], h: m.area[3] } : null
      if (!b) return []
      const p = document.createElement('button'); p.className = 'pin' + (m.done ? ' done' : ''); p.textContent = m.id.slice(1); p.dataset.t = m.note; p.setAttribute('aria-label', `Mark ${m.id}: ${m.note}`)
      let x = Math.min(Math.max(b.x + b.w - 12 * k, 2 * k), document.documentElement.scrollWidth - 28 * k), y = Math.max(b.y - 12 * k, 2 * k)
      while (used.some(([u, v]) => Math.abs(u - x) < 26 * k && Math.abs(v - y) < 20 * k)) x -= 28 * k
      used.push([x, y]); p.style.left = x + 'px'; p.style.top = y + 'px'
      p.onclick = (ev) => { ev.stopPropagation(); say('mark', { id: m.id }) }
      if (e || !m.area) return [p]
      const a = document.createElement('div'); a.className = 'area' + (m.done ? ' done' : ''); spot(a, b)
      return [a, p]
    }))
    document.documentElement.style.cursor = mode === 'draw' ? 'crosshair' : mode === 'use' ? '' : 'default'
  }
  const choose = (e, tell = true) => { chosen = e; over = null; paint(); if (tell) say('chosen', { element: e ? about(e) : null }) }
  // ---- the pointer
  const hit = (ev) => ev.composedPath().find((n) => n.nodeType === 1 && n.dataset?.lp) ?? null
  const ours = (ev) => ev.composedPath().includes(host)
  const on = (type, fn) => addEventListener(type, fn, { capture: true, passive: false })
  on('mousemove', (ev) => { if (drag) { drag.x2 = ev.pageX; drag.y2 = ev.pageY; const a = document.createElement('div'); a.className = 'area'; spot(a, rect()); return layer('d').replaceChildren(a) } if (mode !== 'pick' && mode !== 'edit') return; const e = ours(ev) ? null : hit(ev); if (e !== over) { over = e; paint() } })
  on('mouseout', (ev) => { if (!ev.relatedTarget && over) { over = null; paint() } })
  const rect = () => ({ x: Math.min(drag.x, drag.x2), y: Math.min(drag.y, drag.y2), w: Math.abs(drag.x2 - drag.x), h: Math.abs(drag.y2 - drag.y) })
  on('mousedown', (ev) => { if (mode === 'use' || ours(ev) || (typing && typing.contains(ev.target))) return; if (typing) { typing.blur(); return ev.preventDefault() } ev.preventDefault(); focus(); if (mode === 'draw') drag = { x: ev.pageX, y: ev.pageY, x2: ev.pageX, y2: ev.pageY } })
  on('mouseup', () => { if (!drag) return; const r = rect(); drag = null; layer('d').replaceChildren(); if (r.w * r.h > 60 && r.w > 4 && r.h > 4) say('area', { area: [r.x, r.y, r.w, r.h], seen: [r.x - scrollX, r.y - scrollY, r.w, r.h] }) })
  on('click', (ev) => {
    if (ours(ev) || (typing && typing.contains(ev.target))) return
    ev.preventDefault(); ev.stopPropagation()
    if (mode === 'pick' || mode === 'edit') { const e = hit(ev); if (e) choose(e) } else if (mode === 'use') {
      const a = ev.composedPath().find((n) => n.localName === 'a' && n.href), b = ev.composedPath().find((n) => n.nodeType === 1 && (n.matches('button,summary,[role=tab],[role=button],[aria-haspopup],[aria-expanded]')))
      const inner = ev.composedPath().find((n) => n.localName === 'summary')
      if (inner && !a) inner.parentElement.open = !inner.parentElement.open
      if (a || b) say('go', { href: a?.href ?? '', label: words(a ?? b) })
    }
  })
  on('dblclick', (ev) => { if (mode === 'edit' && chosen && !ours(ev)) { ev.preventDefault(); type() } })
  for (const t of ['submit', 'dragstart']) on(t, (ev) => ev.preventDefault())
  function type() {
    const e = chosen
    if (!e || !plain(e) || typing) return
    const was = e.innerText
    typing = e; say('typing', { on: true }); e.contentEditable = 'plaintext-only'; paint(); e.focus(); getSelection().selectAllChildren(e)
    const end = (keep) => { if (typing !== e) return; typing = null; e.removeAttribute('contenteditable'); say('typing', { on: false }); const now = e.innerText.replace(/\n$/, ''); if (!keep) e.innerText = was; else if (now !== was) say('edit', { op: { op: 'text', lp: Number(e.dataset.lp), text: now }, element: about(e) }); getSelection().removeAllRanges(); paint() }
    e.onblur = () => end(true)
    e.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') { ev.preventDefault(); end(false) } else if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); end(true) } }
  }
  // ---- by keyboard: the arrows walk the page's elements
  function key(name) {
    if (typing) return
    if (name === 'Escape') { if (chosen) return choose(null); return say('key', { key: name }) }
    if (mode !== 'pick' && mode !== 'edit') return say('key', { key: name })
    const e = chosen, real = (n, d) => { while (n && !n.dataset?.lp) n = d(n); return n }
    const to = !e ? (/^Arrow/.test(name) ? real(document.querySelector('main,[role=main],h1') ?? document.body, (n) => n.parentElement) : null)
      : name === 'ArrowUp' ? real(e.parentElement, (n) => n.parentElement) : name === 'ArrowDown' ? real(e.firstElementChild, (n) => n.nextElementSibling)
        : name === 'ArrowLeft' ? real(e.previousElementSibling, (n) => n.previousElementSibling) : name === 'ArrowRight' ? real(e.nextElementSibling, (n) => n.nextElementSibling) : null
    if (to && to !== document.documentElement) { to.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); return choose(to) }
    if (!/^Arrow/.test(name)) say('key', { key: name })
  }
  on('keydown', (ev) => { if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) { if (!typing && /^[zy]$/i.test(ev.key)) { ev.preventDefault(); say('key', { key: ev.key === 'y' || ev.shiftKey ? 'redo' : 'undo' }) } return } if (mode === 'use' && !/^(Escape|[a-z])$/i.test(ev.key)) return; if (/^Arrow|^Enter$/.test(ev.key) || mode !== 'use') if (ev.key !== 'Tab') ev.preventDefault(); if (ev.key === 'Enter' && mode === 'edit') return type(); key(ev.key) })
  // ---- from the booklet
  addEventListener('message', (ev) => {
    if (ev.source !== parent || !ev.data?.loupe) return
    const d = ev.data
    if (d.loupe === 'set') {
      if (d.k) k = d.k
      if (d.marks) marks = d.marks
      if (d.mode && d.mode !== mode) { mode = d.mode; typing?.blur(); over = null; if (mode !== 'pick' && mode !== 'edit') chosen = null }
      if (d.scroll && !ready) scrollTo(...d.scroll)
      ready = true
      if ('chosen' in d) { const e = d.chosen == null ? null : by(d.chosen); if (e !== chosen) choose(e, !!e) }
      paint()
    } else if (d.loupe === 'style') { const e = by(d.lp); if (e) { for (const [p, v] of Object.entries(d.props)) v ? e.style.setProperty(p, v, 'important') : e.style.removeProperty(p); paint(); if (d.tell) say('chosen', { element: about(e), quiet: true }) } } else if (d.loupe === 'show') { const e = d.lp != null ? by(d.lp) : null; if (e) e.scrollIntoView({ block: 'center', behavior: 'instant' }); else if (d.area) scrollTo(0, Math.max(0, d.area[1] - innerHeight / 3)); paint() } else if (d.loupe === 'type') type(); else if (d.loupe === 'key') key(d.key)
  })
  addEventListener('scroll', () => say('scroll', { at: [scrollX, scrollY] }), { passive: true })
  addEventListener('resize', paint)
  for (const e of document.querySelectorAll('[data-lp-scroll]')) { const [x, y] = e.dataset.lpScroll.split(',').map(Number); e.scrollTo(x, y) }
  document.fonts?.ready.then(paint)
  put(); say('ready')
}
