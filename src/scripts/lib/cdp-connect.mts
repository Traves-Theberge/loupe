// Loupe — what every DevTools script shares: arguments, the project profile,
// the connection to a page, emulation, the guarded click, and the registries
// of browsers and viewport holders Loupe started. No dependencies (Node 22+).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import { withLock } from './lock.mjs'
import { errorMessage } from './types.mjs'
import type { LoupeProfile, RunMeta } from './types.mjs'

export type ScrollRecord = [Element, number, number]

export interface LoupeClickWatch {
  n: number
  focus: Element | null
  state: string
  stateOf: (e: Element | null | undefined) => string
  mo?: MutationObserver
}

declare global {
  interface Window {
    __loupeScroll?: { size: string; list: ScrollRecord[]; at: number }
    __loupeScrollOwn?: ScrollRecord[]
    __loupeClick?: Element
    __loupeClickWatch?: LoupeClickWatch
    __loupeOpeners?: Map<string, Element>
  }
}

export interface ParsedArgs {
  argv: string[]
  flag: <T = string | undefined>(name: string, fallback?: T) => string | T
  has: (name: string) => boolean
}

export interface LaunchedEntry {
  pid: number
  port: number
  profile?: string
  project?: string
  url?: string
  [key: string]: unknown
}

export interface HolderEntry {
  pid: number
  port: number
  pageId: string
  url: string
  size: string
  project: string
  until: string
}

export interface CdpPage {
  id: string
  type: string
  title: string
  url: string
  webSocketDebuggerUrl: string
  [key: string]: unknown
}

export interface CdpEvent {
  id?: number
  method?: string
  params?: Record<string, any>
  result?: Record<string, any>
  error?: { message?: string; [key: string]: unknown }
}

export interface CdpConnection {
  port: number
  page: CdpPage
  ordinary: CdpPage[]
  call: (method: string, params?: Record<string, unknown>, ms?: number) => Promise<Record<string, any>>
  evaluate: <T = any>(expression: string) => Promise<T>
  truthy: (expression: string) => Promise<boolean>
  listen: (fn: (msg: CdpEvent) => void) => () => boolean
  close: () => void
}

export interface DecodedPng {
  width: number
  height: number
  bpp: number
  px: Buffer
}

export interface EmulateHandle {
  held: boolean
  release: () => Promise<void>
}

export interface GuardOptions {
  allow?: string
  profileNever?: string
}

export interface GuardResult {
  refused: boolean
  label: string
  reason?: string
  exempt?: string
  allowed?: string
  wouldRefuse?: string
}

export interface GuardedClickResult {
  clicked: boolean
  found?: boolean
  refused?: boolean
  reason?: string
  target?: string
  via?: string
  tried?: string[]
  worked?: string
  why?: string
  label?: string
  exempt?: string
  allowed?: string
  wouldRefuse?: string
  coveredBy?: string
  after?: {
    url: string
    dialogs: string[]
    selectedTabs: string[]
    urlChanged: boolean
  }
}

export interface ClipRect {
  x: number
  y: number
  width: number
  height: number
}

export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function requireNode22(): void {
  if (Number(process.versions.node.split('.')[0]) < 22) {
    console.error(`Loupe needs Node 22+ (this is ${process.version}).`)
    process.exit(2)
  }
}

// An error that ends the command with a given exit code (2 = usage / nothing to talk to).
export class LoupeError extends Error {
  code: number
  constructor(message: string, code = 1) {
    super(message)
    this.code = code
  }
}

// Every file a tool writes: folder created first, text as UTF-8.
export function writeFile(file: string, data: string | NodeJS.ArrayBufferView): void {
  mkdirSync(dirname(file), { recursive: true })
  if (typeof data === 'string') writeFileSync(file, data, 'utf8')
  else writeFileSync(file, data)
}

export const writeJson = (file: string, value: unknown): void =>
  writeFile(file, JSON.stringify(value, null, 2) + '\n')

// ------------------------------------------------------------------ arguments
// Flags are removed from the list as they are read; what remains is positional.
export function args(list: string[] = process.argv.slice(2)): ParsedArgs {
  const argv = [...list]
  const flag = <T = string | undefined,>(name: string, fallback?: T): string | T => {
    const i = argv.indexOf(`--${name}`)
    if (i < 0) return fallback as T
    const v = argv[i + 1]
    argv.splice(i, 2)
    return v
  }
  const has = (name: string): boolean => {
    const i = argv.indexOf(`--${name}`)
    if (i < 0) return false
    argv.splice(i, 1)
    return true
  }
  return { argv, flag, has }
}

// The usage conventions every script follows: --help prints usage on stdout
// and exits 0; a usage error prints it on stderr and exits 2.
export function helpOrUsage(a: ParsedArgs, usage: string): void {
  if (a.argv.includes('--help') || a.argv.includes('-h') || a.argv[0] === 'help') {
    console.log(usage)
    process.exit(0)
  }
}

export function usageError(usage: string, message = ''): never {
  console.error(`${message ? message + '\n' : ''}${usage}`)
  process.exit(2)
}

// The output file: `--json <file>`, or a positional argument ending in .json.
export function jsonOut(a: ParsedArgs): string {
  const f = a.flag('json', '')
  if (f) return f
  const i = a.argv.findIndex((x) => x.endsWith('.json'))
  if (i < 0) return ''
  return a.argv.splice(i, 1)[0]
}

// ------------------------------------------------------------------ profile and target
export const PROFILE_FILE = '.loupe/profile.json'
export const LEGACY_PROFILE_FILE = '.claude/loupe.json'

export function profilePath(cwd: string = process.cwd()): string {
  const current = join(cwd, '.loupe', 'profile.json')
  if (existsSync(current)) return current
  const legacy = join(cwd, '.claude', 'loupe.json')
  return existsSync(legacy) ? legacy : current
}

export function loadProfile(cwd: string = process.cwd()): LoupeProfile {
  const file = profilePath(cwd)
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as LoupeProfile
  } catch (e) {
    console.error(`ignoring ${file}: ${errorMessage(e)}`)
    return {}
  }
}

