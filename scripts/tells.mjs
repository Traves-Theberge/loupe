#!/usr/bin/env node
// Loupe — the habits that make an interface look machine-made and busy. Read-only.
//
//   node scripts/tells.mjs [<run-dir> <screen-id>] [--viewport WxH] [--json out.json] [--port N] [--page TEXT]
//       Looks at the page as it is now for what can be measured:
//         caps            text set in capitals (T5)
//         mono            ordinary words in a monospace font (T12)
//         primaries       more than one filled main button in the same view or dialog (T3)
//         eyebrow         a small label sitting on top of a heading (X8)
//         numbering       "01", "02" as decoration (X8)
//         separator       words joined with · • or | (X8)
//         accent-border   a coloured stripe down the left side (X8)
//         gradient, glow, pulse, sparkles   decoration (X8)
//         nested-border   a bordered box inside a bordered box (X5)
//         hint            a second line of help on a field that isn't showing an error (X7)
//         nested-modal    a dialog open on top of a dialog (X12)
//       With a run folder it writes <run>/tells-<screen-id>.json. Each finding is
//       { kind, severity, rubric, selector, name, detail, count }: one per kind and look,
//       pointing at the first. They are candidates: a brand or design system that does one
//       of these on purpose wins. What needs a reader (needless words, badges on the
//       normal case, numbers nobody acts on) is in the craft-simplicity skill.
// Exit 0 whatever it finds; 1 on errors, 2 on usage.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PAGE_HELPERS, args, connect, emulate, helpOrUsage, jsonOut, main, requireNode22, settle, target, usageError, writeJson } from './lib/cdp-connect.mjs'

requireNode22()
const usage = 'usage: tells.mjs [<run-dir> <screen-id>] [--viewport WxH] [--json out.json]   [--port N] [--page TEXT]'

