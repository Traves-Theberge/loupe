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
//   node scripts/components.mjs sweep <run> <screen-id> [--sizes 1440x900,390x844] [--variants 4]
//       The states step for a whole screen in one command: finds one of every
//       kind of interactive component on it (button, input, select, tab, switch,
//       menu button, row action… lib/component-kinds.mjs), up to --variants
//       different looks of each, and does what `states` does for all of them at
//       the run's desktop and mobile sizes. With a modal open, only what is in it.
//       Writes states/<screen-id>-<kind>[-<w>].json and shots, one contact sheet
//       per size (states/<screen-id>-sheet-<w>.png), sweep-<screen-id>-<w>.json, and
//       merges <run>/components.json. Presses nothing. No hover at phone widths.
//   node scripts/components.mjs standards <run> [--repo .]
//       Write <run>/standards.json: every kind the run met, with the published
//       standard it is held to (keyboard, states, rules, links) and the project's
//       own library docs. Critique fills in `read`, `verdict` and `findings`; a
//       second run adds new kinds and keeps what was filled in.
//       `standards button tab …` prints those kinds instead. No browser needed.
//   node scripts/components.mjs usage <ComponentName> [repo]
//       How to invoke it: its declared props (TS interface/type, React
//       propTypes, Vue defineProps, Angular @Input, Svelte export let / $props),
//       variants (cva), the file it lives in, and real call sites as examples.
//       Read-only; no browser needed.
//   Output: JSON on stdout; `--json out.json` (or a positional out.json for
//   map) also writes it. `states` always writes <out-prefix>.json beside its
//   shots. --help prints this; usage errors exit 2.
import { existsSync, readFileSync, readdirSync, type Dirent } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import {
  NEXT_FRAME,
  PAGE_HELPERS,
  args,
  capture,
  captureSizes,
  clipOf,
  connect,
  decodePng,
  emulate,
  encodePng,
  fontsReady,
  helpOrUsage,
  holdViewport,
  holderFor,
  isTouchWidth,
  jsonOut,
  loadProfile,
  main,
  parseSize,
  releaseHolders,
  requireNode22,
  restoreScrolled,
  scrolledNow,
  settle,
  sizeKey,
  target,
  usageError,
  wait,
  writeFile,
  writeJson,
} from './lib/cdp-connect.mjs'
import type { CdpConnection, ClipRect, DecodedPng } from './lib/cdp-connect.mjs'
import { KINDS, kindOf, pickKinds, unpickKinds } from './lib/component-kinds.mjs'
import type { ComponentKind, PickedKind } from './lib/component-kinds.mjs'
import type { RunMeta } from './lib/types.mjs'

interface PropMember {
  name: string
  type: string
  optional: boolean
  default?: string
  doc?: string
}

interface StyleMap {
  color: string
  background: string
  backgroundImage: string
  border: string
  outline: string
  shadow: string
  textDecoration: string
  transform: string
  opacity: string
  cursor: string
  [key: string]: string
}

interface StateDiff {
  [key: string]: string | boolean
}

interface SweepTarget {
  p: PickedKind & { file?: string; missed?: string }
  sel: string
  prefix: string
  states: Record<string, string[]>
  nodeId?: number
  shots?: string[]
  styles?: Record<string, StyleMap>
  images?: Record<string, DecodedPng | null>
}

interface ComponentIndexEntry {
  file: string
  kind: string
  screens: string[]
  selector: string
  states: Record<string, { shot?: string; changes?: boolean }>
  notSeen: string[]
}

interface MappedComponent {
  framework: string
  name: string
  source?: string
  count: number
  instances: Array<{ selector: string; box: string; props: Record<string, unknown> }>
  minified?: boolean
  probably?: {
    name: string
    file: string
    matchedProps: string[]
    confidence: number
    orMaybe?: string[]
  }
}

interface MapComponentsResult {
  url: string
  frameworks: string[]
  summary: string[]
  components: MappedComponent[]
  note?: string
}

requireNode22()
const usageText =
  'usage: components.mjs map [out.json] [--repo <dir>] | states <selector> <out-prefix> | sweep <run> <screen-id> [--sizes WxH,WxH] [--variants 4] | standards <run | kind…> [--repo <dir>] | usage <ComponentName> [repo]   [--json out.json] [--port N] [--page TEXT]'
const a = args()
helpOrUsage(a, usageText)
const repoDir = a.flag('repo', '')
const tgt = target(a)
const jsonFlag = a.flag('json', '')
const [cmd] = a.argv
if (!['map', 'states', 'sweep', 'standards', 'usage'].includes(cmd)) {
  usageError(usageText, cmd ? `unknown command "${cmd}"` : '')
}
const out = jsonFlag || (cmd === 'map' ? jsonOut(a) : '')
const rest = a.argv.slice(1)
const sizesFlag = a.flag('sizes', '')
const variants = Math.max(1, Number(a.flag('variants', 4)) || 4)
const ALL_STATES: Record<string, string[]> = {
  default: [],
  hover: ['hover'],
  focus: ['focus'],
  'focus-visible': ['focus', 'focus-visible'],
  active: ['active', 'hover'],
}
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.svelte-kit', '.output', 'coverage', '.loupe'])

