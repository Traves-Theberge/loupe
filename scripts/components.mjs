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
//   Output: JSON on stdout; `--json out.json` (or a positional out.json for
//   map) also writes it. `states` always writes <out-prefix>.json beside its
//   shots. --help prints this; usage errors exit 2.
import { readFileSync, readdirSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { NEXT_FRAME, args, capture, clipOf, connect, helpOrUsage, jsonOut, main, requireNode22, restoreScrolled, scrolledNow, target, usageError, wait, writeFile, writeJson } from './lib/cdp-connect.mjs'

requireNode22()
const usageText = 'usage: components.mjs map [out.json] [--repo <dir>] | states <selector> <out-prefix> | usage <ComponentName> [repo]   [--json out.json] [--port N] [--page TEXT]'
const a = args()
helpOrUsage(a, usageText)
const repoDir = a.flag('repo', '')
const tgt = target(a)
const jsonFlag = a.flag('json', '')
const [cmd] = a.argv
if (!['map', 'states', 'usage'].includes(cmd)) usageError(usageText, cmd ? `unknown command "${cmd}"` : '')
const out = jsonFlag || (cmd === 'map' ? jsonOut(a) : '')
const rest = a.argv.slice(1)
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.svelte-kit', '.output', 'coverage', '.loupe'])

// ---------------------------------------------------------------- usage (repo)
if (cmd === 'usage') {
  const name = rest[0]
  if (!name) usageError(usageText, 'usage needs a component name')
  const root = resolve(rest[1] ?? '.')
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
  const outFile = out
  const result = { component: name, file: def ? rel(def) : null, alsoMatched: defs.slice(1, 4).map(rel), doc: doc?.slice(0, 400), props, variants, examples, uses: examples.length }
  if (outFile) writeJson(outFile, result)
  console.log(JSON.stringify(result, null, 2))
  if (!def) process.exitCode = 1
  process.exit()
}

// ---------------------------------------------------------------- browser commands
await main(async () => {
  const conn = await connect(tgt)
  try {
    if (cmd === 'map') {
      const r = await conn.evaluate(`(${mapComponents.toString()})()`)
      // Production builds minify component names ("K", "at"). Recover the probable source by matching
      // each instance's prop names against the components declared in the repo.
      const minified = (n) => n.length <= 2 || /^[a-z][a-zA-Z]?\d*$/.test(n) || /^[$_][\w$]?$/.test(n)
      if (r.components.some((c) => minified(c.name))) {
        const index = repoDir ? declaredComponents(resolve(repoDir)) : []
        for (const c of r.components.filter((c) => minified(c.name))) {
          const keys = new Set(c.instances.flatMap((i) => Object.keys(i.props)))
          if (keys.size < 2 || !index.length) { c.minified = true; continue }
          const ranked = index.map((d) => { const inter = d.props.filter((p) => keys.has(p)).length; return { d, score: inter / new Set([...d.props, ...keys]).size, inter } }).filter((x) => x.inter >= 2).sort((x, y) => y.score - x.score)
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
      if (out) writeJson(out, r)
      const brief = { url: r.url, frameworks: r.frameworks, components: r.summary, note: r.note }
      console.log(JSON.stringify(out ? brief : r, null, 1).slice(0, 14000))
    } else if (cmd === 'states') {
      const [sel, prefix] = rest
      if (!sel || !prefix) usageError(usageText, 'states needs <selector> <out-prefix>')
      await conn.call('DOM.enable'); await conn.call('CSS.enable')
      // Mark the element (CSS or text=…, the nearest interactive ancestor for text) so DOM and page agree on it.
      const found = await conn.evaluate(`(() => { const s = ${JSON.stringify(sel)}; let el = null; if (s.startsWith('text=')) { const w = s.slice(5).trim(); for (const e of document.querySelectorAll('body *')) if ((e.textContent||'').replace(/\\s+/g, ' ').trim() === w && (!el || el.contains(e))) el = e; if (el) el = el.closest('a,button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=option],[tabindex]') ?? el } else { try { const all = [...document.querySelectorAll(s)]; el = all.find((e) => e.getBoundingClientRect().width > 0) ?? all[0] ?? null } catch {} } if (!el) return false; el.setAttribute('data-loupe-state', '1'); return true })()`)
      if (!found) throw new Error(`nothing matches ${sel}`)
      const { root } = await conn.call('DOM.getDocument', { depth: -1 })
      const nodeId = (await conn.call('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-loupe-state]' })).nodeId
      // Every scroll position (the page's and its panels') as it is now — put back afterwards.
      await conn.evaluate(`window.__loupeStatesScroll = (${scrolledNow.toString()})()`)
      // Brought into view instantly (smooth scrolling would move it after it is measured); the crop is
      // in document pixels (clipOf), which is what Page.captureScreenshot's clip means.
      const box = async () => {
        await conn.evaluate("document.querySelector('[data-loupe-state]').scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })")
        await conn.evaluate(NEXT_FRAME)
        return conn.evaluate(`(() => { const el = document.querySelector('[data-loupe-state]'); const cs = getComputedStyle(el); return { clip: (${clipOf.toString()})(el, 12), style: { color: cs.color, background: cs.backgroundColor, backgroundImage: cs.backgroundImage, border: cs.borderColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, shadow: cs.boxShadow, textDecoration: cs.textDecorationLine, transform: cs.transform, opacity: cs.opacity, cursor: cs.cursor } } })()`)
      }
      const states = { default: [], hover: ['hover'], focus: ['focus'], 'focus-visible': ['focus', 'focus-visible'], active: ['active', 'hover'] }
      const results = {}
      const shots = []
      try {
        for (const [state, forced] of Object.entries(states)) {
          await conn.call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced })
          // Transitions off while forced, so each read sees the end state.
          await conn.evaluate(`(() => { const el = document.querySelector('[data-loupe-state]'); el.style.setProperty('transition', 'none', 'important') })()`)
          await wait(120)
          const b = await box()
          const png = await capture(conn, { clip: { ...b.clip, scale: 1 } })
          const file = `${prefix}-${state}.png`
          writeFile(file, png); shots.push(file)
          results[state] = b.style
        }
      } finally {
        await conn.call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
        await conn.evaluate("(() => { const el = document.querySelector('[data-loupe-state]'); if (el) { el.style.removeProperty('transition'); el.removeAttribute('data-loupe-state') } })()")
        await conn.evaluate(`(${restoreScrolled.toString()})(window.__loupeStatesScroll || []); delete window.__loupeStatesScroll`).catch(() => {})
      }
      const changes = {}
      for (const [state, style] of Object.entries(results)) if (state !== 'default') changes[state] = Object.fromEntries(Object.entries(style).filter(([k, v]) => v !== results.default[k]))
      const noVisibleChange = Object.entries(changes).filter(([, d]) => !Object.keys(d).length).map(([s]) => s)
      const result = { selector: sel, shots, changes, noVisibleChange }
      writeJson(`${prefix}.json`, result)
      if (out && out !== `${prefix}.json`) writeJson(out, result)
      console.log(JSON.stringify(result, null, 1))
    }
  } finally {
    conn.close()
  }
})

