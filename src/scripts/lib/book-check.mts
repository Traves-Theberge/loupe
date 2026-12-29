// Loupe — did redrawing or building a page make something worse? The page is measured beside what
// it was before, at desktop and phone size: what no longer fits, text and field contrast, names,
// alternative texts, target sizes, rival main buttons. Only what is new, or clearly worse, counts:
// what was wrong before is a review's to find. A copy without scripts is measured, so how things
// behave is not. Runs in Loupe's quiet tab; nobody has to ask for it.
import { readFileSync, rmSync } from 'node:fs'
import { runFit } from '../fit.mjs'
import { auditPage } from './audit-page.mjs'
import { knownOf, original, readPage } from './book.mjs'
import { bare, serve } from './book-compare.mjs'
import type { ServedPages } from './book-compare.mjs'
import { beforeFile, due, hash, looksLike, noteCheck, readChecks, themed } from './book-checks.mjs'
import type { CheckFinding } from './book-checks.mjs'
import { pathsOf } from './book-plan.mjs'
import { PAGE_HELPERS, settle } from './cdp-connect.mjs'
import type { CdpConnection } from './cdp-connect.mjs'
import { findTells } from './find-tells.mjs'
import { go } from './quiet-tab.mjs'
import type { QuietTab } from './quiet-tab.mjs'
import { KINDS } from './component-kinds.mjs'
import { difference, noteDrawn, settleAims } from './system-aims.mjs'
import { look } from './system-look.mjs'
import type { LookElementSnapshot } from './system-look.mjs'
import { wcag } from './standards.mjs'
import { errorMessage } from './types.mjs'

export interface MeasuredItem {
  kind: string
  text: string
  path: string
  title: string
  detail: string
  fix: string
  severity: 'high' | 'medium'
  n: number
  lp: number | null
}

export type CheckPageResult = { found: CheckFinding[] } | { failed: string }

const REQUIRED: Record<string, string> = {
  contrast: '1.4.3',
  edge: '1.4.11',
  name: '4.1.2',
  alt: '1.1.1',
  target: '2.5.8',
}

const SIZES: readonly [number, number][] = [
  [1440, 900],
  [390, 844],
]

