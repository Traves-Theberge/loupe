// Loupe — copy a screen into a page that can be designed in: its elements, styles, fonts and
// pictures as they are now, and none of its scripts. Each element keeps a number (data-lp), and
// what is known of where it comes from: component and source file, from the framework's own
// development hooks. Runs in Loupe's quiet tab.
import { createHash } from 'node:crypto'
import { capture } from './cdp-connect.mjs'
import { KINDS } from './component-kinds.mjs'
import { look } from './system-look.mjs'

/** In the page. { html, css, sheets, assets, known } */
async function snapshot(track, look, kinds) {
  const from = document.documentElement, to = from.cloneNode(true)
  const mine = [from, ...from.querySelectorAll('*')], theirs = [to, ...to.querySelectorAll('*')]
  const assets = new Set(), abs = (u, base) => { try { return new URL(u, base).href } catch { return u } }
  const css = (text, base) => text.replace(/url\((["']?)(?!data:|#|blob:)([^"')]+)\1\)/g, (_, q, u) => { const a = abs(u, base); if (/^https?:/.test(a)) assets.add(a); return `url("${a}")` })
  // ---- where an element comes from
  const clean = (f) => String(f ?? '').replace(/^\w+:\/\/[^/]*\//, '').replace(/^webpack-internal:\/\/\/(\([^)]*\)\/)?/, '').replace(/[?#].*$/, '').replace(/^\.\//, '').replace(/^\/?@fs\//, '')
  const plain = (n) => n && n.length > 2 && !/^(Fragment|Suspense|StrictMode|ForwardRef|Memo|Anonymous|.*(Provider|Consumer|Context|Boundary|Router|Outlet|Routes?))$/.test(n)
  const nameOf = (f) => { const t = f.type; if (!t || typeof t === 'string') return ''; const i = t.render ?? t.type ?? t; return t.displayName ?? i.displayName ?? i.name ?? '' }
  const ownerOf = (el) => {
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
    if (key) {
      const names = []; let file = '', line = 0
      for (let f = el[key], i = 0; f && i < 60; f = f.return, i++) {
        const n = nameOf(f); if (plain(n) && !names.includes(n) && names.length < 3) names.push(n)
        if (!file && f._debugSource) { file = clean(f._debugSource.fileName); line = f._debugSource.lineNumber }
        if (!file && f._debugStack?.stack) { const at = f._debugStack.stack.split('\n').slice(1).map((l) => /\(?((?:https?|webpack-internal|file):[^\s)]+?):(\d+):\d+\)?$/.exec(l.trim())).find((m) => m && !/node_modules|react[-_.]|jsx-(dev-)?runtime|chunk-/.test(m[1])); if (at) file = clean(at[1]) }
      }
      return names.length || file ? { component: names, file, line } : null
    }
    const v = el.__vueParentComponent
    if (v) return { component: [v.type?.name ?? v.type?.__name].filter(plain), file: clean(v.type?.__file), line: 0 }
    const s = el.__svelte_meta?.loc
    if (s) return { component: [s.file.split('/').pop().replace('.svelte', '')], file: clean(s.file), line: s.line }
    const ng = window.ng?.getOwningComponent?.(el) ?? window.ng?.getComponent?.(el)
    if (ng) return { component: [ng.constructor.name.replace(/^_/, '')], file: '', line: 0 }
    const host = el.closest(':not(:defined), *') && el.tagName.includes('-') ? el.tagName.toLowerCase() : ''
    return host ? { component: [host], file: '', line: 0 } : null
  }
  const known = {}, swap = [], frames = []
  mine.forEach((e, i) => {
    const c = theirs[i]
    if (/^(SCRIPT|NOSCRIPT|STYLE|LINK|META|TITLE|HEAD|BASE|TEMPLATE)$/.test(e.tagName)) return
    c.setAttribute('data-lp', i)
    let o = null; try { o = ownerOf(e) } catch {}
    if (o) known[i] = o
    for (const { name } of [...c.attributes]) if (/^on/i.test(name) || name === 'nonce' || name === 'integrity') c.removeAttribute(name)
    if (e.style?.cssText.includes('url(')) c.setAttribute('style', css(e.getAttribute('style'), location.href))
    if (e.matches('input,textarea,select')) {
      if (e.type === 'checkbox' || e.type === 'radio') c.toggleAttribute('checked', e.checked)
      else if (e.type === 'password') c.setAttribute('value', '')
      else if (e.tagName === 'TEXTAREA') c.textContent = e.value
      else if (e.tagName === 'SELECT') [...c.options].forEach((x, k) => x.toggleAttribute('selected', k === e.selectedIndex))
      else c.setAttribute('value', e.value)
    }
    if (e.tagName === 'IMG' && e.currentSrc) { c.setAttribute('src', e.currentSrc); c.removeAttribute('srcset'); c.removeAttribute('sizes'); c.removeAttribute('loading'); if (/^https?:/.test(e.currentSrc)) assets.add(e.currentSrc) }
    if (e.tagName === 'SOURCE' && e.parentElement?.tagName === 'PICTURE') swap.push([c, null])
    if (e.tagName === 'A' && e.hasAttribute('href')) c.setAttribute('href', e.href)
    if (/^(IFRAME|EMBED|OBJECT|VIDEO|AUDIO)$/.test(e.tagName)) { const r = e.getBoundingClientRect(), d = document.createElement('div'); d.setAttribute('data-lp', i); d.setAttribute('data-was', e.tagName.toLowerCase()); d.className = e.className; const seen = r.width > 8 && r.height > 8 && getComputedStyle(e).visibility === 'visible'; const s = r.width / (e.offsetWidth || r.width); if (seen) frames.push(i); d.setAttribute('style', `${e.getAttribute('style') ?? ''};width:${e.offsetWidth}px;height:${e.offsetHeight}px;background:#8883${seen ? ` url(loupe-view) ${-r.left / s}px ${-r.top / s}px/${innerWidth / s}px ${innerHeight / s}px no-repeat` : ''}`); swap.push([c, d]) }
    if (e.tagName === 'CANVAS') try { const im = document.createElement('img'); im.src = e.toDataURL(); im.setAttribute('data-lp', i); im.className = e.className; im.setAttribute('style', `${e.getAttribute('style') ?? ''};width:${e.clientWidth}px;height:${e.clientHeight}px`); swap.push([c, im]) } catch {}
    if (e.scrollTop > 2 || e.scrollLeft > 2) c.setAttribute('data-lp-scroll', `${Math.round(e.scrollLeft)},${Math.round(e.scrollTop)}`)
    // What the browser holds above the page has to be placed by hand once it is only elements.
    const modal = e.matches('dialog:modal'), pop = e.hasAttribute('popover') && e.matches(':popover-open')
    if (modal || pop) {
      const s = getComputedStyle(e), r = e.getBoundingClientRect()
      c.removeAttribute('popover')
      c.setAttribute('style', `${e.getAttribute('style') ?? ''};display:${s.display};position:fixed;inset:auto;left:${r.left}px;top:${r.top}px;margin:0;width:${r.width}px;height:${r.height}px;box-sizing:border-box;z-index:2147483001`)
      if (modal) { const b = document.createElement('div'); b.setAttribute('data-was', 'backdrop'); b.setAttribute('style', `position:fixed;inset:0;z-index:2147483000;background:${getComputedStyle(e, '::backdrop').backgroundColor}`); swap.push([c, [b, c]]) }
    }
    if (e.shadowRoot) { const t = document.createElement('template'); t.setAttribute('shadowrootmode', 'open'); t.innerHTML = [...e.shadowRoot.adoptedStyleSheets].map((x) => `<style>${[...x.cssRules].map((r) => r.cssText).join('')}</style>`).join('') + e.shadowRoot.innerHTML; c.prepend(t) }
  })
  // Where the marked elements are now: the same place with the same words, else the same words.
  const found = {}, words = (e) => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  for (const m of track) { let e = null; try { e = document.querySelector(m.selector) } catch {} if (m.text && (!e || words(e) !== m.text)) e = mine.find((x) => x.childElementCount < 4 && x.getClientRects().length && words(x) === m.text) ?? e; const n = mine.indexOf(e); if (n >= 0) found[m.id] = n }
  for (const [a, b] of swap) b === null ? a.remove() : a.replaceWith(...[b].flat())
  to.querySelectorAll('script,noscript,style:not([data-keep]),link,base,meta[http-equiv],#loupe-still').forEach((x) => x.remove())
  const sheets = []
  for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    if (s.disabled || s.ownerNode?.id === 'loupe-still') continue
    // As written, when that is still what applies: a browser loses "font: … var(--x)" when it writes a rule out again.
    try {
      const own = s.ownerNode?.localName === 'style' ? s.ownerNode.textContent : s.href ? await fetch(s.href, { credentials: 'include' }).then((r) => (r.ok ? r.text() : '')) : ''
      if (own.trim()) { const again = new CSSStyleSheet(); again.replaceSync(own); if (again.cssRules.length === s.cssRules.length) { sheets.push({ media: s.media?.mediaText ?? '', body: css(own.replace(/@charset[^;]*;/i, ''), s.href || location.href) }); continue } }
    } catch {}
    try { const body = [...s.cssRules].map((r) => (r.type === 3 && r.styleSheet ? (() => { try { return [...r.styleSheet.cssRules].map((x) => css(x.cssText, r.styleSheet.href)).join('\n') } catch { return r.cssText } })() : css(r.cssText, s.href || location.href))).join('\n'); if (body) sheets.push({ media: s.media?.mediaText ?? '', body }) } catch { if (s.href) sheets.push({ media: s.media?.mediaText ?? '', href: s.href }) }
  }
  let made = null; try { made = look(mine, known, kinds) } catch (e) { made = { failed: String(e.message) } }
  return { made, html: to.outerHTML, title: document.title, sheets, assets: [...assets], known, found, frames }
}
/** In the page, with its own sign-in: a picture or font as base64, or null. */
async function grab(url) {
  try { const r = await fetch(url, { credentials: 'include' }); if (!r.ok) return null; const b = await r.blob(); if (b.size > 6e6) return null; return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok({ type: b.type, data: String(f.result).split(',')[1] ?? '' }); f.readAsDataURL(b) }) } catch { return null }
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf' }
const hash = (x) => createHash('sha1').update(x).digest('hex').slice(0, 12)

/**
 * Copy what `t` shows now. `put(kind, name, body)` stores a file once: kind is styles or assets.
 * `seen` remembers assets between screens. `track`: marked elements to find again.
 * `made`: is given what the page is made of (lib/system-look.mjs), to keep with it.
 * Returns { html, known, found, title, look }.
 */
export async function copyPage(t, { put, seen = new Map(), track = [], made = null }) {
  const got = await t.conn.evaluate(`(${snapshot.toString()})(${JSON.stringify(track)}, ${look.toString()}, ${JSON.stringify(KINDS.map(({ kind, match }) => ({ kind, match })))})`)
  const local = async (url) => {
    if (seen.has(url)) return seen.get(url)
    let file = null, r = await t.conn.evaluate(`(${grab.toString()})(${JSON.stringify(url)})`).catch(() => null)
    // From another origin the page may not read it; anyone may ask for it.
    if (!r) r = await fetch(url, { signal: AbortSignal.timeout(6000) }).then(async (x) => (x.ok ? { type: (x.headers.get('content-type') ?? '').split(';')[0], data: Buffer.from(await x.arrayBuffer()).toString('base64') } : null), () => null)
    const ext = r && (EXT[r.type.split(';')[0]] ?? /\.(png|jpe?g|webp|gif|avif|svg|woff2?|ttf|otf)(?:$|[?#])/i.exec(url)?.[1]?.toLowerCase())
    if (ext && r.data.length < 9e6) { const body = Buffer.from(r.data, 'base64'); file = `/book/assets/${hash(body)}.${ext}`; put('assets', file.split('/').pop(), body) }
    seen.set(url, file)
    return file
  }
  // What another page or a film shows can't be copied as elements: a picture of it stands there.
  // (Of the whole window, placed so that it falls right: a browser cuts frames from it wrongly.)
  let view = ''
  if (got.frames.length) try { const png = await capture(t.conn), name = `${hash(png)}.png`; put('assets', name, png); view = `/book/assets/${name}` } catch {}
  let css = ''
  for (const s of got.sheets) {
    let body = s.body
    if (!body && s.href) body = await fetch(s.href, { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.text() : ''), () => '').then((x) => x.replace(/url\((["']?)(?!data:|#)([^"')]+)\1\)/g, (_, q, u) => { const a = new URL(u, s.href).href; got.assets.push(a); return `url("${a}")` }))
    if (body) css += s.media ? `@media ${s.media}{\n${body}\n}\n` : `${body}\n`
  }
  let html = got.html.replaceAll(' url(loupe-view)', view ? ` url(${view})` : '')
  for (const url of new Set(got.assets.slice(0, 300))) {
    const file = await local(url)
    if (file) { css = css.replaceAll(`url("${url}")`, `url("${file}")`); html = html.replaceAll(`url("${url}")`, `url("${file}")`).replaceAll(`url(&quot;${url.replaceAll('&', '&amp;')}&quot;)`, `url(&quot;${file}&quot;)`).replaceAll(`src="${url.replaceAll('&', '&amp;')}"`, `src="${file}"`) }
  }
  const sheet = `${hash(css)}.css`
  put('styles', sheet, css)
  const links = `<link rel="stylesheet" href="/book/styles/${sheet}"><link rel="stylesheet" href="/book/theme.css">`
  html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => `${links}</head>`) : html.replace(/<html[^>]*>/i, (m) => `${m}<head>${links}</head>`)
  return { html: `<!doctype html>\n${html}\n`, known: got.known, found: got.found, title: got.title, look: made && got.made && !got.made.failed ? await made(got.made, (b) => capture(t.conn, { captureBeyondViewport: !got.made.layered, clip: { x: Math.max(0, b[0] - 8), y: Math.max(0, b[1] - 8), width: Math.min(b[2] + 16, 1600), height: Math.min(b[3] + 16, 1000), scale: 1 } })) : null }
}
