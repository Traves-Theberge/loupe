#!/usr/bin/env node
// Loupe — does the screen survive real content? Text only, put back afterwards.
//
//   node scripts/stress.mjs <run-dir> <screen-id> [--sizes 390x844,…] [--only longer,word,spacing,zoom] [--rtl]
//                           [--no-shots] [--port N] [--page TEXT]
//       Demo data is short, tidy and in one language; real data isn't. Each case changes
//       the page as it is now, checks what broke, takes a picture and puts everything back:
//         longer    every label and line grows as a translation does — the shorter, the
//                   more (up to 10 characters doubles; over 70 grows by a third)
//         word      one long unbroken word (an address, an id) in each list item and table
//                   cell, where people's data goes. Never high: whether that place
//                   can hold such a word is yours to judge
//         spacing   the reader's own spacing: line height 1.5, letters 0.12em, words
//                   0.16em, paragraphs 2em (WCAG 1.4.12)
//         zoom      200% browser zoom: half the window's width and height; sizes 640px
//                   wide and up (WCAG 1.4.4)
//         rtl       right to left — only with --rtl, for a product that ships in one
//       Sizes: run.json's capture sizes (desktop and mobile) unless --sizes says.
//       Only what the case adds is reported: the same checks run first on the untouched
//       page. They are fit's (past an edge, page widened, clipped, dialogs, covered,
//       truncated) plus text-cut (text taller than a box that hides the rest) and
//       text-spills (text taller than its fixed-height box, running over what follows)
//       and text-runs-out (one unbroken line wider than its box).
//       Writes <run>/stress-<screen-id>.json and, where a case breaks something,
//       <run>/stress/<screen-id>-<case>-<w>.png. Prints one line per case and size.
//       Presses nothing, types nothing. Skips editable text, inputs, code and icon fonts.
// Exit 0 whatever it finds; 1 on errors, 2 on usage.
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PAGE_HELPERS,
  args,
  capture,
  captureSizes,
  connect,
  emulate,
  helpOrUsage,
  loadProfile,
  main,
  parseSize,
  requireNode22,
  settle,
  sizeKey,
  target,
  usageError,
  writeFile,
  writeJson,
} from './lib/cdp-connect.mjs'
import type { CdpConnection } from './lib/cdp-connect.mjs'
import type { RunMeta } from './lib/types.mjs'
import { runFit } from './fit.mjs'

declare global {
  interface Window {
    __loupeStress?: (() => void)[]
  }
}

// Ambient helper injected alongside `textBoxes` when serialized into a browser page.
declare function selectorFor(el: Element): string

export type StressCaseName = 'longer' | 'word' | 'spacing' | 'zoom' | 'rtl'

export interface StressFinding {
  kind: string
  severity: string
  rubric?: string
  selector: string
  name: string
  detail: string
  measured?: Record<string, unknown>
}

export interface StressCaseResult {
  case: StressCaseName
  size: string
  emulated?: string
  rubric: string
  shot: string | null
  findings: (StressFinding & { rubric: string })[]
}

export interface StressResult {
  url: string
  screen: string
  cases: StressCaseResult[]
  clean: boolean
}

const usage =
  'usage: stress.mjs <run-dir> <screen-id> [--sizes 390x844,…] [--only longer,word,spacing,zoom] [--rtl] [--no-shots]   [--port N] [--page TEXT]'

// Average growth from English by length, the low end of W3C's table
// (https://www.w3.org/International/articles/article-text-size). Serialised into the page.
export function growth(n: number): number {
  return n <= 10 ? 2 : n <= 20 ? 1.8 : n <= 30 ? 1.6 : n <= 50 ? 1.4 : n <= 70 ? 1.5 : 1.3
}

// Which check a case's findings belong to, and what the case is called in a finding.
export const CASES: Record<StressCaseName, { rubric: string; what: string }> = {
  longer: { rubric: 'I25', what: 'with text as long as a translation' },
  word: { rubric: 'I25', what: 'with one long unbroken word' },
  spacing: { rubric: 'T9', what: "with the reader's own text spacing" },
  zoom: { rubric: 'T9', what: 'at 200% zoom' },
  rtl: { rubric: 'I25', what: 'right to left' },
}

