#!/usr/bin/env node
// Loupe — know which component is which, every state it has, and how to use it.
//
//   node scripts/components.mjs map [out.json] [--port 9222] [--page TEXT]
//       Every component instance on screen, through the framework's own dev
//       hooks: React (fibers — name, props, source file:line in dev builds),
//       Vue 3 (__vueParentComponent — name, props, __file), Svelte (dev
//       __svelte_meta — file:line), Angular (dev-mode ng.getComponent — class,
//       inputs), and custom elements (Lit / web components — tag, class).
//       Each with its selector, box and a JSON-safe slice of its props.
//   node scripts/components.mjs states <selector> <out-prefix> [--port] [--page]
//       Force each interaction state with DevTools — default, hover, focus,
//       focus-visible, active — without clicking anything, and save a cropped
//       shot per state (<out-prefix>-<state>.png) plus the computed style
//       differences between them. Prop-driven states (disabled, loading,
//       error, empty) come from Storybook stories or call sites — see `usage`.
//   node scripts/components.mjs usage <ComponentName> [repo]
//       How to invoke it: its declared props (TS interface/type, React
//       propTypes, Vue defineProps, Angular @Input, Svelte export let / $props),
//       variants (cva), the file it lives in, and real call sites as examples.
//       Read-only; no browser needed.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'

