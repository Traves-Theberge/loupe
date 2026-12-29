// Loupe — what the side panels know about a .loupe folder: its runs, one run's
// screenshots, findings and feedback, and how feedback is saved. Shared by the
// Antigravity MCP App (scripts/mcp-server.mjs) and Orca's plugin worker
// (orca/worker.mjs); same files and feedback.json schema as scripts/gallery.mjs
// and scripts/feedback.mjs. No side effects on import.
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import { stamps } from './book.mjs'
import { standardOf } from './standards.mjs'
import type { FindingStandardInput } from './standards.mjs'
import type {
  FeedbackDoc,
  Finding,
  FindingsDoc,
  ImageBox,
  ImagePayload,
  MarkKind,
  ProjectEntry,
  ReferencePayload,
  RunMeta,
  RunPayload,
  RunSummary,
  SaveFeedbackInput,
  SaveFeedbackResult,
  ScreenPayload,
  UserMark,
  Verdict,
  VerdictDecision,
} from './types.mjs'

/** Heartbeat file `feedback.mjs wait` keeps fresh in the run folder. */
export const WAITING = 'feedback.waiting'

const KINDS: readonly MarkKind[] = ['issue', 'idea', 'keep']
const DECISIONS: readonly VerdictDecision[] = ['approve', 'deny']
const MIME_IMG: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

export const readJson = <T = unknown,>(p: string): T | null => {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T
  } catch {
    return null
  }
}

const safeJoin = (base: string, rel: string): string | null => {
  let p: string
  try {
    p = normalize(join(base, decodeURIComponent(rel)))
  } catch {
    return null
  }
  return p.startsWith(base + sep) || p === base ? p : null
}

export const projectName = (rootPath: string | null | undefined): string => {
  if (!rootPath) return ''
  const b = basename(rootPath)
  return b === '.loupe' ? basename(dirname(rootPath)) || rootPath : b
}

/** One spelling per folder: Windows paths differ by case and slashes. */
export const rootKey = (root: string): string => {
  const p = resolve(root).replaceAll('\\', '/').replace(/\/+$/, '')
  return process.platform === 'win32' ? p.toLowerCase() : p
}

export const isInside = (folder: string, path: string): boolean =>
  rootKey(path).startsWith(rootKey(folder) + '/')

const newestRun = (root: string): string => {
  try {
    return (
      readdirSync(join(root, 'runs'), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .at(-1) ?? ''
    )
  } catch {
    return ''
  }
}

/**
 * The .loupe of the project in `folder`: its own, or one of the `known` ones further in
 * (an app in a monorepo), whichever ran last. When there is none yet, where it would be —
 * never another project's.
 */
export function rootIn(folder: string, known: string[] = []): string {
  const own = join(resolve(folder), '.loupe')
  return (
    [own, ...known.filter((p) => isInside(folder, p) && rootKey(p) !== rootKey(own))]
      .filter((p) => existsSync(p))
      .map((p): [string, string] => [newestRun(p), p])
      .sort(([a], [b]) => b.localeCompare(a))[0]?.[1] ?? own
  )
}

export interface WorkspaceStoreState {
  root: string | null
  recent: string[]
}

export interface SavedWorkspaceState {
  root: string
  recent: string[]
  updated: string
}

export interface WorkspaceStore {
  loadState: () => WorkspaceStoreState
  saveState: (nextRoot: string) => SavedWorkspaceState
}

/** The active workspace and the recent ones, remembered in `files` (first file wins, all are written). */
export function createStore(files: string[]): WorkspaceStore {
  const loadState = (): WorkspaceStoreState => {
    const docs = files.map((f) => (readJson(f) ?? {}) as { root?: unknown; recent?: unknown })
    const usable = (p: unknown): p is string => typeof p === 'string' && p.length > 0 && existsSync(p)
    const recent = [
      ...new Set(docs.flatMap((d) => (Array.isArray(d.recent) ? d.recent : [])).filter(usable)),
    ].slice(0, 12)
    return {
      root: [...docs.map((d) => d.root), resolve('.loupe'), ...recent].find(usable) ?? null,
      recent,
    }
  }
  const saveState = (nextRoot: string): SavedWorkspaceState => {
    const root = resolve(nextRoot)
    const doc: SavedWorkspaceState = {
      root,
      recent: [root, ...loadState().recent.filter((p) => p !== root)].slice(0, 12),
      updated: new Date().toISOString(),
    }
    for (const f of files) {
      try {
        mkdirSync(dirname(f), { recursive: true })
        writeFileSync(f, JSON.stringify(doc, null, 2))
      } catch {}
    }
    return doc
  }
  return { loadState, saveState }
}

export function listRuns(root: string | null | undefined): RunSummary[] {
  if (!root) return []
  const dir = join(root, 'runs')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d): RunSummary => {
      const id = d.name
      const runDir = join(dir, id)
      const run = (readJson(join(runDir, 'run.json')) ?? {}) as RunMeta
      const data = readJson(join(runDir, 'findings.json')) as FindingsDoc | null
      const fb = readJson(join(runDir, 'feedback.json')) as FeedbackDoc | null
      const findings = data?.findings ?? []
      return {
        id,
        request: run.request ?? data?.request ?? id,
        mode: run.mode ?? data?.mode ?? 'audit',
        stage: run.stage ?? (data ? 'summary' : 'review'),
        created: run.created ?? null,
        counts: {
          high: findings.filter((f) => f.severity === 'high').length,
          medium: findings.filter((f) => f.severity === 'medium').length,
          low: findings.filter((f) => f.severity === 'low').length,
          total: findings.length,
        },
        decided: fb ? findings.filter((f) => fb.verdicts?.[f.id]).length : 0,
        sent: Boolean(fb?.submittedAt),
        feedbackCount: fb ? Object.keys(fb.verdicts ?? {}).length + (fb.marks?.length ?? 0) : 0,
      }
    })
    .sort((a, b) => b.id.localeCompare(a.id))
}