// --port and --page from flags, then env, then the profile.
export function target(
  a: ParsedArgs,
  profile: LoupeProfile = loadProfile(),
): { port: number; pageMatch: string } {
  const port = Number(a.flag('port', process.env.LOUPE_PORT ?? profile.cdp?.port ?? 9222))
  const pageMatch = String(a.flag('page', process.env.LOUPE_PAGE ?? profile.cdp?.page ?? ''))
  if (!Number.isInteger(port) || port <= 0) throw new LoupeError('--port must be a number', 2)
  return { port, pageMatch }
}

export const parseSize = (s: string | null | undefined): [number, number] | null =>
  s && /^\d+x\d+$/.test(s) ? (s.split('x').map(Number) as [number, number]) : null

// The sizes every screen is checked at (fit, controls, tooltips) — the
// profile's `viewports.sizes` (or run.json's), else these defaults. The two
// capture sizes stay `viewports.desktop` and `viewports.mobile`.
export const DEFAULT_SIZES: string[] = ['390x844', '768x1024', '1280x800', '1280x640', '1440x900']

export function profileSizes(profile: LoupeProfile = {}, run: RunMeta = {}): string[] {
  const pick = (v?: { sizes?: unknown }): string[] | null =>
    Array.isArray(v?.sizes) && v.sizes.every((x) => parseSize(String(x))) && v.sizes.length
      ? v.sizes.map(String)
      : null
  return pick(run.viewports) ?? pick(profile.viewports) ?? DEFAULT_SIZES
}

// The two sizes that are captured and marked, [desktop, mobile]: run.json's, else the profile's.
export function captureSizes(profile: LoupeProfile = {}, run: RunMeta = {}): [string, string] {
  const pick = (k: 'desktop' | 'mobile', d: string): string =>
    [run.viewports?.[k], profile.viewports?.[k], d].find((x) => parseSize(String(x ?? ''))) ?? d
  return [pick('desktop', '1440x900'), pick('mobile', '390x844')]
}

// A width a finger uses: under 600px, unless the profile's viewports.touch is false — a
// narrow panel in a desktop app has a mouse, hover and all.
let touch: boolean | undefined
export const isTouchWidth = (w: number): boolean =>
  w < 600 && (touch ??= loadProfile().viewports?.touch !== false)

// The short name of a size in file names: its width, or WxH when an earlier
// size in the list already has that width (1280x800 → 1280, then 1280x640 → 1280x640).
export function sizeKey(size: string, sizes: string[] = DEFAULT_SIZES): string {
  const w = String(size).split('x')[0]
  const first = sizes.find((s) => String(s).split('x')[0] === w)
  return !first || first === size ? w : size
}

// Git Bash (MSYS) rewrites arguments that look like POSIX paths: `#/settings`
// arrives as `#C:/Program Files/Git/settings`, `/settings` as `C:/Program Files/Git/settings`.
// Undo it when the value carries the Git install prefix.
export function unmangleMsys(value: unknown): { value: string; mangled: boolean } {
  const v = String(value)
  const roots = [
    process.env.EXEPATH && dirname(process.env.EXEPATH),
    process.env.MSYSTEM_PREFIX && dirname(process.env.MSYSTEM_PREFIX),
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Git'),
    process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Git'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Git'),
  ]
    .filter((r): r is string => Boolean(r))
    .map((r) => r.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase())
  const m = /^(#?)([A-Za-z]:[\\/].*)$/.exec(v)
  if (!m) return { value: v, mangled: false }
  const path = m[2].replaceAll('\\', '/')
  const lower = path.toLowerCase()
  const root =
    roots.find((r) => lower === r || lower.startsWith(r + '/')) ??
    /^[a-z]:\/(?:[^/]+\/)*?git(?:\/(?:usr|mingw64))?(?=\/|$)/i.exec(path)?.[0].toLowerCase()
  if (!root) return { value: v, mangled: false }
  const tail = path.slice(root.length) || '/'
  return { value: (m[1] ? '#' : '') + (tail.startsWith('/') ? tail : '/' + tail), mangled: true }
}

// ------------------------------------------------------------------ registries (temp folder)
const stateDir = join(tmpdir(), 'loupe')
export const launchedFile = join(stateDir, 'launched.json')
export const holdersFile = join(stateDir, 'viewports.json')

const readList = <T,>(f: string): T[] => {
  try {
    const l: unknown = JSON.parse(readFileSync(f, 'utf8'))
    return Array.isArray(l) ? (l as T[]) : []
  } catch {
    return []
  }
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export const readLaunched = (): LaunchedEntry[] => readList<LaunchedEntry>(launchedFile)

const updateLaunched = (change: (list: LaunchedEntry[]) => LaunchedEntry[]): void =>
  withLock(launchedFile, () => writeJson(launchedFile, change(readLaunched())))

export const rememberLaunched = (entry: LaunchedEntry): void => updateLaunched((l) => [...l, entry])

export const forgetLaunched = (port: number | string): void =>
  updateLaunched((l) => l.filter((b) => Number(b.port) !== Number(port)))

export const launchedAlive = (port: number | string): boolean =>
  readLaunched().some((b) => Number(b.port) === Number(port) && alive(b.pid))

export const launchedOn = (port: number | string): boolean =>
  readLaunched().some((b) => Number(b.port) === Number(port))

// Viewport holders: background processes keeping one page at an emulated size.
export const readHolders = (): HolderEntry[] => readList<HolderEntry>(holdersFile).filter((h) => alive(h.pid))

export const writeHolders = (list: HolderEntry[]): void => writeJson(holdersFile, list)

export const holderFor = (port: number | string, pageId?: string): HolderEntry | undefined =>
  readHolders().find((h) => Number(h.port) === Number(port) && (!pageId || h.pageId === pageId))

// ------------------------------------------------------------------ connection
// A busy machine can refuse one connection to a browser that is there: ask three times.
export async function askBrowser(port: number, path: string): Promise<any> {
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 300))
    try {
      return await (await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(5000) })).json()
    } catch {}
  }
  return null
}

export async function listPages(port: number): Promise<CdpPage[]> {
  const pages = (await askBrowser(port, '/json')) as CdpPage[] | null
  if (!pages) {
    throw new LoupeError(
      `Nothing on DevTools port ${port}. Start your app/browser with --remote-debugging-port=${port}, or run: cdp.mjs launch <url> --port ${port}`,
      2,
    )
  }
  return pages.filter((p) => p.type === 'page' && !p.url.startsWith('devtools://'))
}

