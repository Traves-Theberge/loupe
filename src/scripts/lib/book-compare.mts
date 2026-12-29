// Loupe — is a page of the booklet in the app yet? The approved page and a fresh copy of the app
// are opened side by side, copy against copy, at two sizes, and compared as pictures; what still
// differs is named by its element, with the values to change. Runs in Loupe's quiet tab.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { at, original } from './book.mjs'
import { settleAims } from './system-aims.mjs'
import { approvedFile, built, freshFile, noteMatch, onItsWay, readPlan } from './book-plan.mjs'
import { capture, decodePng, settle } from './cdp-connect.mjs'
import type { CdpConnection } from './cdp-connect.mjs'
import { go, shoot } from './quiet-tab.mjs'
import type { QuietTab } from './quiet-tab.mjs'

export interface DecodedPng {
  width: number
  height: number
  bpp: number
  px: Uint8Array
}

export interface DiffResult {
  count: number
  cells: Uint32Array
  cols: number
}

export type Box = [number, number, number, number]

export interface DiffArea {
  box: Box
  n: number
}

export interface CompareArea {
  at: string
  box: Box
  lp: number | null
  say: string
}

export interface CompareResult {
  same: boolean
  progress: number
  areas: CompareArea[]
  copy: string
}

export interface ServedPages {
  url: string
  close: () => void
}

interface NamedElement {
  tag: string
  lp: number
  text: string
  cls: string
  size: [number, number]
  look: Record<string, string>
}

interface CapturedView {
  png: DecodedPng
  named: (NamedElement | null)[]
}

const SIZES: readonly [number, number][] = [
  [1440, 900],
  [390, 844],
]
const CELL = 24
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
}

export const bare = (html: string): string =>
  html.replace('<link rel="stylesheet" href="/book/theme.css">', '')

/** The pages and what they share, for one comparison or check. */
export async function serve(
  root: string,
  pages: Record<string, string | null | undefined>,
): Promise<ServedPages> {
  const s = createServer((q, r) => {
    const path = (q.url ?? '/').split('?')[0]
    const own = /^\/book\/(styles|assets)\/([\w-]+\.\w+)$/.exec(path)
    const page = pages[path.slice(1)]
    r.setHeader('content-security-policy', "script-src 'none'; form-action 'none'")
    if (page != null) {
      r.setHeader('content-type', 'text/html; charset=utf-8')
      r.end(page)
      return
    }
    const file = own ? at(root, own[1], own[2]) : null
    if (!file || !existsSync(file)) {
      r.statusCode = 404
      r.end()
      return
    }
    r.setHeader('content-type', TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream')
    r.end(readFileSync(file))
  })
  await new Promise<void>((ok, no) => {
    s.once('error', no)
    s.listen(0, '127.0.0.1', () => ok())
  })
  const addr = s.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => {
      s.closeAllConnections()
      s.close()
    },
  }
}

/** Pixels of a and b that have no like in the other within a pixel, as a map of cells. */
export function differ(a: DecodedPng, b: DecodedPng): DiffResult {
  const w = Math.max(a.width, b.width)
  const h = Math.max(a.height, b.height)
  const cols = Math.ceil(w / CELL)
  const cells = new Uint32Array(cols * Math.ceil(h / CELL))

  const pixel = (p: DecodedPng, x: number, y: number): number =>
    x < p.width && y < p.height ? (y * p.width + x) * p.bpp : -1

  // Below a shorter page there is only its last row's ground.
  const like = (p: DecodedPng, i: number, q: DecodedPng, x: number, y: number): boolean => {
    for (let v = y - 1; v <= y + 1; v++) {
      for (let u = x - 1; u <= x + 1; u++) {
        if (u < 0 || v < 0) continue
        const j = pixel(q, u, v) < 0 ? pixel(q, 0, q.height - 1) : pixel(q, u, v)
        const diff =
          Math.abs(p.px[i] - q.px[j]) +
          Math.abs(p.px[i + 1] - q.px[j + 1]) +
          Math.abs(p.px[i + 2] - q.px[j + 2])
        if (diff <= 30) return true
      }
    }
    return false
  }

  let count = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = pixel(a, x, y)
      const j = pixel(b, x, y)
      if (
        i >= 0 &&
        j >= 0 &&
        a.px[i] === b.px[j] &&
        a.px[i + 1] === b.px[j + 1] &&
        a.px[i + 2] === b.px[j + 2]
      ) {
        continue
      }
      if ((i < 0 || like(a, i, b, x, y)) && (j < 0 || like(b, j, a, x, y))) continue
      count++
      cells[Math.floor(y / CELL) * cols + Math.floor(x / CELL)]++
    }
  }
  return { count, cells, cols }
}

