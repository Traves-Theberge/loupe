// Loupe — a tab of Loupe's own headless browser that looks and never changes anything: requests
// that could write are stopped once the page is there, dialogs are answered, motion stands
// still. Used by screens.mjs (a picture of every screen) and the app board's Mark up.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PAGE_HELPERS,
  capture,
  connect,
  decodePng,
  fontsReady,
  guardOf,
  isTouchWidth,
  loaded,
  parseSize,
  selectorFor,
  settle,
  textOf,
  wait,
} from './cdp-connect.mjs'
import type { CdpConnection } from './cdp-connect.mjs'
import type { PageAbout } from './app-find.mjs'
import type { CopyPageResult } from './book-copy.mjs'

const scripts = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TALLEST = 10000

/** How far a whole copy goes into a page: menus in menus, and what those open, until nothing new comes. */
export const DEEP = { depth: 6, max: 60 }

export const STILL = `(() => { if (document.getElementById('loupe-still')) return; const s = document.createElement('style'); s.id = 'loupe-still'; s.textContent = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important;caret-color:transparent!important;scroll-behavior:auto!important}'; document.head?.append(s) })()`
const QUIET = 'window.open = () => null; window.print = () => {}'

export interface QuietTabState {
  guarding: boolean
  stopped: number
  asked: Map<string, number>
  times: Map<string, number>
  last: number
}

export interface QuietTab {
  conn: CdpConnection
  state: QuietTabState
  own: boolean
  home?: string
  end: () => Promise<void>
}

export interface OpenerItem {
  key: string
  label: string
  kind: 'tab' | 'menu' | 'section' | 'button' | 'point'
  refused?: string
}

export interface AimResult {
  x: number
  y: number
  box: [number, number, number, number]
  free: boolean
}

export interface PressResult {
  view: Buffer
  over: string
  layered: boolean
  url: string
  sign: string
}

export interface VisitRules<TCopy = CopyPageResult, TAbout = PageAbout> {
  never: string
  own: string
  depth: number
  max: number
  copy?: (t: QuietTab) => Promise<TCopy>
  about?: () => TAbout
  stop?: (out: VisitResult<TCopy, TAbout>) => boolean
}

export interface VisitInsideEntry<TCopy = CopyPageResult> {
  path: string[]
  kind: OpenerItem['kind']
  picture: Buffer
  copy: TCopy
}

export interface VisitResult<TCopy = CopyPageResult, TAbout = PageAbout> {
  picture: Buffer
  copy: TCopy
  inside: VisitInsideEntry<TCopy>[]
  refused: Map<string, string>
  elsewhere: Set<string>
  links: string[]
  about: TAbout | null
  full: boolean
}