const isImage = (abs: string): boolean => {
  try {
    return extname(abs).toLowerCase() in MIME_IMG && statSync(abs).isFile()
  } catch {
    return false
  }
}

function imgDataUri(absPath: string | null | undefined): string | null {
  if (!absPath || !existsSync(absPath)) return null
  try {
    const stat = statSync(absPath)
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) return null
    const mime = MIME_IMG[extname(absPath).toLowerCase()] ?? 'image/png'
    return `data:${mime};base64,${readFileSync(absPath).toString('base64')}`
  } catch {
    return null
  }
}

export interface GetRunPayloadOptions {
  root?: string | null
  run?: string | null
  recent?: string[]
  inline?: boolean
}

interface PictureRef {
  path: string
  v?: number
  dataUrl: string | null
}

/**
 * Everything the inspector draws for one run. `inline: false` leaves image bytes out
 * (Orca caps an answer at 1 MiB); the page then asks for each image with readImage().
 */
export function getRunPayload({
  root = null,
  run: runId = null,
  recent = [],
  inline = true,
}: GetRunPayloadOptions = {}): RunPayload {
  const activeRoot = root ? resolve(root) : null
  const runs = listRuns(activeRoot)
  const id = runId && runs.some((r) => r.id === runId) ? runId : (runs[0]?.id ?? null)

  const picture = (abs: string): PictureRef | null => {
    if (!activeRoot || !isImage(abs)) return null
    const path = relative(activeRoot, abs).replaceAll('\\', '/')
    if (!inline) return { path, v: Math.round(statSync(abs).mtimeMs), dataUrl: null }
    const dataUrl = imgDataUri(abs)
    return dataUrl ? { path, dataUrl } : null
  }

  const roots = [
    ...new Map(
      [activeRoot, ...recent]
        .filter((p): p is string => Boolean(p) && existsSync(p!))
        .map((p): [string, string] => [rootKey(p), p]),
    ).values(),
  ]
  // Two projects may share a folder name: then the folder above tells them apart.
  const nameOf = (p: string): string =>
    roots.filter((x) => projectName(x) === projectName(p)).length > 1
      ? `${basename(dirname(dirname(p)))}/${projectName(p)}`
      : projectName(p)
  const projects: ProjectEntry[] = roots.map((p) => ({
    root: p,
    name: nameOf(p),
    runs: listRuns(p).length,
    active: p === activeRoot,
  }))

  // Load references from .loupe/references/
  const refs: ReferencePayload[] = []
  if (activeRoot && existsSync(join(activeRoot, 'references'))) {
    for (const d of readdirSync(join(activeRoot, 'references'), { withFileTypes: true }).filter((x) =>
      x.isDirectory(),
    )) {
      const base = join(activeRoot, 'references', d.name)
      const ref = (readJson(join(base, 'ref.json')) ?? {}) as {
        name?: string
        source?: string
        viewports?: string[]
        borrow?: string[]
        avoid?: string[]
      }
      const files = readdirSync(base)
      // `ui.png`: the product itself, when the captured page is only its marketing site.
      const img =
        files.find((f) => /^ui\.(png|jpe?g|webp)$/.test(f)) ??
        files.find((f) => /^(desktop|420x900|1440x900|mobile)\.(png|jpe?g|webp)$/.test(f)) ??
        files.find((f) => /\.(png|jpe?g|webp)$/.test(f))
      refs.push({
        slug: d.name,
        name: ref.name ?? d.name,
        source: ref.source ?? '',
        viewports: ref.viewports ?? [],
        borrow: ref.borrow ?? [],
        avoid: ref.avoid ?? [],
        image: img ? picture(join(base, img)) : null,
      })
    }
  }

  if (!activeRoot || !id) {
    return {
      root: activeRoot,
      project: activeRoot ? nameOf(activeRoot) : '',
      projects,
      runs,
      run: null,
      refs,
    }
  }

  const runDir = join(activeRoot, 'runs', id)
  const runMeta = (readJson(join(runDir, 'run.json')) ?? {
    run: id,
    mode: 'audit',
    request: id,
    steps: [],
  }) as RunMeta
  const findingsDoc = (readJson(join(runDir, 'findings.json')) ?? {
    run: id,
    screens: [],
    findings: [],
  }) as FindingsDoc
  const fb = (readJson(join(runDir, 'feedback.json')) ?? {
    updated: null,
    marks: [],
    verdicts: {},
    note: '',
    submittedAt: null,
    appliedAt: null,
  }) as FeedbackDoc

  const markedDir = join(runDir, 'marked')
  const shotsDir = join(runDir, 'shots')
  const markedFiles = existsSync(markedDir) ? readdirSync(markedDir) : []
  const shotFiles = existsSync(shotsDir) ? readdirSync(shotsDir) : []

  const screens: ScreenPayload[] = (findingsDoc.screens ?? []).map((s) => {
    const images: ImagePayload[] = []
    const addImg = (
      relPath: string,
      absPath: string,
      viewport: string,
      marked: boolean,
      label = String(viewport || ''),
    ): void => {
      const bare = join(dirname(absPath), 'clean', basename(absPath))
      const clean = marked && isImage(bare)
      const pic = picture(clean ? bare : absPath)
      if (!pic) return
      const sidecar = marked
        ? readJson<ImageBox[] | { marks?: ImageBox[] }>(absPath.replace(/\.png$/i, '.json'))
        : null
      const boxes: ImageBox[] = Array.isArray(sidecar)
        ? sidecar
        : Array.isArray(sidecar?.marks)
          ? sidecar.marks
          : []
      images.push({
        rel: relPath.replaceAll('\\', '/'),
        viewport: String(viewport || ''),
        label,
        marked,
        clean,
        ...pic,
        boxes,
      })
    }

    // Prefer marked images; fall back to raw shots
    // (the rest of the name must be a size, or screen `a` would also claim screen `a-b`'s images)
    const foundMarked = markedFiles.filter(
      (f) => f.startsWith(`${s.id}-`) && /^\d+(x\d+)?(-s\d+)?\.png$/.test(f.slice(s.id.length + 1)),
    )
    for (const f of foundMarked) {
      const vw = f.slice(s.id.length + 1, -4)
      addImg(`marked/${f}`, join(markedDir, f), vw, true)
    }
    if (!images.length) {
      for (const [vw, rel] of Object.entries(s.shots ?? {})) {
        const abs = isAbsolute(rel) ? rel : join(runDir, rel)
        addImg(rel, abs, vw, false)
      }
    }
    // What Fix left behind: the newest cycle's shot at each width.
    const after: Record<string, { cycle: number; file: string }> = {}
    for (const f of shotFiles) {
      const m = f.startsWith(`${s.id}-c`) ? f.slice(s.id.length).match(/^-c(\d+)-(\d+)\.png$/) : null
      if (m && Number(m[1]) > (after[m[2]]?.cycle ?? 0)) {
        after[m[2]] = { cycle: Number(m[1]), file: f }
      }
    }
    for (const [vw, { file }] of Object.entries(after)) {
      addImg(`shots/${file}`, join(shotsDir, file), vw, false, `After ${vw}`)
    }

    return { ...s, images }
  })

  // Before the critique, and in a quick fix, no screen has pictures yet: show the captures as they arrive.
  if (!screens.some((s) => s.images.length)) {
    const files = shotFiles.filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort()
    // Named <screen>-<width>[-s<scroll>], or <screen>-c<cycle>-<width> after a fix: those are before and after.
    interface ShotPart {
      f: string
      id: string
      cycle?: number
      width?: string
      scroll?: string
    }
    const parts = (f: string): ShotPart => {
      const m = /^(.+?)(?:-c(\d+))?-(\d+)(?:x\d+)?(-s\d+)?\.\w+$/.exec(f)
      return m
        ? { f, id: m[1], cycle: Number(m[2] ?? 0), width: m[3], scroll: m[4] ?? '' }
        : { f, id: 'captured' }
    }
    const all = files.map(parts)
    const newest = (x: ShotPart): boolean =>
      !x.cycle || !all.some((y) => y.id === x.id && y.width === x.width && (y.cycle ?? 0) > x.cycle!)
    const groups = new Map<string, ImagePayload[]>()
    for (const x of all.filter(newest).slice(inline ? -6 : -60)) {
      const pic = picture(join(shotsDir, x.f))
      if (!pic) continue
      const label = x.width ? (x.cycle ? `After ${x.width}` : x.width + (x.scroll ?? '')) : x.f.replace(/\.\w+$/, '')
      groups.set(x.id, [
        ...(groups.get(x.id) ?? []),
        { rel: `shots/${x.f}`, viewport: x.width ?? '', label, marked: false, ...pic, boxes: [] },
      ])
    }
    for (const [screenId, images] of groups) {
      const words = screenId === 'captured' ? 'Captured so far' : screenId.replace(/[-_]+/g, ' ')
      const known = screens.find((s) => s.id === screenId)
      if (known) known.images = images
      else screens.push({ id: screenId, name: words[0].toUpperCase() + words.slice(1), captured: true, images })
    }
  }

  return {
    root: activeRoot,
    project: activeRoot ? nameOf(activeRoot) : '',
    projects,
    runs,
    refs,
    run: {
      id,
      meta: runMeta,
      screens,
      findings: (findingsDoc.findings ?? []).map((f): Finding => {
        const standard = standardOf(f as FindingStandardInput)
        return standard ? { ...f, standard } : f
      }),
      feedback: fb,
    },
  }
}