const short = (t: unknown): string => {
  const s = String(t ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > 48 ? `${s.slice(0, 46)}…` : s
}

const called = (t: unknown, what: string): string => (short(t) ? `"${short(t)}"` : what)

const FIT: Record<string, string> = {
  'past-edge': 'runs past the edge',
  clipped: 'is cut off',
  'dialog-too-big': 'is larger than the screen',
  'dialog-footer-unreachable': "can't be reached",
  covered: 'lies under a fixed bar',
  truncated: 'is cut short',
}

/** Everything measurable on the page as it is: [{ kind, text, path, title, detail, fix, severity, n, lp }]. */
async function measure(conn: CdpConnection, [w, h]: readonly [number, number]): Promise<MeasuredItem[]> {
  const fit = await runFit(conn, `${w}x${h}`)
  const here = <T,>(fn: () => T): Promise<T> =>
    conn.evaluate<T>(`(() => { ${PAGE_HELPERS} return (${fn.toString()})() })()`)
  const a = await here(auditPage)
  const tells = await here(findTells)
  const out: Omit<MeasuredItem, 'lp'>[] = []

  const add = (
    kind: string,
    text: unknown,
    path: string,
    title: string,
    detail: string,
    fix: string,
    severity: 'high' | 'medium' = 'medium',
    n = 0,
  ): void => {
    out.push({ kind, text: short(text), path, title, detail, fix, severity, n })
  }

  for (const f of fit.findings) {
    if (f.severity === 'high' || f.severity === 'medium') {
      add(
        f.kind,
        f.name,
        f.selector,
        f.kind === 'page-widened'
          ? 'The page is wider than the screen'
          : `${called(f.name, 'Something')} ${FIT[f.kind] ?? "doesn't fit"}`,
        String(f.detail ?? f.cause ?? ''),
        String(f.fix ?? 'Let it wrap, shrink or scroll at this size.'),
        f.severity,
      )
    }
  }
  for (const c of a.contrast) {
    add(
      'contrast',
      c.text,
      c.path,
      `${called(c.text, 'Text')} is hard to read`,
      `Its contrast is ${c.ratio} to 1; it needs ${c.need}.`,
      'Darken or lighten the text or what is behind it.',
      c.ratio < 3 ? 'high' : 'medium',
      -c.ratio,
    )
  }
  for (const e of a.edges) {
    add(
      'edge',
      '',
      e.path,
      'A field is hard to make out',
      `Its edge has a contrast of ${e.ratio} to 1; it needs ${e.need}.`,
      'Give it a clearer edge or fill.',
      'medium',
      -e.ratio,
    )
  }
  for (const x of a.names) {
    add(
      'name',
      x.symbolOnly,
      x.path,
      'A control has no name',
      x.symbolOnly
        ? `It is read aloud as "${x.symbolOnly}".`
        : 'A screen reader has nothing to say for it.',
      'Say what it does in its text or an aria-label.',
      'high',
    )
  }
  for (const x of a.alt) {
    add(
      'alt',
      x.src,
      x.path,
      'A picture has no alternative text',
      '',
      'Describe it in alt, or leave alt empty when it is decoration.',
    )
  }
  for (const x of a.targets) {
    add(
      'target',
      x.name,
      x.path,
      `${called(x.name, 'A control')} is too small to press`,
      `It is ${x.size}; it needs 24 × 24.`,
      'Give it more room.',
    )
  }
  for (const t of tells) {
    if (t.severity !== 'low') {
      add(
        t.kind,
        t.kind === 'primaries' ? '' : t.name,
        t.selector,
        t.kind === 'primaries' ? 'More than one main button' : 'A dialog on top of a dialog',
        t.detail,
        '',
        t.severity === 'high' ? 'high' : 'medium',
      )
    }
  }

  // The number an element has stays the same while a page is redrawn.
  const lps = await conn.evaluate<(number | null)[]>(
    `(() => { ${PAGE_HELPERS} return ${JSON.stringify(out.map((x) => x.path))}.map((p) => { let e = null; try { e = document.querySelector(p) } catch { try { const f = findElement(p); e = f?.el ?? f } catch {} } return Number(e?.closest?.('[data-lp]')?.dataset.lp) || null }) })()`,
  )
  return out.map((x, i) => ({ ...x, lp: lps[i] }))
}

/** What is wrong on `now` and wasn't on `was`. Built, the numbers are new, so they say nothing. */
export function worse(
  was: MeasuredItem[],
  now: MeasuredItem[],
  { numbers = true }: { numbers?: boolean } = {},
): MeasuredItem[] {
  const same = (a: MeasuredItem, b: MeasuredItem): boolean =>
    a.kind === b.kind &&
    (Boolean(numbers && a.lp && a.lp === b.lp) ||
      Boolean(a.text && a.text === b.text) ||
      a.path === b.path)
  return now.filter((x) => {
    const old = was.filter((y) => same(x, y))
    return !old.length || (Boolean(x.n) && x.n > Math.max(...old.map((y) => y.n)) + 0.3)
  })
}

/** Each element's look, for what the page brings to the design system. */
const looks = (conn: CdpConnection, known: Record<string, unknown>): Promise<LookElementSnapshot[]> =>
  conn.evaluate<LookElementSnapshot[]>(
    `(() => { const k = ${JSON.stringify(known)}, mine = [document.body, ...document.body.querySelectorAll('*')]; return (${look.toString()})(mine, mine.map((e) => k[e.dataset?.lp]), ${JSON.stringify(KINDS.map(({ kind, match }) => ({ kind, match })))}, true).each })()`,
  )

/** Check one page and write down what got worse. Answers { found } or { failed }. */
export async function checkPage(
  t: QuietTab,
  root: string,
  id: string,
): Promise<CheckPageResult> {
  const path = pathsOf(root, [{ id }])[id]
  const isBuilt = path.state === 'built'
  const page = looksLike(root, id)
  const stamp = { page, ...(isBuilt ? { built: path.at } : {}) }
  let site: ServedPages | undefined
  let result: CheckPageResult
  const seen: { was?: LookElementSnapshot[] | null; now?: LookElementSnapshot[] | null } = {}

  try {
    const first = isBuilt ? readFileSync(beforeFile(root, id), 'utf8') : original(root, id)
    const html = readPage(root, id)
    if (first === null || html === null) {
      throw new Error('there is nothing to compare it with')
    }
    site = await serve(root, { was: bare(first), now: themed(root, html) })
    const got: { was: MeasuredItem[][]; now: MeasuredItem[][] } = { was: [], now: [] }

    for (const name of ['was', 'now'] as const) {
      got[name] = []
      for (const [i, [width, height]] of SIZES.entries()) {
        await t.conn.call('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        })
        if (i) {
          await settle(t.conn, 120, 2000)
        } else {
          await go(t, site.url + name)
          await t.conn.evaluate(
            `for (const e of document.querySelectorAll('[data-lp-scroll]')) e.scrollTo(...e.dataset.lpScroll.split(',').map(Number))`,
          )
        }
        if (!i && !isBuilt) {
          seen[name] = await looks(t.conn, knownOf(root, id)).catch(() => null)
        }
        got[name].push(await measure(t.conn, [width, height]))
      }
    }

    const found = new Map<string, CheckFinding>()
    for (const [i, now] of got.now.entries()) {
      for (const x of worse(got.was[i], now, { numbers: !isBuilt })) {
        const key = `C${hash(`${x.kind}|${x.text || x.path}`).slice(0, 8)}`
        if (!found.has(key)) {
          found.set(key, {
            id: key,
            title: x.title,
            detail: x.detail,
            fix: x.fix,
            severity: x.severity,
            selector: x.lp ? `[data-lp="${x.lp}"]` : x.path,
            size: SIZES[i].join('x'),
            standard: wcag(REQUIRED[x.kind]),
          })
        }
      }
    }
    const rank: Record<string, number> = { high: 0, medium: 1 }
    result = {
      found: [...found.values()]
        .sort((a, b) => (rank[a.severity] ?? 2) - (rank[b.severity] ?? 2))
        .slice(0, 20),
    }
  } catch (e: unknown) {
    // A browser that is gone says nothing about the page: it is tried again.
    const msg = errorMessage(e)
    if (/closed|CONNECTION|socket/i.test(msg)) throw e
    result = { failed: msg.split('\n')[0] }
  } finally {
    site?.close()
  }

  noteCheck(root, id, { ...stamp, ...result })
  // It was changed again meanwhile: the next check says what it brings.
  if (seen.was && seen.now && page === looksLike(root, id)) {
    noteDrawn(root, id, difference(seen.was, seen.now))
    settleAims(root)
  }
  if (isBuilt) rmSync(beforeFile(root, id), { force: true })
  const left = readChecks(root)[id]?.left ?? []
  return 'found' in result
    ? { found: result.found.filter((f) => !left.includes(f.id)) }
    : result
}

export const dueNow = (root: string): string[] => due(root, pathsOf(root))

/** For the agent: one page's result in words. */
export const tellCheck = (name: string, r: CheckPageResult): string => {
  if ('failed' in r) return `${name} couldn't be checked: ${r.failed}`
  if (!r.found.length) return `${name}: checked at desktop and phone size, nothing got worse`
  const plural = r.found.length === 1 ? '' : 's'
  const lines = r.found
    .map((f) =>
      `  ${f.severity} at ${f.size}: ${f.title}. ${f.detail} ${f.fix} (${f.selector})`.replace(
        /\s+\(/,
        ' (',
      ),
    )
    .join('\n')
  return `${name}: ${r.found.length} new problem${plural}\n${lines}`
}
