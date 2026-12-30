import type {
  Axis,
  FeedbackDoc,
  Finding,
  FindingStandard,
  ImageBox,
  ImagePayload,
  MarkBox,
  MarkKind,
  ProjectEntry,
  ReferencePayload,
  RunMeta,
  RunPayload,
  RunStep,
  RunSummary,
  SaveFeedbackResult,
  ScreenPayload,
  Severity,
  UserMark,
  Verdict,
  VerdictDecision,
} from '../scripts/lib/types.mjs'

interface HostStyles {
  variables?: Record<string, string>
}

interface HostContext {
  theme?: string
  styles?: HostStyles
}

interface HostCapabilities {
  message?: boolean
}

interface McpToolResult {
  isError?: boolean
  content?: Array<{ type?: string; text?: string }>
  structuredContent?: unknown
}

interface McpAppInstance {
  callServerTool(params: { name: string; arguments?: Record<string, unknown> }): Promise<McpToolResult | undefined>
  getHostCapabilities(): HostCapabilities | undefined
  getHostContext(): HostContext | undefined
  sendMessage(params: { role: string; content: Array<{ type: string; text: string }> }): Promise<unknown>
  openLink(params: { url: string }): Promise<unknown>
  connect(): Promise<void>
  ontoolinput?: (params: { arguments?: { root?: string | null; run?: string | null } }) => void
  ontoolresult?: (result: { structuredContent?: { root?: string | null } } | null | undefined) => void
  onhostcontextchanged?: (ctx: HostContext | undefined) => void
}

interface McpAppsSdk {
  App: new (info: { name: string; version: string }, opts: Record<string, unknown>) => McpAppInstance
  applyDocumentTheme(theme: string): void
  applyHostStyleVariables(variables: Record<string, string>): void
}

interface OrcaWorkspaceEvent {
  context?: { workspaceId?: string | null }
}

interface OrcaBridge {
  plugin?: {
    request(name: string, args?: Record<string, unknown>): Promise<unknown>
  }
  on(event: 'theme', cb: () => void): void
  on(event: 'workspace.changed', cb: (ev: OrcaWorkspaceEvent) => void): void
}

declare global {
  interface Window {
    McpApps: McpAppsSdk
    orca?: OrcaBridge
  }
}

interface ClientImageBox extends ImageBox {
  id: string
  x: number
  y: number
  w: number
  h: number
}

interface ClientImage extends ImagePayload {
  w?: number
  h?: number
}

interface ClientScreen extends ScreenPayload {
  images: ClientImage[]
  judged?: Record<string, string>
  works?: string[]
}

interface ClientFindingStandard extends FindingStandard {
  says?: string
}

interface ClientFinding extends Finding {
  detail?: string
  standard?: ClientFindingStandard | null
}

interface ClientRunStep {
  id?: string
  name?: string
  label?: string
  status?: string
  note?: string
  [key: string]: unknown
}

interface ClientRunMeta {
  run?: string
  mode?: string
  request?: string
  stage?: string
  created?: string
  updated?: string
  steps?: ClientRunStep[]
  viewports?: RunMeta['viewports']
  [key: string]: unknown
}

interface ClientRun {
  id: string
  meta: ClientRunMeta
  screens: ClientScreen[]
  findings: ClientFinding[]
  feedback?: Partial<FeedbackDoc>
  waiting?: boolean
}

interface BookPageSummary {
  page: string
  name: string
  group?: string
  marks?: number
  found?: number
  state?: string
  progress?: number
}

interface BookSummary {
  screens: number
  marks?: number
  building?: number
  pages?: BookPageSummary[]
}

interface AppScreenSummary {
  id: string
  name: string
  open: number
  run: string
}

interface AppBoardSummary {
  reviewed: number
  listed: number
  open: number
  screens: AppScreenSummary[]
}

interface ClientRunPayload extends Omit<RunPayload, 'run' | 'app' | 'book'> {
  run: ClientRun | null
  app?: AppBoardSummary | null
  book?: BookSummary | null
  projects: ProjectEntry[]
  runs: RunSummary[]
  refs: ReferencePayload[]
}

interface ImageSlice {
  mime: string
  data: string
  next: number | null
}

interface VersionResult {
  root: string | null
  version: string | null
}

interface AgentChoice {
  id: string
  title: string
  agent?: string
  state?: string
}

interface SendAgentResult {
  delivered?: boolean
  via?: string
  title?: string
  reason?: string
  choices?: AgentChoice[]
}

interface FeedbackState {
  marks: UserMark[]
  verdicts: Record<string, Verdict>
  note: string
  submittedAt: string | null
  appliedAt: string | null
}

interface SaveFeedbackArgs {
  root: string | null
  run: string
  marks: UserMark[]
  verdicts: Record<string, Verdict>
  note: string
  submitted: boolean
}

interface PanelState {
  root: string | null
  runId: string | null
  pickRoot: string | null
  pickRun: string | null
  version: string | null
  payload: ClientRunPayload | null
  menu: boolean
  sel: string | null
  screenId: string | null
  imageRel: string | null
  dirty: boolean
  follow?: boolean
  byItself?: boolean
  undo?: (() => void) | null
  allRuns?: boolean
  ref?: string | null
  missed?: string | null
}

interface StageView {
  mode: 'focus' | 'whole' | 'free'
  key: string | null
  shown?: string | null
  z: number
  x: number
  y: number
  base: number
}

interface CurrentView {
  screen: ClientScreen
  img: ClientImage
}

interface DragState {
  sx: number
  sy: number
  x: number
  y: number
  id: string | undefined
  drawing: boolean
  c: CurrentView
  r: DOMRect
  moved: boolean
  box: MarkBox | null
  draft?: HTMLSpanElement
}

interface PictureRef {
  path: string
  v?: number
  dataUrl?: string | null
}

type ChildNodeLike = Node | string | null | undefined | false
type AttrEventHandler =
  | ((e: Event) => unknown)
  | ((e: MouseEvent) => unknown)
  | ((e: KeyboardEvent) => unknown)
type AttrValue = string | number | boolean | AttrEventHandler | null | undefined