/** Write the user's verdicts, marks and note to <run>/feedback.json; throws a sentence on anything malformed. */
export function saveFeedback({
  root,
  run: runId,
  marks = [],
  verdicts = {},
  note = '',
  submitted = false,
}: SaveFeedbackInput): SaveFeedbackResult {
  const activeRoot = root ? resolve(root) : null
  if (!activeRoot) throw new Error('No active .loupe workspace')
  const runs = listRuns(activeRoot)
  const id = runId || runs[0]?.id
  if (!id || !/^[\w.-]+$/.test(id)) throw new Error('Invalid or missing run id')
  const runDir = join(activeRoot, 'runs', id)
  if (!existsSync(runDir)) throw new Error(`Run not found: ${id}`)

  const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
  const iso = (v: unknown): string =>
    typeof v === 'string' && !Number.isNaN(Date.parse(v))
      ? new Date(v).toISOString()
      : new Date().toISOString()

  const seen = new Set<string>()
  const outMarks: UserMark[] = (Array.isArray(marks) ? marks : []).slice(0, 500).map((raw, i) => {
    const m = (raw ?? {}) as Record<string, unknown>
    const mid = text(m.id, 12)
    if (!/^U\d{1,5}$/.test(mid) || seen.has(mid)) throw new Error(`Mark ${i + 1} needs a unique id like U1`)
    seen.add(mid)
    const mnote = text(m.note, 2000).trim()
    if (!mnote) throw new Error(`${mid} needs a note`)
    const kind: MarkKind = KINDS.includes(m.kind as MarkKind) ? (m.kind as MarkKind) : 'issue'
    const image = text(m.image, 300).replaceAll('\\', '/')
    if (!image || image.startsWith('/') || image.split('/').includes('..') || !safeJoin(runDir, image)) {
      throw new Error(`${mid}: invalid image path`)
    }
    const b = (m.box ?? {}) as Record<string, unknown>
    const box = {
      x: Math.round(Number(b.x)),
      y: Math.round(Number(b.y)),
      w: Math.round(Number(b.w)),
      h: Math.round(Number(b.h)),
    }
    return {
      id: mid,
      screen: text(m.screen, 200),
      viewport: text(String(m.viewport ?? ''), 12),
      image,
      box,
      kind,
      note: mnote,
      at: iso(m.at),
    }
  })

  const outVerdicts: Record<string, Verdict> = {}
  for (const [fid, raw] of Object.entries(verdicts && typeof verdicts === 'object' ? verdicts : {})) {
    if (!/^[\w.-]{1,40}$/.test(fid)) continue
    const v = raw as Record<string, unknown> | null | undefined
    if (!v || !DECISIONS.includes(v.decision as VerdictDecision)) continue
    outVerdicts[fid] = {
      decision: v.decision as VerdictDecision,
      note: text(v.note, 2000),
      at: iso(v.at),
    }
  }

  const now = new Date().toISOString()
  const existing = (readJson(join(runDir, 'feedback.json')) ?? {}) as Partial<FeedbackDoc>
  const doc: FeedbackDoc = { updated: now, marks: outMarks, verdicts: outVerdicts }
  const cleanNote = text(note, 4000).trim()
  if (cleanNote) doc.note = cleanNote
  if (submitted) doc.submittedAt = now
  else if (existing.submittedAt) doc.submittedAt = existing.submittedAt
  if (existing.appliedAt) doc.appliedAt = existing.appliedAt

  const file = join(runDir, 'feedback.json')
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(doc, null, 2))
  renameSync(tmp, file)
  return {
    ok: true,
    run: id,
    marks: outMarks.length,
    verdicts: Object.keys(outVerdicts).length,
    updated: now,
    submittedAt: doc.submittedAt ?? null,
    appliedAt: doc.appliedAt ?? null,
  }
}