const argv = process.argv.slice(2)
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v }
let profile = {}
try { profile = JSON.parse(readFileSync(join(process.cwd(), '.claude', 'loupe.json'), 'utf8')) } catch {}
const repoDir = flag('repo', '')
const port = Number(flag('port', process.env.LOUPE_PORT ?? profile.cdp?.port ?? 9222))
const pageMatch = flag('page', process.env.LOUPE_PAGE ?? profile.cdp?.page ?? '')
const [cmd, ...rest] = argv
const usageText = 'usage: components.mjs map [out.json] [--repo <dir>] | states <selector> <out-prefix> | usage <ComponentName> [repo]   [--port N] [--page TEXT]'
if (!['map', 'states', 'usage'].includes(cmd)) { console.error(usageText); process.exit(2) }
const write = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- usage (repo)
if (cmd === 'usage') {
  const name = rest[0]
  if (!name) { console.error(usageText); process.exit(2) }
  const root = resolve(rest[1] ?? '.')
  const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.svelte-kit', '.output', 'coverage', '.loupe'])
  const files = []
  const walk = (d, depth) => { if (depth > 8) return; let es; try { es = readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of es) { if (e.name.startsWith('.')) continue; const p = join(d, e.name); if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1) } else if (/\.(tsx|jsx|ts|js|vue|svelte|astro|html)$/.test(e.name)) files.push(p) } }
  walk(root, 0)
  const rel = (p) => relative(root, p).replaceAll('\\', '/')
  const read = (p) => { try { return readFileSync(p, 'utf8') } catch { return '' } }
  const kebab = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
  const defRe = new RegExp(`export\\s+(?:default\\s+)?(?:function|const|class)\\s+${name}\\b|@Component\\([^)]*selector:\\s*['"][^'"]*${kebab}`)
  const defs = files.filter((f) => defRe.test(read(f)) || basename(f).replace(/\.[^.]+$/, '').toLowerCase() === kebab || basename(f).replace(/\.[^.]+$/, '') === name)
  const def = defs[0]
  const src = def ? read(def) : ''
  // Props: TS interface/type named <Name>Props or the first param's type, Vue defineProps, Angular @Input, Svelte props
  const props = []
  // Split a type body into members at depth 0, so Array<{ a: T; b: U }> stays whole.
  const members = (body) => {
    const out = []
    let depth = 0, cur = '', block = false, line = false
    for (let i = 0; i < body.length; i++) {
      const ch = body[i], two = body.slice(i, i + 2)
      // Comments are opaque: a ';' or '{' inside one must not split or nest.
      if (!block && !line && two === '/*') block = true
      else if (block && two === '*/') { block = false; cur += '*/'; i++; continue }
      else if (!block && !line && two === '//') line = true
      if (line && ch === '\n') line = false
      if (!block && !line) {
        if ('<{(['.includes(ch)) depth++
        else if ('>})]'.includes(ch) && depth > 0 && !(ch === '>' && body[i - 1] === '=')) depth--
        if ((ch === ';' || ch === '\n') && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue }
      }
      cur += ch
    }
    if (cur.trim()) out.push(cur.trim())
    // A doc comment on its own line belongs to the member after it.
    const merged = []
    let pending = ''
    for (const chunk of out) {
      if (/^\s*(\/\*\*[\s\S]*?\*\/|\/\/.*)\s*$/.test(chunk) || (/^\s*\/\*\*/.test(chunk) && !/\*\//.test(chunk)) || /^\s*\*/.test(chunk)) { pending += ' ' + chunk; continue }
      merged.push(pending + ' ' + chunk)
      pending = ''
    }
    return merged.map((m) => {
      const doc = /\/\*\*([\s\S]*?)\*\//.exec(m)?.[1]?.replace(/\s*\*\s?/g, ' ').trim()
      const x = /^(?:readonly\s+)?([A-Za-z_$][\w$]*)(\??)\s*:\s*([\s\S]+)$/.exec(m.replace(/\/\*\*[\s\S]*?\*\//, '').replace(/^\s*\/\/.*$/gm, '').trim())
      return x ? { name: x[1], type: x[3].trim().replace(/,$/, '').replace(/\s+/g, ' '), optional: x[2] === '?', doc: doc || undefined } : null
    }).filter(Boolean)
  }
  const block = (re) => { const m = re.exec(src); if (!m) return ''; let i = m.index + m[0].length, depth = 1; const start = i; while (i < src.length && depth) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; i++ } return src.slice(start, i - 1) }
  const body = block(new RegExp(`(?:interface|type)\\s+${name}Props\\b[^{=]*[={]\\s*\\{?`)) || block(/defineProps<\s*\{/) || ''
  props.push(...members(body))
  // Inline props: function Name<…>({ a, b = 1, c }: { a: X; b?: Y; c: Z })
  const sig = new RegExp(`(?:function|const)\\s+${name}\\b[^(]*\\(\\s*\\{([^}]*)\\}\\s*(?::\\s*\\{)?`).exec(src)
  if (sig && !props.length) {
    const typeBody = sig[0].endsWith('{') ? (() => { let i = sig.index + sig[0].length, depth = 1; const start = i; while (i < src.length && depth) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; i++ } return src.slice(start, i - 1) })() : ''
    const types = Object.fromEntries(members(typeBody).map((m) => [m.name, m]))
    for (const part of sig[1].split(',').map((x) => x.trim()).filter(Boolean)) {
      const [n0, dflt] = part.split('=').map((x) => x.trim())
      const n = n0.replace(/^\.\.\./, '')
      props.push({ name: n, type: types[n]?.type ?? 'unknown', optional: types[n]?.optional ?? !!dflt, default: dflt, doc: types[n]?.doc })
    }
  }
  for (const m of src.matchAll(/@Input\(\)\s*(?:set\s+)?([A-Za-z_$][\w$]*)\s*[:(]\s*([^;=\n)]+)/g)) props.push({ name: m[1], type: m[2].trim(), optional: true })
  for (const m of src.matchAll(/export\s+let\s+([A-Za-z_$][\w$]*)(?:\s*:\s*([^=;\n]+))?(\s*=)?/g)) props.push({ name: m[1], type: (m[2] ?? 'any').trim(), optional: !!m[3] })
  const variants = {}
  for (const m of src.matchAll(/variants\s*:\s*\{([\s\S]*?)\n\s{2,4}\}/g)) for (const v of m[1].matchAll(/^\s*([a-zA-Z]+)\s*:\s*\{([\s\S]*?)^\s*\},?/gm)) variants[v[1]] = [...v[2].matchAll(/^\s*["']?([\w-]+)["']?\s*:/gm)].map((x) => x[1])
  // Call sites: <Name … /> (JSX/Vue/Svelte), <kebab-name …> (Angular/Vue/custom elements)
  const callRe = new RegExp(`<(?:${name}|${kebab})(\\s[^>]*)?/?>`, 'g')
  const examples = []
  for (const f of files) {
    if (f === def) continue
    const t = read(f)
    for (const m of t.matchAll(callRe)) {
      const line = t.slice(0, m.index).split('\n').length
      examples.push({ at: `${rel(f)}:${line}`, code: m[0].replace(/\s+/g, ' ').slice(0, 220) })
      if (examples.length >= 6) break
    }
    if (examples.length >= 6) break
  }
  // The doc comment directly above the component — not the file's opening one.
  const doc = src.match(new RegExp(`/\\*\\*((?:(?!\\*/)[\\s\\S])*)\\*/\\s*export\\s+(?:default\\s+)?(?:function|const|class)\\s+${name}\\b`))?.[1]?.replace(/\s*\*\s?/g, ' ').trim()
  const out = { component: name, file: def ? rel(def) : null, alsoMatched: defs.slice(1, 4).map(rel), doc: doc?.slice(0, 400), props, variants, examples, uses: examples.length }
  console.log(JSON.stringify(out, null, 2))
  if (!def) process.exitCode = 1
  process.exit()
}

// ---------------------------------------------------------------- browser commands
let pages
try { pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json() } catch { console.error(`Nothing on DevTools port ${port}.`); process.exit(2) }
const ordinary = pages.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://'))
const page = pageMatch ? ordinary.find((p) => p.title.includes(pageMatch) || p.url.includes(pageMatch)) : ordinary[0]
if (!page) { console.error(`No page matching "${pageMatch}"`); process.exit(2) }
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j) })
let id = 0
const call = (method, params = {}) => new Promise((resolve) => { const me = ++id; const on = (ev) => { const m = JSON.parse(ev.data); if (m.id === me) { ws.removeEventListener('message', on); resolve(m.result ?? { error: m.error }) } }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id: me, method, params })) })
const evaluate = async (expression) => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result?.value }