export async function tab(
  port: number,
  n: number | string,
  { own, apart = own }: { own: boolean; apart?: boolean },
): Promise<QuietTab> {
  const mark = `about:blank#loupe-screens-${process.pid}-${n}`
  // A window of its own in Loupe's own browser: a tab behind another isn't painted, and its
  // picture never comes. In a browser the user has open, only a tab.
  const newWindow = apart
  const opener = newWindow ? await connect({ port, warnHidden: false }) : null
  const id: string = newWindow
    ? (await opener!.call('Target.createTarget', { url: mark, newWindow })).targetId
    : ((await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(mark)}`, { method: 'PUT' }).then((r) =>
        r.json(),
      )) as { id: string }).id
  opener?.close()
  const conn = await connect({ port, pageMatch: mark, warnHidden: false })
  const state: QuietTabState = {
    guarding: false,
    stopped: 0,
    asked: new Map(),
    times: new Map(),
    last: 0,
  }
  conn.listen((m) => {
    const method = m.method ?? ''
    const params = m.params ?? {}
    // What the page is still waiting for. A stream never ends, so it doesn't count.
    // Nor does one asked again and again: that is a page keeping itself up to date.
    if (
      method === 'Network.requestWillBeSent' &&
      !['EventSource', 'WebSocket', 'Ping', 'Media'].includes(params.type)
    ) {
      const u: string = params.request.url
      const count = (state.times.get(u) ?? 0) + 1
      state.times.set(u, count)
      if (count > 2) return
      state.asked.set(params.requestId, Date.now())
      state.last = Date.now()
    }
    if (method === 'Network.responseReceived' && /event-stream/.test(params.response.mimeType)) {
      state.asked.delete(params.requestId)
    }
    if (/^Network\.loading(Finished|Failed)$/.test(method) && state.asked.delete(params.requestId)) {
      state.last = Date.now()
    }
    if (method === 'Page.javascriptDialogOpening') {
      conn.call('Page.handleJavaScriptDialog', { accept: params.type === 'beforeunload' })
    }
    if (method !== 'Fetch.requestPaused') return
    const { requestId, request } = params
    let reads = ['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    if (!reads) {
      try {
        const q: unknown = JSON.parse(request.postData ?? '')
        reads = [q].flat().every((x: unknown) => {
          const query =
            typeof x === 'object' && x !== null ? (x as { query?: unknown }).query : undefined
          return (
            typeof query === 'string' &&
            !/^\s*(mutation|subscription)\b/.test(query) &&
            !/\bmutation\b/.test(query)
          )
        })
      } catch {}
    }
    if (!state.guarding || reads) {
      conn.call('Fetch.continueRequest', { requestId })
      return
    }
    state.stopped++
    conn.call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
  })
  await conn.call('Page.enable')
  await conn.call('Network.enable')
  await conn.call('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await conn.call('Page.setInterceptFileChooserDialog', { enabled: true })
  await conn.call('Emulation.setFocusEmulationEnabled', { enabled: true })
  await conn.call('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  await conn.call('Page.addScriptToEvaluateOnNewDocument', { source: QUIET })
  return {
    conn,
    state,
    own,
    end: async () => {
      conn.close()
      await fetch(`http://127.0.0.1:${port}/json/close/${id}`).catch(() => {})
    },
  }
}

/** Until the page has all it asked for, and asks for nothing more: a slow app is not copied while it loads. */
async function answered({ state }: { state: QuietTabState }, ms: number): Promise<void> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) {
    if (!state.asked.size && Date.now() - state.last > 300) return
  }
}

export async function go(t: QuietTab, url: string): Promise<void> {
  const { conn, state } = t
  state.guarding = false
  state.asked.clear()
  state.times.clear()
  await conn.call('Page.navigate', { url: 'about:blank' }) // the same address again, or only another #, would not load
  const r = await conn.call('Page.navigate', { url })
  if (r.errorText && r.errorText !== 'net::ERR_ABORTED') throw new Error(`it did not open: ${r.errorText}`)
  await wait(150)
  await loaded(conn)
  await answered(t, 12000)
  await fontsReady(conn)
  await conn.evaluate(STILL).catch(() => {})
  await settle(conn, 250, 5000)
  t.home = await conn.evaluate<string>('location.href')
  state.guarding = true
}

/** The view as it is; the whole page when it is longer and nothing lies over it. */
export async function shoot(
  conn: CdpConnection,
  view: Buffer,
  [width]: [number, number],
  over: boolean,
): Promise<Buffer> {
  if (over) return view
  const tall = await conn.evaluate<number>('Math.ceil(document.documentElement.scrollHeight)')
  const h = await conn.evaluate<number>('innerHeight')
  if (tall <= h + 4) return view
  return capture(conn, {
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height: Math.min(tall, TALLEST), scale: 1 },
  })
}

export const freePort = (): Promise<number> =>
  new Promise((ok, no) => {
    const s = createServer()
    s.once('error', no)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      const port = addr && typeof addr === 'object' ? addr.port : 0
      s.close(() => ok(port))
    })
  })