const CHUNK = 480 * 1024 // a multiple of 3, so base64 chunks join without padding

/** One slice of an image under .loupe/runs or .loupe/references, base64. `next` is null on the last. */
export function readImage({
  root,
  path,
  offset = 0,
}: {
  root?: string | null
  path?: string | null
  offset?: number
}): { mime: string; data: string; next: number | null } {
  const rel = String(path ?? '')
  const abs =
    root && /^(runs|references)\//.test(rel) && !rel.split(/[\\/]/).includes('..')
      ? join(resolve(root), rel)
      : null
  if (!abs || !isImage(abs)) throw new Error(`No such image: ${rel}`)
  const { size } = statSync(abs)
  const from = Math.max(0, Math.floor(Number(offset) || 0))
  const buf = Buffer.alloc(Math.min(CHUNK, Math.max(0, size - from)))
  const fd = openSync(abs, 'r')
  try {
    readSync(fd, buf, 0, buf.length, from)
  } finally {
    closeSync(fd)
  }
  return {
    mime: MIME_IMG[extname(abs).toLowerCase()],
    data: buf.toString('base64'),
    next: from + buf.length < size ? from + buf.length : null,
  }
}

/**
 * Changes whenever what the panel shows does: the list of runs and references, and the
 * open run's pictures. Asked every two seconds, so it never walks the whole folder (a
 * busy project's holds thousands of files). Of feedback.json only `appliedAt` counts:
 * the panel writes the rest itself.
 */