try {
  if (cmd === 'map') {
    const r = await evaluate(`(${mapComponents.toString()})()`)
    // Production builds minify component names ("K", "at"). Recover the probable source by matching
    // each instance's prop names against the components declared in the repo.
    const minified = (n) => n.length <= 3 || /^[a-z]{1,2}[A-Z]?$/.test(n)
    if (r.components.some((c) => minified(c.name))) {
      const index = repoDir ? declaredComponents(resolve(repoDir)) : []
      for (const c of r.components.filter((c) => minified(c.name))) {
        const keys = new Set(c.instances.flatMap((i) => Object.keys(i.props)))
        if (keys.size < 2 || !index.length) { c.minified = true; continue }
        const ranked = index.map((d) => { const inter = d.props.filter((p) => keys.has(p)).length; return { d, score: inter / new Set([...d.props, ...keys]).size, inter } }).filter((x) => x.inter >= 2).sort((a, b) => b.score - a.score)
        const best = ranked[0]
        const ties = ranked.filter((x) => x !== best && Math.abs(x.score - best?.score) < 0.05).map((x) => x.d.name)
        c.minified = true
        // Confident only when most of what we saw is explained by the declaration, and vice versa.
        const coverage = best ? best.inter / keys.size : 0
        if (best && best.score >= 0.5 && coverage >= 0.6) c.probably = { name: best.d.name, file: best.d.file, matchedProps: best.d.props.filter((p) => keys.has(p)), confidence: Math.round(Math.min(best.score, coverage) * 100) / 100, ...(ties.length ? { orMaybe: ties.slice(0, 3) } : {}) }
      }
      r.summary = r.components.map((c) => `${c.probably ? c.probably.name + (c.probably.orMaybe ? ' or ' + c.probably.orMaybe.join(' / ') : '') + ' (probably ' + Math.round(c.probably.confidence * 100) + '%, minified "' + c.name + '")' : c.name}${c.minified && !c.probably ? ' (minified)' : ''} ×${c.count}${c.source ? '  — ' + c.source : c.probably ? '  — ' + c.probably.file : ''}`)
      r.note = (r.note ? r.note + ' ' : '') + `Production build: names are minified${repoDir ? '; probable sources matched by prop names' : ' — pass --repo <dir> to match them to source by prop names, or run against the dev server for exact names and file:line'}.`
    }
    if (rest[0]) write(rest[0], JSON.stringify(r, null, 2))
    const brief = { url: r.url, frameworks: r.frameworks, components: r.summary, note: r.note }
    console.log(JSON.stringify(rest[0] ? brief : r, null, 1).slice(0, 14000))
  } else if (cmd === 'states') {
    const [sel, prefix] = rest
    if (!sel || !prefix) { console.error(usageText); process.exit(2) }
    await call('DOM.enable'); await call('CSS.enable')
    const { root } = await call('DOM.getDocument', { depth: -1 })
    const q = sel.startsWith('text=') ? null : await call('DOM.querySelector', { nodeId: root.nodeId, selector: sel })
    let nodeId = q?.nodeId
    if (!nodeId) {
      const found = await evaluate(`(() => { const w = ${JSON.stringify(sel.slice(5))}.trim(); let el = null; for (const e of document.querySelectorAll('body *')) if ((e.textContent||'').trim() === w && (!el || el.contains(e))) el = e; if (!el) return false; el = el.closest('a,button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=option],[tabindex]') ?? el; el.setAttribute('data-loupe-state', '1'); return true })()`)
      if (!found) throw new Error(`nothing matches ${sel}`)
      nodeId = (await call('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-loupe-state]' })).nodeId
    }
    const box = async () => evaluate(`(() => { const el = ${sel.startsWith('text=') ? "document.querySelector('[data-loupe-state]')" : `document.querySelector(${JSON.stringify(sel)})`}; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: Math.max(0, r.left - 12), y: Math.max(0, r.top - 12), w: r.width + 24, h: r.height + 24, style: { color: cs.color, background: cs.backgroundColor, border: cs.borderColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, shadow: cs.boxShadow, transform: cs.transform, opacity: cs.opacity, cursor: cs.cursor } } })()`)
    const states = { default: [], hover: ['hover'], focus: ['focus'], 'focus-visible': ['focus', 'focus-visible'], active: ['active', 'hover'] }
    const results = {}
    for (const [state, forced] of Object.entries(states)) {
      await call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced })
      await wait(250)
      const b = await box()
      const shot = await call('Page.captureScreenshot', { format: 'png', clip: { x: b.x, y: b.y, width: b.w, height: b.h, scale: 1 } })
      write(`${prefix}-${state}.png`, Buffer.from(shot.data, 'base64'))
      results[state] = b.style
    }
    await call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
    await evaluate("document.querySelector('[data-loupe-state]')?.removeAttribute('data-loupe-state')")
    const diff = {}
    for (const [state, style] of Object.entries(results)) if (state !== 'default') diff[state] = Object.fromEntries(Object.entries(style).filter(([k, v]) => v !== results.default[k]))
    const unchanged = Object.entries(diff).filter(([, d]) => !Object.keys(d).length).map(([s]) => s)
    console.log(JSON.stringify({ selector: sel, shots: Object.keys(states).map((s) => `${prefix}-${s}.png`), changes: diff, noVisibleChange: unchanged }, null, 1))
  }
} finally {
  ws.close()
}