// ---------------------------------------------------------------- usage (repo)
if (cmd === 'usage') {
  const name = rest[0]
  if (!name) usageError(usageText, 'usage needs a component name')
  const root = resolve(rest[1] ?? '.')
  const files: string[] = []
  const walk = (d: string, depth: number): void => {
    if (depth > 8) return
    let es: Dirent[]
    try {
      es = readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of es) {
      if (e.name.startsWith('.')) continue
      const p = join(d, e.name)
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(p, depth + 1)
      } else if (/\.(tsx|jsx|ts|js|vue|svelte|astro|html)$/.test(e.name)) {
        files.push(p)
      }
    }
  }
  walk(root, 0)
  const rel = (p: string): string => relative(root, p).replaceAll('\\', '/')
  const read = (p: string): string => {
    try {
      return readFileSync(p, 'utf8')
    } catch {
      return ''
    }
  }
  const kebab = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
  const defRe = new RegExp(
    `export\\s+(?:default\\s+)?(?:function|const|class)\\s+${name}\\b|@Component\\([^)]*selector:\\s*['"][^'"]*${kebab}`,
  )
  const defs = files.filter(
    (f) =>
      defRe.test(read(f)) ||
      basename(f).replace(/\.[^.]+$/, '').toLowerCase() === kebab ||
      basename(f).replace(/\.[^.]+$/, '') === name,
  )
  const def = defs[0]
  const src = def ? read(def) : ''

  // Props: TS interface/type named <Name>Props or the first param's type, Vue defineProps, Angular @Input, Svelte props
  const props: PropMember[] = []
  // Split a type body into members at depth 0, so Array<{ a: T; b: U }> stays whole.
  const block = (re: RegExp): string => {
    const m = re.exec(src)
    if (!m) return ''
    let i = m.index + m[0].length
    let depth = 1
    const start = i
    while (i < src.length && depth) {
      if (src[i] === '{') depth++
      else if (src[i] === '}') depth--
      i++
    }
    return src.slice(start, i - 1)
  }
  const body = block(new RegExp(`(?:interface|type)\\s+${name}Props\\b[^{=]*[={]\\s*\\{?`)) || block(/defineProps<\s*\{/) || ''
  props.push(...members(body))

  // Inline props: function Name<…>({ a, b = 1, c }: { a: X; b?: Y; c: Z })
  const sig = new RegExp(`(?:function|const)\\s+${name}\\b[^(]*\\(\\s*\\{([^}]*)\\}\\s*(?::\\s*\\{)?`).exec(src)
  if (sig && !props.length) {
    const typeBody = sig[0].endsWith('{')
      ? (() => {
          let i = sig.index + sig[0].length
          let depth = 1
          const start = i
          while (i < src.length && depth) {
            if (src[i] === '{') depth++
            else if (src[i] === '}') depth--
            i++
          }
          return src.slice(start, i - 1)
        })()
      : ''
    const types = Object.fromEntries(members(typeBody).map((m) => [m.name, m]))
    for (const part of sig[1].split(',').map((x) => x.trim()).filter(Boolean)) {
      const [n0, dflt] = part.split('=').map((x) => x.trim())
      const n = n0.replace(/^\.\.\./, '')
      props.push({ name: n, type: types[n]?.type ?? 'unknown', optional: types[n]?.optional ?? !!dflt, default: dflt, doc: types[n]?.doc })
    }
  }
  for (const m of src.matchAll(/@Input\(\)\s*(?:set\s+)?([A-Za-z_$][\w$]*)\s*[:(]\s*([^;=\n)]+)/g)) {
    props.push({ name: m[1], type: m[2].trim(), optional: true })
  }
  for (const m of src.matchAll(/export\s+let\s+([A-Za-z_$][\w$]*)(?:\s*:\s*([^=;\n]+))?(\s*=)?/g)) {
    props.push({ name: m[1], type: (m[2] ?? 'any').trim(), optional: !!m[3] })
  }

  const foundVariants: Record<string, string[]> = {}
  for (const m of src.matchAll(/variants\s*:\s*\{([\s\S]*?)\n\s{2,4}\}/g)) {
    for (const v of m[1].matchAll(/^\s*([a-zA-Z]+)\s*:\s*\{([\s\S]*?)^\s*\},?/gm)) {
      foundVariants[v[1]] = [...v[2].matchAll(/^\s*["']?([\w-]+)["']?\s*:/gm)].map((x) => x[1])
    }
  }

  // Call sites: <Name … /> (JSX/Vue/Svelte), <kebab-name …> (Angular/Vue/custom elements)
  const callRe = new RegExp(`<(?:${name}|${kebab})(\\s[^>]*)?/?>`, 'g')
  const examples: Array<{ at: string; code: string }> = []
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
  const doc = src
    .match(new RegExp(`/\\*\\*((?:(?!\\*/)[\\s\\S])*)\\*/\\s*export\\s+(?:default\\s+)?(?:function|const|class)\\s+${name}\\b`))?.[1]
    ?.replace(/\s*\*\s?/g, ' ')
    .trim()
  const result = {
    component: name,
    file: def ? rel(def) : null,
    alsoMatched: defs.slice(1, 4).map(rel),
    doc: doc?.slice(0, 400),
    props,
    variants: foundVariants,
    examples,
    uses: examples.length,
  }
  if (out) writeJson(out, result)
  console.log(JSON.stringify(result, null, 2))
  if (!def) process.exitCode = 1
  process.exit()
}

// ---------------------------------------------------------------- standards
if (cmd === 'standards') {
  if (!rest.length) {
    usageError(usageText, `standards needs a run folder, or kinds: ${KINDS.map((k) => k.kind).join(' ')}`)
  }
  const entry = (k: ComponentKind) => ({ kind: k.kind, sources: k.sources, keys: k.keys, states: k.states, rules: k.rules })
  if (rest.every((r) => Boolean(kindOf(r)))) {
    const list = rest.map((r) => entry(kindOf(r)!))
    if (out) writeJson(out, list)
    console.log(JSON.stringify(list, null, 1))
    process.exit()
  }
  const runDir = rest[0]
  if (!existsSync(runDir)) {
    usageError(usageText, `"${runDir}" is neither a run folder nor a kind (${KINDS.map((k) => k.kind).join(' ')})`)
  }
  const read = <T,>(f: string, d: T): T => {
    try {
      return JSON.parse(readFileSync(join(runDir, f), 'utf8')) as T
    } catch {
      return d
    }
  }
  const index = read<Record<string, ComponentIndexEntry>>('components.json', {})
  const old = read<{ kinds?: Array<Record<string, unknown>> }>('standards.json', {})
  const met = [...new Set(Object.values(index).map((e) => e.kind).filter((k): k is string => Boolean(kindOf(k))))]
  if (!met.length) {
    console.error(`no component kinds in ${join(runDir, 'components.json')} — run "components.mjs sweep ${runDir} <screen-id>" first`)
    process.exit(1)
  }
  const { detectDesignStack } = await import('./research.mjs')
  const { libraries } = detectDesignStack(repoDir || '.') as {
    libraries: Array<{ name: string; docs?: string; components?: string }>
  }
  const kinds = met.map((name) => {
    const was = (old.kinds ?? []).find((x) => x.kind === name) ?? {}
    const entries = Object.entries(index).filter(([, e]) => e.kind === name)
    const spec = kindOf(name)!
    return {
      ...entry(spec),
      seenOn: [...new Set(entries.flatMap(([, e]) => e.screens ?? []))],
      notSeen: spec.states.filter((st) => !entries.some(([, e]) => e.states?.[st])),
      read: (was.read as unknown[]) ?? [],
      verdict: (was.verdict as string) ?? '',
      findings: (was.findings as string[]) ?? [],
    }
  })
  writeJson(join(runDir, 'standards.json'), {
    how: 'For each kind: open at least one source (and the library page), list what you opened in `read` as { url, learned }, judge every rule and key against the shots and controls files, then set `verdict` to one sentence and `findings` to the ids it led to ([] when it meets the standard).',
    libraries: libraries.map(({ name, docs, components }) => ({ name, docs, components })),
    kinds,
  })
  const todo = kinds.filter((k) => !k.verdict || !k.read.length).map((k) => k.kind)
  console.log(
    `${join(runDir, 'standards.json').replaceAll('\\', '/')} · ${kinds.length} kinds${libraries.length ? ` · library: ${libraries.map((l) => `${l.name} ${l.components ?? l.docs}`).join(', ')}` : ''}`,
  )
  for (const k of kinds) {
    console.log(`  ${k.kind.padEnd(14)} ${todo.includes(k.kind) ? 'to judge' : 'judged  '}  ${k.sources[0]}`)
  }
  process.exit()
}

// ---------------------------------------------------------------- browser commands
if (cmd === 'sweep') {
  if (!rest[0] || !rest[1]) usageError(usageText, 'sweep needs <run> <screen-id>')
  if (!existsSync(rest[0])) usageError(usageText, `no run folder at ${rest[0]}`)
}

await main(async () => {
  const conn = await connect(tgt)
  try {
    if (cmd === 'map') {
      const r = await conn.evaluate<MapComponentsResult>(`(${mapComponents.toString()})()`)
      // Production builds minify component names ("K", "at"). Recover the probable source by matching
      // each instance's prop names against the components declared in the repo.
      const minified = (n: string): boolean => n.length <= 2 || /^[a-z][a-zA-Z]?\d*$/.test(n) || /^[$_][\w$]?$/.test(n)
      if (r.components.some((c) => minified(c.name))) {
        const index = repoDir ? declaredComponents(resolve(repoDir)) : []
        for (const c of r.components.filter((c) => minified(c.name))) {
          const keys = new Set(c.instances.flatMap((i) => Object.keys(i.props)))
          if (keys.size < 2 || !index.length) {
            c.minified = true
            continue
          }
          const ranked = index
            .map((d) => {
              const inter = d.props.filter((p) => keys.has(p)).length
              return { d, score: inter / new Set([...d.props, ...keys]).size, inter }
            })
            .filter((x) => x.inter >= 2)
            .sort((x, y) => y.score - x.score)
          const best = ranked[0]
          const ties = ranked.filter((x) => x !== best && Math.abs(x.score - (best?.score ?? 0)) < 0.05).map((x) => x.d.name)
          c.minified = true
          // Confident only when most of what we saw is explained by the declaration, and vice versa.
          const coverage = best ? best.inter / keys.size : 0
          if (best && best.score >= 0.5 && coverage >= 0.6) {
            c.probably = {
              name: best.d.name,
              file: best.d.file,
              matchedProps: best.d.props.filter((p) => keys.has(p)),
              confidence: Math.round(Math.min(best.score, coverage) * 100) / 100,
              ...(ties.length ? { orMaybe: ties.slice(0, 3) } : {}),
            }
          }
        }
        r.summary = r.components.map(
          (c) =>
            `${
              c.probably
                ? c.probably.name +
                  (c.probably.orMaybe ? ' or ' + c.probably.orMaybe.join(' / ') : '') +
                  ' (probably ' +
                  Math.round(c.probably.confidence * 100) +
                  '%, minified "' +
                  c.name +
                  '")'
                : c.name
            }${c.minified && !c.probably ? ' (minified)' : ''} ×${c.count}${c.source ? '  — ' + c.source : c.probably ? '  — ' + c.probably.file : ''}`,
        )
        r.note =
          (r.note ? r.note + ' ' : '') +
          `Production build: names are minified${repoDir ? '; probable sources matched by prop names' : ' — pass --repo <dir> to match them to source by prop names, or run against the dev server for exact names and file:line'}.`
      }
      if (out) writeJson(out, r)
      const brief = { url: r.url, frameworks: r.frameworks, components: r.summary, note: r.note }
      console.log(JSON.stringify(out ? brief : r, null, 1).slice(0, 14000))
    } else if (cmd === 'states') {
      const [sel, prefix] = rest
      if (!sel || !prefix) usageError(usageText, 'states needs <selector> <out-prefix>')
      // Mark the element (CSS or text=…, the nearest interactive ancestor for text) so DOM and page agree on it.
      const found = await conn.evaluate<boolean>(
        `(() => { const s = ${JSON.stringify(sel)}; let el = null; if (s.startsWith('text=')) { const w = s.slice(5).trim(); for (const e of document.querySelectorAll('body *')) if ((e.textContent||'').replace(/\\s+/g, ' ').trim() === w && (!el || el.contains(e))) el = e; if (el) el = el.closest('a,button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=option],[tabindex]') ?? el } else { try { const all = [...document.querySelectorAll(s)]; el = all.find((e) => e.getBoundingClientRect().width > 0) ?? all[0] ?? null } catch {} } if (!el) return false; el.setAttribute('data-loupe-state', '1'); return true })()`,
      )
      if (!found) throw new Error(`nothing matches ${sel}`)
      const result = { selector: sel, ...(await forceStates(conn, prefix, ALL_STATES)) }
      writeJson(`${prefix}.json`, result)
      if (out && out !== `${prefix}.json`) writeJson(out, result)
      console.log(JSON.stringify(result, null, 1))
    } else if (cmd === 'sweep') {
      await sweep(conn, rest[0], rest[1])
    }
  } finally {
    conn.close()
  }
})

// ---------------------------------------------------------------- states
// Force each state on the element marked data-loupe-state, crop a shot of each and
// compare the computed styles. Presses nothing; scroll positions are put back.
async function forceStates(conn: CdpConnection, prefix: string, states: Record<string, string[]>) {
  await conn.call('DOM.enable')
  await conn.call('CSS.enable')
  const { root } = await conn.call('DOM.getDocument', { depth: -1 })
  const nodeId = (await conn.call('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-loupe-state]' })).nodeId as number
  // Every scroll position (the page's and its panels') as it is now — put back afterwards.
  await conn.evaluate(`window.__loupeStatesScroll = (${scrolledNow.toString()})()`)
  // Brought into view instantly (smooth scrolling would move it after it is measured); the crop is
  // in document pixels (clipOf), which is what Page.captureScreenshot's clip means.
  const box = async (): Promise<{ clip: ClipRect; style: StyleMap }> => {
    await conn.evaluate("document.querySelector('[data-loupe-state]').scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })")
    await conn.evaluate(NEXT_FRAME)
    return conn.evaluate<{ clip: ClipRect; style: StyleMap }>(
      `(() => { const el = document.querySelector('[data-loupe-state]'); const cs = getComputedStyle(el); return { clip: (${clipOf.toString()})(el, 12), style: { color: cs.color, background: cs.backgroundColor, backgroundImage: cs.backgroundImage, border: cs.borderColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, shadow: cs.boxShadow, textDecoration: cs.textDecorationLine, transform: cs.transform, opacity: cs.opacity, cursor: cs.cursor } } })()`,
    )
  }
  const results: Record<string, StyleMap> = {}
  const images: Record<string, DecodedPng | null> = {}
  const shots: string[] = []
  try {
    for (const [state, forced] of Object.entries(states)) {
      await conn.call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced })
      // Transitions off while forced, so each read sees the end state.
      await conn.evaluate(
        `(() => { const el = document.querySelector('[data-loupe-state]'); el.style.setProperty('transition', 'none', 'important') })()`,
      )
      await wait(120)
      const b = await box()
      const png = await capture(conn, { clip: { ...b.clip, scale: 1 } })
      const file = `${prefix}-${state}.png`
      writeFile(file, png)
      shots.push(file)
      images[state] = decodePng(png)
      results[state] = b.style
    }
  } finally {
    await conn.call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
    await conn.evaluate(
      "(() => { const el = document.querySelector('[data-loupe-state]'); if (el) { el.style.removeProperty('transition'); el.removeAttribute('data-loupe-state') } })()",
    )
    await conn
      .evaluate(`(${restoreScrolled.toString()})(window.__loupeStatesScroll || []); delete window.__loupeStatesScroll`)
      .catch(() => {})
  }
  return { shots, ...compare(results, images) }
}