// Runs in the page: change it for one case. Everything changed is kept on window.__loupeStress.
function applyCase(name: StressCaseName): void {
  const undo: (() => void)[] = []
  window.__loupeStress = undo
  const LONG = 'maximiliana.featherstonehaugh-wolfeschlegel@example.com'
  if (name === 'spacing') {
    const s = document.createElement('style')
    s.textContent =
      '*:not(svg):not(svg *) { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }'
    document.head.append(s)
    undo.push(() => s.remove())
    return
  }
  if (name === 'rtl') {
    const de = document.documentElement
    const was = de.getAttribute('dir')
    de.setAttribute('dir', 'rtl')
    undo.push(() => (was == null ? de.removeAttribute('dir') : de.setAttribute('dir', was)))
    return
  }
  const SKIP =
    'script,style,noscript,template,textarea,input,select,svg,code,pre,kbd,[contenteditable]:not([contenteditable=false]),[role=textbox],[aria-hidden=true],[class*=icon i],#loupe-overlay'
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const nodes: Node[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue && /\p{L}{2}/u.test(n.nodeValue) && n.parentElement && !n.parentElement.closest(SKIP)) {
      nodes.push(n)
    }
  }
  const set = (n: Node, v: string): void => {
    const was = n.nodeValue
    n.nodeValue = v
    undo.push(() => {
      if (n.nodeValue === v) n.nodeValue = was
    })
  }
  if (name === 'word') {
    const done = new Set<Element>()
    for (const n of nodes) {
      const parent = n.parentElement
      if (!parent) continue
      const box = parent.closest('li,td,dd,[role=cell],[role=gridcell],[role=listitem]')
      if (!box || done.has(box) || parent.closest('button,[role=button],nav')) continue
      done.add(box)
      set(n, LONG)
    }
    return
  }
  for (const n of nodes) {
    const raw = n.nodeValue ?? ''
    const t = raw.trim()
    const want = Math.ceil(t.length * growth(t.length))
    const words = t.split(/\s+/)
    let more = ''
    for (let i = 0; t.length + more.length < want; i++) more += ' ' + words[i % words.length]
    set(
      n,
      raw.replace(t, () => t + more),
    )
  }
}

function undoCase(): void {
  for (const f of (window.__loupeStress ?? []).reverse()) f()
  delete window.__loupeStress
}

// Runs in the page (with PAGE_HELPERS): boxes too small for their own text.
function textBoxes(): StressFinding[] {
  const out: StressFinding[] = []
  for (const el of document.body.querySelectorAll('*')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && (n.nodeValue ?? '').trim())) continue
    if (el.closest('svg,select,textarea,input,[aria-hidden=true],#loupe-overlay')) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'inline' || cs.visibility === 'hidden' || el.clientHeight < 8 || el.clientWidth < 8) continue
    const wide = el.scrollWidth - el.clientWidth
    if (wide > 4 && cs.overflowX === 'visible') {
      out.push({
        kind: 'text-runs-out',
        severity: 'medium',
        selector: selectorFor(el),
        name: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
        detail: `its text runs ${wide}px past the side of its ${el.clientWidth}px box${/nowrap|pre$/.test(cs.whiteSpace) ? ' (nowrap)' : ' (nothing lets it break: overflow-wrap)'}`,
        measured: { width: el.clientWidth, needs: el.scrollWidth },
      })
    }
    if (/(auto|scroll)/.test(cs.overflowY)) continue
    const over = el.scrollHeight - el.clientHeight
    // A line box is a little taller than a tight button; half a line is really lost.
    if (over < Math.max(4, parseFloat(cs.fontSize) * 0.5)) continue
    const cut = /(hidden|clip)/.test(cs.overflowY)
    out.push({
      kind: cut ? 'text-cut' : 'text-spills',
      severity: 'medium',
      selector: selectorFor(el),
      name: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
      detail: cut
        ? `${over}px of its text is cut off at the bottom`
        : `its text runs ${over}px past the bottom of its ${el.clientHeight}px box`,
      measured: { height: el.clientHeight, needs: el.scrollHeight },
    })
  }
  return out
}

// Everything that doesn't fit now: fit's findings and the boxes too small for their text.
async function look(conn: CdpConnection, size: string): Promise<StressFinding[]> {
  const fit = await runFit(conn, size)
  const boxes = await conn.evaluate<StressFinding[]>(
    `(() => { ${PAGE_HELPERS} return (${textBoxes.toString()})() })()`,
  )
  return [...(fit.findings as StressFinding[]), ...boxes].filter(
    (f) => f.severity === 'high' || f.severity === 'medium',
  )
}