export const cdp = (port: number, ...a: string[]): Promise<{ code: number | null; err: string }> =>
  new Promise((done) => {
    const c = spawn(process.execPath, [join(scripts, 'cdp.mjs'), '--port', String(port), ...a], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    })
    let err = ''
    c.stderr.on('data', (d) => (err += d))
    c.on('close', (code) => done({ code, err }))
  })

// ------------------------------------------------------------------ in the page
/** What can be opened here: [{ key, label, kind, refused? }], each once, though a list has it on every row. */
export function openers(never: string, own: string, declaredOnly: boolean): OpenerItem[] {
  const seen = (el: Element): boolean => {
    const r = el.getBoundingClientRect()
    const c = getComputedStyle(el)
    return (
      r.width > 2 &&
      r.height > 2 &&
      c.visibility === 'visible' &&
      Number(c.opacity) > 0.05 &&
      !el.closest('[inert],[aria-hidden=true]')
    )
  }
  // Behind an open dialog nothing can be pressed.
  const top = [...document.querySelectorAll('dialog:modal,[role=dialog][aria-modal=true],[role=alertdialog]')]
    .filter(seen)
    .at(-1)
  const OPENS =
    /^(add|new|create|edit|open|show|view|see|more|menu|options|settings|filters?|sort|details?|info|help|about|preview|expand|customi[sz]e|configure|manage|choose|select|pick|change|invite|import|export|share|next|continue|get started|start|search|notifications?|account|profile|shortcuts|keys|annotate)\b|(\.\.\.|…)$/i
  // A control is known by its first line of words: a count, a key or a line below is not its name.
  const spaced = (el: Element, name: string): string => {
    if (!name || el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') || !textOf(el).trim()) return name
    const w = document.createTreeWalker(el, 4)
    const range = document.createRange()
    let t = ''
    let end: DOMRect | null = null
    let last: Element | null = null
    const blockOf = (e: Element): Element => {
      while (e !== el && getComputedStyle(e).display === 'inline' && e.parentElement) e = e.parentElement
      return e
    }
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
      if (!n.data.trim() || n.parentElement?.closest('[aria-hidden=true],script,style')) continue
      range.selectNodeContents(n)
      const r = range.getBoundingClientRect()
      const box = blockOf(n.parentElement!)
      if (
        end &&
        /\p{L}{2}/u.test(t) &&
        (box !== last || (r.left - end.right > 1 && /^\s*(\d+|\p{Lu}\d*)\s*$/u.test(n.data)))
      ) {
        break
      }
      if (end && (r.left - end.right > 3 || r.top >= end.bottom - 2)) t += ' '
      t += n.data
      end = r
      last = box
    }
    return t.replace(/\s+/g, ' ').trim() || name
  }
  const short = (t: string): string => {
    t = t.trim()
    return t.length <= 60 ? t : t.slice(0, 60).replace(/\s+\S*$/, '')
  }
  const out = new Map<string, OpenerItem>()
  const kinds = new Set<string>()
  for (const el of (top ?? document).querySelectorAll(
    'button,summary,[role=button],[role=tab],[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[popovertarget],[commandfor]',
  )) {
    const btn = el as HTMLButtonElement
    if (
      !seen(el) ||
      btn.disabled ||
      el.getAttribute('aria-disabled') === 'true' ||
      el.matches('input,select,textarea,a[href]:not([aria-haspopup]):not([aria-expanded])')
    ) {
      continue
    }
    const pop = el.getAttribute('aria-haspopup')
    const kind: OpenerItem['kind'] =
      el.getAttribute('role') === 'tab'
        ? 'tab'
        : pop && pop !== 'false'
          ? 'menu'
          : el.tagName === 'SUMMARY' || el.hasAttribute('aria-expanded')
            ? 'section'
            : el.hasAttribute('popovertarget') || el.hasAttribute('commandfor')
              ? 'menu'
              : 'button'
    if (kind === 'tab' && el.getAttribute('aria-selected') === 'true') continue
    if (
      el.getAttribute('aria-expanded') === 'true' ||
      (el.tagName === 'SUMMARY' && (el.parentElement as HTMLDetailsElement | null)?.open)
    ) {
      continue
    }
    const guard = guardOf(el, never, { profileNever: own })
    const label = short(
      spaced(el, guard.label) ||
        (el.querySelector('img[alt]') as HTMLImageElement | null)?.alt ||
        el.querySelector('svg title')?.textContent ||
        '',
    )
    if (kind === 'button' && (declaredOnly || !OPENS.test(label))) continue
    // Rows repeat a control: the first stands for all. One without a name is known by its place.
    const layer = el.closest('dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[popover]')
    const key = `${kind}:${label || selectorFor(el).replace(/:nth-[a-z-]+\(\d+\)/g, '')}${layer ? ` in ${layer.getAttribute('aria-label') || layer.id || layer.getAttribute('role') || 'dialog'}` : ''}`
    if (out.has(key)) continue
    // Of rows that unfold, or "Edit <this>" and "Edit <that>", one shows what they all do.
    let shape = ''
    for (let e: Element | null = el, i = 0; e && i < 4; e = e.parentElement, i++) {
      shape += `${e.tagName}.${[...e.classList].filter((c) => !/active|open|current|selected|\d/.test(c)).join('.')}<`
    }
    const alike =
      kind === 'section'
        ? `section ${shape}`
        : kind !== 'tab' && label.includes(' ')
          ? `${kind} ${label.split(' ')[0]} ${shape}`
          : key
    if (kinds.has(alike) && !guard.refused) continue
    kinds.add(alike)
    out.set(key, {
      key,
      label: label || 'Button without a name',
      kind,
      ...(guard.refused ? { refused: guard.reason } : {}),
    })
    ;(window.__loupeOpeners ??= new Map()).set(key, el)
  }
  // A menu that comes by pointing at it says nothing of itself: a list, hidden, inside what is pointed at.
  for (const li of (top ?? document).querySelectorAll('li,[role=none],[role=menuitem],nav>div,nav>*>div')) {
    const list = [...li.children].find(
      (c) => c.matches('ul,ol,[role=menu],div') && !seen(c) && c.querySelector('a[href],button,[role=menuitem]'),
    )
    const el = list && [...li.children].find((c) => c !== list && c.matches('a,button,span,div') && seen(c))
    if (!el || [...out.values()].some((o) => window.__loupeOpeners?.get(o.key) === el)) continue
    const label = short(textOf(el) || el.getAttribute('aria-label') || '')
    const key = `point:${label}`
    if (!label || out.has(key)) continue
    out.set(key, { key, label, kind: 'point' })
    ;(window.__loupeOpeners ??= new Map()).set(key, el)
  }
  return [...out.values()]
}