/** Cells that touch, as boxes [x, y, w, h], the largest difference first. */
export function areasOf({ cells, cols }: { cells: Uint32Array; cols: number }): DiffArea[] {
  const seen = new Uint8Array(cells.length)
  const out: DiffArea[] = []
  for (let c = 0; c < cells.length; c++) {
    if (seen[c] || cells[c] < 4) continue
    let l = cols
    let t = Infinity
    let r = 0
    let b = 0
    let n = 0
    const stack = [c]
    while (stack.length) {
      const k = stack.pop()!
      if (seen[k] || cells[k] < 4) continue
      seen[k] = 1
      n += cells[k]
      const x = k % cols
      const y = Math.floor(k / cols)
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
      if (x) stack.push(k - 1)
      if (x < cols - 1) stack.push(k + 1)
      if (k >= cols) stack.push(k - cols)
      if (k + cols < cells.length) stack.push(k + cols)
    }
    out.push({ box: [l * CELL, t * CELL, (r - l + 1) * CELL, (b - t + 1) * CELL], n })
  }
  return out.sort((a, b) => b.n - a.n)
}

/** In the page: what is at the middle of each box, and how it looks. Serialized via toString(). */
function named(boxes: Box[]): (NamedElement | null)[] {
  const LOOK = [
    'color',
    'background-color',
    'font-size',
    'font-weight',
    'line-height',
    'letter-spacing',
    'text-align',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'gap',
    'border-radius',
    'border-top-width',
    'border-top-color',
    'display',
    'flex-direction',
    'justify-content',
    'align-items',
    'opacity',
    'box-shadow',
    'font-family',
  ]
  const all = [...document.querySelectorAll<HTMLElement>('[data-lp]')]
    .map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ e, r }) => r.width && r.height && getComputedStyle(e).visibility === 'visible')

  return boxes.map(([x, y, w, h]) => {
    const cut = (r: DOMRect) =>
      Math.max(0, Math.min(r.right, x + w) - Math.max(r.left, x)) *
      Math.max(0, Math.min(r.bottom, y + h) - Math.max(r.top, y))
    // The element that is most of the area, and little else.
    const best = all
      .map((o) => ({ ...o, fit: cut(o.r) / (o.r.width * o.r.height + w * h - cut(o.r)) }))
      .sort((a, b) => b.fit - a.fit)[0]
    if (!best || !best.fit) return null
    const s = getComputedStyle(best.e)
    const words = (best.e.getAttribute('aria-label') || best.e.innerText || '')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      tag: best.e.localName,
      lp: Number(best.e.dataset.lp),
      text: words.slice(0, 80),
      cls: [...best.e.classList].slice(0, 3).join('.'),
      size: [Math.round(best.r.width), Math.round(best.r.height)] as [number, number],
      look: Object.fromEntries(LOOK.map((p) => [p, s.getPropertyValue(p)])),
    }
  })
}

const call = (e: NamedElement): string =>
  `${e.tag}${e.cls ? `.${e.cls}` : ''}${e.text ? ` "${e.text.length > 48 ? `${e.text.slice(0, 46)}…` : e.text}"` : ''}`

/** One line: the element, and what about it is not as designed. */
function say(d: NamedElement | null | undefined, f: NamedElement | null | undefined): string {
  if (!d) return f ? `${call(f)} should not be here` : 'something here differs'
  if (!f) return `${call(d)} is missing`
  if (d.tag !== f.tag && d.text !== f.text) {
    return `${call(d)} belongs here; the app has ${call(f)}`
  }
  const off = Object.keys(d.look)
    .filter((k) => d.look[k] !== f.look[k])
    .slice(0, 6)
    .map((k) => `${k} ${d.look[k]}, is ${f.look[k]}`)
  if (d.text !== f.text) {
    off.unshift(`the words "${d.text.slice(0, 48)}", are "${f.text.slice(0, 48)}"`)
  }
  if (!off.length && (Math.abs(d.size[0] - f.size[0]) > 1 || Math.abs(d.size[1] - f.size[1]) > 1)) {
    off.push(`size ${d.size.join(' × ')}, is ${f.size.join(' × ')}`)
  }
  return off.length
    ? `${call(d)} should have ${off.join('; ')}`
    : `${call(d)} is in another place, or something in it differs`
}

