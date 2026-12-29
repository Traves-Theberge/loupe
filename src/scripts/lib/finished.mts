// Loupe — what a project's reviews add up to: the newest picture of every screen at every
// size, what is still open, what was fixed or turned down and why. Read by finish.mjs, which
// writes it as one run, and by clean.mjs, which must not drop a run that still has a say.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface PicturePlace {
  cycle: number
  size: string
}

export interface PictureEntry extends PicturePlace {
  file: string
  name: string
  run: string
  old: boolean
}

export interface FoldedScreen {
  id: string
  from: string
  pictures: Map<string, PictureEntry>
  sheets: Map<string, string>
  [key: string]: unknown
}

export interface FoldedRun {
  id: string
  dir: string
  run: Record<string, any>
  doc: Record<string, any> | null
  screens: Record<string, any>[]
  feedback: Record<string, any> | null
  decisions: Record<string, any> | null
  changes: Record<string, any> | null
  ids: Map<string, string>
}

export interface FoldedFinding {
  run: FoldedRun
  was: string
  open: boolean
  finding: Record<string, any>
}

export interface ReplacedFinding {
  run: string
  id: string
  title: unknown
  by: string
}

export interface WaitingItem {
  run: string
  code: 'stray' | 'feedback' | 'busy' | 'unreadable'
  message: string
}

export interface FoldResult {
  runs: FoldedRun[]
  screens: FoldedScreen[]
  findings: FoldedFinding[]
  replaced: ReplacedFinding[]
  waiting: WaitingItem[]
  empty: string[]
}

const readJson = (p: string): Record<string, any> | null => {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as Record<string, any>
  } catch {
    return null
  }
}

const ls = (d: string): string[] => {
  try {
    return readdirSync(d)
  } catch {
    return []
  }
}

const list = <T = any,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