/** Bring one into view; where to press it, and its box. */
export function aim(key: string): AimResult | null {
  const el = window.__loupeOpeners?.get(key)
  if (!el?.isConnected) return null
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  const hit = document.elementFromPoint(x, y)
  window.__loupeClick = el
  return {
    x,
    y,
    box: [r.left, r.top, r.right, r.bottom],
    free: !!hit && (el.contains(hit) || hit.contains(el)),
  }
}

/** What lies over the page now, as a signature: the same dialog from two buttons is one. */
export function layers(): string {
  return [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[popover]')]
    .filter((e) => {
      const r = e.getBoundingClientRect()
      return (
        r.width > 8 &&
        r.height > 8 &&
        getComputedStyle(e).visibility === 'visible' &&
        (!e.hasAttribute('popover') || e.matches(':popover-open'))
      )
    })
    .map((e) => {
      const r = e.getBoundingClientRect()
      return `${Math.round(r.width)}x${Math.round(r.height)}:${(e as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 300)}`
    })
    .join('|')
}

export const linksHere = (): string[] => [
  ...new Set(
    [...document.querySelectorAll('a[href]')]
      .filter(
        (a) =>
          (a as HTMLAnchorElement).origin === location.origin &&
          !a.hasAttribute('download') &&
          !a.closest('[aria-hidden=true]'),
      )
      .map(
        (a) =>
          (a as HTMLAnchorElement).href +
          '\n' +
          (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      ),
  ),
]

// ------------------------------------------------------------------ pressing
/** Pixels that differ, but for the pressed control itself. */
export function changed(a: Buffer, b: Buffer, box: [number, number, number, number]): number {
  const p = decodePng(a)
  const q = decodePng(b)
  if (!p || !q || p.width !== q.width || p.height !== q.height || p.bpp !== q.bpp) return Infinity
  const [l, t, r, bt] = [box[0] - 6, box[1] - 6, box[2] + 6, box[3] + 6]
  let n = 0
  for (let y = 0, i = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++, i += p.bpp) {
      if (
        Math.abs(p.px[i] - q.px[i]) + Math.abs(p.px[i + 1] - q.px[i + 1]) + Math.abs(p.px[i + 2] - q.px[i + 2]) >
          24 &&
        !(x >= l && x <= r && y >= t && y <= bt)
      ) {
        n++
      }
    }
  }
  return n
}

export const ENOUGH = 1200 // a small menu is about 10,000

export const find = (t: QuietTab, rules: Pick<VisitRules, 'never' | 'own'>): Promise<OpenerItem[]> =>
  t.conn.evaluate<OpenerItem[]>(
    `(() => { ${PAGE_HELPERS} window.__loupeOpeners = new Map(); return (${openers.toString()})(${JSON.stringify(rules.never)}, ${JSON.stringify(rules.own)}, ${!t.own}) })()`,
  )

/** Press one; answers what came up, or null when nothing did. */
export async function press(t: QuietTab, item: OpenerItem): Promise<PressResult | null> {
  const { conn } = t
  const at = await conn.evaluate<AimResult | null>(`(${aim.toString()})(${JSON.stringify(item.key)})`)
  if (!at) return null
  const pointed = item.kind === 'point'
  const rest = pointed ? await capture(conn) : null
  const under = await conn.evaluate<string>(`(${layers.toString()})()`)
  await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y })
  await wait(pointed ? 350 : 120) // its hover look and tooltip belong to "before"
  // A submenu can come by pointing alone; pressing would close it again.
  const came = await conn.evaluate<string>(`(${layers.toString()})()`)
  const byPointing = pointed || (item.kind === 'menu' && came !== under)
  const was = byPointing ? under : came
  const before = rest ?? (await capture(conn))
  if (byPointing) {
    await wait(200)
  } else if (at.free) {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await conn.call('Input.dispatchMouseEvent', {
        type,
        x: at.x,
        y: at.y,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 1,
      })
    }
  } else {
    await conn.evaluate('window.__loupeClick.click()').catch(() => {})
  }
  await wait(60)
  await loaded(conn, 8000)
  await answered(t, 3000)
  await conn.evaluate(STILL).catch(() => {})
  await settle(conn, 150, 2500)
  const url = await conn.evaluate<string>('location.href')
  const over = await conn.evaluate<string>(`(${layers.toString()})()`)
  const view = await capture(conn)
  if ((over === was || !over) && (byPointing && !pointed ? 0 : changed(before, view, at.box)) < ENOUGH) return null
  const decoded = decodePng(view)
  return {
    view,
    over: over !== was ? over : '',
    layered: Boolean(over),
    url,
    sign: over && over !== was ? over : createHash('sha1').update(decoded ? decoded.px : view).digest('hex'),
  }
}