export async function connect({
  port,
  pageMatch = '',
  warnHidden = true,
}: {
  port: number
  pageMatch?: string
  warnHidden?: boolean
}): Promise<CdpConnection> {
  const ordinary = await listPages(port)
  const page = pageMatch
    ? ordinary.find((p) => p.title.includes(pageMatch) || p.url.includes(pageMatch))
    : ordinary[0]
  if (!page) {
    throw new LoupeError(
      `No page matching "${pageMatch}" on port ${port}. Pages:\n${ordinary.map((p) => `  ${p.title} — ${p.url}`).join('\n') || '  (none)'}`,
      2,
    )
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise<void>((r, j) => {
    ws.addEventListener('open', () => r())
    ws.addEventListener('error', () => j(new LoupeError(`could not attach to the page on port ${port}`, 2)))
  })
  let id = 0
  const pending = new Map<number, (result: Record<string, any>) => void>()
  const listeners = new Set<(msg: CdpEvent) => void>()
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data)) as CdpEvent
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)!(m.result ?? { error: m.error })
      pending.delete(m.id)
    }
    for (const l of listeners) l(m)
  })
  ws.addEventListener('close', () => {
    for (const [, done] of pending) done({ error: { message: 'connection closed' } })
    pending.clear()
  })
  // Every call resolves: with its result, or with { error } (including a 60 s timeout).
  const call = (
    method: string,
    params: Record<string, unknown> = {},
    ms = 60000,
  ): Promise<Record<string, any>> =>
    new Promise((resolve) => {
      const me = ++id
      const timer = setTimeout(() => {
        if (pending.delete(me)) resolve({ error: { message: `${method} timed out` } })
      }, ms)
      pending.set(me, (r) => {
        clearTimeout(timer)
        resolve(r)
      })
      ws.send(JSON.stringify({ id: me, method, params }))
    })
  // Evaluate in the page (awaits promises); a thrown exception carries the page's own message.
  const evaluate = async <T = any,>(expression: string): Promise<T> => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) {
      throw new Error(`page exception: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
    }
    if (r.error) throw new Error(`DevTools: ${r.error.message ?? JSON.stringify(r.error)}`)
    return r.result?.value as T
  }
  // Truthiness the way JavaScript sees it — a DOM node, an array, anything non-null is true.
  const truthy = async (expression: string): Promise<boolean> => {
    const r = await call('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: false,
      objectGroup: 'loupe-wait',
    })
    call('Runtime.releaseObjectGroup', { objectGroup: 'loupe-wait' }).catch(() => {})
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text)
    }
    const v = r.result
    if (!v) return false
    if (v.type === 'object') return v.subtype !== 'null'
    if (v.type === 'undefined') return false
    if (v.unserializableValue) return !['NaN', '-0', '0n'].includes(v.unserializableValue)
    return Boolean(v.value)
  }
  const listen = (fn: (msg: CdpEvent) => void): (() => boolean) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }
  const close = (): void => {
    try {
      ws.close()
    } catch {}
  }
  const conn: CdpConnection = { port, page, ordinary, call, evaluate, truthy, listen, close }
  if (warnHidden) await warnIfHidden(conn)
  return conn
}

// One clear line per command when the app's window is hidden, minimised or
// fully covered: Chromium paints nothing there, so captures come back blank,
// stale or not at all, and sizes read from it can be the window's leftovers.
let warnedHidden = false

export const isHidden = (conn: CdpConnection): Promise<boolean> =>
  conn.evaluate<string>('document.visibilityState').then(
    (v) => v === 'hidden',
    () => false,
  )

export async function warnIfHidden(conn: CdpConnection): Promise<boolean> {
  if (warnedHidden || !(await isHidden(conn))) return false
  warnedHidden = true
  console.error(
    `warning: the window is hidden (document.visibilityState 'hidden') — captures may be blank or stale; bring it on screen`,
  )
  return true
}

export async function loaded(conn: CdpConnection, ms = 15000): Promise<boolean> {
  const until = Date.now() + ms
  while (Date.now() < until) {
    try {
      if ((await conn.evaluate<string>('document.readyState')) === 'complete') return true
    } catch {}
    await wait(200)
  }
  return false
}

export const fontsReady = (conn: CdpConnection): Promise<boolean> =>
  conn.evaluate<boolean>('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => true)

// A frame, or 150 ms — whichever comes first. A hidden or minimised window
// paints no frames, so requestAnimationFrame alone would wait forever there.
export const NEXT_FRAME =
  'new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(true) } }; requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 150) })'

// Page.captureScreenshot that fails in seconds, with a reason, instead of
// hanging: a hidden or minimised window (an Electron app in the tray, a
// minimised browser) paints nothing, so Chromium never answers. Loupe never
// raises or restores someone's window itself.
//
// A window that is hidden but still allowed to paint (Electron with background
// throttling off, Chrome with --disable-backgrounding-occluded-windows) never
// answers the first request, however long you wait, yet answers the next one
// within a second or two: so a short first try, then retries.
export async function capture(
  conn: CdpConnection,
  params: Record<string, unknown> = {},
): Promise<Buffer> {
  let r: Record<string, any> = {}
  for (const ms of [4000, 8000, 8000]) {
    r = await conn.call('Page.captureScreenshot', { format: 'png', ...params }, ms)
    if (r.data) return Buffer.from(r.data as string, 'base64')
    if (!/timed out/.test(r.error?.message ?? '')) break
  }
  const hidden = await conn.evaluate<string>('document.visibilityState').then(
    (v) => v === 'hidden',
    () => false,
  )
  if (hidden || /timed out/.test(r.error?.message ?? '')) {
    throw new LoupeError(
      `screenshot failed: the page's window is ${hidden ? 'hidden or minimised' : 'not painting'} (document.visibilityState: ${hidden ? 'hidden' : 'visible'}), so Chromium draws no frames to capture. Restore the app's window on screen (it may sit behind others) and run the command again — Loupe doesn't raise someone else's window.`,
      4,
    )
  }
  throw new Error(`capture failed: ${JSON.stringify(r.error ?? r)}`)
}

// Node side: decode the PNG DevTools returns (8-bit RGB / RGBA, not interlaced).
export function decodePng(buf: Buffer): DecodedPng | null {
  let pos = 8
  let width = 0
  let height = 0
  let type = 6
  const idat: Buffer[] = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const kind = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      type = data[9]
      if (data[8] !== 8 || data[12] !== 0) return null
    } else if (kind === 'IDAT') {
      idat.push(data)
    } else if (kind === 'IEND') {
      break
    }
    pos += 12 + len
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0
  if (!bpp) return null
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * bpp
  const px = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const row = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0
      const b = y ? px[row - stride + x] : 0
      const c = x >= bpp && y ? px[row - stride + x - bpp] : 0
      let v = src[x]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      px[row + x] = v & 255
    }
  }
  return { width, height, bpp, px }
}

const CRC = Int32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})

const crc32 = (buf: Buffer): number => {
  let c = -1
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8)
  return ~c >>> 0
}

// The other way: 8-bit RGB pixels to a PNG.
export function encodePng({ width, height, px }: { width: number; height: number; px: Buffer }): Buffer {
  const raw = Buffer.alloc(height * (width * 3 + 1))
  for (let y = 0; y < height; y++) {
    px.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3)
  }
  const chunk = (kind: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(kind, 'ascii'), data])
    const len = Buffer.alloc(4)
    const crc = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head[8] = 8
  head[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ------------------------------------------------------------------ emulation
// Emulate WxH for one command. When `cdp viewport` holds the page at that
// size, nothing changes; a different size while held is refused, because a
// second session's override would drop the hold. Scroll positions are carried
// from one emulated command to the next at the same size only, so a scroll set
// by `--viewport 390x844 eval` survives into `shot … 390x844`; a different size
// starts at the top. On release the page's own scroll positions are put back.
export async function emulate(conn: CdpConnection, size: string): Promise<EmulateHandle> {
  const wh = parseSize(size)
  if (!wh) throw new LoupeError(`viewport must be WxH, e.g. 390x844 (got "${size}")`, 2)
  const held = holderFor(conn.port, conn.page.id)
  if (held) {
    if (held.size === size) {
      // Trust, but check: a holder whose override was dropped (its session closed,
      // the window resized) would leave this command at the window's own size.
      const w = await conn.evaluate<number>('innerWidth').catch(() => null)
      if (w === wh[0]) return { held: true, release: async () => {} }
      console.error(
        `note: the viewport hold at ${size} was not in effect (page is ${w}px wide) — applying ${size} for this command; run "cdp.mjs viewport ${size}" again to re-hold it`,
      )
      await conn.call('Emulation.setDeviceMetricsOverride', {
        width: wh[0],
        height: wh[1],
        deviceScaleFactor: 1,
        mobile: isTouchWidth(wh[0]),
      })
      await conn.call('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
      await wait(300)
      return {
        held: false,
        release: async () => {
          await conn.call('Emulation.clearDeviceMetricsOverride')
        },
      }
    }
    throw new LoupeError(
      `the viewport is held at ${held.size} by cdp viewport (pid ${held.pid}) — run "cdp.mjs viewport ${size}" to change it, or "cdp.mjs viewport off" first`,
      2,
    )
  }
  const [width, height] = wh
  // The page's own scroll positions, taken before the resize can clamp them; put back on release.
  await conn.evaluate(`window.__loupeScrollOwn = (${scrolledNow.toString()})()`).catch(() => 0)
  await conn.call('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: isTouchWidth(width),
  })
  // A mobile override can inherit a zoomed-in page scale from the real window (seen in Electron) — reset it.
  await conn.call('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
  await wait(300)
  // The last command at this same size left its scroll positions: carry them over.
  // Any other size starts at the top (a command's own --scroll comes after this).
  await conn.evaluate(`(${enterScroll.toString()})(${JSON.stringify(size)})`).catch(() => 0)
  return {
    held: false,
    release: async () => {
      await conn
        .evaluate(
          `window.__loupeScroll = { size: ${JSON.stringify(size)}, list: (${scrolledNow.toString()})(), at: Date.now() }`,
        )
        .catch(() => 0)
      await conn.call('Emulation.clearDeviceMetricsOverride')
      await wait(100)
      // Everything this command scrolled goes back to where the page had it.
      await conn
        .evaluate(`(${restoreScrolled.toString()})(window.__loupeScrollOwn || []); delete window.__loupeScrollOwn`)
        .catch(() => 0)
    },
  }
}

// The size the page is at right now, if a holder keeps it.
export const heldSize = (conn: CdpConnection): string => holderFor(conn.port, conn.page.id)?.size ?? ''

// Runs in the page: every scrolled element (the document first) with its offsets.
export function scrolledNow(): ScrollRecord[] {
  const list: ScrollRecord[] = []
  const doc = document.scrollingElement || document.documentElement
  for (const el of [doc, ...document.querySelectorAll('body *')]) {
    if (el.scrollTop || el.scrollLeft) list.push([el, el.scrollTop, el.scrollLeft])
  }
  return list
}

function enterScroll(size: string): number {
  const s = window.__loupeScroll
  const fresh = s && s.size === size && Date.now() - s.at < 30 * 60 * 1000
  for (const [el] of window.__loupeScrollOwn || []) {
    if (el.isConnected) el.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }
  if (!fresh) return 0
  for (const [el, top, left] of s.list) {
    if (el.isConnected) el.scrollTo({ top, left, behavior: 'instant' })
  }
  delete window.__loupeScroll
  return s.list.length
}

// Runs in the page: put back a list from scrolledNow(), and return to the top
// anything scrolled since that wasn't scrolled then.
export function restoreScrolled(list: ScrollRecord[]): void {
  const doc = document.scrollingElement || document.documentElement
  for (const el of [doc, ...document.querySelectorAll('body *')]) {
    if ((el.scrollTop || el.scrollLeft) && !list.some(([o]) => o === el)) {
      el.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    }
  }
  for (const [el, top, left] of list) {
    if (el.isConnected) el.scrollTo({ top, left, behavior: 'instant' })
  }
}

// Start a background process that holds the page at WxH until `viewport off`,
// the page closes, or `minutes` pass.
export async function holdViewport(
  { port, page }: { port: number; page: CdpPage },
  size: string,
  minutes: number,
  script: string,
): Promise<HolderEntry> {
  const child = spawn(
    process.execPath,
    [script, '__hold', page.webSocketDebuggerUrl, size, String(minutes)],
    { detached: true, stdio: 'ignore', windowsHide: true },
  )
  child.unref()
  const entry: HolderEntry = {
    pid: child.pid ?? 0,
    port,
    pageId: page.id,
    url: page.url,
    size,
    project: process.cwd(),
    until: new Date(Date.now() + minutes * 60000).toISOString(),
  }
  writeHolders([
    ...readHolders().filter((h) => !(Number(h.port) === Number(port) && h.pageId === page.id)),
    entry,
  ])
  return entry
}

export function releaseHolders(port: number, pageId?: string): HolderEntry[] {
  const mine = readHolders().filter((h) => Number(h.port) === Number(port) && (!pageId || h.pageId === pageId))
  for (const h of mine) {
    try {
      process.kill(h.pid)
    } catch {}
  }
  writeHolders(readHolders().filter((h) => !mine.some((m) => m.pid === h.pid)))
  return mine
}

// ------------------------------------------------------------------ the guarded click
export const DEFAULT_NEVER =
  'save|submit|delete|remove|send|pay|buy|purchase|publish|confirm|sign ?(in|out|up)|log ?(in|out)|reset|clear|forget|discard|deploy|apply|connect|subscribe|invite|transfer|archive|restart|reboot|wake|shut ?down'

// LOUPE_NEVER replaces the default list; the profile's safety.never labels are always added.
export function neverPattern(profile: LoupeProfile = {}): string {
  const base = process.env.LOUPE_NEVER || DEFAULT_NEVER
  return [base, profileNever(profile)].filter(Boolean).join('|')
}

// Just the profile's own safety.never labels, as a pattern ('' when none): `--allow` never overrides these.
export function profileNever(profile: LoupeProfile = {}): string {
  return (Array.isArray(profile.safety?.never) ? profile.safety.never : [])
    .map((l) => String(l).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean)
    .join('|')
}

interface ClickTargetResult {
  found?: boolean
  clicked?: boolean
  refused?: boolean
  label?: string
  reason?: string
  target?: string
  x?: number
  y?: number
  reachable?: boolean
  hitInstead?: string | null
  exempt?: string
  allowed?: string
  wouldRefuse?: string
}

// Runs in the page: find the target, refuse anything consequential, scroll it
// into view and say where to press. Nothing is clicked here.
function clickTarget(target: string, never: string, opts: GuardOptions): ClickTargetResult {
  const visible = (e: Element): boolean => {
    const r = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
  }
  let el: Element | null = null
  if (target.startsWith('text=')) {
    const want = target.slice(5).trim().toLowerCase()
    const all = [
      ...document.querySelectorAll(
        'a,button,[role=button],[role=tab],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=link],[role=option],[role=radio],[role=switch],[role=checkbox],summary,label',
      ),
    ]
    const named = (c: Element): boolean =>
      [
        textOf(c).toLowerCase(),
        (c.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase(),
        (c.getAttribute('aria-label') || '').trim().toLowerCase(),
      ].includes(want)
    el = all.find((c) => named(c) && visible(c)) ?? all.find(named) ?? null
    // A control whose label is split across children ("Advanced" + "Capture width…"):
    // find the text the way measure and mark do, then press the control around it.
    if (!el) {
      const t = findElement(target)
      const ctl = t?.closest(
        'a,button,[role=button],[role=tab],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=link],[role=option],[role=radio],[role=switch],[role=checkbox],summary,label',
      )
      el = ctl ?? null
    }
  } else {
    try {
      const all = [...document.querySelectorAll(target)]
      el = all.find(visible) ?? all[0] ?? null
    } catch (e) {
      return { clicked: false, reason: `bad selector: ${(e as Error).message}`, target }
    }
  }
  if (!el) return { clicked: false, reason: 'not found', target }
  const g = guardOf(el, never, opts)
  const label = g.label
  if (g.refused) return { clicked: false, refused: true, label, reason: g.reason }
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  // Is the middle of the element really it (not an overlay on top)? Then a real mouse press is safe.
  const hit = document.elementFromPoint(x, y)
  const reachable = !!hit && (hit === el || el.contains(hit))
  window.__loupeClick = el
  return {
    found: true,
    label: label.slice(0, 60),
    x,
    y,
    reachable,
    hitInstead: reachable ? undefined : hit && hit.tagName.toLowerCase() + (hit.id ? '#' + hit.id : ''),
    ...(g.exempt ? { exempt: g.exempt } : {}),
    ...(g.allowed ? { allowed: g.allowed, wouldRefuse: g.wouldRefuse } : {}),
  }
}

// Runs in the page: start watching what a press changes — any DOM mutation outside Loupe's own
// nodes, focus, and the target's own state (aria-selected / -expanded / -checked / -pressed,
// data-state, open, checked, value).
function clickWatch(): boolean {
  const el = window.__loupeClick
  const stateOf = (e: Element | null | undefined): string => {
    if (!e) return ''
    const ctl = e as HTMLInputElement & HTMLDetailsElement
    return [
      e.getAttribute('aria-selected'),
      e.getAttribute('aria-expanded'),
      e.getAttribute('aria-checked'),
      e.getAttribute('aria-pressed'),
      e.getAttribute('data-state'),
      ctl.open,
      ctl.checked,
      ctl.value,
    ].join('|')
  }
  const w: LoupeClickWatch = { n: 0, focus: document.activeElement, state: stateOf(el), stateOf }
  w.mo = new MutationObserver((list) => {
    for (const m of list) {
      const targetEl = m.target as Element
      if (!(targetEl.closest?.('#loupe-overlay,#loupe-still') || targetEl.id === 'loupe-still')) w.n++
    }
  })
  w.mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  window.__loupeClickWatch = w
  return true
}

// Runs in the page: did anything change since clickWatch?
function clickChanged(): { changed: boolean; mutations?: number; stateChanged?: boolean } {
  const w = window.__loupeClickWatch
  if (!w) return { changed: true }
  const el = window.__loupeClick
  const state = w.stateOf(el)
  return {
    changed: w.n > 0 || document.activeElement !== w.focus || state !== w.state || !el?.isConnected,
    mutations: w.n,
    stateChanged: state !== w.state,
  }
}

// A guarded click with real input: the mouse moves, presses and releases on
// the element, so libraries that act on pointerdown / mousedown (Radix, Headless UI)
// respond as they do to a person. When the mouse can't reach it (covered, outside
// a tiny or hidden window), input isn't answered, or the mouse press changed nothing
// at all — no DOM mutation, no focus move, the target's own state (aria-selected,
// aria-expanded, data-state…) the same, the URL the same: what a hidden window does
// with input that never arrives — the same sequence is dispatched on the element
// itself: pointerdown, mousedown, focus, pointerup, mouseup, click (pointerType
// 'mouse', button 0) — never a bare element.click(), which such widgets ignore.
// Reports which path worked (`via`, and `tried` when the first did nothing).
// opts: { allow: '<reason>' (press a refused element anyway — not the profile's own
// safety.never), profileNever }.
export async function guardedClick(
  conn: CdpConnection,
  targetSel: string,
  never: string,
  opts: GuardOptions = {},
): Promise<GuardedClickResult> {
  const t = await conn.evaluate<ClickTargetResult>(
    `(() => { ${PAGE_HELPERS} return (${clickTarget.toString()})(${JSON.stringify(targetSel)}, ${JSON.stringify(never)}, ${JSON.stringify({ allow: opts.allow || '', profileNever: opts.profileNever || '' })}) })()`,
  )
  if (!t.found) return { ...t, clicked: false }
  const before = await conn.evaluate<string>('location.href')
  let via = 'mouse'
  let why = ''
  const tried: string[] = []
  if (t.reachable) {
    await conn.evaluate(`(${clickWatch.toString()})()`)
    // A window that isn't painting may never answer input: bounded waits, then the DOM sequence.
    const events: [string, Record<string, unknown>][] = [
      ['mouseMoved', {}],
      ['mousePressed', { button: 'left', buttons: 1, clickCount: 1 }],
      ['mouseReleased', { button: 'left', buttons: 0, clickCount: 1 }],
    ]
    for (const [type, extra] of events) {
      const r = await conn.call('Input.dispatchMouseEvent', { type, x: t.x, y: t.y, ...extra }, 8000)
      if (r?.error) {
        why = `mouse input not answered (${r.error.message ?? 'error'})`
        break
      }
      if (type === 'mousePressed') await wait(30)
    }
    if (!why) {
      await settle(conn, 200, 1500)
      const ch = await conn
        .evaluate<{ changed: boolean }>(`(${clickChanged.toString()})()`)
        .catch(() => ({ changed: true }))
      if (!ch.changed && (await conn.evaluate<string>('location.href')) === before) {
        why =
          'the mouse press changed nothing (no DOM change, focus or state) — real input may not reach a hidden window'
        tried.push('mouse')
      }
    }
    await conn
      .evaluate('window.__loupeClickWatch?.mo.disconnect(); delete window.__loupeClickWatch')
      .catch(() => {})
  } else {
    why = t.hitInstead ? `covered by ${t.hitInstead}` : 'not under the mouse (outside the viewport)'
  }
  let worked = 'mouse'
  if (why) {
    via = 'dom-events'
    await conn.evaluate(`(${clickWatch.toString()})()`).catch(() => {})
    await conn.evaluate(`(${domPress.toString()})()`)
    await settle(conn, 200, 1500)
    const ch = await conn
      .evaluate<{ changed: boolean }>(`(${clickChanged.toString()})()`)
      .catch(() => ({ changed: true }))
    worked = ch.changed || (await conn.evaluate<string>('location.href')) !== before ? 'dom-events' : 'none'
    tried.push('dom-events')
    await conn
      .evaluate('window.__loupeClickWatch?.mo.disconnect(); delete window.__loupeClickWatch')
      .catch(() => {})
  }
  await conn.evaluate('delete window.__loupeClick').catch(() => {})
  await settle(conn)
  const after = await conn.evaluate<{ url: string; dialogs: string[]; selectedTabs: string[] }>(
    `({ url: location.href, dialogs: [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(d => d.getBoundingClientRect().width).map(d => (d.getAttribute('aria-label') || d.querySelector('h1,h2,h3,[role=heading]')?.textContent || 'dialog').trim().slice(0,60)), selectedTabs: [...document.querySelectorAll('[role=tab][aria-selected=true]')].map(t => t.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40)).slice(0, 6) })`,
  )
  return {
    clicked: true,
    via,
    ...(tried.length > 1 ? { tried } : {}),
    worked,
    ...(why ? { why } : {}),
    label: t.label,
    ...(t.exempt ? { exempt: t.exempt } : {}),
    ...(t.allowed ? { allowed: t.allowed, wouldRefuse: t.wouldRefuse } : {}),
    ...(t.hitInstead ? { coveredBy: t.hitInstead } : {}),
    after: { ...after, urlChanged: after.url !== before },
  }
}

// Runs in the page: the press a person's mouse makes, dispatched on the element
// clickTarget chose — in the order Chromium fires it, so handlers on pointerdown,
// mousedown, focus or click all see what they expect.
export function domPress(): boolean {
  const el = window.__loupeClick
  if (!el || !el.isConnected) return false
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  const mouse = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: x,
    clientY: y,
    screenX: x,
    screenY: y,
    button: 0,
    detail: 1,
  }
  const pointer = {
    ...mouse,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    width: 1,
    height: 1,
  }
  const fire = (
    type: string,
    init: PointerEventInit | MouseEventInit,
    Kind: typeof PointerEvent | typeof MouseEvent,
  ): boolean => el.dispatchEvent(new Kind(type, init))
  fire('pointerover', { ...pointer, buttons: 0 }, PointerEvent)
  fire('pointerenter', { ...pointer, buttons: 0, bubbles: false }, PointerEvent)
  fire('mouseover', { ...mouse, buttons: 0 }, MouseEvent)
  fire('mouseenter', { ...mouse, buttons: 0, bubbles: false }, MouseEvent)
  fire('pointermove', { ...pointer, buttons: 0 }, PointerEvent)
  fire('mousemove', { ...mouse, buttons: 0 }, MouseEvent)
  // A cancelled pointerdown suppresses the compatibility mouse events, as in Chromium; click still follows.
  const pointerOk = fire('pointerdown', { ...pointer, buttons: 1, pressure: 0.5 }, PointerEvent)
  const mouseOk = pointerOk ? fire('mousedown', { ...mouse, buttons: 1 }, MouseEvent) : true
  if (mouseOk) {
    const focusable = el.closest(
      'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=true]',
    ) as HTMLElement | null
    if (focusable && document.activeElement !== focusable) focusable.focus({ preventScroll: true })
  }
  fire('pointerup', { ...pointer, buttons: 0, pressure: 0 }, PointerEvent)
  if (pointerOk) fire('mouseup', { ...mouse, buttons: 0 }, MouseEvent)
  fire('click', { ...pointer, buttons: 0 }, PointerEvent)
  return true
}

// Wait until the DOM has been quiet for `quiet` ms (or `max` passes) — after a click, a nav, a hash change.
export async function settle(conn: CdpConnection, quiet = 250, max = 2500): Promise<void> {
  await conn
    .evaluate(
      `new Promise((done) => {
    let t = setTimeout(finish, ${quiet}); const stop = setTimeout(finish, ${max})
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(finish, ${quiet}) })
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    function finish() { mo.disconnect(); clearTimeout(t); clearTimeout(stop); let d = false; const f = () => { if (!d) { d = true; done(true) } }; requestAnimationFrame(f); setTimeout(f, 150) }
  })`,
    )
    .catch(() => {})
}

// ------------------------------------------------------------------ in-page helpers
// The click guard, in the page: is pressing this element consequential? A label
// matching the never pattern (save, delete, send, pay, restart… plus the
// profile's safety.never), or a button that submits a form. `cdp click`,
// `health --click` and `controls` all ask this one function. Serialised into the page.
//
// Two phrasings the default words catch are not consequential, and pass with a reason
// (`exempt`) — but never when the label also matches the profile's own `profileNever`:
//   · "Send … to chat / composer / prompt / input / editor / clipboard" (Send to chat,
//     Send marked to chat) — attaches to a draft; nothing leaves until the user sends it
//   · "Remove <file>" / "Remove attachment" on a chip beside a draft (a textarea,
//     contenteditable or file input within a few levels) — drops an unsaved attachment
// `allow` (cdp click --allow "<reason>") presses a refused element anyway, except one in the
// profile's safety.never; the caller logs it.
export function guardOf(el: Element, never: string, opts: GuardOptions = {}): GuardResult {
  const ctl = el as HTMLButtonElement | HTMLInputElement
  const label = (
    el.getAttribute('aria-label') ||
    el.textContent ||
    el.getAttribute('title') ||
    ctl.value ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim()
  const risky = new RegExp(`\\b(${never})\\b`, 'i')
  const own = opts.profileNever ? new RegExp(`\\b(${opts.profileNever})\\b`, 'i') : null
  // Every <button> reports type 'submit' by default — it only submits when it belongs to a form.
  const submits = !!ctl.form && (ctl.type === 'submit' || (el.tagName === 'INPUT' && ctl.type === 'image'))
  if (!risky.test(label) && !submits) return { refused: false, label }
  const ownHit = !!own && own.test(label)
  if (!submits && !ownHit) {
    // A row or header that unfolds is named by its content; pressing it only opens or closes it.
    if (el.hasAttribute('aria-expanded') && !el.hasAttribute('aria-haspopup') && label.split(' ').length > 2) {
      return { refused: false, label, exempt: 'only opens or closes' }
    }
    const otherWords = (rest: string): boolean => !risky.test(rest)
    const send = label.match(
      /^send\b(.*)\bto (the )?(chat|composer|prompt|input|editor|clipboard|draft|message box)$/i,
    )
    if (send && otherWords(send[1])) {
      return { refused: false, label, exempt: 'attaches to a draft — nothing is sent until the user sends it' }
    }
    const rm = label.match(/^remove\s+(attachment|file|image|screenshot|\S+\.[a-z0-9]{1,5})\b(.*)$/i)
    if (rm && otherWords(rm[2])) {
      let draft = false
      for (let a = el.parentElement, i = 0; a && i < 4 && !draft; a = a.parentElement, i++) {
        draft = !!a.querySelector('textarea,[contenteditable=true],[contenteditable=""],input[type=file]')
      }
      if (draft) return { refused: false, label, exempt: 'removes an unsaved attachment chip from a draft' }
    }
  }
  const reason = submits
    ? 'submits a form'
    : ownHit
      ? "in the project's safety.never — never clicked"
      : 'label sounds consequential — never clicked'
  if (opts.allow && !ownHit) return { refused: false, label, allowed: opts.allow, wouldRefuse: reason }
  return {
    refused: true,
    label,
    reason: ownHit && opts.allow ? `${reason} (--allow can't override the project's safety.never)` : reason,
  }
}

// A CSS selector that matches this element and no other — an id when it is
// unique, else a short path of tag, a stable attribute or classes, and
// :nth-of-type where siblings share a tag. Usable by `cdp mark`. Serialised into the page.
export function selectorFor(el: Element | null | undefined): string {
  if (!el || el.nodeType !== 1) return ''
  const esc = (v: string): string => CSS.escape(v)
  const unique = (q: string): boolean => {
    try {
      return document.querySelectorAll(q).length === 1
    } catch {
      return false
    }
  }
  if (el.id && unique('#' + esc(el.id))) return '#' + esc(el.id)
  const parts: string[] = []
  for (let e: Element | null = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
    if (e !== el && e.id && unique('#' + esc(e.id))) {
      parts.unshift('#' + esc(e.id))
      const q = parts.join(' > ')
      if (unique(q)) return q
      continue
    }
    let s = e.tagName.toLowerCase()
    const attr = ['data-slot', 'data-testid', 'role', 'aria-label', 'name'].find((a) => {
      const v = e!.getAttribute(a)
      return e!.hasAttribute(a) && v && v.length < 40
    })
    if (attr) {
      s += `[${attr}="${(e.getAttribute(attr) ?? '').replace(/["\\]/g, '\\$&')}"]`
    } else {
      const cls = [...e.classList]
        .filter((c) => c.length < 30 && !/[:[\]/.()%#!@]/.test(c))
        .slice(0, 2)
      if (cls.length) s += '.' + cls.map(esc).join('.')
    }
    const p = e.parentElement
    if (p) {
      const same = [...p.children].filter((c) => c.tagName === e!.tagName)
      if (same.length > 1) s += `:nth-of-type(${same.indexOf(e) + 1})`
    }
    parts.unshift(s)
    const q = parts.join(' > ')
    if (unique(q)) return q
    if (e === document.body) return q
  }
  return parts.join(' > ')
}