// Node side: components declared in the repo with their prop names, for matching minified builds.
function declaredComponents(root) {
  const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.svelte-kit', '.output', 'coverage', '.loupe'])
  const out = []
  const walk = (d, depth) => { if (depth > 8) return; let es; try { es = readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of es) { if (e.name.startsWith('.')) continue; const p = join(d, e.name); if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1) } else if (/\.(tsx|jsx)$/.test(e.name)) { const t = readFileSync(p, 'utf8'); for (const m of t.matchAll(/(?:export\s+)?function\s+([A-Z][\w$]*)\s*(?:<[^>]*>)?\(\s*\{([^}]*)\}/g)) { const props = m[2].split(',').map((x) => x.split(/[=:]/)[0].replace(/^\.\.\./, '').trim()).filter((x) => /^[A-Za-z_$][\w$]*$/.test(x) && x !== 'children'); if (props.length >= 2) out.push({ name: m[1], file: relative(root, p).replaceAll('\\', '/'), props }) } } } }
  walk(root, 0)
  return out
}

// Runs in the page: component instances through each framework's dev hooks.
function mapComponents() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight }
  const path = (el) => { const b = []; for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) { let s = e.tagName.toLowerCase(); if (e.id) { b.unshift(s + '#' + e.id); break } const c = String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).split(/\s+/).filter((x) => x && !/[:[\]/]/.test(x)).slice(0, 2); if (c.length) s += '.' + c.join('.'); b.unshift(s) } return b.join(' > ') }
  const safe = (props) => {
    const out = {}
    for (const [k, v] of Object.entries(props ?? {})) {
      if (k === 'children' || k.startsWith('__') || k === 'ref' || k === 'key') continue
      if (v == null || ['string', 'number', 'boolean'].includes(typeof v)) out[k] = typeof v === 'string' ? v.slice(0, 60) : v
      else if (typeof v === 'function') out[k] = 'ƒ'
      else if (Array.isArray(v)) out[k] = `[${v.length}]`
      else out[k] = '{…}'
      if (Object.keys(out).length >= 12) break
    }
    return out
  }
  const found = new Map()
  const seenOwners = new WeakSet()
  const add = (fw, name, el, props, source, owner) => {
    if (owner && typeof owner === 'object') { if (seenOwners.has(owner)) return; seenOwners.add(owner) }
    if (!name || /^(Fragment|Provider|Consumer|Context|Suspense|StrictMode|ForwardRef|Memo|Anonymous)$/.test(name)) return
    const key = fw + ':' + name
    const r = el.getBoundingClientRect()
    const entry = found.get(key) ?? { framework: fw, name, source, count: 0, instances: [] }
    entry.count++
    if (entry.instances.length < 4) entry.instances.push({ selector: path(el), box: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`, props: safe(props) })
    if (!entry.source && source) entry.source = source
    found.set(key, entry)
  }
  const frameworks = new Set()
  const els = [...document.querySelectorAll('body *')].filter(vis)
  for (const el of els) {
    // React: the nearest function/class component owning this host node
    const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
    if (fk) {
      frameworks.add('React')
      let f = el[fk]?.return
      while (f && typeof f.type === 'string') f = f.return
      if (f && f.type) {
        const t = f.type.render ?? f.type.type ?? f.type
        const name = f.type.displayName ?? t.displayName ?? t.name
        const src = f._debugSource ? `${f._debugSource.fileName.replace(/^.*?\/(src|app|components)\//, '$1/')}:${f._debugSource.lineNumber}` : undefined
        add('React', name, el, f.memoizedProps, src, f.alternate && seenOwners.has(f.alternate) ? f.alternate : f)
      }
    }
    // Vue 3
    const v = el.__vueParentComponent
    if (v) { frameworks.add('Vue'); add('Vue', v.type?.name ?? v.type?.__name, el, v.props, v.type?.__file, v) }
    // Svelte dev
    if (el.__svelte_meta) { frameworks.add('Svelte'); const loc = el.__svelte_meta.loc; add('Svelte', loc?.file?.split('/').pop()?.replace('.svelte', ''), el, {}, loc ? `${loc.file}:${loc.line}` : undefined) }
    // Custom elements (Lit, Stencil, web components)
    if (el.tagName.includes('-') && customElements.get(el.tagName.toLowerCase())) { frameworks.add('Custom elements'); add('Custom element', el.tagName.toLowerCase(), el, Object.fromEntries([...el.attributes].map((a) => [a.name, a.value])), customElements.get(el.tagName.toLowerCase()).name) }
  }
  // Angular (dev mode exposes window.ng)
  if (window.ng?.getComponent) {
    frameworks.add('Angular')
    for (const el of els) { try { const c = window.ng.getComponent(el); if (c) add('Angular', c.constructor.name, el, c, el.tagName.toLowerCase(), c) } catch {} }
  }
  const list = [...found.values()].sort((a, b) => b.count - a.count)
  return {
    url: location.href,
    frameworks: [...frameworks],
    summary: list.map((c) => `${c.name} ×${c.count}${c.source ? '  — ' + c.source : ''}`),
    components: list,
    note: list.length ? undefined : 'No framework dev hooks found — a production build, or a framework Loupe can\'t introspect (Solid, Qwik). Use patterns.mjs examples and the DOM inventory instead.',
  }
}