/** One screen at one size: { picture, inside: [{ path, kind, picture }], refused, links, full }. */
export async function visit<TCopy = CopyPageResult, TAbout extends { links: unknown[] } = PageAbout>(
  t: QuietTab,
  screen: { url: string },
  size: string,
  rules: VisitRules<TCopy, TAbout>,
): Promise<VisitResult<TCopy, TAbout>> {
  const { conn } = t
  const wh = parseSize(size)!
  await conn.call('Emulation.setDeviceMetricsOverride', {
    width: wh[0],
    height: wh[1],
    deviceScaleFactor: 1,
    mobile: isTouchWidth(wh[0]),
  })
  await go(t, screen.url)
  const first = await capture(conn)
  const base = await conn.evaluate<string>(`(${layers.toString()})()`)
  const out: VisitResult<TCopy, TAbout> = {
    picture: await shoot(conn, first, wh, Boolean(base)),
    copy: (rules.copy ? await rules.copy(t) : null) as TCopy,
    inside: [],
    refused: new Map(),
    elsewhere: new Set(),
    links: await conn.evaluate<string[]>(`(${linksHere.toString()})()`),
    about: rules.about ? await conn.evaluate<TAbout>(`(${rules.about.toString()})()`) : null,
    full: false,
  }
  if (!rules.depth || rules.stop?.(out)) return out
  const signs = new Set<string>([base])
  const items = await find(t, rules)
  // What was offered on the way is not offered again further in; elsewhere the same name is another thing.
  const queue: { path: OpenerItem[]; items: OpenerItem[]; known: Set<string> }[] = [
    { path: [], items, known: new Set(items.map((i) => i.key)) },
  ]
  let fresh = true
  // To where a path leads: the page anew, and the same presses.
  const reach = async (path: OpenerItem[]): Promise<boolean> => {
    if (fresh && !path.length) return true
    await go(t, screen.url)
    for (const step of path) {
      await find(t, rules)
      if (!(await press(t, step))) return false
    }
    return true
  }
  // Escape closes most things. Only when the page then looks as it did at first is it used again.
  const back = async (): Promise<boolean> => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await conn.call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    }
    await conn.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
    await conn.evaluate('document.activeElement?.blur(); scrollTo(0, 0)').catch(() => {})
    await settle(conn, 120, 800)
    if (
      (await conn.evaluate<string>('location.href')) !== t.home ||
      (await conn.evaluate<string>(`(${layers.toString()})()`)) !== base
    ) {
      return false
    }
    return changed(first, await capture(conn), [0, 0, 0, 0]) === 0
  }
  while (queue.length) {
    const { path, items: here, known } = queue.shift()!
    for (const item of here) {
      if (item.refused) {
        out.refused.set(item.label, item.refused)
        continue
      }
      if (out.inside.length >= rules.max) {
        out.full = true
        return out
      }
      if (!(await reach(path))) break
      await find(t, rules)
      const got = await press(t, item)
      fresh = false
      if (!got) {
        fresh = !path.length && (await back())
        continue
      }
      if (got.url.replace(/#.*/, '') !== (t.home ?? '').replace(/#.*/, '')) {
        out.elsewhere.add(got.url)
        continue
      }
      if (signs.has(got.sign)) {
        fresh = !path.length && (await back())
        continue
      }
      signs.add(got.sign)
      const steps = [...path, item]
      out.inside.push({
        path: steps.map((s) => s.label),
        kind: item.kind,
        picture: await shoot(conn, got.view, wh, got.layered),
        copy: (rules.copy ? await rules.copy(t) : null) as TCopy,
      })
      if (rules.about && out.about) {
        const moreAbout = await conn.evaluate<{ links: unknown[] }>(`(${rules.about.toString()})()`)
        out.about.links.push(...moreAbout.links)
      }
      if (steps.length < rules.depth) {
        const more = (await find(t, rules)).filter((i) => !known.has(i.key))
        if (more.length) {
          queue.push({ path: steps, items: more, known: new Set([...known, ...more.map((i) => i.key)]) })
        }
      }
      fresh = !path.length && (await back())
    }
  }
  return out
}