;(async () => {
  const { App, applyDocumentTheme, applyHostStyleVariables } = window.McpApps
  // Two hosts, one page: Orca's plugin panel (its worker, orca/worker.mjs, answers under
  // the MCP tools' names), or an MCP App host such as Antigravity.
  const orca = window.orca?.plugin ? window.orca : null
  const app = orca ? null : new App({ name: 'Loupe', version: '0.31.3' }, {})
  const call = async <T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    // A request lost while the plugin restarts would otherwise be waited for forever.
    if (orca?.plugin) {
      return Promise.race([
        orca.plugin.request(name, args) as Promise<T>,
        new Promise<never>((_, no) => setTimeout(() => no(new Error('Loupe did not answer')), 20000)),
      ])
    }
    const res = await app!.callServerTool({ name, arguments: args })
    if (res?.isError) throw new Error(res.content?.[0]?.text || name + ' failed')
    return res?.structuredContent as T
  }

  const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T | null => r.querySelector<T>(s)
  const $req = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T => r.querySelector<T>(s)!
  const el = <K extends keyof HTMLElementTagNameMap>(
    t: K,
    a: Record<string, AttrValue> = {},
    ...k: ChildNodeLike[]
  ): HTMLElementTagNameMap[K] => {
    const e = document.createElement(t)
    for (const [n, v] of Object.entries(a)) {
      if (v === undefined || v === null) continue
      if (n === 'text') e.textContent = String(v)
      else if (n.startsWith('on') && typeof v === 'function') e.addEventListener(n.slice(2), v as EventListener)
      else e.setAttribute(n, String(v))
    }
    e.append(...(k.filter((x): x is Node | string => x !== null && x !== undefined && x !== false)))
    return e
  }

  // pickRoot / pickRun: what the user (or the opening tool call) chose; null follows the focused workspace and its newest run.
  // sel: the open finding or note. dirty: changed since it was last sent.
  const state: PanelState = {
    root: null,
    runId: null,
    pickRoot: null,
    pickRun: null,
    version: null,
    payload: null,
    menu: false,
    sel: null,
    screenId: null,
    imageRel: null,
    dirty: false,
  }
  let fb: FeedbackState = { marks: [], verdicts: {}, note: '', submittedAt: null, appliedAt: null }
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let saving: Promise<unknown> = Promise.resolve()
  const unsaved = new Map<string, SaveFeedbackArgs>() // run → the feedback whose save failed; tried again until it is in
  let hand = 0 // when the user last typed, pressed or drew
  let edits = 0 // counts the user's changes, so a load that was under way never overwrites them
  let loads = 0
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  const toast = (msg: string, ms = 1800): void => {
    const t = $req('#toast')
    t.textContent = msg
    t.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => t.classList.remove('show'), ms)
  }

  const applyTheme = (ctx: HostContext | undefined): void => {
    if (!ctx) return
    if (ctx.theme) {
      applyDocumentTheme(ctx.theme)
      document.documentElement.dataset.theme = ctx.theme
    }
    if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
  }

  async function loadRun(): Promise<boolean | undefined> {
    const mine = ++loads
    try {
      await flush()
      const before = edits
      const data = await call<ClientRunPayload>('loupe_get_run', {
        ...(state.pickRoot ? { root: state.pickRoot } : {}),
        ...(state.pickRun ? { run: state.pickRun } : {}),
      })
      await released
      if (!data || mine !== loads) return
      const sameRun = state.root === data.root && state.runId === (data.run?.id ?? null)
      if (!sameRun && saveTimer) saveNow() // an edit made while this loaded belongs to the run being left
      const afters = (p: ClientRunPayload | null) =>
        (p?.run?.screens ?? []).flatMap((x) =>
          x.images.filter(isAfter).map((im) => ({ screen: x.id, rel: im.rel, key: im.rel + '@' + (im.v ?? '') })),
        )
      const seen = new Set(afters(state.payload).map((x) => x.key))
      const fresh = sameRun && !data.run?.findings?.length ? afters(data).filter((x) => !seen.has(x.key)).at(-1) : null
      state.payload = data
      state.root = data.root
      state.runId = data.run?.id ?? null
      state.version = data.version ?? null
      const incoming = data.run?.feedback ?? {}
      if (sameRun && (edits !== before || unsaved.has(state.root + '|' + state.runId))) {
        fb.submittedAt = incoming.submittedAt ?? null
        fb.appliedAt = incoming.appliedAt ?? null
      } else {
        fb = {
          marks: Array.isArray(incoming.marks) ? incoming.marks : [],
          verdicts: incoming.verdicts && typeof incoming.verdicts === 'object' ? incoming.verdicts : {},
          note: typeof incoming.note === 'string' ? incoming.note : '',
          submittedAt: incoming.submittedAt ?? null,
          appliedAt: incoming.appliedAt ?? null,
        }
        const noteInput = $req<HTMLInputElement>('#noteInput')
        if (noteInput.value !== fb.note) noteInput.value = fb.note
      }
      // Watching a quick fix: its newest result comes up by itself.
      if (fresh && !state.sel) {
        state.screenId = fresh.screen
        state.imageRel = fresh.rel
        view.mode = 'whole'
      }
      const known = (id: string) => fb.marks.some((m) => m.id === id) || findings().some((f) => f.id === id)
      if (!sameRun) {
        state.dirty = false
        document.body.classList.remove('drawing')
      }
      // With nothing left to answer, the panel opens at the booklet; a new review takes over again.
      if (!data.run) state.menu = Boolean(data.book)
      else if (!sameRun && !state.follow && !state.pickRun) {
        if (data.book && over(data.run)) state.menu = state.byItself = true
        else if (state.byItself) state.menu = state.byItself = false
      }
      const moved = !sameRun || (state.sel !== null && !known(state.sel))
      if (moved) {
        const first = ordered().find((f) => !verdict(f.id))
        if (first) select(first.id)
        else {
          // Everything is answered: lead with the latest result, when there is one.
          state.sel = null
          view.mode = 'whole'
          if (!sameRun) {
            state.imageRel =
              shown()[0]
                ?.images.filter((x) => /^After /.test(x.label ?? ''))
                .at(-1)?.rel ?? null
          }
        }
      }
      render()
      // A review opens on its next question, not at the top of what was answered.
      if (moved && !state.menu) {
        $req('#list').scrollTop = 0
        reveal()
        if (state.follow) ($<HTMLElement>('.row.open>button') ?? $req<HTMLElement>('#runBtn')).focus({ preventScroll: true })
      }
      state.follow = false
      return true
    } catch (e: unknown) {
      if (mine !== loads) return
      $req<HTMLElement>('#dock').hidden = true
      stage.hidden = $req<HTMLElement>('#tools').hidden = true
      $req('#sub .where').textContent = 'Not connected'
      $req('#list').replaceChildren(
        el(
          'div',
          { class: 'quiet' },
          el('h2', { text: 'Could not load Loupe data' }),
          el('p', { text: String((e as { message?: unknown })?.message ?? e) }),
          el('button', { type: 'button', class: 'btn', text: 'Try again', onclick: () => loadRun() }),
        ),
      )
    }
  }

  /** Saves run one after another, each with the run and feedback it was made for. */
  function persistFeedback(submitted = false): Promise<SaveFeedbackResult | null> {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = null
    if (!state.runId) return Promise.resolve(null)
    const target = fb
    const args: SaveFeedbackArgs = JSON.parse(
      JSON.stringify({ root: state.root, run: state.runId, marks: fb.marks, verdicts: fb.verdicts, note: fb.note, submitted }),
    )
    const job = saving.then(async (): Promise<SaveFeedbackResult> => {
      const key = args.root + '|' + args.run
      const out = await call<SaveFeedbackResult>('loupe_save_feedback', args as unknown as Record<string, unknown>).catch((e) => {
        unsaved.set(key, { ...args, submitted: false })
        updateDock()
        throw e
      })
      if (unsaved.delete(key)) updateDock()
      if (out?.submittedAt) target.submittedAt = out.submittedAt
      return out
    })
    saving = job.catch(() => {})
    return job
  }
  const saveNow = (): Promise<unknown> => persistFeedback(false).catch(() => {}) // the dock says so, and it is tried again
  const retry = (): Promise<unknown> =>
    (saving = saving.then(async () => {
      for (const [key, args] of [...unsaved]) {
        if (
          await call('loupe_save_feedback', args as unknown as Record<string, unknown>).then(
            () => true,
            () => false,
          )
        ) {
          unsaved.delete(key)
        }
      }
      updateDock()
    }))
  setInterval(() => {
    if (unsaved.size && !saveTimer) retry()
  }, 3000)
  for (const type of ['pointerdown', 'keydown', 'input'] as const) {
    addEventListener(
      type,
      () => {
        hand = Date.now()
      },
      true,
    )
  }
  // A redraw between press and release would lose the click: what was loaded waits for the release.
  let release: (() => void) | null = null
  let released: Promise<void> = Promise.resolve()
  const letGo = (): void => {
    setTimeout(() => {
      release?.()
      release = null
    })
  }
  addEventListener(
    'pointerdown',
    () => {
      if (!release) {
        released = new Promise<void>((r) => {
          release = r
        })
        setTimeout(() => release?.(), 3000)
      }
    },
    true,
  ) // a menu can swallow the release
  for (const type of ['pointerup', 'pointercancel', 'dragend', 'blur'] as const) {
    addEventListener(
      type,
      (e) => {
        if (type !== 'blur' || e.target === window) letGo()
      },
      true,
    )
  }
  const flush = (): Promise<unknown> => (saveTimer ? saveNow() : unsaved.size ? retry() : saving)
  const scheduleSave = (): void => {
    edits++
    state.dirty = true
    state.undo = null
    updateDock()
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveNow, 300)
  }
  addEventListener('pagehide', () => {
    if (saveTimer) saveNow()
  })

  // Orca caps one answer at 1 MiB, so there images come in slices, when first shown.
  const pictures = new Map<string, Promise<string>>()
  const pictureUrl = (pic: PictureRef): Promise<string> => {
    if (pic.dataUrl) return Promise.resolve(pic.dataUrl)
    const key = state.root + '|' + pic.path + '@' + pic.v
    if (!pictures.has(key)) {
      const root = state.root
      const load = (async () => {
        const parts: string[] = []
        let mime = 'image/png'
        for (let offset: number | null = 0; offset !== null; ) {
          const slice: ImageSlice = await call<ImageSlice>('loupe_get_image', { root, path: pic.path, offset })
          mime = slice.mime
          parts.push(slice.data)
          offset = slice.next
        }
        return 'data:' + mime + ';base64,' + parts.join('')
      })()
      load.catch(() => pictures.delete(key))
      pictures.set(key, load)
      if (pictures.size > 24) {
        const firstKey = pictures.keys().next().value
        if (firstKey !== undefined) pictures.delete(firstKey)
      }
    }
    return pictures.get(key)!
  }
  const showPicture = (
    img: HTMLImageElement,
    pic: PictureRef,
    onFail?: (e: unknown) => void,
    still: () => boolean = () => true,
  ): Promise<void> =>
    pictureUrl(pic).then(
      (url) => {
        if (still()) img.src = url
      },
      (e) => onFail?.(e),
    )

  // ------------------------------------------------------------------ words
  const SEVERITY: ReadonlyArray<readonly [Severity, string]> = [
    ['high', 'High'],
    ['medium', 'Medium'],
    ['low', 'Low'],
  ]
  const AXIS: Record<Axis, string> = {
    layout: 'Layout',
    typography: 'Typography',
    colour: 'Colour',
    responsive: 'Responsive',
    intent: 'Intent',
    complexity: 'Complexity',
    dead: 'Broken',
    system: 'Design system',
    a11y: 'Accessibility',
  }
  const STAGE: Record<string, string> = {
    onboard: 'Setting up',
    discover: 'Discovering',
    review: 'Capturing',
    critique: 'Critiquing',
    summary: 'Your turn',
    elicit: 'Your turn',
    fix: 'Fixing',
    handoff: 'Handing off',
    done: 'Done',
  }
  const STEP: Record<string, string> = {
    onboard: 'Set up',
    discover: 'Find the screens',
    review: 'Take screenshots',
    critique: 'Look for problems',
    summary: 'Sum up',
    elicit: 'Your answers',
    fix: 'Make the change',
    handoff: 'Write the handoff',
  }
  const MODE = (m?: string): string => (m ? m[0].toUpperCase() + m.slice(1) : 'Run')
  /** A reference saved under its folder name still gets a readable one. */
  const refName = (r: ReferencePayload): string => {
    const n = r.name === r.slug || !r.name ? r.slug.replace(/[-_]+/g, ' ') : r.name
    return n[0].toUpperCase() + n.slice(1)
  }
  const dayOf = (id: string): string => {
    const m = /^(\d{4})(\d\d)(\d\d)/.exec(id)
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''
  }
  /** A size in words: “Phone 390”. A desktop panel's narrow sizes are no phone. */
  const sizeName = (v: unknown): string => {
    const m = /^(After )?(\d+)(?:x\d+)?(.*)$/.exec(String(v ?? ''))
    if (!m || state.payload?.run?.meta?.viewports?.touch === false) return String(v ?? '')
    const width = Number(m[2])
    return (
      (m[1] ?? '') +
      (width < 600 ? 'Phone ' : width < 1024 ? 'Tablet ' : 'Desktop ') +
      m[2] +
      String(m[3]).replace(/^-s(\d+)$/, (_, n) => (n === '1' ? ', scrolled' : ', scrolled ' + n))
    )
  }
  const commas = (...parts: Array<string | null | undefined | false>): string => parts.filter(Boolean).join(', ')
  const icon = (d: string, size = 14): SVGSVGElement => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true' })) {
      s.setAttribute(k, String(v))
    }
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    p.setAttribute('d', d)
    s.append(p)
    return s
  }
  const CHECK = 'M3 8.5l3.2 3.2L13 5'
  const CROSS = 'M4 4l8 8M12 4l-8 8'
  const MARK =
    'M121 108H220a9 9 0 0 1 4 17C208 131 200 142 200 162V350q0 22 22 22H266A75 75 0 1 1 323 399H121a9 9 0 0 1-4-17C134 376 142 365 142 345V162C142 142 134 131 117 125a9 9 0 0 1 4-17ZM323 276.5a47.5 47.5 0 1 0 0 95 47.5 47.5 0 0 0 0-95Z'
  const OUT = 'M6 3.5h6.5V10M12.5 3.5l-8.5 8.5'
  const BOOK =
    'M8 4.2C6.6 3.2 4.7 2.9 2.5 3v9.2c2.2-.1 4.1.2 5.5 1.2 1.4-1 3.3-1.3 5.5-1.2V3c-2.2-.1-4.1.2-5.5 1.2zM8 4.2v9.2'
  const GRID = 'M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z'
  const PEN = 'M3 13l.7-3L11 2.7a1.4 1.4 0 0 1 2 0l.3.3a1.4 1.4 0 0 1 0 2L6 12.3z'

  const LIVE = ['onboard', 'discover', 'review', 'critique', 'fix', 'handoff']
  const FULL = 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10'
  const LENS = 'M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4zM11 11l3.6 3.6'

  // ------------------------------------------------------------------ what is shown
  const findings = (): ClientFinding[] => state.payload?.run?.findings ?? []
  const shown = (): ClientScreen[] => (state.payload?.run?.screens ?? []).filter((x) => x.images?.length)
  /** Findings in the order they are listed. */
  const ordered = (): ClientFinding[] => {
    const known: string[] = SEVERITY.map(([s]) => s)
    return known
      .concat('other')
      .flatMap((s) => findings().filter((f) => (known.includes(f.severity) ? f.severity : 'other') === s))
  }
  /** Where the run is, from its own plan: a step that is done is no longer under way. */
  const progress = (
    run: ClientRun,
  ): { steps: Array<ClientRunStep & { name: string }>; stage: string; label: string; live: boolean; note?: string } => {
    const steps = (Array.isArray(run?.meta?.steps) ? run.meta.steps : [])
      .map((s) => ({ ...s, name: s?.name ?? s?.id ?? '' }))
      .filter((s) => Boolean(STEP[s.name]))
    const stage = run?.meta?.stage ?? ''
    const isOver = (s: ClientRunStep) => s.status === 'done' || s.status === 'skipped'
    if (stage === 'done' || (steps.length && steps.every(isOver))) {
      return run.findings.some((f) => !verdict(f.id) && (!f.status || f.status === 'open'))
        ? { steps, stage: 'summary', label: STAGE.summary, live: false }
        : { steps, stage: 'done', label: STAGE.done, live: false }
    }
    const mine = steps.find((s) => s.name === stage)
    const ended = Boolean(mine && isOver(mine))
    if (ended && stage === 'fix') return { steps, stage: 'fixed', label: 'Fixed', live: false }
    if (ended && ['critique', 'summary', 'elicit'].includes(stage) && run.findings.length) {
      return { steps, stage: 'summary', label: STAGE.summary, live: false }
    }
    return { steps, stage, label: STAGE[stage] ?? '', live: LIVE.includes(stage), note: mine?.note }
  }
  const verdict = (id: string): VerdictDecision | undefined => fb.verdicts[id]?.decision
  const current = (): CurrentView | null => {
    const screen = shown().find((x) => x.id === state.screenId) ?? shown()[0]
    return screen ? { screen, img: screen.images.find((x) => x.rel === state.imageRel) ?? screen.images[0] } : null
  }
  /** “Settings › Team members” is “Team members” where room is short. */
  const short = (x: { name?: string; id?: string } | null | undefined): string =>
    (x?.name || x?.id || '').split('›').pop()!.trim()
  const isAfter = (im: ClientImage | null | undefined): boolean => /^After /.test(im?.label ?? '')
  /** The same screen and size before or after the fix. */
  const pairOf = ({ screen, img }: CurrentView): ClientImage | undefined =>
    screen.images.find((x) => isAfter(x) !== isAfter(img) && String(x.viewport) === String(img.viewport))
  /** The part of a box that is on its picture: an element can run past the captured page. */
  const inside = <T extends { x?: number; y?: number; w?: number; h?: number }>(
    b: T | null | undefined,
    im: ClientImage,
  ): (T & MarkBox) | null => {
    if (!b || !im.w || !im.h || b.x === undefined || b.y === undefined || b.w === undefined || b.h === undefined) return null
    const x = Math.max(0, b.x)
    const y = Math.max(0, b.y)
    const w = Math.min(im.w, b.x + b.w) - x
    const h = Math.min(im.h, b.y + b.h) - y
    return w > 0 && h > 0 ? { ...b, x, y, w, h } : null
  }
  const sizesOf = (f: ClientFinding): string | undefined =>
    f.alsoAt?.length
      ? [f.viewport, ...f.alsoAt].map((v) => String(v).split('x')[0]).join(', ')
      : f.viewport
        ? sizeName(String(f.viewport).split('x')[0])
        : undefined
  /** Where a finding is outlined: its own viewport first; else just its screen. */
  const locate = (f: ClientFinding): [ClientScreen, ClientImage] | null => {
    const hits: Array<[ClientScreen, ClientImage]> = shown().flatMap((x) =>
      x.images.filter((im) => im.boxes?.some((b) => b.id === f.id)).map((im): [ClientScreen, ClientImage] => [x, im]),
    )
    const own = shown().find((x) => x.id === f.screen)
    // Images are named by width ("390"), findings by size ("390x844").
    const at = (im: ClientImage) => im.viewport === String(f.viewport) || im.viewport === String(f.viewport).split('x')[0]
    // Outlined at several sizes: stay on the one being looked at.
    return (
      hits.find(([, im]) => im.rel === state.imageRel) ??
      hits.find(([x, im]) => x.id === f.screen && at(im)) ??
      hits[0] ??
      (own ? [own, own.images.find(at) ?? own.images[0]] : null)
    )
  }
  /** Open one finding or mark, and bring its place on the screenshot into view. */
  const select = (id: string): void => {
    state.sel = id
    const mark = fb.marks.find((m) => m.id === id)
    const f = findings().find((x) => x.id === id)
    const at = mark
      ? shown()
          .flatMap((x) => x.images.map((im): [ClientScreen, ClientImage] => [x, im]))
          .find(([, im]) => im.rel === mark.image)
      : f && locate(f)
    if (at) {
      state.screenId = at[0].id
      state.imageRel = at[1].rel
    }
    view.mode = 'focus'
  }

  // ------------------------------------------------------------------ the stage
  const stage = $req<HTMLElement>('#stage')
  const sheet = $req<HTMLElement>('.sheet')
  const picture = $req<HTMLImageElement>('.sheet img')
  const view: StageView = { mode: 'focus', key: null, z: 1, x: 0, y: 0, base: 1 }
  const focusBox = (): MarkBox | null => {
    const c = current()
    if (!c) return null
    const mark = fb.marks.find((m) => m.id === state.sel && m.image === c.img.rel)
    // After a fix the same place stays in view, to compare.
    const boxes = c.img.boxes?.some((b) => b.id === state.sel) || !isAfter(c.img) ? c.img.boxes : pairOf(c)?.boxes
    return inside(mark?.box ?? boxes?.find((b) => b.id === state.sel), c.img)
  }
  function place(still = false): void {
    const c = current()
    if (!c || stage.hidden) return
    const W = stage.clientWidth
    if (!matchMedia('(min-width:640px)').matches) {
      /* one height for every picture, so the list never jumps */
      stage.style.height = document.body.classList.contains('drawing')
        ? ''
        : Math.round(Math.max(120, Math.min(Math.max(W * 0.62, 190), innerHeight * 0.4, innerHeight - 450))) + 'px'
    }
    if (!c.img.w || !c.img.h || view.shown !== view.key) return
    const { w: nw, h: nh } = c.img
    const H = stage.clientHeight
    const base = Math.min(W / nw, H / nh)
    const box = view.mode === 'focus' ? focusBox() : null
    if (view.mode !== 'free') view.z = 1
    let cx = nw / 2
    let cy = nh / 2
    if (box) {
      // Enough around it to recognise the place, never much past its real size.
      // After a fix it may have moved: show more of the neighbourhood.
      const wide = isAfter(c.img) && !fb.marks.some((m) => m.id === state.sel) ? 2.5 : 1
      const need = Math.min(W / Math.max(box.w * 1.5, 260 * wide), H / Math.max(box.h * 1.8, 120 * wide))
      // Never too small to read; what doesn't fit then shows its start.
      const scale = Math.max(base, 0.5, Math.min(need, 1.25))
      view.z = scale / base
      cx = box.w * scale > W - 24 ? box.x + (W / 2 - 12) / scale : box.x + box.w / 2
      cy = box.h * scale > H - 24 ? box.y + (H / 2 - 12) / scale : box.y + box.h / 2
    }
    const w = nw * base * view.z
    const h = nh * base * view.z
    if (view.mode !== 'free') {
      view.x = W / 2 - cx * base * view.z
      view.y = H / 2 - cy * base * view.z
    }
    view.x = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, view.x))
    view.y = h <= H ? (matchMedia('(min-width:640px)').matches ? 0 : (H - h) / 2) : Math.min(0, Math.max(H - h, view.y))
    view.base = base
    sheet.classList.toggle('still', still)
    sheet.style.cssText = `width:${nw * base}px;height:${nh * base}px;--z:${view.z};transform:translate(${view.x}px,${view.y}px) scale(${view.z})`
    stage.classList.toggle('near', view.z > 1.01)
  }
  function drawMarks(): void {
    const c = current()
    if (view.shown !== view.key) return
    sheet.querySelectorAll('.mk,.um').forEach((n) => n.remove())
    if (!c?.img.w || !c.img.h) return
    const imgW = c.img.w
    const imgH = c.img.h
    const pct = (b: MarkBox) =>
      `left:${(b.x / imgW) * 100}%;top:${(b.y / imgH) * 100}%;width:${(b.w / imgW) * 100}%;height:${(b.h / imgH) * 100}%`
    for (const b of (c.img.boxes ?? []).map((x) => inside(x, c.img)).filter((x): x is ClientImageBox => x !== null)) {
      const f = findings().find((x) => x.id === b.id)
      const sev = f && SEVERITY.some(([s]) => s === f.severity) ? `;--sev:var(--${f.severity})` : ''
      sheet.append(
        el('span', {
          class: 'mk' + (c.img.clean ? ' thin' : '') + (b.id === state.sel && view.mode === 'focus' ? ' on' : ''),
          title: [b.id, f?.title].filter(Boolean).join(': '),
          'data-id': b.id,
          style: pct(b) + sev,
        }),
      )
    }
    for (const m of fb.marks.filter((x) => x.image === c.img.rel)) {
      sheet.append(
        el(
          'span',
          { class: 'um' + (m.id === state.sel ? ' on' : ''), title: m.id + ' — ' + m.note, 'data-id': m.id, style: pct(m.box) },
          el('b', { text: m.id }),
        ),
      )
    }
  }
  function renderStage(): void {
    const c = current()
    stage.hidden = $req<HTMLElement>('#tools').hidden = !c
    $req('#work').classList.toggle('plain', !c)
    if (!c) {
      view.key = view.shown = null
      return
    }
    const { screen, img } = c
    const key = state.root + '|' + (img.path ?? img.rel) + '@' + (img.v ?? '')
    const msg = $req<HTMLElement>('.msg', stage)
    if (view.key !== key) {
      view.key = key
      // The last picture stays until this one is there; only a slow one says it is loading.
      const wait = () => {
        if (view.key !== key || view.shown === key) return
        picture.style.visibility = 'hidden'
        sheet.querySelectorAll('.mk,.um').forEach((n) => n.remove())
        msg.hidden = false
        msg.textContent = 'Loading screenshot…'
      }
      if (view.shown) setTimeout(wait, 400)
      else wait()
      picture.alt = commas(screen.name || screen.id, img.label)
      showPicture(
        picture,
        img,
        (e) => {
          wait()
          if (view.key === key) {
            msg.textContent = 'This screenshot could not be loaded: ' + String((e as { message?: unknown })?.message ?? e)
          }
        },
        () => view.key === key,
      )
      picture.onload = () => {
        if (view.key !== key) return
        view.shown = key
        img.w = picture.naturalWidth
        img.h = picture.naturalHeight
        msg.hidden = true
        picture.style.visibility = ''
        place(true)
        drawMarks()
      }
    } else if (view.shown === key && !msg.hidden && picture.complete && img.w) msg.hidden = true
    if (view.shown === key && !img.w && picture.complete && picture.naturalWidth && picture.style.visibility === '') {
      img.w = picture.naturalWidth
      img.h = picture.naturalHeight
    }
    place()
    drawMarks()

    const drawing = document.body.classList.contains('drawing')
    const go = (scr: string, rel: string) => {
      state.screenId = scr
      state.imageRel = rel
    }
    const screens = shown()
    const pair = pairOf(c)
    const base = isAfter(img) && pair ? pair : img
    const option = (x: ClientScreen, im: ClientImage) =>
      el('option', {
        value: x.id + '|' + im.rel,
        title: x.name || x.id,
        text: commas(sizeName(im.label || im.viewport), screens.length > 1 ? short(x) : null),
      })
    const wide = (im: ClientImage) => parseInt(String(im.viewport)) || 0
    const picks = screens.flatMap((x) =>
      [...x.images]
        .sort((a, b) => wide(b) - wide(a))
        .filter((im) => !isAfter(im) || !pairOf({ screen: x, img: im }))
        .map((im) => option(x, im)),
    )
    const selectEl = el(
      'select',
      {
        'aria-label': 'Screenshot',
        'data-k': 'picker',
        onchange: (e: Event) => {
          const [scr, ...rel] = (e.target as HTMLSelectElement).value.split('|')
          go(scr, rel.join('|'))
          // The open finding stays open on every size it is outlined at.
          if (current()?.img.boxes?.some((b) => b.id === state.sel)) view.mode = 'focus'
          else {
            state.sel = null
            view.mode = 'whole'
          }
          render()
        },
      },
      ...picks,
    )
    selectEl.value = screen.id + '|' + base.rel
    const toolsChildren: ChildNodeLike[] = drawing
      ? [
          el('span', { class: 'hint', text: 'Drag or press' }),
          ((t: string) =>
            el(
              'button',
              {
                type: 'button',
                class: 'tool',
                'data-k': 'zoom',
                title: t,
                'aria-label': t,
                onclick: () => {
                  zoomAt()
                  render()
                },
              },
              icon(view.z > 1.01 ? FULL : LENS),
              el('span', { text: t }),
            ))(view.z > 1.01 ? 'Whole page' : 'Zoom in'),
        ]
      : [
          selectEl,
          pair
            ? el('button', {
                type: 'button',
                class: 'pick',
                'data-k': 'after',
                title: 'Compare with the fixed version (C)',
                'aria-pressed': String(isAfter(img)),
                text: 'After',
                onclick: () => {
                  go(screen.id, pair.rel)
                  render()
                },
              })
            : null,
          el('span', { class: 'gap' }),
        ]
    $req('#tools').replaceChildren(
      ...toolsChildren.filter((x): x is Node | string => x !== null && x !== undefined && x !== false),
      el(
        'button',
        {
          type: 'button',
          class: 'tool',
          'data-k': 'annotate',
          'aria-pressed': String(drawing),
          title: drawing ? 'Stop (Esc)' : 'Draw a note on the screenshot (A)',
          'aria-label': drawing ? 'Done' : 'Annotate',
          onclick: () => draw(!drawing),
        },
        icon(drawing ? CHECK : PEN),
        el('span', { text: drawing ? 'Done' : 'Annotate' }),
      ),
    )
  }
  const draw = (on: boolean): void => {
    mind()
    document.body.classList.toggle('drawing', on)
    render()
    stage.focus({ preventScroll: true })
  }
  /** Zoom to a point of the stage, or back out to the whole picture. */
  const zoomAt = (x = stage.clientWidth / 2, y = stage.clientHeight / 2): void => {
    if (view.z > 1.01) view.mode = 'whole'
    else {
      const ix = (x - view.x) / view.base
      const iy = (y - view.y) / view.base
      view.mode = 'free'
      view.z = Math.max(2, 1 / view.base)
      view.x = stage.clientWidth / 2 - ix * view.base * view.z
      view.y = stage.clientHeight / 2 - iy * view.base * view.z
    }
    place()
    drawMarks()
  }
  const pan = (dx: number, dy: number): boolean => {
    if (view.z <= 1.01) return false
    view.mode = 'free'
    view.x += dx
    view.y += dy
    place(true)
    return true
  }
  /** A box for a press: the outlined element under it, else a piece of the page around it. */
  const boxAt = (c: CurrentView, x: number, y: number): MarkBox => {
    const hit = (c.img.boxes ?? [])
      .map((b) => inside(b, c.img))
      .filter((b): b is ClientImageBox => b !== null && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
      .sort((a, b) => a.w * a.h - b.w * b.h)[0]
    const fallback = inside({ x: x - 80, y: y - 48, w: 160, h: 96 }, c.img)
    const { x: bx, y: by, w, h } = hit ?? fallback ?? { x: 0, y: 0, w: 160, h: 96 }
    return { x: Math.round(bx), y: Math.round(by), w: Math.round(w), h: Math.round(h) }
  }
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && pan(-e.deltaX, -e.deltaY)) e.preventDefault()
    },
    { passive: false },
  )
  stage.addEventListener('keydown', (e) => {
    const c = current()
    const panMap: Record<string, [number, number]> = {
      ArrowLeft: [60, 0],
      ArrowRight: [-60, 0],
      ArrowUp: [0, 60],
      ArrowDown: [0, -60],
    }
    const by = panMap[e.key]
    if (e.ctrlKey || e.metaKey || e.altKey || !c?.img.w) return
    if (by) {
      if (pan(...by)) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (!document.body.classList.contains('drawing')) {
      zoomAt()
      return
    }
    const k = view.base * view.z
    askNote(c.screen, c.img, boxAt(c, (stage.clientWidth / 2 - view.x) / k, (stage.clientHeight / 2 - view.y) / k))
  })

  // Drag: a box while annotating, else pan. Press: a finding, or zoom there and back.
  let drag: DragState | null = null
  stage.addEventListener('pointerdown', (e) => {
    const c = current()
    if (e.button || !c?.img.w) return
    e.preventDefault()
    stage.setPointerCapture(e.pointerId)
    const drawing = document.body.classList.contains('drawing')
    drag = {
      sx: e.clientX,
      sy: e.clientY,
      x: view.x,
      y: view.y,
      id: (e.target as HTMLElement | null)?.dataset?.id,
      drawing,
      c,
      r: picture.getBoundingClientRect(),
      moved: false,
      box: null,
    }
    if (drawing) sheet.append((drag.draft = el('span', { class: 'um on' })))
  })
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return
    const { sx, sy, r, c } = drag
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 4) drag.moved = true
    if (!drag.moved) return
    if (!drag.drawing) {
      if (view.z <= 1.01) return
      view.mode = 'free'
      view.x = drag.x + e.clientX - sx
      view.y = drag.y + e.clientY - sy
      place(true)
      return
    }
    const imgW = c.img.w ?? 1
    const imgH = c.img.h ?? 1
    const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
    const px = (v: number) => ((cl(v, r.left, r.right) - r.left) / r.width) * imgW
    const py = (v: number) => ((cl(v, r.top, r.bottom) - r.top) / r.height) * imgH
    const x = Math.min(px(sx), px(e.clientX))
    const y = Math.min(py(sy), py(e.clientY))
    drag.box = {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(Math.max(px(sx), px(e.clientX)) - x),
      h: Math.round(Math.max(py(sy), py(e.clientY)) - y),
    }
    const b = drag.box
    if (drag.draft) {
      drag.draft.style.cssText = `left:${(b.x / imgW) * 100}%;top:${(b.y / imgH) * 100}%;width:${(b.w / imgW) * 100}%;height:${(b.h / imgH) * 100}%`
    }
  })
  stage.addEventListener('pointercancel', () => {
    drag?.draft?.remove()
    drag = null
  })
  stage.addEventListener('pointerup', (e) => {
    if (!drag) return
    const d = drag
    drag = null
    if (d.drawing) {
      // The box stays while its note is written; closing the dialog redraws the marks.
      const imgW = d.c.img.w ?? 1
      const imgH = d.c.img.h ?? 1
      const box =
        d.box && d.box.w > 12 && d.box.h > 12
          ? d.box
          : boxAt(
              d.c,
              Math.max(0, Math.min(1, (d.sx - d.r.left) / d.r.width)) * imgW,
              Math.max(0, Math.min(1, (d.sy - d.r.top) / d.r.height)) * imgH,
            )
      d.draft?.remove()
      askNote(d.c.screen, d.c.img, box)
      return
    }
    if (d.moved) return
    if (d.id && d.id !== state.sel) {
      select(d.id)
      render()
      reveal()
      return
    }
    const at = stage.getBoundingClientRect()
    zoomAt(e.clientX - at.left, e.clientY - at.top)
  })
  new ResizeObserver(() => place(true)).observe(stage)
  addEventListener('resize', () => {
    place(true)
    reveal()
  })

  // ------------------------------------------------------------------ dialogs
  const dialog = (title: string, ...kids: ChildNodeLike[]): HTMLDialogElement => {
    const box: HTMLDialogElement = el(
      'dialog',
      {
        class: 'pop',
        'aria-label': title,
        oncancel: (e: Event) => {
          e.preventDefault()
          box.remove()
        },
        onclose: () => {
          box.remove()
        },
        onclick: (e: MouseEvent) => {
          if (e.target !== box) return
          const r = box.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.remove()
        },
        onkeydown: (e: KeyboardEvent) => {
          e.stopPropagation()
          if (e.key === 'Escape') {
            e.preventDefault()
            box.remove()
          }
        },
      },
      el(
        'div',
        { class: 'head' },
        el('h2', { text: title }),
        el(
          'button',
          {
            type: 'button',
            class: 'close',
            title: 'Close',
            'aria-label': 'Close ' + title,
            onclick: () => box.remove(),
          },
          icon(CROSS, 16),
        ),
      ),
      ...kids,
    )
    const off = box.remove.bind(box)
    const back = document.activeElement as HTMLElement | null
    const from = back?.dataset?.k
    box.remove = () => {
      off()
      drawMarks()
      ;(from ? $<HTMLElement>('[data-k="' + CSS.escape(from) + '"]') : back)?.focus({ preventScroll: true })
    }
    document.body.append(box)
    box.showModal()
    return box
  }
  const drafts: Record<string, string> = {} // words of a note that was closed before it was saved, by its id; '' is the new one
  const ASK: Record<MarkKind, string> = {
    issue: 'What is wrong here?',
    idea: 'What would be better?',
    keep: 'What should stay as it is?',
  }
  function askNote(screen: ClientScreen, img: ClientImage, box: MarkBox, old: UserMark | null = null): void {
    const key = old ? state.root + '|' + state.runId + '|' + old.id : ''
    let kind: MarkKind = old && old.kind in ASK ? old.kind : 'issue'
    const hint = el('p', { class: 'hint', id: 'noteHint', role: 'alert' })
    const ta = el('textarea', {
      class: 'field',
      'aria-label': 'Note',
      'aria-describedby': 'noteHint',
      placeholder: ASK[kind],
      maxlength: 2000,
      oninput: () => {
        drafts[key] = ta.value
        hint.textContent = ''
      },
    })
    ta.value = drafts[key] ?? old?.note ?? ''
    const save = () => {
      const note = ta.value.trim()
      if (!note) {
        hint.textContent = 'Write a note first'
        ta.focus()
        return
      }
      delete drafts[key]
      if (old) {
        const before = fb.marks
        fb.marks = fb.marks.map((m) => (m.id === old.id ? { ...m, kind, note, at: new Date().toISOString() } : m))
        scheduleSave()
        state.undo = () => {
          fb.marks = before
        }
        render()
        pop.remove()
        return
      }
      const n = fb.marks.reduce((acc, x) => Math.max(acc, Number(String(x.id).slice(1)) || 0), 0) + 1
      fb.marks.push({
        id: 'U' + n,
        screen: screen.id,
        viewport: img.viewport,
        image: img.rel,
        box,
        kind,
        note,
        at: new Date().toISOString(),
      })
      pop.remove()
      document.body.classList.remove('drawing')
      scheduleSave()
      // Taken back, its words wait for the next one.
      state.undo = () => {
        fb.marks = fb.marks.filter((m) => m.id !== 'U' + n)
        drafts[''] = note
        if (state.sel === 'U' + n) {
          state.sel = null
          view.mode = 'whole'
        }
      }
      select('U' + n)
      render()
      reveal()
    }
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
    })
    const kindOptions: ReadonlyArray<readonly [MarkKind, string]> = [
      ['issue', 'Issue'],
      ['idea', 'Idea'],
      ['keep', 'Keep as is'],
    ]
    const pop = dialog(
      (old ? 'Edit ' + old.id + ' on ' : 'Note on ') + [short(screen), sizeName(img.label || img.viewport)].filter(Boolean).join(', '),
      ta,
      hint,
      el(
        'div',
        {
          class: 'kinds',
          role: 'radiogroup',
          'aria-label': 'Kind',
          onkeydown: (e: KeyboardEvent) => {
            const stepMap: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
            const step = stepMap[e.key]
            const all = [...(e.currentTarget as HTMLElement).children] as HTMLElement[]
            if (step) {
              e.preventDefault()
              const b = all.at((all.indexOf(e.target as HTMLElement) + step) % all.length)
              if (b) {
                b.focus()
                b.click()
              }
            }
          },
        },
        ...kindOptions.map(([k, t]) =>
          el('button', {
            type: 'button',
            class: 'pick',
            role: 'radio',
            tabindex: k === kind ? 0 : -1,
            'aria-checked': String(k === kind),
            text: t,
            onclick: (e: MouseEvent) => {
              kind = k
              ta.placeholder = ASK[k]
              pop.querySelectorAll<HTMLButtonElement>('.kinds button').forEach((b) => {
                b.setAttribute('aria-checked', String(b === e.target))
                b.tabIndex = b === e.target ? 0 : -1
              })
            },
          }),
        ),
      ),
      el(
        'div',
        { class: 'acts end' },
        el('button', {
          type: 'button',
          class: 'btn',
          text: 'Cancel',
          onclick: () => {
            delete drafts[key]
            pop.remove()
          },
        }),
        el('button', {
          type: 'button',
          class: 'btn go',
          title: (old ? 'Save' : 'Add note') + ' (Ctrl Enter)',
          text: old ? 'Save' : 'Add note',
          onclick: save,
        }),
      ),
    )
    // What the note is about stays outlined; in a wide pane the note opens beside it.
    drawMarks()
    const imgW = img.w ?? 1
    const imgH = img.h ?? 1
    const mine = el('span', {
      class: 'um on',
      style: `left:${(box.x / imgW) * 100}%;top:${(box.y / imgH) * 100}%;width:${(box.w / imgW) * 100}%;height:${(box.h / imgH) * 100}%`,
    })
    sheet.append(mine)
    if (innerWidth >= 640) {
      const r = mine.getBoundingClientRect()
      const h = pop.offsetHeight
      const w = Math.min(360, innerWidth - 24)
      const top =
        r.bottom + 8 + h < innerHeight - 12 ? r.bottom + 8 : r.top - 8 - h > 12 ? r.top - 8 - h : innerHeight - 12 - h
      pop.style.cssText = `inset:${top}px auto auto ${Math.max(12, Math.min(innerWidth - 12 - w, r.left))}px;width:${w}px;margin:0`
    }
    ta.focus()
  }

  // ------------------------------------------------------------------ the list
  const nextOpen = (f: ClientFinding): ClientFinding | undefined => {
    const all = ordered()
    const i = all.findIndex((x) => x.id === f.id)
    return [...all.slice(i + 1), ...all.slice(0, i)].find((x) => !verdict(x.id))
  }
  const decide = (f: ClientFinding, decision: VerdictDecision, press?: MouseEvent): void => {
    const was = fb.verdicts[f.id]
    const top = press?.detail ? (press.currentTarget as HTMLElement).getBoundingClientRect().top : null
    if (was?.decision === decision) delete fb.verdicts[f.id]
    else fb.verdicts[f.id] = { decision, note: was?.note || '', at: new Date().toISOString() }
    scheduleSave()
    state.undo = () => {
      if (was) fb.verdicts[f.id] = was
      else delete fb.verdicts[f.id]
      select(f.id)
    }
    // Approving moves on to the next open one; denying stays, to say why.
    let next: ClientFinding | undefined
    if (decision === 'approve' && fb.verdicts[f.id]) {
      next = nextOpen(f)
      if (next) select(next.id)
    }
    render()
    if (next) {
      const again = $<HTMLElement>(`[data-k="approve:${CSS.escape(next.id)}"]`)
      // The next Approve comes to the pointer, when its finding still fits.
      if (again && top !== null) $req('#list').scrollTop += again.getBoundingClientRect().top - top
      reveal(top === null)
      again?.focus({ preventScroll: true })
    } else if (fb.verdicts[f.id]?.decision === 'deny') {
      const why = $<HTMLElement>(`[data-k="note:${CSS.escape(f.id)}"]`)
      if (why) {
        const overBottom = why.getBoundingClientRect().bottom + 12 - $req('#list').getBoundingClientRect().bottom
        if (overBottom > 0) $req('#list').scrollTop += overBottom
        why.focus({ preventScroll: true })
      }
    }
  }
  // One taller than the list shows its title, not its end.
  const reveal = (settle = true): void => {
    const r = $<HTMLElement>('.row.open')
    const list = $req<HTMLElement>('#list')
    r?.scrollIntoView({ block: r.offsetHeight > list.clientHeight - 40 ? 'start' : 'nearest' })
    if (!r || !settle) return
    // Rest between rows: one half hidden under the heading comes out, or goes, when the open one has room.
    const at = list.getBoundingClientRect()
    const top = at.top + 28
    const openRect = r.getBoundingClientRect()
    const cut = [...list.querySelectorAll('.row')]
      .map((x) => x.getBoundingClientRect())
      .find((b) => b.top < top - 1 && b.bottom > top + 1)
    if (!cut || cut.top === openRect.top) return
    if (openRect.bottom + top - cut.top <= at.bottom) list.scrollTop -= top - cut.top
    else if (openRect.top - (cut.bottom - top) >= top) list.scrollTop += cut.bottom - top
  }
  const drawn: { sel: string | null; cls: Record<string, string> } = { sel: null, cls: {} }
  const unfolded = new Set<string>() // finished groups the user opened again
  const row = (
    id: string,
    cls: string,
    sev: Severity | null,
    mark: SVGSVGElement | null,
    name: string,
    meta: string,
    body: () => ChildNodeLike[],
  ): HTMLLIElement => {
    const isOpen = state.sel === id
    // Move only what just changed, not on every redraw.
    const move = (isOpen && drawn.sel !== id ? ' fresh' : '') + (cls && cls !== 'mine' && drawn.cls[id] === '' ? ' decided' : '')
    drawn.cls[id] = cls
    return el(
      'li',
      {
        class: ('row ' + cls + (isOpen ? ' open' : '') + move).trim(),
        id: 'finding-' + id,
        style: sev ? '--sev:var(--' + sev + ')' : null,
      },
      el(
        'button',
        {
          type: 'button',
          'data-k': 'row:' + id,
          'aria-expanded': String(isOpen),
          onclick: () => {
            if (isOpen) {
              state.sel = null
              view.mode = 'whole'
            } else select(id)
            render()
            reveal()
          },
        },
        el('span', { class: 'state' }, mark),
        el('span', {}, el('span', { class: 'name', text: name }), meta ? el('span', { class: 'meta', text: meta }) : null),
        el('span', { class: 'num', text: id }),
      ),
      isOpen ? el('div', { class: 'body' }, ...body()) : null,
    )
  }
  /** Draw, and stand on this finding's row. */
  const goTo = (id: string): void => {
    render()
    reveal()
    $<HTMLElement>(`[data-k="row:${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  }
  const findingRow = (f: ClientFinding): HTMLLIElement => {
    const v = fb.verdicts[f.id]
    const many = new Set(findings().map((x) => x.screen)).size > 1
    const sizes = new Set(findings().map((x) => String(sizesOf(x)))).size > 1
    const status =
      f.status && !['open', 'approved', 'declined'].includes(f.status) ? f.status[0].toUpperCase() + f.status.slice(1) : null
    const sev: Severity | null = f.severity === 'high' || f.severity === 'medium' || f.severity === 'low' ? f.severity : null
    return row(
      f.id,
      v?.decision === 'approve' ? 'yes' : v?.decision === 'deny' ? 'no' : '',
      sev,
      v ? icon(v.decision === 'approve' ? CHECK : CROSS) : null,
      f.title || f.id,
      commas(
        status,
        [many ? short(state.payload?.run?.screens.find((s) => s.id === f.screen)) || f.screen : null, sizes ? sizesOf(f) : null]
          .filter(Boolean)
          .join(' '),
        state.sel === f.id ? (AXIS[f.axis] ?? f.axis) : null,
      ),
      () => [
        f.detail ? el('p', { class: 'why', text: f.detail }) : null,
        ...(f.fix ? [el('h3', { text: 'Fix' }), el('p', { text: f.fix })] : []),
        f.standard ? el('p', { class: 'meta', text: f.standard.name + (f.standard.says ? ': ' + f.standard.says : '') }) : null,
        el(
          'div',
          { class: 'acts answer' },
          el(
            'button',
            {
              type: 'button',
              class: 'btn ' + (v ? (v.decision === 'approve' ? 'chosen' : 'other') : 'go'),
              'data-k': 'approve:' + f.id,
              'data-v': 'approve',
              title: 'Approve (Y)',
              'aria-label': (v?.decision === 'approve' ? 'Approved ' : 'Approve ') + f.id + ': ' + f.title,
              onclick: (e: MouseEvent) => decide(f, 'approve', e),
            },
            v?.decision === 'approve' ? icon(CHECK) : null,
            v?.decision === 'approve' ? 'Approved' : 'Approve',
            v ? null : el('kbd', { 'aria-hidden': 'true', text: 'Y' }),
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'btn' + (v ? (v.decision === 'deny' ? ' chosen' : ' other') : ''),
              'data-k': 'deny:' + f.id,
              'data-v': 'deny',
              title: 'Deny (N)',
              'aria-label': (v?.decision === 'deny' ? 'Denied ' : 'Deny ') + f.id + ': ' + f.title,
              onclick: (e: MouseEvent) => decide(f, 'deny', e),
            },
            v?.decision === 'deny' ? icon(CROSS) : null,
            v?.decision === 'deny' ? 'Denied' : 'Deny',
            v ? null : el('kbd', { 'aria-hidden': 'true', text: 'N' }),
          ),
        ),
        v
          ? el('input', {
              class: 'field',
              type: 'text',
              maxlength: 2000,
              value: v.note || '',
              placeholder: v.decision === 'deny' ? 'Why? Enter for next' : 'Add a note',
              'aria-label': 'Note on ' + f.id,
              'data-k': 'note:' + f.id,
              oninput: (e: Event) => {
                fb.verdicts[f.id].note = (e.target as HTMLInputElement).value
                scheduleSave()
              },
              onkeydown: (e: KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== 'Escape') return
                // Enter goes on to the next open one; Escape back to this one, so the keys work again.
                e.preventDefault()
                e.stopPropagation()
                const to = (e.key === 'Enter' && nextOpen(f)) || f
                select(to.id)
                goTo(to.id)
              },
            })
          : null,
      ],
    )
  }
  const heading = (
    text: string,
    n: string | number | null,
    action?: ChildNodeLike,
    done?: boolean,
  ): HTMLHeadingElement =>
    el(
      'h2',
      { class: 'group' },
      done ? icon(CHECK) : null,
      text,
      n === null ? null : el('span', { class: 'n', text: String(n) }),
      action ?? null,
    )

  const ASKED = 'Inspect the UI with Loupe'
  /** The first step: said to Claude where the host can, else copied. */
  const askButton = (): HTMLButtonElement => {
    const says = !orca && Boolean(app?.getHostCapabilities()?.message)
    return el('button', {
      type: 'button',
      class: 'btn',
      'data-k': 'ask',
      text: says ? 'Ask Claude' : 'Copy the request',
      onclick: async (e: MouseEvent) => {
        const b = e.currentTarget as HTMLButtonElement
        try {
          if (says) await app!.sendMessage({ role: 'user', content: [{ type: 'text', text: ASKED }] })
          else {
            await navigator.clipboard.writeText(ASKED).catch(() => {
              const t = el('textarea', {})
              t.value = ASKED
              document.body.append(t)
              t.select()
              const ok = document.execCommand('copy')
              t.remove()
              b.focus()
              if (!ok) throw new Error('copying is blocked here')
            })
          }
          b.textContent = says ? 'Asked' : 'Copied'
        } catch (err: unknown) {
          toast('Could not: ' + String((err as { message?: unknown })?.message ?? err), 4000)
        }
      },
    })
  }
  /** Put these in, leaving every part that looks the same in place: one answer is not a new page. */
  const keep = (parent: Element, next: Array<Element | null | undefined | false>): void => {
    const items = next.filter((x): x is Element => Boolean(x))
    items.forEach((n, i) => {
      const old = parent.children[i]
      if (!old) parent.append(n)
      else if (old.isEqualNode(n)) return
      else if (old.matches('ul.rows') && n.matches('ul.rows')) keep(old, [...n.children])
      else old.replaceWith(n)
    })
    while (parent.children.length > items.length) parent.lastElementChild?.remove()
  }
  function renderList(): void {
    const list = $req('#list')
    const run = state.payload?.run
    if (!run) {
      list.replaceChildren(
        el(
          'div',
          { class: 'quiet' },
          el('h2', { text: 'No reviews yet' }),
          el('p', { text: 'Ask Claude to “inspect the UI with Loupe”. Screenshots and findings appear here as it works.' }),
          askButton(),
        ),
        ...projectRows('Other projects'),
        el('div', { class: 'preview', 'aria-hidden': 'true' }, ...[1, 2, 3].map(() => el('div', { class: 'ghost' }, el('i')))),
      )
      return
    }
    const out: Element[] = []
    if (fb.marks.length) {
      const kindLabels: Record<string, string> = { issue: 'Issue', idea: 'Idea', keep: 'Keep as is' }
      out.push(
        heading('Your notes', fb.marks.length),
        el(
          'ul',
          { class: 'rows' },
          ...fb.marks.map((m) =>
            row(m.id, 'mine', 'low', icon(PEN), m.note, commas(kindLabels[m.kind] ?? m.kind, sizeName(m.viewport)), () => [
              el(
                'div',
                { class: 'acts', style: 'margin-top:4px' },
                el('button', {
                  type: 'button',
                  class: 'btn',
                  'data-k': 'edit:' + m.id,
                  text: 'Edit note',
                  onclick: () => {
                    const at = shown()
                      .flatMap((x) => x.images.map((im): [ClientScreen, ClientImage] => [x, im]))
                      .find(([, im]) => im.rel === m.image)
                    if (!at?.[1].w) {
                      toast('Its screenshot is gone, so it can only be deleted', 3000)
                      return
                    }
                    askNote(at[0], at[1], m.box, fb.marks.find((x) => x.id === m.id) ?? m)
                  },
                }),
                el('button', {
                  type: 'button',
                  class: 'btn',
                  'data-k': 'delete:' + m.id,
                  text: 'Delete note',
                  onclick: () => {
                    const before = fb.marks
                    fb.marks = fb.marks.filter((x) => x.id !== m.id)
                    state.sel = null
                    scheduleSave()
                    state.undo = () => {
                      fb.marks = before
                    }
                    render()
                    $req<HTMLElement>('#undoBtn').focus({ preventScroll: true })
                  },
                }),
              ),
            ]),
          ),
        ),
      )
    }
    const all = ordered()
    const sevGroups: ReadonlyArray<readonly [Severity | null, string]> = [...SEVERITY, [null, 'Other']]
    for (const [sev, label] of sevGroups) {
      const items = all.filter((f) => (sev ? f.severity === sev : !SEVERITY.some(([s]) => s === f.severity)))
      if (!items.length) continue
      const left = items.filter((f) => !verdict(f.id))
      const k = state.runId + '|' + sev
      // A finished group of some length folds while others are left; at the end all of it shows, to look over before it is sent.
      const done =
        !left.length && items.length > 2 && all.some((f) => !verdict(f.id)) && !items.some((f) => f.id === state.sel)
      const folded = done && !unfolded.has(k)
      out.push(
        heading(
          label,
          left.length && left.length < items.length ? items.length - left.length + ' of ' + items.length : items.length,
          left.length > 1
            ? el('button', {
                type: 'button',
                'data-k': 'all:' + sev,
                'aria-label': 'Approve all ' + label.toLowerCase(),
                text: 'Approve all',
                onclick: () => {
                  const before = { ...fb.verdicts }
                  const undo = () => {
                    fb.verdicts = before
                  }
                  for (const f of ordered().filter(
                    (x) => !verdict(x.id) && (sev ? x.severity === sev : !SEVERITY.some(([s]) => s === x.severity)),
                  )) {
                    fb.verdicts[f.id] = { decision: 'approve', note: '', at: new Date().toISOString() }
                  }
                  const next = ordered().find((f) => !verdict(f.id))
                  if (next) select(next.id)
                  else {
                    state.sel = null
                    view.mode = 'whole'
                  }
                  scheduleSave()
                  state.undo = undo
                  render()
                  reveal()
                },
              })
            : done
              ? el('button', {
                  type: 'button',
                  'data-k': 'fold:' + sev,
                  'aria-expanded': String(!folded),
                  'aria-label': (folded ? 'Show ' : 'Hide ') + label.toLowerCase(),
                  text: folded ? 'Show' : 'Hide',
                  onclick: () => {
                    if (folded) unfolded.add(k)
                    else unfolded.delete(k)
                    render()
                  },
                })
              : null,
          !left.length,
        ),
        ...(folded ? [] : [el('ul', { class: 'rows' }, ...items.map(findingRow))]),
      )
    }
    const at = progress(run)
    if (!all.length && ['onboard', 'discover', 'review', 'critique'].includes(at.stage)) {
      out.push(
        el('p', {
          class: 'wait',
          role: 'status',
          text:
            at.stage === 'critique'
              ? 'Claude is looking for problems. You can already draw notes on the screenshots.'
              : 'Claude is taking screenshots. They appear here as they come in.',
        }),
        ...(at.steps.length ? [] : [1, 2, 3]).map(() => el('div', { class: 'ghost', 'aria-hidden': 'true' }, el('i'))),
      )
    } else if (!all.length && (at.stage === 'fixed' || (at.stage === 'done' && at.steps.some((s) => s.name === 'fix')))) {
      out.push(
        el('p', {
          class: 'wait',
          text: shown().some((x) => x.images.some(isAfter))
            ? 'The change is made. Before and After above shows it.'
            : 'The change is made.',
        }),
      )
    } else if (!all.length && at.stage === 'fix') {
      out.push(
        el('p', {
          class: 'wait',
          role: 'status',
          text: 'Claude is making the change. Before and after screenshots appear here.',
        }),
      )
    } else if (!all.length) {
      out.push(
        el(
          'div',
          { class: 'quiet' },
          el('p', {
            text: ['summary', 'elicit', 'handoff', 'done'].includes(at.stage)
              ? 'No findings. This one is clean.'
              : 'Findings appear here when the critique is done.',
          }),
        ),
      )
    }
    // Nothing to answer yet: the plan, and how far it is.
    if (!all.length && at.steps.length) {
      const statusText: Record<string, string> = { now: ', under way', done: ', done', skipped: ', skipped', next: ', to do' }
      out.push(
        el(
          'ol',
          { class: 'plan', 'aria-label': 'Steps' },
          ...at.steps.map((s) => {
            const now = at.live && s.name === at.stage
            const how = now
              ? 'now'
              : s.status === 'done' || (at.stage === 'done' && s.status !== 'skipped')
                ? 'done'
                : s.status === 'skipped'
                  ? 'skipped'
                  : 'next'
            return el(
              'li',
              { class: how, 'aria-current': now ? 'step' : null },
              el('span', { class: 'state' }, how === 'done' ? icon(CHECK) : null),
              el(
                'span',
                {},
                el('span', { class: 'name', text: STEP[s.name] }),
                el('span', { class: 'sr', text: statusText[how] }),
                s.note || how === 'skipped'
                  ? el('span', { class: 'meta', text: String(s.note || 'Skipped').replaceAll(' · ', ', ') })
                  : null,
              ),
            )
          }),
        ),
      )
    }
    const screens = run.screens ?? []
    const several = screens.length > 1
    const says = screens.flatMap((x) =>
      Object.entries(x.judged ?? {}).map(([size, text]): [string, string] => [
        commas(several ? short(x) : null, sizeName(size.split('x')[0])),
        text,
      ]),
    )
    const works = screens.flatMap((x) => x.works ?? [])
    if (says.length) {
      out.push(
        heading('At each size', null),
        el('div', { class: 'about' }, el('dl', {}, ...says.flatMap(([t, d]) => [el('dt', { text: t }), el('dd', { text: d })]))),
      )
    }
    if (works.length) {
      out.push(heading('What works', null), el('div', { class: 'about' }, el('ul', {}, ...works.map((t) => el('li', { text: t })))))
    }
    keep(list, out)
    drawn.sel = state.sel
  }

  // ------------------------------------------------------------------ runs, workspaces, references
  const open = (root: string | null, run: string | null): Promise<boolean | undefined> => {
    Object.assign(state, { undo: null, pickRoot: root, pickRun: run, screenId: null, imageRel: null, sel: null, menu: false, follow: true })
    return loadRun()
  }
  const line = (
    title: string,
    meta: string,
    on: boolean,
    go: () => unknown,
    stateBadge?: ChildNodeLike,
  ): HTMLButtonElement =>
    el(
      'button',
      { type: 'button', class: 'list-row' + (stateBadge ? ' has' : ''), 'aria-current': on ? 'true' : null, onclick: go },
      stateBadge ?? null,
      el('span', {}, el('span', { class: 'name', text: title }), el('span', { class: 'meta', text: meta })),
    )
  /** Does a review still need answers: open, part, or done. */
  const stateOf = (r: RunSummary): HTMLSpanElement => {
    const done = r.sent || (r.counts.total > 0 && r.decided === r.counts.total)
    return el('span', { class: 'state' + (done ? ' done' : r.decided ? ' part' : '') }, done ? icon(CHECK) : null)
  }
  /** The projects that have a review; empty when this is the only one. */
  const projectRows = (title: string): Element[] => {
    const list = (state.payload?.projects ?? []).filter((p) => p.active || p.runs)
    const rows = state.payload?.run ? list : list.filter((p) => !p.active)
    return rows.some((p) => !p.active)
      ? [
          heading(title, null),
          el(
            'div',
            { class: 'rows' },
            ...rows
              .filter((p) => !p.active)
              .map((p) => line(p.name, p.runs + (p.runs === 1 ? ' review' : ' reviews'), p.active, () => open(p.root, null))),
          ),
        ]
      : []
  }
  /** The booklet and the board need more room than a side panel: both open in the browser. */
  const openPage = async (b: HTMLElement, page: string, at?: string): Promise<void> => {
    if (b.getAttribute('aria-busy')) return
    const m = $('.meta', b)
    const was = m?.textContent ?? ''
    b.setAttribute('aria-busy', 'true')
    if (m) m.textContent = 'Opening…'
    try {
      await call('loupe_open_board', { root: state.root, page, ...(at ? { at } : {}) })
      toast('Opened in your browser')
    } catch (err: unknown) {
      toast(String((err as { message?: unknown })?.message || 'It did not open'), 5000)
    }
    b.removeAttribute('aria-busy')
    if (m) m.textContent = was
  }
  const opener = (page: string, path: string, name: string, meta: string, aria: string): HTMLButtonElement =>
    el(
      'button',
      {
        type: 'button',
        class: 'list-row out',
        'data-k': page === 'book' ? 'book' : 'board',
        'aria-label': aria + '. ' + meta,
        onclick: (e: MouseEvent) => openPage(e.currentTarget as HTMLElement, page),
      },
      el('span', { class: 'tile' }, icon(path, 16)),
      el('span', {}, el('span', { class: 'name', text: name }), el('span', { class: 'meta', text: meta })),
      icon(OUT),
    )
  const count = (n: number, one: string): string => n + ' ' + one + (n === 1 ? '' : 's')
  /** The booklet's screens where something is going on, else the first few. */
  const leaves = (book: BookSummary | null | undefined): HTMLButtonElement[] => {
    const list = book?.pages ?? []
    const says = (l: BookPageSummary): [string, string] =>
      l.marks
        ? [count(l.marks, 'mark'), 'you']
        : l.state === 'redrawn'
          ? ['To approve', 'you']
          : l.state === 'approved'
            ? ['Approved', 'way']
            : l.state === 'asked'
              ? ['Sent to be built', 'way']
              : l.state === 'building'
                ? ['Being built' + (l.progress ? ', ' + Math.round(l.progress * 100) + '%' : ''), 'way']
                : l.found
                  ? [count(l.found, 'finding'), 'you']
                  : l.state === 'built'
                    ? ['Built', '']
                    : ['', '']
    const busy = list.filter((l) => says(l)[1])
    const twice = (l: BookPageSummary) => list.some((x) => x !== l && x.name === l.name)
    return (busy.length ? busy.slice(0, 8) : list.slice(0, 5)).map((l) => {
      const [text, kind] = says(l)
      const name = twice(l) && l.group ? l.group + ' › ' + l.name : l.name
      return el(
        'button',
        {
          type: 'button',
          class: 'leaf',
          'data-k': 'leaf:' + l.page,
          title: 'Open in the booklet',
          onclick: (e: MouseEvent) => openPage(e.currentTarget as HTMLElement, 'book', l.page),
        },
        el('span', { class: 'name', text: name }),
        el('span', { class: 'meta ' + kind, text }),
      )
    })
  }
  /** Everything answered and nothing left to fix: the review is history, and the app is what counts. */
  const over = (run: ClientRun | null | undefined): boolean =>
    !run ||
    ((!run.findings?.length ||
      run.findings.every((f) => (f.status && !['open', 'approved'].includes(f.status)) || verdict(f.id) === 'deny')) &&
      !progress(run).live &&
      Boolean(run.findings?.length || progress(run).label === STAGE.done || progress(run).stage === 'fixed'))
  /** The whole app: to design in, to look at live, and where findings are open. */
  const appRows = (): Element[] => {
    const a = state.payload?.app
    const book = state.payload?.book
    if (!a && !book) return []
    return [
      heading('Your app', null),
      el(
        'div',
        { class: 'rows' },
        opener(
          'book',
          BOOK,
          'Booklet',
          book
            ? commas(
                count(book.screens, 'screen'),
                book.marks
                  ? count(book.marks, 'open mark')
                  : book.building
                    ? count(book.building, 'page') + ' being built'
                    : 'to mark and redraw',
              )
            : 'Not made yet',
          'Open the booklet in your browser',
        ),
        ...leaves(book),
        a
          ? opener(
              'app',
              GRID,
              'The whole app, live',
              a.reviewed + ' of ' + a.listed + ' screens reviewed, ' + count(a.open, 'open finding'),
              'Open the whole app in your browser',
            )
          : null,
      ),
      ...(a?.screens.length
        ? [
            heading('Where findings are open', null),
            el(
              'div',
              { class: 'rows' },
              ...a.screens.map((s) => {
                const r = line(s.name, count(s.open, 'open finding'), false, () => {
                  if (s.run === state.runId) {
                    state.menu = false
                    render()
                  } else open(state.root, s.run)
                })
                r.dataset.app = s.id
                return r
              }),
            ),
          ]
        : []),
    ]
  }
  /** The project's home, in the order things are wanted: go on, the app, what was before, what was learned, elsewhere. */
  function renderSheet(): void {
    const { runs = [], refs = [] } = state.payload ?? {}
    const out: Element[] = []
    const learned: Element[] = []
    if (state.pickRoot && orca) {
      out.push(
        el(
          'div',
          { class: 'rows', style: 'padding-top:6px' },
          line('Go to the current project', 'And follow it as you switch', false, () => open(null, null)),
        ),
      )
    }
    const how = (r: RunSummary) =>
      commas(
        r.counts.total
          ? (r.decided ? r.decided + ' of ' + r.counts.total + ' decided' : count(r.counts.total, 'finding')) +
              (r.sent ? ', sent' : '')
          : STAGE[r.stage],
        dayOf(r.id),
      )
    const go = (r: RunSummary) => () => {
      if (r.id === state.runId) {
        state.menu = false
        render()
      } else open(state.root, r.id === runs[0].id ? null : r.id)
    }
    const now = runs.find((r) => r.id === state.runId)
    if (now && state.payload) {
      const card = line(now.request, how(now), true, go(now), stateOf(now))
      const waits = Boolean(now.counts.total && !now.sent && !over(state.payload.run))
      card.classList.add('now')
      card.append(
        el('span', { class: 'go' + (waits ? '' : ' calm'), text: waits ? (now.decided ? 'Go on answering' : 'Answer') : 'Open' }),
      )
      if (state.payload.book && over(state.payload.run)) out.push(...appRows())
      out.push(heading(now.id === runs[0].id ? 'Newest review' : 'The review you were in', null), el('div', { class: 'rows' }, card))
    }
    if (!now || !state.payload?.book || !over(state.payload.run)) out.push(...appRows())
    if (!state.payload?.run) {
      out.push(
        el(
          'div',
          { class: 'quiet' },
          el('h2', { text: 'No reviews yet' }),
          el('p', { text: 'Ask Claude to “inspect the UI with Loupe”. Screenshots and findings appear here as it works.' }),
          askButton(),
        ),
      )
    }
    // A long history is folded, so the rest stays in reach.
    const before = runs.filter((r) => r !== now)
    const folded = runs.length > 8 && !state.allRuns
    const listed = folded ? before.slice(0, 5) : before
    if (before.length) {
      out.push(
        heading(
          now ? 'Other reviews' : 'Reviews',
          before.length,
          folded
            ? el('button', {
                type: 'button',
                'data-k': 'allRuns',
                'aria-label': 'Show all reviews',
                text: 'Show all',
                onclick: () => {
                  state.allRuns = true
                  render()
                  $<HTMLElement>('#sheet .list-row')?.focus({ preventScroll: true })
                },
              })
            : null,
        ),
        el('div', { class: 'rows' }, ...listed.map((r) => line(r.request, how(r), false, go(r), stateOf(r)))),
      )
    }
    if (refs.length) {
      learned.push(
        heading('References', refs.length),
        el(
          'div',
          { class: 'rows' },
          ...refs.map((r) => {
            const photo = (alt: string) => {
              const img = r.image ? el('img', { alt }) : null
              if (img && r.image) showPicture(img, r.image, () => img.remove())
              return img
            }
            const points = (label: string, xs?: string[]) =>
              xs?.length ? [el('h3', { text: label }), el('ul', {}, ...xs.map((x) => el('li', { text: x })))] : []
            const on = state.ref === r.slug
            const address = r.source?.replace(/^https?:\/\/(www\.)?/, '') ?? ''
            const web = /^https?:/.test(r.source)
            return el(
              'div',
              { class: 'ref-card' + (on ? ' open' : '') },
              el(
                'button',
                {
                  type: 'button',
                  class: 'list-row',
                  'data-k': 'ref:' + r.slug,
                  'aria-expanded': String(on),
                  onclick: () => {
                    state.ref = on ? null : r.slug
                    const y = $req('#sheet').scrollTop
                    render()
                    $req('#sheet').scrollTop = y
                  },
                },
                photo('') ?? el('span'),
                el(
                  'span',
                  {},
                  el('span', { class: 'name', text: refName(r) }),
                  address ? el('span', { class: 'meta', text: address.split('/')[0] }) : null,
                ),
              ),
              on
                ? el(
                    'div',
                    {},
                    photo(refName(r)),
                    ...points('Borrow', r.borrow),
                    ...points('Avoid', r.avoid),
                    web
                      ? el('a', {
                          href: r.source,
                          target: '_blank',
                          rel: 'noopener noreferrer',
                          text: address,
                          onclick: (e: MouseEvent) => {
                            if (!orca) {
                              e.preventDefault()
                              app!.openLink({ url: r.source }).catch(() => toast('Could not open the page'))
                            }
                          },
                        })
                      : null,
                  )
                : null,
            )
          }),
        ),
      )
    }
    learned.push(...projectRows('Other projects'))
    if (!out.length) out.push(el('div', { class: 'quiet', text: 'No reviews yet.' }))
    $req('#sheet').replaceChildren(el('div', {}, ...out), ...(learned.length ? [el('div', {}, ...learned)] : []))
  }

  // ------------------------------------------------------------------ frame
  /** Whose turn it is. The bottom of the panel counts; this says what happens next. */
  function sayTurn(run: ClientRun | null | undefined): void {
    const at = !state.menu && run ? progress(run) : { label: '', live: false, note: undefined }
    const all = findings()
    let label = at.label
    let rest = false
    if (at.label === STAGE.summary) {
      const sent = !state.dirty && fb.submittedAt
      const applied = Boolean(sent && Date.parse(fb.appliedAt ?? '0') >= Date.parse(fb.submittedAt!))
      if (applied) {
        label = 'Applied'
        rest = true
      } else if (sent) {
        label = state.missed === state.root + '|' + state.runId ? 'Not sent' : 'Sent'
        rest = label === 'Sent'
      } else if (!all.length) {
        label = 'Nothing found'
        rest = true
      } else if (over(run)) {
        label = 'Done'
        rest = true
      } else if (all.every((f) => verdict(f.id))) {
        label = 'Ready to send'
      }
    }
    const now = $req<HTMLElement>('.stage-now')
    if (now.textContent !== label) now.textContent = label
    now.title = at.note ?? ''
    now.classList.toggle('rest', rest || at.label === STAGE.done)
    $req('#runBtn').classList.toggle('live', at.live)
  }
  function updateDock(): void {
    const run = state.payload?.run
    sayTurn(run)
    $req<HTMLElement>('#dock').hidden = !run || state.menu
    if (!run) return
    const total = findings().length
    const done = findings().filter((f) => verdict(f.id)).length
    const n = done + fb.marks.length
    const at = (t: string | null | undefined) => (t ? Date.parse(t) : 0)
    const applied = Boolean(at(fb.appliedAt) >= at(fb.submittedAt) && fb.submittedAt)
    $req<HTMLElement>('.bar').style.width = (total ? (done / total) * 100 : 0) + '%'
    $req<HTMLElement>('#undoBtn').hidden = !state.undo
    const lost = unsaved.has(state.root + '|' + state.runId)
    $req('.said').classList.toggle('bad', lost)
    // “sent” only when Claude has it.
    const missed = !state.dirty && !applied && state.missed === state.root + '|' + state.runId
    $req('#status').textContent = lost
      ? 'Not saved yet, trying again…'
      : missed
        ? 'Saved. Ask Claude to continue'
        : commas(
            total
              ? (done === total && total > 1 ? 'All ' + total : done + ' of ' + total) + ' decided'
              : fb.marks.length
                ? fb.marks.length + (fb.marks.length === 1 ? ' note' : ' notes')
                : null,
            state.dirty ? null : applied ? 'applied by Loupe' : fb.submittedAt ? 'sent' : null,
          ) ||
          (['onboard', 'discover', 'review', 'critique'].includes(progress(run).stage)
            ? 'Waiting for findings'
            : 'Anything to add?')
    const sent = !state.dirty && fb.submittedAt
    const sendBtn = $req('#sendBtn')
    sendBtn.textContent = sent ? (missed ? 'Try again' : 'Resend') : n ? 'Send ' + n : 'Send'
    sendBtn.classList.toggle(
      'go',
      Boolean(!sent && (n || fb.note.trim()) && !findings().some((f) => f.id === state.sel && !verdict(f.id))),
    )
    sendBtn.setAttribute('aria-label', 'Send feedback to Claude')
  }
  /** What was reviewed: “Settings”, “Settings and Overview” — the request is on hover, and in the list. */
  const titleOf = (run: ClientRun): string => {
    const names = [...new Set((run.screens ?? []).filter((x) => !x.captured && x.name).map((x) => x.name.split('›')[0].trim()))]
    return names.length === 0
      ? run.meta?.request || run.id
      : names.length < 3
        ? names.join(' and ')
        : names[0] + ' and ' + (names.length - 1) + ' more'
  }
  /** The list forgets where it stood while it is hidden, so that is kept here. */
  let spot = 0
  const mind = (): void => {
    const l = $req<HTMLElement>('#list')
    if (l.offsetParent) spot = l.scrollTop
  }
  function render(): void {
    mind()
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.k
    const run = state.payload?.run
    // Back leads from a review to the project's home; from there, to the review it was left from.
    const title = state.menu ? state.payload?.project || 'Loupe' : run ? titleOf(run) : 'Loupe'
    const titleEl = $req<HTMLElement>('#title')
    titleEl.textContent = title
    // A request in the user's own words needs more room than a screen's name.
    titleEl.classList.toggle('long', !state.menu && title === run?.meta?.request)
    titleEl.title = state.menu
      ? ''
      : [title, run?.meta?.request ?? run?.id].filter((x, i, l) => Boolean(x) && l.indexOf(x) === i).join('\n')
    const runBtn = $req<HTMLButtonElement>('#runBtn')
    runBtn.disabled = !run
    $req('.back path').setAttribute('d', state.menu ? MARK : 'M10 3L5 8l5 5')
    runBtn.title = state.menu ? 'Back to the review (Esc)' : 'Home'
    runBtn.setAttribute(
      'aria-label',
      state.menu
        ? title + (run ? ', home: back to the review' : ', home')
        : run
          ? title + ': go to the home of ' + (state.payload?.project ?? '')
          : title,
    )
    const where = $req<HTMLElement>('.where')
    where.textContent = where.title = state.menu
      ? 'Home'
      : run
        ? commas(state.payload?.project, dayOf(run.id))
        : state.payload?.project || 'No project'
    runBtn.classList.toggle('home', Boolean(state.menu))
    $req<HTMLElement>('#bookBtn').hidden = Boolean(state.menu) || !state.payload?.book
    $req<HTMLElement>('#work').hidden = Boolean(state.menu)
    $req<HTMLElement>('#sheet').hidden = !state.menu
    if (state.menu) renderSheet()
    else {
      renderList()
      renderStage()
      $req('#list').scrollTop = spot
    }
    updateDock()
    if (focus) {
      ;[...document.querySelectorAll<HTMLElement>('[data-k]')].find((n) => n.dataset.k === focus)?.focus({ preventScroll: true })
    }
  }
  $req('#bookBtn path').setAttribute('d', BOOK)
  $req('#bookBtn').addEventListener('click', (e) => openPage(e.currentTarget as HTMLElement, 'book'))
  let refreshTurn = 0
  $req('#refreshBtn').addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement
    const turn = ++refreshTurn
    b.setAttribute('aria-busy', 'true')
    const [ok] = await Promise.all([loadRun(), new Promise((r) => setTimeout(r, 450))])
    if (refreshTurn !== turn) return
    b.removeAttribute('aria-busy')
    if (ok) toast('Up to date')
  })
  $req('#undoBtn').addEventListener('click', () => {
    state.undo?.()
    scheduleSave()
    render()
  })
  const showKeys = (): void => {
    const items: Array<[string, string]> = [
      ['J K', 'next, previous finding'],
      ['Y N', 'approve, deny'],
      ['Z', 'undo'],
      ['A', 'draw a note'],
      ...(shown().some((x) => x.images.some(isAfter)) ? ([['C', 'before and after']] as Array<[string, string]>) : []),
      ['?', 'this list'],
    ]
    const pop = dialog(
      'Keyboard shortcuts',
      el('div', { class: 'keys' }, ...items.flatMap(([k, t]) => [el('kbd', { text: k }), el('span', { text: t })])),
      el('div', { class: 'acts end', style: 'margin-top:12px' }, el('button', { type: 'button', class: 'btn', text: 'Close', onclick: () => pop.remove() })),
    )
    $<HTMLElement>('.btn', pop)?.focus()
  }
  $req('#keysBtn').addEventListener('click', showKeys)
  $req('#runBtn').addEventListener('click', () => {
    state.menu = !state.menu
    state.byItself = false
    state.allRuns = false
    render()
  })
  addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName ?? ''
    if (
      e.key.toLowerCase() === 'z' &&
      !e.shiftKey &&
      !e.altKey &&
      state.undo &&
      !state.menu &&
      !$('.pop') &&
      !/^(INPUT|TEXTAREA|SELECT)$/.test(tag)
    ) {
      e.preventDefault()
      $req<HTMLButtonElement>('#undoBtn').click()
      reveal()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || $('.pop') || /^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return
    const drawing = document.body.classList.contains('drawing')
    if (e.key === 'Escape') {
      if (drawing) draw(false)
      else if (state.menu) {
        state.menu = false
        render()
      }
      return
    }
    if (state.menu) return
    // On the picture the arrows move it; elsewhere they go through the findings.
    const arrowMap: Record<string, string> = { ArrowDown: 'j', ArrowUp: 'k' }
    const key = arrowMap[e.key] ?? e.key.toLowerCase()
    if (drawing && key !== 'a') return
    const all = ordered()
    const i = all.findIndex((f) => f.id === state.sel)
    if (e.key === '?' && !$req<HTMLElement>('#dock').hidden) showKeys()
    else if (key === 'a' && current()) draw(!drawing)
    else if (key === 'c' && $<HTMLButtonElement>('[data-k="after"]')) $<HTMLButtonElement>('[data-k="after"]')!.click()
    else if (key === 'j' || key === 'k') {
      const next = all[i < 0 ? 0 : Math.max(0, Math.min(all.length - 1, i + (key === 'j' ? 1 : -1)))]
      if (next) {
        select(next.id)
        goTo(next.id)
      }
    } else if ((key === 'y' || key === 'n') && i >= 0) decide(all[i], key === 'y' ? 'approve' : 'deny')
    else return
    e.preventDefault()
  })
  $req<HTMLInputElement>('#noteInput').addEventListener('input', (e) => {
    fb.note = (e.target as HTMLInputElement).value
    scheduleSave()
  })
  $req<HTMLInputElement>('#noteInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $req<HTMLButtonElement>('#sendBtn').click()
  })
  $req('#sendBtn').addEventListener('click', async () => {
    try {
      const vs = Object.values(fb.verdicts)
      const a = vs.filter((v) => v.decision === 'approve').length
      const d = vs.filter((v) => v.decision === 'deny').length
      const m = fb.marks.length
      if (!a && !d && !m && !fb.note.trim()) {
        toast('Approve, deny, annotate or add a note first', 3000)
        return
      }
      await persistFeedback(true)
      state.dirty = false
      state.missed = null
      updateDock()
      const parts: string[] = []
      if (a) parts.push(a + ' approved')
      if (d) parts.push(d + ' denied')
      if (m) parts.push(m + ' mark' + (m === 1 ? '' : 's') + ' (' + fb.marks.map((x) => x.id).join(', ') + ')')
      const msg =
        'Continue Loupe run ' +
        (state.runId || 'latest') +
        ' with my feedback' +
        (parts.length ? ': ' + parts.join(', ') : '.') +
        (fb.note ? ' Note: ' + fb.note : '')
      if (orca) {
        await tellAgent(msg)
        return
      }
      const caps = app!.getHostCapabilities()
      if (caps?.message) {
        await app!.sendMessage({ role: 'user', content: [{ type: 'text', text: msg }] })
        toast('Sent directly to conversation')
      } else {
        state.missed = state.root + '|' + state.runId
        updateDock()
        toast('Saved. Ask Claude to continue the Loupe run', 6000)
      }
    } catch (e: unknown) {
      state.dirty = true
      updateDock()
      toast('Not sent: ' + String((e as { message?: unknown })?.message ?? e), 5000)
    }
  })

  /** Orca: the worker finds the session that ran Loupe; when it can't tell which, the user picks. */
  async function tellAgent(message: string, target?: string): Promise<void> {
    const at = { root: state.root, run: state.runId }
    const send = async (to?: string) => {
      const r = await call<SendAgentResult>('loupe_send', { ...at, message, ...(to ? { target: to } : {}) })
      state.missed = r.delivered ? null : at.root + '|' + at.run
      updateDock()
      if (r.choices) {
        chooseAgent(r.choices, send)
        return
      }
      toast(
        r.delivered
          ? r.via === 'waiting'
            ? 'Sent — Claude is picking it up'
            : 'Sent to ' + r.title
          : r.reason === 'busy'
            ? 'Saved. ' + r.title + ' is busy — ask it to continue the Loupe run when it is done'
            : 'Saved. No Claude session is open here — ask Claude to continue the Loupe run',
        r.delivered ? 2600 : 6000,
      )
    }
    await send(target)
  }
  function chooseAgent(agents: AgentChoice[], send: (to: string) => Promise<void>): void {
    const pop = dialog(
      'Send to which session?',
      el(
        'div',
        { class: 'choices' },
        ...agents.map((x) =>
          el(
            'button',
            {
              type: 'button',
              class: 'list-row',
              onclick: () => {
                pop.remove()
                send(x.id).catch((e: unknown) => toast('Not sent: ' + String((e as { message?: unknown })?.message ?? e), 5000))
              },
            },
            el('span', { class: 'name', text: x.title }),
            el('span', { class: 'meta', text: commas(MODE(x.agent), x.state === 'done' ? 'idle' : x.state) }),
          ),
        ),
      ),
      el('div', { class: 'acts end' }, el('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => pop.remove() })),
    )
    $<HTMLElement>('.choices button', pop)?.focus()
  }

  if (orca) {
    const theme = () => {
      document.documentElement.dataset.host = 'orca'
      document.documentElement.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    }
    theme()
    orca.on('theme', theme)
    let workspace: string | null | undefined
    // The first event is the current workspace; only a move to another one drops what was picked.
    orca.on('workspace.changed', ({ context }) => {
      const id = context?.workspaceId ?? null
      const moved = workspace !== undefined && workspace !== id
      workspace = id
      if (moved) {
        open(null, null)
        state.follow = false
      } // the user is elsewhere: take no focus
    })
    loadRun()
    // Follow the run. Nothing is redrawn under a hand that is drawing or typing.
    let polling = false
    setInterval(async () => {
      // A field that merely has focus doesn't stop it: after a note is sent, its “applied” must still arrive.
      const quiet = document.activeElement?.tagName === 'SELECT' ? 12000 : 2500
      if (document.hidden || polling || saveTimer || $('.pop') || drag || Date.now() - hand < quiet) return
      polling = true
      try {
        const now = await call<VersionResult>('loupe_get_version', {
          ...(state.pickRoot ? { root: state.pickRoot } : {}),
          ...(state.pickRun ? { run: state.pickRun } : {}),
        })
        if (now.root !== state.root || now.version !== state.version) await loadRun()
      } catch {
      } finally {
        polling = false
      }
    }, 2000)
    return
  }

  // Register MCP App handlers BEFORE connect()
  app!.ontoolinput = ({ arguments: args }) => {
    state.pickRoot = args?.root ?? null
    state.pickRun = args?.run ?? null
  }
  app!.ontoolresult = (result) => {
    const sc = result?.structuredContent
    state.pickRoot = sc?.root ?? state.pickRoot
    loadRun()
  }
  app!.onhostcontextchanged = (ctx) => applyTheme(ctx)

  await app!.connect()
  applyTheme(app!.getHostContext())
  await loadRun()
})()