export function versionOf(root: string | null | undefined, run: string | null = null): string {
  if (!root) return ''
  const list = (dir: string) => {
    try {
      return readdirSync(dir, { withFileTypes: true })
    } catch {
      return []
    }
  }
  const at = (p: string): number => {
    try {
      return Math.round(statSync(p).mtimeMs)
    } catch {
      return 0
    }
  }
  const runs = list(join(root, 'runs'))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
  const refs = list(join(root, 'references'))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
  const dir = join(root, 'runs', run && runs.includes(run) ? run : (runs.at(-1) ?? ''))
  const pictures = !runs.length
    ? []
    : ['shots', 'marked'].flatMap((d) => list(join(dir, d)).map((f) => at(join(dir, d, f.name))))
  const files = [
    ...runs.flatMap((r) => ['run.json', 'findings.json'].map((f) => join(root, 'runs', r, f))),
    ...refs.map((r) => join(root, 'references', r, 'ref.json')),
  ].map(at)
  const bookHash = existsSync(join(root, 'book', 'book.json'))
    ? JSON.stringify(stamps(root))
        .split('')
        .reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    : ''
  return [
    Math.max(0, ...files, ...pictures),
    runs.length,
    refs.length,
    pictures.length,
    files.filter(Boolean).length,
    (runs.length && readJson<FeedbackDoc>(join(dir, 'feedback.json'))?.appliedAt) || '',
    bookHash,
  ].join(':')
}

/** True while `feedback.mjs wait` watches this run: it wakes the agent itself, so nothing else should. */
export function isAwaited(root: string, run: string): boolean {
  try {
    return Date.now() - statSync(join(root, 'runs', run, WAITING)).mtimeMs < 15000
  } catch {
    return false
  }
}