/**
 * How near the app is to the approved page `id`, written into the plan. Answers
 * { same, progress, areas: [{ at, box, say }] }, or null while the app has nothing new there.
 */
export async function compare(t: QuietTab, root: string, id: string): Promise<CompareResult | null> {
  if (!existsSync(approvedFile(root, id)) || !existsSync(freshFile(root, id))) return null
  const fresh = readFileSync(freshFile(root, id), 'utf8')
  const design = readFileSync(approvedFile(root, id), 'utf8')
  const copy = createHash('sha1').update(fresh).update(design).digest('hex').slice(0, 12)
  const had = readPlan(root)[id]?.match as CompareResult | undefined
  if (had?.copy === copy) return had

  const site = await serve(root, {
    design,
    fresh: bare(fresh),
    first: bare(original(root, id) ?? ''),
  })
  try {
    const { conn } = t
    const pictures: Record<string, CapturedView[]> = {}
    const show = async (name: string, names?: Box[][]): Promise<CapturedView[]> => {
      pictures[name] = []
      for (const [i, [width, height]] of SIZES.entries()) {
        await conn.call('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        })
        if (!i) {
          await go(t, site.url + name)
          await conn.evaluate(
            `for (const e of document.querySelectorAll('[data-lp-scroll]')) e.scrollTo(...e.dataset.lpScroll.split(',').map(Number))`,
          )
        } else {
          await settle(conn, 120, 2000)
        }
        const shot = await shoot(conn, await capture(conn), [width, height], false)
        const namedList = names?.[i]?.length
          ? await conn.evaluate<(NamedElement | null)[]>(
              `(${named.toString()})(${JSON.stringify(names[i])})`,
            )
          : []
        const png = decodePng(shot)
        if (!png) throw new Error('could not decode screenshot')
        pictures[name].push({ png, named: namedList })
      }
      return pictures[name]
    }

    const f = await show('fresh')
    const d = await show('design')
    const left = d.map((x, i) => differ(x.png, f[i].png))
    // What had to change is known once: from the page as it was to the design.
    const all = (await show('first')).map((x, i) => differ(d[i].png, x.png))
    const same = left.every((x, i) => x.count <= Math.max(30, Math.min(400, all[i].count * 0.02)))
    const boxes = left.map((x) => areasOf(x).slice(0, 6).map((a) => a.box))
    const areas: CompareArea[] = []

    if (!same) {
      const want = await show('design', boxes)
      const is = await show('fresh', boxes)
      for (const [i, list] of boxes.entries()) {
        for (const [n, box] of list.entries()) {
          const line = say(want[i].named[n], is[i].named[n])
          if (!areas.some((a) => a.say === line)) {
            areas.push({
              at: SIZES[i].join('x'),
              box,
              lp: want[i].named[n]?.lp ?? null,
              say: line,
            })
          }
        }
      }
    }

    // How far along: only where something was drawn. What changed besides is in the list.
    let need = 0
    let miss = 0
    for (const [i, x] of all.entries()) {
      for (const [c, n] of x.cells.entries()) {
        if (n) {
          need += n
          miss += Math.min(n, left[i].cells[c] ?? 0)
        }
      }
    }
    const out: CompareResult = {
      same,
      progress: same ? 1 : Math.max(0, Math.min(0.99, 1 - miss / Math.max(need, 1))),
      areas: areas.slice(0, 10),
      copy,
    }
    noteMatch(root, id, { ...out })
    return out
  } finally {
    site.close()
  }
}

/** Pages on their way whose app copy is there: compared, and those that match are built. { id: result } */
export async function bringIn(
  t: QuietTab,
  root: string,
  ids: string[],
): Promise<Record<string, CompareResult | null>> {
  const out: Record<string, CompareResult | null> = {}
  for (const id of ids) {
    if (!onItsWay(root, id)) continue
    const c = await compare(t, root, id)
    out[id] = c
    if (c?.same && built(root, id)) settleAims(root)
  }
  return out
}