// Node side: components declared in the repo with their prop names, for matching
// minified builds. Props come from destructuring (`function X({ a, b })`), or
// from the type of the props parameter — `function X(props: XProps)`,
// `({ a }: XProps)`, `FC<XProps>`, `forwardRef<El, XProps>` — resolved to an
// interface or type literal anywhere in the repo (with `extends` and `&` followed).
function declaredComponents(root) {
  const files = []
  const walk = (d, depth) => { if (depth > 8) return; let es; try { es = readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of es) { if (e.name.startsWith('.')) continue; const p = join(d, e.name); if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1) } else if (/\.(tsx|jsx|ts)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) files.push(p) } }
  walk(root, 0)
  const texts = files.map((f) => ({ f, t: readFileSync(f, 'utf8') }))
  // Every interface / object type literal: its own members and what it extends.
  const types = new Map()
  const bodyAt = (t, i) => { let depth = 1, j = i; while (j < t.length && depth) { if (t[j] === '{') depth++; else if (t[j] === '}') depth--; j++ } return t.slice(i, j - 1) }
  for (const { t } of texts) {
    for (const m of t.matchAll(/\binterface\s+([A-Z][\w$]*)\s*(?:<[^>{]*>)?\s*(?:extends\s+([^{]+))?\{/g)) types.set(m[1], { own: members(bodyAt(t, m.index + m[0].length)).map((x) => x.name), parents: (m[2] ?? '').split(',').map((x) => x.trim().replace(/<.*$/, '')).filter((x) => /^[A-Z]/.test(x)) })
    for (const m of t.matchAll(/\btype\s+([A-Z][\w$]*)\s*(?:<[^>=]*>)?\s*=\s*([^;{]*?)(\{)?/g)) {
      const parents = (m[2] ?? '').split('&').map((x) => x.trim().replace(/<.*$/, '')).filter((x) => /^[A-Z][\w$]*$/.test(x))
      types.set(m[1], { own: m[3] ? members(bodyAt(t, m.index + m[0].length)).map((x) => x.name) : [], parents })
    }
  }
  const propsOf = (name, seen = new Set()) => {
    const ty = types.get(name)
    if (!ty || seen.has(name)) return []
    seen.add(name)
    return [...ty.own, ...ty.parents.flatMap((p) => propsOf(p, seen))]
  }
  const out = []
  const keep = (name, file, props) => {
    const list = [...new Set(props.filter((x) => /^[A-Za-z_$][\w$]*$/.test(x) && x !== 'children'))]
    if (list.length >= 2 && !out.some((o) => o.name === name && o.file === file)) out.push({ name, file: relative(root, file).replaceAll('\\', '/'), props: list })
  }
  for (const { f, t } of texts) {
    if (!/\.(tsx|jsx)$/.test(f)) continue
    // function X({ a, b }: T) · function X(props: T) · const X = ({ a }: T) => · const X: FC<T> = · forwardRef<E, T>(
    const sigs = [
      ...t.matchAll(/(?:export\s+)?(?:default\s+)?function\s+([A-Z][\w$]*)\s*(?:<[^>]*>)?\(\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*(?::\s*([A-Z][\w$.]*))?/g),
      ...t.matchAll(/(?:export\s+)?const\s+([A-Z][\w$]*)\s*=\s*(?:\w+\.)?(?:memo\(\s*)?(?:\(\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*(?::\s*([A-Z][\w$.]*))?[^)]*\)\s*=>)/g),
    ]
    for (const m of sigs) {
      const destructured = m[2]?.startsWith('{') ? m[2].slice(1, -1).split(',').map((x) => x.split(/[=:]/)[0].replace(/^\.\.\./, '').trim()) : []
      keep(m[1], f, [...destructured, ...(m[3] ? propsOf(m[3].split('.').pop()) : [])])
    }
    for (const m of t.matchAll(/const\s+([A-Z][\w$]*)\s*:\s*(?:React\.)?(?:FC|FunctionComponent|VFC)<\s*([A-Z][\w$]*)/g)) keep(m[1], f, propsOf(m[2]))
    for (const m of t.matchAll(/const\s+([A-Z][\w$]*)\s*=\s*(?:React\.)?forwardRef<\s*[^,>]+,\s*([A-Z][\w$]*)\s*>/g)) keep(m[1], f, propsOf(m[2]))
  }
  return out
}

// Split a TypeScript type body into members at depth 0, so Array<{ a: T; b: U }> stays whole.
function members(body) {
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

// Runs in the page: component instances through each framework's dev hooks.
function mapComponents() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight }
  const path = (el) => { const b = []; for (let e = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) { let s = e.tagName.toLowerCase(); if (e.id) { b.unshift(s + '#' + e.id); break } const c = (e.getAttribute('class') || '').split(/\s+/).filter((x) => x && !/[:[\]/]/.test(x)).slice(0, 2); if (c.length) s += '.' + c.join('.'); b.unshift(s) } return b.join(' > ') }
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
  // React: walk each root's committed tree (root.current), so every component
  // is met once — never its alternate (work-in-progress) copy, never a stale
  // fiber a DOM node still points at. A component counts when it renders a
  // visible host node itself (not only through child components).
  const reactName = (f) => { const t = f.type; if (!t) return null; const inner = t.render ?? t.type ?? t; return t.displayName ?? inner.displayName ?? inner.name ?? null }
  const isComponent = (f) => [0, 1, 2, 11, 14, 15].includes(f.tag) && f.type
  const roots = new Set()
  for (const el of [document.documentElement, ...document.querySelectorAll('body, body *')]) {
    for (const k of Object.keys(el)) {
      if (k.startsWith('__reactContainer$')) { const cur = el[k]?.stateNode?.current ?? el[k]; if (cur) roots.add(cur) }
      else if (k === '_reactRootContainer') { const cur = (el[k]._internalRoot ?? el[k])?.current; if (cur) roots.add(cur) }
    }
  }
  const viaRoots = roots.size > 0
  if (viaRoots) {
    frameworks.add('React')
    // Host nodes this component renders directly: descend through fragments,
    // providers and the like, stop at host nodes and at nested components.
    const direct = (f) => {
      const out = []
      const stack = f.child ? [f.child] : []
      while (stack.length && out.length < 40) {
        const c = stack.pop()
        if (c.sibling) stack.push(c.sibling)
        if (typeof c.type === 'string' && c.stateNode && c.stateNode.nodeType === 1) out.push(c.stateNode)
        else if (c.tag !== 4 && !isComponent(c) && c.child) stack.push(c.child)
      }
      return out
    }
    for (const root of roots) {
      const stack = [root]
      let guard = 0
      while (stack.length && guard++ < 200000) {
        const f = stack.pop()
        if (f.sibling && f !== root) stack.push(f.sibling)
        if (f.child) stack.push(f.child)
        if (!isComponent(f)) continue
        const shown = direct(f).filter(vis)
        if (!shown.length) continue
        const src = f._debugSource ? `${f._debugSource.fileName.replace(/^.*?\/(src|app|components)\//, '$1/')}:${f._debugSource.lineNumber}` : undefined
        add('React', reactName(f), shown[0], f.memoizedProps, src, f)
      }
    }
  }
  // Fallback for React builds without a findable root: from each DOM node up
  // to its owning component, treating a fiber and its alternate as one.
  const canon = new WeakMap()
  let nextId = 0
  const identity = (f) => { const known = canon.get(f) ?? (f.alternate && canon.get(f.alternate)); const k = known ?? { id: nextId++ }; canon.set(f, k); if (f.alternate) canon.set(f.alternate, k); return k }
  for (const el of els) {
    const fk = !viaRoots && Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
    if (fk) {
      frameworks.add('React')
      let f = el[fk]?.return
      while (f && !isComponent(f)) f = f.return
      if (f) {
        const src = f._debugSource ? `${f._debugSource.fileName.replace(/^.*?\/(src|app|components)\//, '$1/')}:${f._debugSource.lineNumber}` : undefined
        add('React', reactName(f), el, f.memoizedProps, src, identity(f))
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