// The sweep's version, many at once: a headless page can take a second to draw each
// screenshot, so every component that is in view together shares one per state and is
// cropped out of it. targets: [{ sel, prefix, states }] → [{ shots, changes, noVisibleChange }].
async function forceMany(conn: CdpConnection, targets: SweepTarget[]) {
  await conn.call('DOM.enable')
  await conn.call('CSS.enable')
  const { root } = await conn.call('DOM.getDocument', { depth: -1 })
  for (const t of targets) {
    t.nodeId = (await conn.call('DOM.querySelector', { nodeId: root.nodeId, selector: t.sel })).nodeId as number
    t.shots = []
    t.styles = {}
    t.images = {}
  }
  const live = targets.filter((t) => t.nodeId)
  await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -10, y: -10 }) // no real hover under a forced state
  await conn.evaluate(`window.__loupeStatesScroll = (${scrolledNow.toString()})()`)
  const force = (list: SweepTarget[], pseudo: (t: SweepTarget) => string[]) =>
    Promise.all(list.map((t) => conn.call('CSS.forcePseudoState', { nodeId: t.nodeId, forcedPseudoClasses: pseudo(t) })))
  // Transitions off while forced, so each read sees the end state.
  await conn.evaluate(
    `(() => { const st = document.createElement('style'); st.id = 'loupe-still'; st.textContent = '[data-loupe-kind],[data-loupe-kind-disabled],[data-loupe-kind] *{transition:none!important}'; document.head.append(st) })()`,
  )
  try {
    let left = live
    while (left.length) {
      // Bring the next one into view; take along the others that are wholly visible there and don't touch.
      const batch = await conn.evaluate<number[]>(`((sels) => {
        const first = document.querySelector(sels[0]); if (!first) return [0]
        first.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
        const PAD = 12, taken = [], ok = []
        sels.forEach((s, i) => {
          const el = document.querySelector(s); if (!el) return
          const r = el.getBoundingClientRect(), b = [r.left - PAD, r.top - PAD, r.right + PAD, r.bottom + PAD]
          if (i) {
            if (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) return
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            if (!hit || !(el.contains(hit) || hit.contains(el))) return
            if (taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) return
          }
          taken.push(b); ok.push(i)
        })
        return ok
      })(${JSON.stringify(left.map((t) => t.sel))})`)
      const now = batch.map((i) => left[i])
      left = left.filter((t) => !now.includes(t))
      for (const state of new Set(now.flatMap((t) => Object.keys(t.states)))) {
        const list = now.filter((t) => t.states[state])
        await force(now, (t) => t.states[state] ?? [])
        await conn.evaluate(NEXT_FRAME)
        const boxes = await conn.evaluate<{
          vw: number
          els: Array<{ x: number; y: number; r: number; b: number; style: StyleMap } | null>
        }>(
          `((sels) => ({ vw: innerWidth, els: sels.map((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { x: r.left - 12, y: r.top - 12, r: r.right + 12, b: r.bottom + 12, style: { color: cs.color, background: cs.backgroundColor, backgroundImage: cs.backgroundImage, border: cs.borderColor, outline: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, shadow: cs.boxShadow, textDecoration: cs.textDecorationLine, transform: cs.transform, opacity: cs.opacity, cursor: cs.cursor } } }) }))(${JSON.stringify(list.map((t) => t.sel))})`,
        )
        const im = decodePng(await capture(conn))!
        const k = im.width / boxes.vw
        list.forEach((t, i) => {
          const b = boxes.els[i]
          if (!b) return
          const file = `${t.prefix}-${state}.png`
          const cropped = crop(im, b.x * k, b.y * k, b.r * k, b.b * k)
          t.images![state] = cropped
          writeFile(file, encodePng(cropped))
          t.shots!.push(file)
          t.styles![state] = b.style
        })
      }
      await force(now, () => [])
    }
  } finally {
    await force(live, () => []).catch(() => {})
    await conn
      .evaluate(
        `document.getElementById('loupe-still')?.remove(); (${restoreScrolled.toString()})(window.__loupeStatesScroll || []); delete window.__loupeStatesScroll`,
      )
      .catch(() => {})
  }
  return targets.map((t) => ({ shots: t.shots!, ...compare(t.styles!, t.images!) }))
}