export const runIds = (loupe: string): string[] => {
  try {
    return readdirSync(join(loupe, 'runs'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
      .reverse()
  } catch {
    return []
  }
}

export const isFinished = (loupe: string, id: string): boolean =>
  Boolean(readJson(join(loupe, 'runs', id, 'run.json'))?.finished)

/** A picture's place in `<screen>[-c<cycle>]-<size>.png`; null for scroll positions and anything else. */
export function placeOf(file: string, screen: string): PicturePlace | null {
  if (!file.startsWith(`${screen}-`)) return null
  const m = /^-(?:c(\d+)-)?(\d+(?:x\d+)?)\.png$/.exec(file.slice(screen.length))
  return m ? { cycle: Number(m[1] ?? 0), size: m[2] } : null
}

/** Answers or marks given after Loupe last applied them. */
function hasPendingFeedback({ feedback: fb, doc }: Pick<FoldedRun, 'feedback' | 'doc'>): boolean {
  if (!fb) return false
  const at = (v: unknown): number => Date.parse(String(v ?? '')) || 0
  if (at(fb.appliedAt)) {
    const verdictTimes = Object.values((fb.verdicts ?? {}) as Record<string, { at?: string } | null>).map((v) =>
      at(v?.at),
    )
    const markTimes = list<{ at?: string }>(fb.marks).map((m) => at(m?.at))
    return Math.max(at(fb.submittedAt), ...verdictTimes, ...markTimes) > at(fb.appliedAt)
  }
  // Never acknowledged: still fine when every answer is in the findings and there are no marks.
  const status = (id: string): string =>
    list<{ id?: string; status?: string }>(doc?.findings).find((f) => f?.id === id)?.status ?? 'open'
  return (
    list(fb.marks).length > 0 ||
    Boolean(fb.note) ||
    Object.entries((fb.verdicts ?? {}) as Record<string, { decision?: string } | null>).some(
      ([id, v]) => v?.decision === 'approve' && status(id) === 'open',
    )
  )
}

/**
 * Every run folded into one, newest first. The newest full review of a screen says what is
 * open on it, as on the app board; a quick fix only adds its own.
 */
export function foldRuns(loupe: string): FoldResult {
  const runs: FoldedRun[] = runIds(loupe).map((id) => {
    const dir = join(loupe, 'runs', id)
    const doc = readJson(join(dir, 'findings.json'))
    return {
      id,
      dir,
      run: readJson(join(dir, 'run.json')) ?? {},
      doc,
      screens: list<Record<string, any>>(doc?.screens).filter((s) => Boolean(s?.id)),
      feedback: readJson(join(dir, 'feedback.json')),
      decisions: readJson(join(dir, 'decisions.json')),
      changes: readJson(join(dir, 'changes.json')),
      ids: new Map<string, string>(),
    }
  })

  const screens = new Map<string, FoldedScreen>()
  const findings: FoldedFinding[] = []
  const settled = new Map<string, string>()
  const replaced: ReplacedFinding[] = []
  const stray: { run: string; id: string }[] = []
  const used = new Set<string>()

  let next = Math.max(
    0,
    ...runs.flatMap((r) =>
      list<{ id?: string }>(r.doc?.findings).map((f) => Number(/^F(\d+)$/.exec(f?.id ?? '')?.[1] ?? 0)),
    ),
  )

  for (const r of runs) {
    r.ids = new Map()
    for (const s of r.screens) {
      if (!screens.has(s.id)) {
        screens.set(s.id, {
          ...s,
          id: s.id,
          from: (r.run.finished && s.from) || r.id,
          pictures: new Map(),
          sheets: new Map(),
        })
      }
    }
    for (const f of list<Record<string, any>>(r.doc?.findings)) {
      if (!f?.id) continue
      if (!screens.has(f.screen)) {
        stray.push({ run: r.id, id: f.id })
        continue
      }
      const verdict = r.feedback?.verdicts?.[f.id]
      const said = list<{ question?: unknown; answer?: unknown }>(r.decisions?.answers).find((a) =>
        String(a?.question).startsWith(`${f.id} `),
      )?.answer
      const status: string =
        verdict?.decision === 'deny' && !['fixed', 'declined'].includes(f.status)
          ? 'declined'
          : (f.status ?? 'open')
      const isOpen = status === 'open' || status === 'approved'
      if (isOpen && settled.has(f.screen) && settled.get(f.screen) !== r.id) {
        replaced.push({ run: r.id, id: f.id, title: f.title, by: settled.get(f.screen)! })
        continue
      }
      const id = used.has(f.id) ? `F${++next}` : (f.id as string)
      used.add(id)
      r.ids.set(f.id, id)
      const why =
        f.declinedWhy ??
        (status === 'declined' ? verdict?.note || String(said ?? '').replace(/^deny:?\s*/i, '') : '')
      findings.push({
        run: r,
        was: f.id,
        open: isOpen,
        finding: {
          ...f,
          id,
          status,
          ...(why ? { declinedWhy: why } : {}),
          was: f.was ?? { run: r.id, id: f.id },
        },
      })
    }
    if ((r.run.mode ?? r.doc?.mode) !== 'fix') {
      for (const s of r.screens) {
        if (!settled.has(s.id)) settled.set(s.id, r.id)
      }
    }
  }

  // The newest picture at each size, and whether code changed after it was taken.
  const changed = runs.filter((r) => list(r.changes?.files).length && !r.run.finished).map((r) => r.id)
  for (const s of screens.values()) {
    s.pictures = new Map()
    s.sheets = new Map()
    for (const r of runs) {
      const here = new Map<string, Omit<PictureEntry, 'old'>>()
      for (const file of ls(join(r.dir, 'shots'))) {
        const p = placeOf(file, s.id)
        if (p && p.cycle >= (here.get(p.size)?.cycle ?? 0)) {
          here.set(p.size, { ...p, file: join(r.dir, 'shots', file), name: file, run: r.id })
        }
      }
      for (const [size, p] of here) {
        if (!s.pictures.has(size)) {
          const old = r.run.finished
            ? list<string>(r.run.finished.old).includes(`${s.id}-${size}`) || changed.some((id) => id > r.id)
            : changed.some((id) => id > r.id || (id === r.id && !p.cycle))
          s.pictures.set(size, { ...p, old })
        }
      }
      for (const file of ls(join(r.dir, 'states'))) {
        const size = file.startsWith(`${s.id}-sheet-`) && /^(\d+(?:x\d+)?)\.png$/.exec(file.slice(s.id.length + 7))?.[1]
        if (size && !s.sheets.has(size)) s.sheets.set(size, join(r.dir, 'states', file))
      }
    }
  }

  // What must be dealt with before the runs can go.
  const waiting: WaitingItem[] = []
  for (const s of stray) {
    waiting.push({
      run: s.run,
      code: 'stray',
      message: `${s.run} ${s.id} is on a screen its findings.json doesn't list, so it would be lost`,
    })
  }
  for (const r of runs) {
    if (hasPendingFeedback(r)) {
      waiting.push({
        run: r.id,
        code: 'feedback',
        message: `${r.id} has answers or marks from you that Loupe hasn't applied yet`,
      })
    }
    const busy =
      list<{ status?: string }>(r.run.steps).some((s) => s?.status === 'running') &&
      !['summary', 'elicit', 'done'].includes(r.run.stage)
    if (busy && Date.now() - Date.parse(r.run.updated ?? '') < 30 * 60000) {
      waiting.push({
        run: r.id,
        code: 'busy',
        message: `${r.id} is still being worked on (${r.run.stage})`,
      })
    }
    if (r.doc === null && existsSync(join(r.dir, 'findings.json'))) {
      waiting.push({
        run: r.id,
        code: 'unreadable',
        message: `${r.id}/findings.json can't be read, so its findings would be lost`,
      })
    }
  }

  return {
    runs,
    screens: [...screens.values()],
    findings,
    replaced,
    waiting,
    empty: runs.filter((r) => !r.screens.length).map((r) => r.id),
  }
}

/** The runs an open finding still comes from. */
export const runsWithOpen = (fold: FoldResult): Set<string> =>
  new Set(fold.findings.filter((f) => f.open).map((f) => f.run.id))
