// Loupe — what the reviews found, on the pages of the booklet it is about. Accepted, a finding is
// a mark like the user's own; dismissed, it is denied in its run; built, it is fixed there. What
// the booklet's own check found is among them, as run "check".
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { reviewStamp, reviewsOf } from './app-findings.mjs'
import { readApp } from './app-list.mjs'
import { checksNow, leave } from './book-checks.mjs'
import { readBook, readMarks, write } from './book.mjs'
import { withLock } from './lock.mjs'
import { standardOf } from './standards.mjs'
import type { FindingStandardInput } from './standards.mjs'

export interface BookFinding {
  page: string
  run: string
  id: string
  title: string
  detail: string
  fix: string
  severity: string
  selector: string
  size: string
  standard?: { name: string; says: string; url: string } | null
  [key: string]: unknown
}

interface RawFindingDoc {
  findings?: Array<{
    id: string | number
    detail?: unknown
    fix?: unknown
    severity?: string
    selector?: unknown
    viewport?: unknown
    status?: string
    sc?: string | null
    evidence?: FindingStandardInput['evidence']
    [key: string]: unknown
  }>
  [key: string]: unknown
}

interface RawFeedbackDoc {
  marks?: unknown[]
  updated?: string
  verdicts?: Record<string, { note?: string; decision?: string; at?: string }>
  [key: string]: unknown
}

const readJson = <T,>(p: string): T | null => {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T
  } catch {
    return null
  }
}

const RUN = /^[\w][\w.-]{0,120}$/

let kept: { key: string; all: BookFinding[] } = { key: '', all: [] }

/** Every open finding of a page, as [{ page, run, id, title, detail, fix, severity, selector, size }]. */
function every(root: string): BookFinding[] {
  const key = `${root}|${reviewStamp(root)}|${readBook(root)?.at}`
  if (kept.key === key) return kept.all
  const app = readApp(dirname(root))
  const pages = readBook(root)?.pages ?? []
  const docs = new Map<string, RawFindingDoc | null>()
  const all: BookFinding[] = []
  const seen = app?.screens?.length ? reviewsOf(root, app) : new Map()
  for (const p of pages) {
    if (p.of) continue
    for (const o of seen.get(p.screen)?.open ?? []) {
      if (!docs.has(o.run)) {
        docs.set(o.run, readJson<RawFindingDoc>(join(root, 'runs', o.run, 'findings.json')))
      }
      const f = docs.get(o.run)?.findings?.find((x) => String(x.id) === o.id)
      if (f) {
        all.push({
          page: p.id,
          run: o.run,
          id: o.id,
          title: o.title,
          detail: String(f.detail ?? ''),
          fix: String(f.fix ?? ''),
          severity: String(f.severity ?? ''),
          selector: typeof f.selector === 'string' ? f.selector : '',
          size: typeof f.viewport === 'string' && /^\d+x\d+$/.test(f.viewport) ? f.viewport : '',
          standard: standardOf(f),
        })
      }
    }
  }
  kept = { key, all }
  return all
}

export const findingsOn = (root: string): BookFinding[] => {
  // A check looks again once its mark is done: what it then still finds is open again.
  const taken = new Set(
    readMarks(root)
      .marks.filter((m) => m.from && (m.from.run !== 'check' || m.status !== 'done'))
      .map((m) => `${m.from!.run}/${m.from!.run === 'check' ? `${m.page}/` : ''}${m.from!.id}`),
  )
  const pages = new Set((readBook(root)?.pages ?? []).map((p) => p.id))
  const own: BookFinding[] = Object.entries(checksNow(root))
    .filter(([page]) => pages.has(page))
    .flatMap(([page, c]) =>
      ((c as { found?: Array<Record<string, unknown> & { id: string }> }).found ?? [])
        .filter((f) => !taken.has(`check/${page}/${f.id}`))
        .map((f) => ({ ...f, page, run: 'check' }) as BookFinding),
    )
  return [...own, ...every(root).filter((f) => !taken.has(`${f.run}/${f.id}`))]
}

/** Pages whose screen was reviewed, newest look: id → date. */
export function lookedAt(root: string): Record<string, string | null> {
  const app = readApp(dirname(root))
  if (!app?.screens?.length) return {}
  const seen = reviewsOf(root, app)
  return Object.fromEntries(
    (readBook(root)?.pages ?? [])
      .filter((p) => !p.of && seen.has(p.screen))
      .map((p) => [p.id, seen.get(p.screen)!.at]),
  )
}

/** The user's answer, where the run keeps its answers; the rest of that file stays as it is. */
export function answerFinding(
  root: string,
  run: string,
  id: string,
  decision: string,
  page?: string,
): void {
  if (run === 'check') {
    if (decision === 'deny' && page) leave(root, page, id)
    return
  }
  if (!RUN.test(run)) throw new Error('No such review')
  const dir = join(root, 'runs', run)
  const file = join(dir, 'feedback.json')
  if (!existsSync(join(dir, 'findings.json'))) throw new Error('No such review')
  withLock(file, () => {
    const had = existsSync(file) ? readJson<RawFeedbackDoc>(file) : {}
    if (!had) throw new Error(`${file} can't be read; it was left as it is`)
    const at = new Date().toISOString()
    write(file, {
      marks: [],
      ...had,
      updated: at,
      verdicts: {
        ...had.verdicts,
        [id]: { note: '', ...had.verdicts?.[id], decision, at },
      },
    })
  })
}

export function settleFinding(root: string, run: string, id: string): void {
  if (run === 'check') return
  const file = join(root, 'runs', run, 'findings.json')
  if (!RUN.test(run) || !existsSync(file)) return
  withLock(file, () => {
    const doc = readJson<RawFindingDoc>(file)
    const f = doc?.findings?.find((x) => String(x.id) === id)
    if (f && f.status !== 'fixed') {
      f.status = 'fixed'
      write(file, doc)
    }
  })
}