// Runs in the page (with PAGE_HELPERS).
function findTells() {
  const RULE = { caps: ['T5', 'low'], mono: ['T12', 'low'], primaries: ['T3', 'medium'], 'nested-border': ['X5', 'low'], hint: ['X7', 'low'], 'nested-modal': ['X12', 'medium'] }
  const found = new Map()
  const say = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60)
  const add = (kind, el, detail, look = '') => {
    const key = `${kind} ${look}`
    const was = found.get(key)
    if (was) { was.count++; return }
    const [rubric, severity] = RULE[kind] ?? ['X8', 'low']
    found.set(key, { kind, severity, rubric, selector: selectorFor(el), name: say(el), detail, count: 1 })
  }
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const seen = {}
  const rgba = (c) => (seen[c] ??= (() => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data] })())
  const chroma = (c) => { const [r, g, b, a] = rgba(c); return a < 40 ? 0 : Math.max(r, g, b) - Math.min(r, g, b) }
  const lum = (c) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const [r, g, b] = rgba(c); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  const behind = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (rgba(c)[3] > 200) return c } return 'rgb(255,255,255)' }
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('[aria-hidden=true] [aria-hidden=true],[inert],#loupe-overlay') }
  const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('').replace(/\s+/g, ' ').trim()
  const DIALOG = 'dialog[open],[role=dialog],[role=alertdialog]'
  const all = [...document.body.querySelectorAll('*')].filter((el) => !el.ownerSVGElement && shown(el))
  const boxed = (el, cs) => ['Top', 'Right', 'Bottom', 'Left'].filter((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none' && rgba(cs[`border${s}Color`])[3] > 20).length >= 3
  const boxes = new Set()
  const filled = new Map()
  for (const el of all) {
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    const text = own(el)
    const code = el.closest('code,pre,kbd,samp,[contenteditable=true],textarea')
    if (text && !code) {
      const letters = text.replace(/[^\p{L}]/gu, '')
      if (letters.length > 2 && cs.textTransform === 'uppercase') add('caps', el, 'set in capitals (text-transform: uppercase); use sentence case', cs.fontSize)
      else if (letters.length > 7 && /\s/.test(text) && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) add('caps', el, 'typed in capitals; use sentence case', 'typed')
      if (/^0\d(\b|\D)/.test(text) && text.length < 40 && !/^0\d[\d:.,/%-]*\d/.test(text) && !el.closest('td,time,input,[role=timer]')) add('numbering', el, `"${text.slice(0, 20)}" is numbering for show; drop it, or use a plain 1, 2 when the order matters`)
      if (/\S\s*[·•]\s*\S|\S\s+\|\s+\S/.test(text)) add('separator', el, 'words joined with a separator character; give each its own place, with space or a column')
      if (/mono|consol|courier|menlo/i.test(cs.fontFamily.split(',')[0]) && /^\p{L}[\p{Ll}]+( \p{Ll}+)+[.!?]?$/u.test(text)) add('mono', el, 'ordinary words in a monospace font; keep it for code, commands and ids', cs.fontSize)
    }
    if (/^H[1-3]$/.test(el.tagName)) {
      const p = el.previousElementSibling
      if (p && shown(p) && !p.matches('nav,a,button,img,svg,h1,h2,h3,ol,ul') && !p.querySelector('a,button,input,img') && p.textContent.trim().length > 1 && p.textContent.trim().length < 40 && parseFloat(getComputedStyle(p).fontSize) <= parseFloat(cs.fontSize) * 0.75) add('eyebrow', p, `a small label on top of the heading "${say(el).slice(0, 30)}"; remove it, or say it in the heading`)
    }
    const left = parseFloat(cs.borderLeftWidth)
    if (left >= 2 && cs.borderLeftStyle !== 'none' && chroma(cs.borderLeftColor) > 50 && r.height > 20 && ['Top', 'Right', 'Bottom'].every((s) => parseFloat(cs[`border${s}Width`]) < left || cs[`border${s}Style`] === 'none')) add('accent-border', el, `a ${left}px coloured stripe down its left side; use space, a heading or an icon with a meaning`)
    if (/gradient\(/.test(cs.backgroundImage) && r.width > 24 && r.height > 12 && !el.matches('input') && !el.closest('[class*=skeleton i],[aria-busy=true]')) add('gradient', el, 'a gradient background; use one flat colour from the palette')
    for (const sh of [cs.boxShadow, cs.textShadow]) {
      if (sh === 'none') continue
      for (const m of sh.matchAll(/((?:rgba?|color|oklch|oklab|lab|lch|hsla?)\([^)]*\)|#\w+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g)) if (Number(m[4]) >= 8 && chroma(m[1]) > 50) { add('glow', el, `a coloured ${m[4]}px glow; use a neutral shadow, or none`); break }
    }
    if (cs.animationName !== 'none' && cs.animationIterationCount.includes('infinite') && !el.closest('[role=progressbar],[role=status],[aria-busy=true],[class*=spin i],[class*=skeleton i],[class*=load i],progress')) add('pulse', el, 'moves for ever without showing progress; keep it still', cs.animationName)
    if (el.tagName === 'svg' && /sparkle/i.test(`${el.getAttribute('class')} ${el.dataset.icon ?? ''} ${el.dataset.lucide ?? ''} ${el.getAttribute('aria-label') ?? ''}`)) add('sparkles', el, 'a sparkles icon; pick one that says what the control does')
    if (boxed(el, cs) && r.width > 120 && r.height > 48 && !el.matches('button,a,input,select,textarea,table,th,td,tr,[role=button],[role=combobox],[role=textbox],label') && !el.closest('table')) {
      boxes.add(el)
      for (let e = el.parentElement; e; e = e.parentElement) if (boxes.has(e) && !e.matches(DIALOG)) { add('nested-border', el, 'a bordered box inside a bordered box; keep the outer or the inner one, and separate the rest with space'); break }
    }
    if (el.matches('button,a[href],[role=button],input[type=submit]') && r.height >= 24 && !el.matches('[aria-pressed=true],[aria-selected=true],[aria-current],[aria-checked=true],:disabled') && rgba(cs.backgroundColor)[3] > 200 && contrast(cs.backgroundColor, behind(el)) >= 3) {
      const view = el.closest(DIALOG) ?? document.body
      filled.set(view, [...(filled.get(view) ?? []), el])
    }
    if (el.matches('input:not([type=hidden]),textarea,select') && el.getAttribute('aria-invalid') !== 'true') {
      const h = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => document.getElementById(id)).find((x) => x && shown(x) && x.textContent.trim() && !x.matches('[role=alert],[role=tooltip]'))
      if (h) add('hint', h, 'a second line under a field that has a label; keep it only when people would get the format wrong without it')
    }
  }
  for (const list of filled.values()) if (list.length > 1) { const names = [...new Set(list.map(say))]; add('primaries', list[1], `${list.length} filled buttons in one view (${names.slice(0, 4).join(', ')}); keep one, and make the others quiet`, String(filled.size)); }
  const dialogs = all.filter((el) => el.matches(DIALOG) && !el.matches('[aria-modal=false]'))
  if (dialogs.length > 1) add('nested-modal', dialogs.at(-1), 'a dialog on top of a dialog; use a step, a panel or an inline change instead')
  return [...found.values()]
}

const a = args()
helpOrUsage(a, usage)
const tgt = target(a)
const viewport = a.flag('viewport', process.env.LOUPE_VIEWPORT ?? '')
const [dir, id] = a.argv.filter((x) => !x.endsWith('.json'))
const out = jsonOut(a) || (dir ? join(dir, `tells-${id}.json`) : '')
if (dir && !id) usageError(usage, 'a run folder needs a <screen-id>')
if (dir && !existsSync(dir)) usageError(usage, `no run folder at ${dir}`)
await main(async () => {
  const conn = await connect(tgt)
  const emu = viewport ? await emulate(conn, viewport) : null
  try {
    if (emu) await settle(conn, 150, 1000)
    const findings = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${findTells.toString()})() })()`)
    const result = { url: await conn.evaluate('location.href'), viewport: viewport || (await conn.evaluate('innerWidth + "x" + innerHeight')), findings, clean: !findings.length }
    if (out) writeJson(out, result)
    console.log(JSON.stringify(result, null, 1))
  } finally {
    if (emu) await emu.release().catch(() => {})
    conn.close()
  }
})