// A short CSS-ish path for an element — tag, id or first classes — for reports.
// Serialised into the page with the functions that use it.
export function elementPath(el: Element | null | undefined): string {
  const bits: string[] = []
  for (let e: Element | null | undefined = el, i = 0; e && e.nodeType === 1 && i < 3; e = e.parentElement, i++) {
    let s = e.tagName.toLowerCase()
    if (e.id) {
      bits.unshift(s + '#' + e.id)
      break
    }
    const cls = (e.getAttribute('class') || '')
      .split(/\s+/)
      .filter((c) => c && !/[:[\]/]/.test(c))
      .slice(0, 2)
    if (cls.length) s += '.' + cls.join('.')
    bits.unshift(s)
  }
  return bits.join(' > ')
}

// Find one element by CSS or `text=<exact text>` (the smallest element with it),
// preferring one that is rendered. Serialised into the page.
export function findElement(sel: string | null | undefined): Element | null {
  if (!sel) return null
  const shown = (e: Element): boolean => {
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'
  }
  try {
    if (sel.startsWith('text=')) {
      const want = sel.slice(5).trim()
      let best: Element | null = null
      let bestShown: Element | null = null
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#loupe-overlay')) continue
        if ((el.textContent || '').replace(/\s+/g, ' ').trim() !== want) continue
        if (!best || best.contains(el)) best = el
        if (shown(el) && (!bestShown || bestShown.contains(el))) bestShown = el
      }
      return bestShown ?? best
    }
    const all = [...document.querySelectorAll(sel)].filter((e) => !e.closest('#loupe-overlay'))
    return all.find(shown) ?? all[0] ?? null
  } catch {
    return null
  }
}