// What each state changes against default; the ones that change nothing. The pixels have the last
// word: a focus ring drawn by a wrapper (:focus-within) leaves the control's own styles alone.
function compare(styles: Record<string, StyleMap>, images: Record<string, DecodedPng | null>) {
  const changes: Record<string, StateDiff> = {}
  if (styles.default) {
    for (const [state, style] of Object.entries(styles)) {
      if (state !== 'default') {
        changes[state] = Object.fromEntries(Object.entries(style).filter(([k, v]) => v !== styles.default[k]))
      }
    }
  }
  for (const [state, d] of Object.entries(changes)) {
    if (!Object.keys(d).length && images.default && differs(images.default, images[state])) {
      d.around = 'drawn around it, not by its own styles'
    }
  }
  // Styled but not to be seen: a focus ring the window or a scrolling box cuts off.
  const ring = changes['focus-visible']
  if (ring && images.default && images['focus-visible'] && !differs(images.default, images['focus-visible'])) {
    changes['focus-visible'] = {}
  }
  if (changes.active && images.hover && Object.keys(changes.active).length && !differs(images.hover, images.active)) {
    changes.active.sameAsHover = true
  }
  return {
    changes,
    noVisibleChange: Object.entries(changes)
      .filter(([, d]) => !Object.keys(d).length)
      .map(([s]) => s),
  }
}