async function stress(
  conn: CdpConnection,
  dir: string,
  id: string,
  { sizes, cases, shots }: { sizes: string[]; cases: StressCaseName[]; shots: boolean },
): Promise<StressResult> {
  const results: StressCaseResult[] = []
  for (const size of sizes) {
    const [w, h] = parseSize(size)!
    for (const name of cases) {
      if (name === 'zoom' && w < 640) continue
      const at = name === 'zoom' ? `${Math.round(w / 2)}x${Math.round(h / 2)}` : size
      const emu = await emulate(conn, at)
      try {
        await settle(conn, 150, 1000)
        // Zoom changes no content: whatever doesn't fit at half the window is the finding.
        const before = name === 'zoom' ? [] : await look(conn, at)
        const known = new Set(before.map((f) => `${f.kind} ${f.selector}`))
        let found: StressFinding[]
        let shot: string | null = null
        try {
          if (name !== 'zoom') {
            await conn.evaluate(
              `(() => { const growth = ${growth.toString()}; (${applyCase.toString()})(${JSON.stringify(name)}) })()`,
            )
          }
          await settle(conn, 100, 800)
          found = (await look(conn, at)).filter((f) => !known.has(`${f.kind} ${f.selector}`))
          if (found.length && shots) {
            shot = `stress/${id}-${name}-${sizeKey(size, sizes)}.png`
            writeFile(join(dir, shot), await capture(conn))
          }
        } finally {
          if (name !== 'zoom') await conn.evaluate(`(${undoCase.toString()})()`)
        }
        results.push({
          case: name,
          size,
          ...(at === size ? {} : { emulated: at }),
          rubric: CASES[name].rubric,
          shot,
          findings: found.map((f) => ({
            ...f,
            severity: name === 'word' ? 'medium' : f.severity,
            rubric: CASES[name].rubric,
            detail: `${f.detail} — ${CASES[name].what}`,
          })),
        })
      } finally {
        await emu.release().catch(() => {})
      }
    }
  }
  return {
    url: await conn.evaluate<string>('location.href'),
    screen: id,
    cases: results,
    clean: results.every((r) => !r.findings.length),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const profile = loadProfile()
  const tgt = target(a, profile)
  const sizesFlag = a.flag('sizes', '')
  const only = a.flag('only', '')
  const rtl = a.has('rtl')
  const shots = !a.has('no-shots')
  const [dir, id] = a.argv
  if (!dir || !id) usageError(usage)
  if (!existsSync(dir)) usageError(usage, `no run folder at ${dir}`)

  const rawCases = only ? only.split(',').map((s) => s.trim()) : ['longer', 'word', 'spacing', 'zoom']
  if (rtl && !rawCases.includes('rtl')) rawCases.push('rtl')
  const unknown = rawCases.filter((c) => !Object.hasOwn(CASES, c))
  if (unknown.length) usageError(usage, `unknown case "${unknown[0]}" — use ${Object.keys(CASES).join(', ')}`)
  const cases = rawCases as StressCaseName[]

  let run: RunMeta = {}
  try {
    run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as RunMeta
  } catch {}
  const sizes = sizesFlag ? sizesFlag.split(',').map((s) => s.trim()) : [...new Set(captureSizes(profile, run))]
  if (!sizes.every(parseSize)) usageError(usage, '--sizes must be a comma-separated list of WxH')

  await main(async () => {
    const conn = await connect(tgt)
    try {
      const r = await stress(conn, dir, id, { sizes, cases, shots })
      const file = join(dir, `stress-${id}.json`)
      writeJson(file, r)
      for (const c of r.cases) {
        console.log(
          `${c.case.padEnd(8)} ${c.size.padEnd(9)} ${c.findings.length ? `${c.findings.length} broke` : 'holds'}${c.shot ? `  ${c.shot}` : ''}`,
        )
        for (const f of c.findings.slice(0, 6)) {
          console.log(`  ${f.severity} ${f.rubric} ${f.kind}  ${f.selector}  ${f.detail}`)
        }
        if (c.findings.length > 6) {
          console.log(`  … ${c.findings.length - 6} more in ${file.replaceAll('\\', '/')}`)
        }
      }
    } finally {
      conn.close()
    }
  })
}