// An element's box as a Page.captureScreenshot clip, padded by `pad`.
// getBoundingClientRect is relative to the layout viewport; a clip is in CSS
// pixels of the document (Chromium multiplies by the device pixel ratio itself,
// and `scale` is a separate factor) — so the page's scroll offsets are added.
// Without them a crop after any scroll lands that many pixels above the element.
// Serialised into the page.
export function clipOf(el: Element, pad = 0): ClipRect {
  const r = el.getBoundingClientRect()
  const x = Math.max(0, r.left + scrollX - pad)
  const y = Math.max(0, r.top + scrollY - pad)
  return {
    x,
    y,
    width: Math.max(1, r.right + scrollX + pad - x),
    height: Math.max(1, r.bottom + scrollY + pad - y),
  }
}

// The words of an element as they are read out: aria-hidden parts (a shortcut hint, an icon
// letter) left out, and a space between boxes, so "Approve" + "Y" is not "ApproveY".
// Serialised into the page.
export function textOf(el: Element): string {
  let t = ''
  const walk = (n: Node): void => {
    if (n.nodeType === 3) {
      t += n.textContent
      return
    }
    if (n.nodeType !== 1) return
    const elem = n as Element
    if (elem.getAttribute('aria-hidden') === 'true' || /^(script|style)$/i.test(elem.tagName)) return
    const box = elem !== el && getComputedStyle(elem).display !== 'inline'
    if (box) t += ' '
    elem.childNodes.forEach(walk)
    if (box) t += ' '
  }
  walk(el)
  return t.replace(/\s+/g, ' ').trim()
}