function differs(a: DecodedPng | null | undefined, b: DecodedPng | null | undefined): boolean {
  if (!a || !b) return false
  if (a.width !== b.width || a.height !== b.height) return true
  let n = 0
  for (let i = 0; i < a.width * a.height; i++) {
    if ([0, 1, 2].some((c) => Math.abs(a.px[i * a.bpp + c] - b.px[i * b.bpp + c]) > 8) && ++n > 3) return true
  }
  return false
}

function crop(im: DecodedPng, x0: number, y0: number, x1: number, y1: number): DecodedPng {
  const l = Math.max(0, Math.floor(x0))
  const t = Math.max(0, Math.floor(y0))
  const width = Math.max(1, Math.min(im.width, Math.ceil(x1)) - l)
  const height = Math.max(1, Math.min(im.height, Math.ceil(y1)) - t)
  const px = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = ((t + y) * im.width + l + x) * im.bpp
      const d = (y * width + x) * 3
      px[d] = im.px[s]
      px[d + 1] = im.px[s + 1]
      px[d + 2] = im.px[s + 2]
    }
  }
  return { width, height, bpp: 3, px }
}

// ---------------------------------------------------------------- sweep
// One of every kind of interactive component on screen, every state, at the desktop
// and mobile sizes — the step that used to be done by hand and so got skipped.
async function sweep(conn: CdpConnection, runDir: string, screen: string): Promise<void> {
  const readJson = <T,>(f: string, d: T): T => {
    try {
      return JSON.parse(readFileSync(f, 'utf8')) as T
    } catch {
      return d
    }
  }
  const profile = loadProfile()
  const run = readJson<RunMeta>(join(runDir, 'run.json'), {})
  const [desktop, mobile] = captureSizes(profile, run)
  const sizes = sizesFlag ? sizesFlag.split(',').map((x) => x.trim()) : [...new Set([desktop, mobile])]
  if (sizes.some((x) => !parseSize(x))) usageError(usageText, '--sizes must be WxH,WxH')
  const index = readJson<Record<string, ComponentIndexEntry>>(join(runDir, 'components.json'), {})
  const held = holderFor(conn.port, conn.page.id)
  if (held) releaseHolders(conn.port, conn.page.id)
  const lines: string[] = []
  const files: string[] = []

  try {
    for (const size of sizes) {
      const w = sizeKey(size, sizes)
      const phone = isTouchWidth(parseSize(size)![0])
      const emu = await emulate(conn, size)
      const rows: Array<{
        id: string
        file: string
        selector: string
        kind: string
        name: string
        viewport: string
        count: number
        shots: string[]
        changes: Record<string, StateDiff>
        noVisibleChange: string[]
        seen: string[]
        moreLooks?: number
      }> = []

      try {
        await fontsReady(conn)
        await settle(conn, 200, 1500)
        const picks = await conn.evaluate<Array<PickedKind & { file?: string; missed?: string }>>(
          `(() => { ${PAGE_HELPERS} return (${pickKinds.toString()})(${JSON.stringify(KINDS.map(({ kind, match }) => ({ kind, match })))}, ${variants}) })()`,
        )
        // Hover means nothing under a finger.
        const forced: Record<string, string[]> = phone
          ? { default: [], 'focus-visible': ['focus', 'focus-visible'], active: ['active'] }
          : ALL_STATES
        const statesOf = (p: PickedKind): Record<string, string[]> => (kindOf(p.kind)?.whole ? { default: [] } : forced)
        // The desktop files keep the plain name; other sizes add their width.
        const targets: SweepTarget[] = picks.flatMap((p) => {
          p.file = size === desktop ? p.id : `${p.id}-${w}`
          const prefix = join(runDir, 'states', `${screen}-${p.file}`)
          const off: SweepTarget = {
            p,
            sel: `[data-loupe-kind-disabled="${p.disabled ? p.kind : p.id}"]`,
            prefix,
            states: { disabled: [] },
          }
          return p.onlyDisabled
            ? [off]
            : [{ p, sel: `[data-loupe-kind="${p.id}"]`, prefix, states: statesOf(p) }, ...(p.disabled ? [off] : [])]
        })
        const done = await forceMany(conn, targets)
        for (const p of picks) {
          const mine = done.filter((_, i) => targets[i].p === p)
          const r = { shots: mine.flatMap((d) => d.shots), changes: mine[0].changes, noVisibleChange: mine[0].noVisibleChange }
          if (!mine[0].shots.length) {
            p.missed = 'it left the page while the sweep ran'
            continue
          }
          const name = p.file!
          const prefix = join(runDir, 'states', `${screen}-${name}`)
          const rel = r.shots.map((f) => `states/${basename(f)}`)
          const seen = [...new Set([...(p.onlyDisabled ? [] : Object.keys(statesOf(p))), ...(p.disabled ? ['disabled'] : []), ...p.is])]
          const doc = {
            selector: p.selector,
            kind: p.kind,
            name: p.name,
            viewport: size,
            count: p.count,
            shots: rel,
            changes: r.changes,
            noVisibleChange: r.noVisibleChange,
            seen,
          }
          writeJson(`${prefix}.json`, doc)
          rows.push({ id: p.id, file: `states/${screen}-${name}.json`, ...doc, moreLooks: p.moreLooks || undefined })
          const e = (index[p.id] ??= { file: '', kind: p.kind, screens: [], selector: p.selector, states: {}, notSeen: [] })
          e.kind ??= p.kind
          e.screens = [...new Set([...(e.screens ?? []), screen])]
          e.states ??= {}
          for (const st of seen) {
            const shot = rel.find((f) => f.endsWith(`-${st}.png`)) ?? rel[0]
            if (size === desktop || !e.states[st]) {
              e.states[st] = {
                ...e.states[st],
                shot,
                changes: st === 'default' ? false : st in r.changes ? !r.noVisibleChange.includes(st) : true,
              }
            }
          }
          e.notSeen = kindOf(p.kind)!.states.filter((st) => !e.states[st])
        }
        await conn.evaluate(`(${unpickKinds.toString()})()`)
        const missed = picks.filter((p) => p.missed).map((p) => ({ id: p.id, why: p.missed }))
        const sheet = rows.length ? `states/${screen}-sheet-${w}.png` : null
        if (sheet) {
          writeFile(
            join(runDir, sheet),
            contactSheet(rows.map((r) => r.shots.map((f) => decodePng(readFileSync(join(runDir, f)))))),
          )
        }
        const file = `sweep-${screen}-${w}.json`
        writeJson(join(runDir, file), { screen, size, sheet, components: rows, ...(missed.length ? { missed } : {}) })
        files.push(file)
        lines.push(
          `${size} · ${rows.length} component${rows.length === 1 ? '' : 's'}${sheet ? ` · read ${join(runDir, sheet).replaceAll('\\', '/')} (one row each, states left to right)` : ' · nothing interactive on screen'}`,
        )
        rows.forEach((r, i) =>
          lines.push(
            `  row ${i + 1}  ${r.id} "${r.name}"${r.count > 1 ? ` ×${r.count}` : ''} — ${r.shots.map((f) => f.match(/-(default|hover|focus-visible|focus|active|disabled)\.png$/)?.[1]).join(', ')}${same(r).length ? ` · LOOKS THE SAME: ${same(r).join(', ')}` : ''}${r.changes.active?.sameAsHover ? ' · pressed looks like hover' : ''}${r.moreLooks ? ` · ${r.moreLooks} more looks not captured (--variants)` : ''}`,
          ),
        )
        missed.forEach((m) => lines.push(`  missed ${m.id}: ${m.why}`))
      } finally {
        await conn.evaluate(`(${unpickKinds.toString()})()`).catch(() => {})
        await emu.release().catch(() => {})
      }
    }
  } finally {
    if (held) {
      await holdViewport(
        conn,
        held.size,
        Math.max(1, Math.round((Date.parse(held.until) - Date.now()) / 60000)),
        join(import.meta.dirname, 'cdp.mjs'),
      )
    }
  }

  writeJson(join(runDir, 'components.json'), index)
  const kinds = [...new Set(Object.values(index).map((e) => e.kind).filter(Boolean))]
  if (out) writeJson(out, { screen, files, kinds })
  console.log(lines.join('\n'))
  const gaps = kinds
    .filter((k) => Object.values(index).some((e) => e.kind === k && e.screens?.includes(screen)))
    .map((k) => [k, neverSeen(index, k)] as const)
    .filter(([, l]) => l.length)
    .map(([k, l]) => `${k}: ${l.join(', ')}`)
  if (gaps.length) {
    console.log(`not on screen — get them from Storybook or safely, else leave them in notSeen:\n  ${gaps.join('\n  ')}`)
  }
}

// Plain :focus with nothing drawn is right when :focus-visible has it covered; hover on a text field is a nicety.
function same(r: { noVisibleChange: string[]; kind: string }): string[] {
  return r.noVisibleChange.filter(
    (s) => !(s === 'focus' && !r.noVisibleChange.includes('focus-visible')) && !(r.kind === 'input' && ['hover', 'active'].includes(s)),
  )
}

// The states of a kind that no look of it was ever seen in.
function neverSeen(index: Record<string, ComponentIndexEntry>, kind: string): string[] {
  return kindOf(kind)!.states.filter((st) => !Object.values(index).some((e) => e.kind === kind && e.states?.[st]))
}

// Every state of every component in one image, so nothing needs opening one by one.
// Rows are components, columns their states; cells are cropped, never scaled.
function contactSheet(rows: Array<Array<DecodedPng | null>>): Buffer {
  const PAD = 12
  const MAXW = 340
  const MAXH = 150
  const cell = (im: DecodedPng) => ({ im, w: Math.min(im.width, MAXW), h: Math.min(im.height, MAXH) })
  const grid = rows.map((r) => r.filter((im): im is DecodedPng => Boolean(im)).map(cell))
  const width = Math.max(...grid.map((r) => r.reduce((n, c) => n + c.w + PAD, PAD)))
  const height = grid.reduce((n, r) => n + Math.max(1, ...r.map((c) => c.h)) + PAD, PAD)
  const px = Buffer.alloc(width * height * 3, 0x80)
  let y = PAD
  for (const r of grid) {
    let x = PAD
    for (const { im, w, h } of r) {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const s = (j * im.width + i) * im.bpp
          const d = ((y + j) * width + x + i) * 3
          px[d] = im.px[s]
          px[d + 1] = im.px[s + 1]
          px[d + 2] = im.px[s + 2]
        }
      }
      x += w + PAD
    }
    y += Math.max(1, ...r.map((c) => c.h)) + PAD
  }
  return encodePng({ width, height, px })
}