// Can the focus ring this element shows right now be seen? A ring outside the element is
// drawn, but lost where the window or a scrolling ancestor cuts it off: at least two sides
// must be left. Serialised into the page.
export function ringSeen(el: Element): boolean {
  const c = getComputedStyle(el)
  const r = el.getBoundingClientRect()
  const outline = c.outlineStyle === 'none' ? 0 : parseFloat(c.outlineWidth) || 0
  if (!outline && (c.boxShadow === 'none' || /inset/.test(c.boxShadow))) return true
  const out = outline ? (parseFloat(c.outlineOffset) || 0) + outline / 2 : 1
  if (out <= 0) return true
  let [x0, y0, x1, y1] = [0, 0, innerWidth, innerHeight]
  if (c.position !== 'fixed') {
    for (
      let a = el.parentElement;
      a && a !== document.body && a !== document.documentElement;
      a = a.parentElement
    ) {
      const s = getComputedStyle(a)
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const b = a.getBoundingClientRect()
        x0 = Math.max(x0, b.left)
        y0 = Math.max(y0, b.top)
        x1 = Math.min(x1, b.right)
        y1 = Math.min(y1, b.bottom)
      }
      if (s.position === 'fixed') break
    }
  }
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  if (cx < x0 || cx > x1 || cy < y0 || cy > y1) return true // scrolled away: nothing to say about it
  return [r.top - out >= y0, r.bottom + out <= y1, r.left - out >= x0, r.right + out <= x1].filter(Boolean).length >= 2
}