// Node side: components declared in the repo with their prop names, for matching
// minified builds. Props come from destructuring (`function X({ a, b })`), or
// from the type of the props parameter — `function X(props: XProps)`,
// `({ a }: XProps)`, `FC<XProps>`, `forwardRef<El, XProps>` — resolved to an
// interface or type literal anywhere in the repo (with `extends` and `&` followed).
function declaredComponents(root: string): Array<{ name: string; file: string; props: string[] }> {
  const files: string[] = []
  const walk = (d: string, depth: number): void => {
    if (depth > 8) return
    let es: Dirent[]
    try {
      es = readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of es) {
      if (e.name.startsWith('.')) continue
      const p = join(d, e.name)
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(p, depth + 1)
      } else if (/\.(tsx|jsx|ts)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) {
        files.push(p)
      }
    }
  }
  walk(root, 0)
  const texts = files.map((f) => ({ f, t: readFileSync(f, 'utf8') }))
  // Every interface / object type literal: its own members and what it extends.
  const types = new Map<string, { own: string[]; parents: string[] }>()
  const bodyAt = (t: string, i: number): string => {
    let depth = 1
    let j = i
    while (j < t.length && depth) {
      if (t[j] === '{') depth++
      else if (t[j] === '}') depth--
      j++
    }
    return t.slice(i, j - 1)
  }
  for (const { t } of texts) {
    for (const m of t.matchAll(/\binterface\s+([A-Z][\w$]*)\s*(?:<[^>{]*>)?\s*(?:extends\s+([^{]+))?\{/g)) {
      types.set(m[1], {
        own: members(bodyAt(t, m.index! + m[0].length)).map((x) => x.name),
        parents: (m[2] ?? '')
          .split(',')
          .map((x) => x.trim().replace(/<.*$/, ''))
          .filter((x) => /^[A-Z]/.test(x)),
      })
    }
    for (const m of t.matchAll(/\btype\s+([A-Z][\w$]*)\s*(?:<[^>=]*>)?\s*=\s*([^;{]*?)(\{)?/g)) {
      const parents = (m[2] ?? '')
        .split('&')
        .map((x) => x.trim().replace(/<.*$/, ''))
        .filter((x) => /^[A-Z][\w$]*$/.test(x))
      types.set(m[1], { own: m[3] ? members(bodyAt(t, m.index! + m[0].length)).map((x) => x.name) : [], parents })
    }
  }
  const propsOf = (name: string, seen = new Set<string>()): string[] => {
    const ty = types.get(name)
    if (!ty || seen.has(name)) return []
    seen.add(name)
    return [...ty.own, ...ty.parents.flatMap((p) => propsOf(p, seen))]
  }
  const out: Array<{ name: string; file: string; props: string[] }> = []
  const keep = (name: string, file: string, props: string[]): void => {
    const list = [...new Set(props.filter((x) => /^[A-Za-z_$][\w$]*$/.test(x) && x !== 'children'))]
    if (list.length >= 2 && !out.some((o) => o.name === name && o.file === file)) {
      out.push({ name, file: relative(root, file).replaceAll('\\', '/'), props: list })
    }
  }
  for (const { f, t } of texts) {
    if (!/\.(tsx|jsx)$/.test(f)) continue
    // function X({ a, b }: T) · function X(props: T) · const X = ({ a }: T) => · const X: FC<T> = · forwardRef<E, T>(
    const sigs = [
      ...t.matchAll(/(?:export\s+)?(?:default\s+)?function\s+([A-Z][\w$]*)\s*(?:<[^>]*>)?\(\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*(?::\s*([A-Z][\w$.]*))?/g),
      ...t.matchAll(/(?:export\s+)?const\s+([A-Z][\w$]*)\s*=\s*(?:\w+\.)?(?:memo\(\s*)?(?:\(\s*(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*(?::\s*([A-Z][\w$.]*))?[^)]*\)\s*=>)/g),
    ]
    for (const m of sigs) {
      const destructured = m[2]?.startsWith('{')
        ? m[2]
            .slice(1, -1)
            .split(',')
            .map((x) => x.split(/[=:]/)[0].replace(/^\.\.\./, '').trim())
        : []
      keep(m[1], f, [...destructured, ...(m[3] ? propsOf(m[3].split('.').pop()!) : [])])
    }
    for (const m of t.matchAll(/const\s+([A-Z][\w$]*)\s*:\s*(?:React\.)?(?:FC|FunctionComponent|VFC)<\s*([A-Z][\w$]*)/g)) {
      keep(m[1], f, propsOf(m[2]))
    }
    for (const m of t.matchAll(/const\s+([A-Z][\w$]*)\s*=\s*(?:React\.)?forwardRef<\s*[^,>]+,\s*([A-Z][\w$]*)\s*>/g)) {
      keep(m[1], f, propsOf(m[2]))
    }
  }
  return out
}

// Split a TypeScript type body into members at depth 0, so Array<{ a: T; b: U }> stays whole.
function members(body: string): PropMember[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  let block = false
  let line = false
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    const two = body.slice(i, i + 2)
    // Comments are opaque: a ';' or '{' inside one must not split or nest.
    if (!block && !line && two === '/*') block = true
    else if (block && two === '*/') {
      block = false
      cur += '*/'
      i++
      continue
    } else if (!block && !line && two === '//') line = true
    if (line && ch === '\n') line = false
    if (!block && !line) {
      if ('<{(['.includes(ch)) depth++
      else if ('>})]'.includes(ch) && depth > 0 && !(ch === '>' && body[i - 1] === '=')) depth--
      if ((ch === ';' || ch === '\n') && depth === 0) {
        if (cur.trim()) out.push(cur.trim())
        cur = ''
        continue
      }
    }
    cur += ch
  }
  if (cur.trim()) out.push(cur.trim())

  // A doc comment on its own line belongs to the member after it.
  const merged: string[] = []
  let pending = ''
  for (const chunk of out) {
    if (
      /^\s*(\/\*\*[\s\S]*?\*\/|\/\/.*)\s*$/.test(chunk) ||
      (/^\s*\/\*\*/.test(chunk) && !/\*\//.test(chunk)) ||
      /^\s*\*/.test(chunk)
    ) {
      pending += ' ' + chunk
      continue
    }
    merged.push(pending + ' ' + chunk)
    pending = ''
  }
  return merged
    .map((m): PropMember | null => {
      const doc = /\/\*\*([\s\S]*?)\*\//.exec(m)?.[1]?.replace(/\s*\*\s?/g, ' ').trim()
      const x = /^(?:readonly\s+)?([A-Za-z_$][\w$]*)(\??)\s*:\s*([\s\S]+)$/.exec(
        m
          .replace(/\/\*\*[\s\S]*?\*\//, '')
          .replace(/^\s*\/\/.*$/gm, '')
          .trim(),
      )
      return x
        ? { name: x[1], type: x[3].trim().replace(/,$/, '').replace(/\s+/g, ' '), optional: x[2] === '?', doc: doc || undefined }
        : null
    })
    .filter((x): x is PropMember => Boolean(x))
}

// Runs in the page: component instances through each framework's dev hooks.
function mapComponents(): MapComponentsResult {
  const vis = (el: Element): boolean => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
  }
  const path = (el: Element): string => {
    const b: string[] = []
    for (let e: Element | null = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) {
      let s = e.tagName.toLowerCase()
      if (e.id) {
        b.unshift(s + '#' + e.id)
        break
      }
      const c = (e.getAttribute('class') || '')
        .split(/\s+/)
        .filter((x) => x && !/[:[\]/]/.test(x))
        .slice(0, 2)
      if (c.length) s += '.' + c.join('.')
      b.unshift(s)
    }
    return b.join(' > ')
  }
  const safe = (props: Record<string, unknown> | null | undefined): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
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
  const found = new Map<string, MappedComponent>()
  const seenOwners = new WeakSet<object>()
  const add = (
    fw: string,
    name: string | null | undefined,
    el: Element,
    props: Record<string, unknown> | null | undefined,
    source: string | undefined,
    owner?: object,
  ): void => {
    if (owner && typeof owner === 'object') {
      if (seenOwners.has(owner)) return
      seenOwners.add(owner)
    }
    if (!name || /^(Fragment|Provider|Consumer|Context|Suspense|StrictMode|ForwardRef|Memo|Anonymous)$/.test(name)) return
    const key = fw + ':' + name
    const r = el.getBoundingClientRect()
    const entry = found.get(key) ?? { framework: fw, name, source, count: 0, instances: [] }
    entry.count++
    if (entry.instances.length < 4) {
      entry.instances.push({
        selector: path(el),
        box: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`,
        props: safe(props),
      })
    }
    if (!entry.source && source) entry.source = source
    found.set(key, entry)
  }
  const frameworks = new Set<string>()
  const els = [...document.querySelectorAll('body *')].filter(vis)

  interface ReactFiberType {
    displayName?: string
    name?: string
    render?: { displayName?: string; name?: string }
    type?: { displayName?: string; name?: string }
  }
  interface ReactFiber {
    tag: number
    type?: ReactFiberType | string | null
    stateNode?: { current?: ReactFiber; nodeType?: number } | Element | null
    child?: ReactFiber | null
    sibling?: ReactFiber | null
    return?: ReactFiber | null
    alternate?: ReactFiber | null
    memoizedProps?: Record<string, unknown>
    _debugSource?: { fileName: string; lineNumber: number }
  }
  interface VueComponent {
    type?: { name?: string; __name?: string; __file?: string }
    props?: Record<string, unknown>
  }
  interface SvelteMeta {
    loc?: { file?: string; line?: number }
  }
  interface AngularDev {
    getComponent?: (el: Element) => (Record<string, unknown> & { constructor: { name: string } }) | null
  }

  // React: walk each root's committed tree (root.current), so every component
  // is met once — never its alternate (work-in-progress) copy, never a stale
  // fiber a DOM node still points at. A component counts when it renders a
  // visible host node itself (not only through child components).
  const reactName = (f: ReactFiber): string | null => {
    const t = f.type
    if (!t || typeof t === 'string') return null
    const inner = t.render ?? t.type ?? t
    return t.displayName ?? inner.displayName ?? inner.name ?? null
  }
  const isComponent = (f: ReactFiber): boolean => [0, 1, 2, 11, 14, 15].includes(f.tag) && Boolean(f.type)
  const roots = new Set<ReactFiber>()
  for (const el of [document.documentElement, ...document.querySelectorAll('body, body *')]) {
    for (const k of Object.keys(el)) {
      const val = (el as unknown as Record<string, unknown>)[k]
      if (k.startsWith('__reactContainer$')) {
        const container = val as { stateNode?: { current?: ReactFiber } | Element | null } | ReactFiber | undefined
        const sn = container && 'stateNode' in container ? container.stateNode : undefined
        const cur = (sn && 'current' in sn ? sn.current : undefined) ?? (container as ReactFiber | undefined)
        if (cur) roots.add(cur)
      } else if (k === '_reactRootContainer') {
        const container = val as { _internalRoot?: { current?: ReactFiber }; current?: ReactFiber } | undefined
        const cur = (container?._internalRoot ?? container)?.current
        if (cur) roots.add(cur)
      }
    }
  }
  const viaRoots = roots.size > 0
  if (viaRoots) {
    frameworks.add('React')
    // Host nodes this component renders directly: descend through fragments,
    // providers and the like, stop at host nodes and at nested components.
    const direct = (f: ReactFiber): Element[] => {
      const out: Element[] = []
      const stack: ReactFiber[] = f.child ? [f.child] : []
      while (stack.length && out.length < 40) {
        const c = stack.pop()!
        if (c.sibling) stack.push(c.sibling)
        if (typeof c.type === 'string' && c.stateNode && 'nodeType' in c.stateNode && c.stateNode.nodeType === 1) {
          out.push(c.stateNode as Element)
        } else if (c.tag !== 4 && !isComponent(c) && c.child) stack.push(c.child)
      }
      return out
    }
    for (const root of roots) {
      const stack: ReactFiber[] = [root]
      let guard = 0
      while (stack.length && guard++ < 200000) {
        const f = stack.pop()!
        if (f.sibling && f !== root) stack.push(f.sibling)
        if (f.child) stack.push(f.child)
        if (!isComponent(f)) continue
        const shown = direct(f).filter(vis)
        if (!shown.length) continue
        const src = f._debugSource
          ? `${f._debugSource.fileName.replace(/^.*?\/(src|app|components)\//, '$1/')}:${f._debugSource.lineNumber}`
          : undefined
        add('React', reactName(f), shown[0], f.memoizedProps, src, f)
      }
    }
  }

  // Fallback for React builds without a findable root: from each DOM node up
  // to its owning component, treating a fiber and its alternate as one.
  const canon = new WeakMap<object, { id: number }>()
  let nextId = 0
  const identity = (f: ReactFiber): { id: number } => {
    const known = canon.get(f) ?? (f.alternate && canon.get(f.alternate))
    const k = known ?? { id: nextId++ }
    canon.set(f, k)
    if (f.alternate) canon.set(f.alternate, k)
    return k
  }
  for (const el of els) {
    const elProps = el as unknown as Record<string, unknown>
    const fk = !viaRoots && Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
    if (fk) {
      frameworks.add('React')
      let f = (elProps[fk] as ReactFiber | undefined)?.return ?? null
      while (f && !isComponent(f)) f = f.return ?? null
      if (f) {
        const src = f._debugSource
          ? `${f._debugSource.fileName.replace(/^.*?\/(src|app|components)\//, '$1/')}:${f._debugSource.lineNumber}`
          : undefined
        add('React', reactName(f), el, f.memoizedProps, src, identity(f))
      }
    }
    // Vue 3
    const v = elProps.__vueParentComponent as VueComponent | undefined
    if (v) {
      frameworks.add('Vue')
      add('Vue', v.type?.name ?? v.type?.__name, el, v.props, v.type?.__file, v)
    }
    // Svelte dev
    const svelteMeta = elProps.__svelte_meta as SvelteMeta | undefined
    if (svelteMeta) {
      frameworks.add('Svelte')
      const loc = svelteMeta.loc
      add('Svelte', loc?.file?.split('/').pop()?.replace('.svelte', ''), el, {}, loc ? `${loc.file}:${loc.line}` : undefined)
    }
    // Custom elements (Lit, Stencil, web components)
    if (el.tagName.includes('-') && customElements.get(el.tagName.toLowerCase())) {
      frameworks.add('Custom elements')
      add(
        'Custom element',
        el.tagName.toLowerCase(),
        el,
        Object.fromEntries([...el.attributes].map((a) => [a.name, a.value])),
        customElements.get(el.tagName.toLowerCase())!.name,
      )
    }
  }

  // Angular (dev mode exposes window.ng)
  const ng = (window as unknown as { ng?: AngularDev }).ng
  if (ng?.getComponent) {
    frameworks.add('Angular')
    for (const el of els) {
      try {
        const c = ng.getComponent(el)
        if (c) add('Angular', c.constructor.name, el, c, el.tagName.toLowerCase(), c)
      } catch {}
    }
  }

  const list = [...found.values()].sort((a, b) => b.count - a.count)
  return {
    url: location.href,
    frameworks: [...frameworks],
    summary: list.map((c) => `${c.name} ×${c.count}${c.source ? '  — ' + c.source : ''}`),
    components: list,
    note: list.length
      ? undefined
      : "No framework dev hooks found — a production build, or a framework Loupe can't introspect (Solid, Qwik). Use patterns.mjs examples and the DOM inventory instead.",
  }
}