// An element's size to a pointer: its box, or a larger ::before / ::after laid over it to take
// presses. Serialised into the page.
export function hitSize(el: Element): { w: number; h: number } {
  const r = el.getBoundingClientRect()
  let [w, h] = [r.width, r.height]
  const own = getComputedStyle(el)
  if (own.position !== 'static' && own.overflow === 'visible') {
    for (const p of ['::before', '::after']) {
      const c = getComputedStyle(el, p)
      if (
        c.content === 'none' ||
        c.content === 'normal' ||
        c.position !== 'absolute' ||
        c.pointerEvents === 'none'
      ) {
        continue
      }
      w = Math.max(w, parseFloat(c.width) || 0)
      h = Math.max(h, parseFloat(c.height) || 0)
    }
  }
  return { w, h }
}

// An expression that defines the helpers, for composing page-side code.
export const PAGE_HELPERS = `const elementPath = ${elementPath.toString()}; const findElement = ${findElement.toString()}; const clipOf = ${clipOf.toString()}; const textOf = ${textOf.toString()}; const hitSize = ${hitSize.toString()}; const ringSeen = ${ringSeen.toString()}; const guardOf = ${guardOf.toString()}; const selectorFor = ${selectorFor.toString()};`

// Run a command body; LoupeError exits with its own code, anything else with 1.
export async function main(fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn()
  } catch (err) {
    console.error(errorMessage(err))
    process.exitCode = err instanceof LoupeError ? err.code : 1
  }
}
