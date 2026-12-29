// Loupe — the booklet's store, .loupe/book/. Plain files, so an agent designs by editing them.
//
//   book.json               its name and pages, in order
//   pages/<id>.html         a page as it is designed now: elements and styles, no scripts
//   known/<id>.json         where its elements come from: { "<data-lp>": { component, file, line } }
//   versions/<id>/0003-you  every state it has had; the first is the copy of the real app
//   fresh/<id>.html         the app as it is now, for a page that was redrawn before it changed
//   plan.json approved/     which pages are approved, being built and built (lib/book-plan.mjs)
//   styles/ assets/         shared by the pages, named by their content
//   theme.css               loaded last on every page: a change here is a change everywhere
//   marks.json              the user's marks: saved → sent → read → done, with the answer; then built
//   edits.json              what the user changed by hand, to be built into the code
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { withLock } from './lock.mjs'

export const SIZE = '1440x900' // the size pages are copied at
export const WAITING = 'marks.waiting'
const VERSIONS = 80
export const ID = /^[a-z0-9][\w-]{0,120}$/i

export interface BookPageEntry {
  id: string
  name: string
  screen: string
  url: string
  group?: string
  title?: string
  state?: string
  theme?: string
  of?: string
  path?: string[]
  files?: string[]
  [key: string]: unknown
}

export interface BookDoc {
  name?: string
  at?: string
  pages: BookPageEntry[]
  [key: string]: unknown
}

export interface KnownElementSource {
  component?: string[]
  file?: string
  line?: number
  guess?: boolean
}

export interface BookHistory {
  back: boolean
  on: boolean
  changed: boolean
  behind: boolean
}

export interface ElementRange {
  name: string
  start: number
  open: number
  close: number
  end: number
}

export interface BookMarkSource {
  file?: string
  line?: number
  guess?: boolean
}

export interface BookMarkElement {
  lp?: number
  what?: string
  text?: string
  selector?: string
  component?: string[]
  source?: BookMarkSource
  [key: string]: unknown
}

export interface BookMark {
  id: string
  page: string
  size?: string
  note: string
  status: string
  at: string
  sentAt?: string
  readAt?: string
  doneAt?: string
  answer?: string
  built?: string
  area?: number[]
  element?: BookMarkElement
  from?: { run: string; id: string }
  [key: string]: unknown
}

export interface MarksDoc {
  next: number
  marks: BookMark[]
}

export interface TrackedMark {
  id: string
  page: string
  selector: string | undefined
  text: string | undefined
}

export type BookThingKind = 'heading' | 'text' | 'button' | 'picture' | 'box' | 'circle' | 'line'

export interface BookEditOp {
  op: 'style' | 'text' | 'add' | 'alt' | 'picture' | 'remove' | 'copy' | 'move'
  lp: number
  props?: Record<string, string>
  text?: string
  kind?: BookThingKind
  inside?: boolean
  like?: number | null
  src?: string
  name?: string
  to?: number
  after?: boolean
}

export interface BookEditRecord {
  page: string
  op: BookEditOp
  element?: BookMarkElement
  at: string
  made?: number
  built?: boolean
  dropped?: boolean
}

export interface EditsDoc {
  edits: BookEditRecord[]
}

export interface BookStamps {
  book: string
  marks: string
  pages: Record<string, string>
}

export const bookDir = (root: string): string => join(root, 'book')
export const at = (root: string, ...p: string[]): string => join(bookDir(root), ...p)

const json = <T,>(p: string, or: T): T => {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T
  } catch {
    return or
  }
}

export const write = (file: string, body: unknown): void => {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(
    tmp,
    typeof body === 'string' || Buffer.isBuffer(body) ? body : `${JSON.stringify(body, null, 1)}\n`,
  )
  // Windows refuses while someone reads it: a moment later it works.
  for (let n = 0; ; n++) {
    try {
      renameSync(tmp, file)
      return
    } catch (e) {
      if (n > 40) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
    }
  }
}

export const locked = <T,>(root: string, change: () => T): T => withLock(at(root, 'book'), change)

export const readBook = (root: string): BookDoc | null => {
  const b = json<BookDoc | null>(at(root, 'book.json'), null)
  return b && Array.isArray(b.pages)
    ? { ...b, pages: b.pages.filter((p) => ID.test(p?.id ?? '')) }
    : null
}

export const fileOf = (root: string, id: string): string =>
  id === 'theme' ? at(root, 'theme.css') : at(root, 'pages', `${id}.html`)

export const readPage = (root: string, id: string): string | null => {
  try {
    return readFileSync(fileOf(root, id), 'utf8')
  } catch {
    return null
  }
}

export const knownOf = (root: string, id: string): Record<string, KnownElementSource> =>
  json<Record<string, KnownElementSource>>(at(root, 'known', `${id}.json`), {})

// ---- versions
const versions = (root: string, id: string): string[] => {
  try {
    return readdirSync(at(root, 'versions', id))
      .filter((f) => /^\d+-\w+$/.test(f))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
  } catch {
    return []
  }
}

const pointer = (root: string, id: string): string => at(root, 'versions', id, 'now')

const nowAt = (root: string, id: string, all: string[]): number => {
  const n = Number(json<number | string>(pointer(root, id), NaN))
  const i = all.findIndex((f) => parseInt(f, 10) === n)
  return i < 0 ? all.length - 1 : i
}

const body = (root: string, id: string, f: string): string =>
  readFileSync(at(root, 'versions', id, f), 'utf8')

/** Keep what the page is now as a version, when it isn't one already. An agent's edit to the file is found this way. */
function keepNow(root: string, id: string, by: string): void {
  const text = readPage(root, id)
  if (text === null) return
  const all = versions(root, id)
  const i = nowAt(root, id, all)
  if (all.length && body(root, id, all[i]) === text) return
  // A page that was only ever copied has no history worth keeping: the new copy takes its place.
  const mere = by === 'copy' && all.length > 0 && all.every((f) => f.endsWith('-copy'))
  for (const f of mere ? all : all.slice(i + 1)) {
    rmSync(at(root, 'versions', id, f), { force: true })
  }
  const kept = mere ? [] : all.slice(0, i + 1)
  const lastKept = kept.at(-1)
  const n = lastKept ? parseInt(lastKept, 10) + 1 : 1
  write(at(root, 'versions', id, `${String(n).padStart(4, '0')}-${by}`), text)
  write(pointer(root, id), String(n))
  // The first is what the app really looks like: it always stays.
  for (const f of kept.slice(1, Math.max(1, kept.length - VERSIONS))) {
    rmSync(at(root, 'versions', id, f), { force: true })
  }
}

export const keep = (root: string, id: string, by = 'agent'): void =>
  locked(root, () => keepNow(root, id, by))

/** Write a page as `by` (copy, you, agent), keeping what it was. */
export const savePage = (root: string, id: string, text: string, by: string): void =>
  locked(root, () => {
    keepNow(root, id, 'agent')
    write(fileOf(root, id), text)
    keepNow(root, id, by)
  })

/** One version back or on. False when there is none. */
export const step = (root: string, id: string, by: number): boolean =>
  locked(root, () => {
    keepNow(root, id, 'agent')
    const all = versions(root, id)
    const to = all[nowAt(root, id, all) + by]
    if (!to) return false
    write(fileOf(root, id), body(root, id, to))
    write(pointer(root, id), String(parseInt(to, 10)))
    return true
  })

/** The app as last copied, at or before where the page is now. */
const base = (all: string[], i: number): string =>
  all.slice(0, i + 1).findLast((f) => f.endsWith('-copy')) ?? all[0]

export const original = (root: string, id: string): string | null => {
  const all = versions(root, id)
  return all.length ? body(root, id, base(all, nowAt(root, id, all))) : null
}

export const historyOf = (root: string, id: string): BookHistory => {
  const all = versions(root, id)
  const i = nowAt(root, id, all)
  const text = readPage(root, id)
  return {
    back: i > 0,
    on: i < all.length - 1,
    changed: all.length > 0 && text !== null && text !== body(root, id, base(all, i)),
    behind: existsSync(at(root, 'fresh', `${id}.html`)),
  }
}

/** Take the app's new version of a redrawn page; undo brings the drawing back. `built`: it is what was drawn. */
export const takeFresh = (root: string, id: string, { built = false } = {}): boolean => {
  const file = at(root, 'fresh', `${id}.html`)
  if (!existsSync(file)) return false
  savePage(root, id, readFileSync(file, 'utf8'), 'copy')
  write(at(root, 'known', `${id}.json`), json(file.replace(/html$/, 'json'), {}))
  rmSync(file, { force: true })
  locked(root, () => {
    const doc = json<EditsDoc>(at(root, 'edits.json'), { edits: [] })
    if (doc.edits.some((e) => e.page === id && !e.built)) {
      for (const e of doc.edits) {
        if (e.page === id && !e.built) {
          e.built = true
          if (!built) e.dropped = true
        }
      }
      write(at(root, 'edits.json'), doc)
    }
  })
  return true
}

// ---- a change to one element, on the text of the page, so whatever else is in it stays as it is
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i

/** Where a tag that starts at i ends; quotes may hold a ">". */
function tagEnd(s: string, i: number): number {
  let q = ''
  for (; i < s.length; i++) {
    const c = s[i]
    if (q) {
      if (c === q) q = ''
    } else if (c === '"' || c === "'") {
      q = c
    } else if (c === '>') {
      return i + 1
    }
  }
  return -1
}

/** { start, open, close, end } of the element numbered lp: its tag is start..open, its content open..close. */
export function range(html: string, lp: number | string): ElementRange | null {
  const m = new RegExp(
    `<([a-zA-Z][\\w:-]*)(?=[\\s/>])(?:[^>"']|"[^"]*"|'[^']*')*?\\sdata-lp="${Number(lp)}"`,
  ).exec(html)
  if (!m) return null
  const start = m.index
  const name = m[1]
  const open = tagEnd(html, start)
  if (open < 0) return null
  if (VOID.test(name) || html[open - 2] === '/') return { name, start, open, close: open, end: open }
  const re = new RegExp(`<!--[\\s\\S]*?-->|<(/?)${name}(?=[\\s/>])`, 'gi')
  re.lastIndex = open
  for (let depth = 1, t: RegExpExecArray | null; (t = re.exec(html)); ) {
    if (t[0].startsWith('<!--')) continue
    const stop = tagEnd(html, t.index)
    if (stop < 0) return null
    if (t[1]) {
      if (!--depth) return { name, start, open, close: t.index, end: stop }
    } else if (html[stop - 2] !== '/') {
      depth++
    }
    re.lastIndex = stop
  }
  return null
}

const encode = (t: string): string =>
  t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const decode = (t: string): string =>
  t
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

export const STYLES: readonly string[] = [
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'gap',
  'border-radius',
  'width',
  'height',
  'max-width',
  'opacity',
  'display',
  'flex-direction',
  'justify-content',
  'align-items',
  'border-width',
  'border-color',
  'border-style',
  'box-shadow',
  'min-height',
  'aspect-ratio',
  'object-fit',
]
const LETTERS = /^[\w\s.,%#()+*/-]{0,120}$/
export const PICTURE = /^\/book\/assets\/[\w-]+\.(?:png|jpe?g|webp|gif|avif|svg)$/

const last = (html: string): number =>
  Math.max(0, ...[...html.matchAll(/\sdata-lp="(\d+)"/g)].map((m) => Number(m[1])))

const attr = (tag: string, name: string, value: string | null): string => {
  const t = tag.replace(
    new RegExp(`\\s${name}(?:=(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?(?=[\\s/>])`, 'i'),
    '',
  )
  return value === null
    ? t
    : t.replace(/^<[^\s/>]+/, (m) => `${m} ${name}="${encode(value).replaceAll('"', '&quot;')}"`)
}

/** What can be added, and what it is made of when the page has nothing like it. */
const THINGS: Record<string, readonly [string, string?, string?]> = {
  heading: ['h2', 'Add a heading'],
  text: ['p', 'Add your text here'],
  button: ['button', 'Button'],
  picture: ['img'],
  box: ['div', '', 'Box'],
  circle: ['div', '', 'Circle'],
  line: ['hr', '', 'Line'],
}

/** A new thing, dressed as `like`: one of its kind that the app already has. */
function made(html: string, op: BookEditOp): { n: number; html: string } {
  const thing = op.kind && Object.hasOwn(THINGS, op.kind) ? THINGS[op.kind] : null
  const n = last(html) + 1
  if (!thing) throw new Error('No such thing to add')
  if (op.kind === 'picture' && !PICTURE.test(op.src ?? '')) {
    throw new Error("That picture can't be used")
  }
  const [name, words, shape] = thing
  const like = words && op.like != null ? range(html, op.like) : null
  let tag = `<${name}>`
  let close = name === 'img' || name === 'hr' ? '' : `</${name}>`
  if (like && /^(h[2-6]|p|a|button|div|span)$/i.test(like.name)) {
    tag = html.slice(like.start, like.open)
    close = `</${like.name}>`
    for (const a of tag.match(
      /\s(?:data-lp[\w-]*|id|name|title|for|disabled|value|aria-[\w-]+|target)(?==|[\s/>])/gi,
    ) ?? []) {
      tag = attr(tag, a.trim(), null)
    }
    if (/^a$/i.test(like.name)) tag = attr(tag, 'href', '#')
  } else if (name === 'button') {
    tag = '<button type="button">'
  }
  if (shape) tag = attr(tag, 'data-lp-shape', shape)
  if (op.kind === 'picture') tag = attr(attr(tag, 'alt', ''), 'src', op.src ?? '')
  return { n, html: attr(tag, 'data-lp', String(n)) + encode(words ?? '') + close }
}

export function change(html: string, op: BookEditOp): string {
  const r = range(html, op.lp)
  if (!r) throw new Error('That element is no longer on the page')
  const tag = html.slice(r.start, r.open)
  if (op.op === 'style') {
    const had = /\sstyle="([^"]*)"/.exec(tag)
    const css = new Map<string, string>()
    // Split at ";" outside brackets: a data: address holds one.
    for (const d of decode(had?.[1] ?? '').match(/(?:[^;(]|\([^)]*\))+/g) ?? []) {
      const c = d.indexOf(':')
      if (c > 0) css.set(d.slice(0, c).trim(), d.slice(c + 1).trim())
    }
    for (const [k, v] of Object.entries(op.props ?? {})) {
      if (!STYLES.includes(k) || typeof v !== 'string' || !LETTERS.test(v) || /url|expression/i.test(v)) {
        throw new Error(`${k}: that value can't be used`)
      }
      css.delete(k)
      if (v) css.set(k, `${v} !important`)
    }
    const style = ` style="${[...css]
      .map(([k, v]) => `${k}:${v}`)
      .join(';')
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')}"`
    const next = had ? tag.replace(had[0], () => style) : tag.replace(/^<[^\s/>]+/, (m) => m + style)
    return html.slice(0, r.start) + next + html.slice(r.open)
  }
  if (op.op === 'text') {
    if (/<[a-z]/i.test(html.slice(r.open, r.close).replace(/<br[^>]*>/gi, ''))) {
      throw new Error('Choose the text itself; this holds other elements')
    }
    return (
      html.slice(0, r.open) +
      encode(String(op.text ?? '').slice(0, 5000)).replace(/\n/g, '<br>') +
      html.slice(r.close)
    )
  }
  if (op.op === 'add') {
    const spot = op.inside ? r.close : r.end
    const m = made(html, op)
    const next = html.slice(0, spot) + m.html + html.slice(spot)
    return Object.keys(op.props ?? {}).length
      ? change(next, { op: 'style', lp: m.n, props: op.props })
      : next
  }
  if (op.op === 'alt') {
    if (!/^img$/i.test(r.name)) throw new Error('Only a picture is described')
    return html.slice(0, r.start) + attr(tag, 'alt', String(op.text ?? '').slice(0, 500)) + html.slice(r.open)
  }
  if (op.op === 'picture') {
    if (!PICTURE.test(op.src ?? '')) throw new Error("That picture can't be used")
    if (!/^img$/i.test(r.name)) {
      const had = /\sstyle="([^"]*)"/.exec(tag)
      const css = (decode(had?.[1] ?? '').match(/(?:[^;(]|\([^)]*\))+/g) ?? []).filter(
        (d) => !/^\s*background-image\s*:/i.test(d),
      )
      return (
        html.slice(0, r.start) +
        attr(tag, 'style', [...css, `background-image:url(${op.src}) !important`].join(';')) +
        html.slice(r.open)
      )
    }
    // What it said of the old picture isn't true of this one.
    let img = attr(attr(tag, 'src', op.src ?? ''), 'alt', '')
    for (const a of ['srcset', 'sizes']) img = attr(img, a, null)
    // A <picture> would still choose one of its own.
    const from = html.lastIndexOf('<picture', r.start)
    const before =
      from >= 0 && !html.slice(from, r.start).includes('</picture')
        ? html.slice(0, from) +
          html.slice(from, r.start).replace(/<source\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, '')
        : html.slice(0, r.start)
    const next = before + img + html.slice(r.open)
    return Object.keys(op.props ?? {}).length
      ? change(next, { op: 'style', lp: op.lp, props: op.props })
      : next
  }
  if (op.op === 'remove') return html.slice(0, r.start) + html.slice(r.end)
  if (op.op === 'copy') {
    let n = last(html)
    const twin = html
      .slice(r.start, r.end)
      .replace(
        /\sdata-lp="(\d+)"(?:\sdata-lp-of="(\d+)")?/g,
        (_m, lp: string, of?: string) => ` data-lp="${++n}" data-lp-of="${of ?? lp}"`,
      )
    return html.slice(0, r.end) + twin + html.slice(r.end)
  }
  if (op.op === 'move') {
    const o = op.to !== undefined ? range(html, op.to) : null
    const me = html.slice(r.start, r.end)
    if (!o || (o.start >= r.start && o.start < r.end) || (r.start >= o.start && r.start < o.end)) {
      throw new Error("It can't move there")
    }
    const spot = op.after ? o.end : o.start
    return spot > r.start
      ? html.slice(0, r.start) + html.slice(r.end, spot) + me + html.slice(spot)
      : html.slice(0, spot) + me + html.slice(spot, r.start) + html.slice(r.end)
  }
  throw new Error('No such change')
}

/** The user's own change: made on the page, and written down for whoever builds it. Answers the number of what is new. */
export const edit = (
  root: string,
  id: string,
  op: BookEditOp,
  element?: BookMarkElement,
): number | null =>
  locked(root, () => {
    const was = readPage(root, id)
    if (was === null) throw new Error('No such page')
    keepNow(root, id, 'agent')
    const next = change(was, op)
    if (next === was) return null
    const fresh = /^(add|copy)$/.test(op.op) ? last(was) + 1 : null
    write(fileOf(root, id), next)
    keepNow(root, id, 'you')
    const doc = json<EditsDoc>(at(root, 'edits.json'), { edits: [] })
    const prev = doc.edits.at(-1)
    const now = new Date().toISOString()
    // Undo gives a number back: what had it before is no more.
    if (fresh) {
      doc.edits = doc.edits.filter(
        (e) => e.built || e.page !== id || (e.made !== fresh && e.op.lp !== fresh),
      )
    }
    // The same knob turned again is one change.
    if (
      prev &&
      !prev.built &&
      prev.page === id &&
      prev.op.op === op.op &&
      prev.op.lp === op.lp &&
      op.op === 'style'
    ) {
      prev.op.props = { ...prev.op.props, ...op.props }
      prev.at = now
    } else if (
      prev &&
      !prev.built &&
      prev.page === id &&
      /^(text|alt)$/.test(op.op) &&
      prev.op.op === op.op &&
      prev.op.lp === op.lp
    ) {
      prev.op = op
      prev.at = now
    } else {
      doc.edits.push({ page: id, op, element, at: now, ...(fresh ? { made: fresh } : {}) })
    }
    write(at(root, 'edits.json'), doc)
    return fresh
  })

/** What was added or doubled and is gone again, or taken away and back by Undo, is not to be built. */
const stands = (html: string, all: BookEditRecord[]) => (e: BookEditRecord): boolean => {
  const has = (lp: number): boolean => html.includes(` data-lp="${lp}"`)
  if (e.op.op === 'remove') {
    return !has(e.op.lp) && !all.some((x) => x.page === e.page && x.made === e.op.lp)
  }
  return e.made ? has(e.made) : e.op.op !== 'add' && has(e.op.lp)
}

export const readEdits = (root: string): BookEditRecord[] =>
  json<EditsDoc>(at(root, 'edits.json'), { edits: [] }).edits

export const openEdits = (root: string, page: string | null = null): BookEditRecord[] => {
  const all = readEdits(root).filter((e) => !e.built && (!page || e.page === page))
  const html = new Map<string, string>()
  return all.filter((e) => {
    if (!html.has(e.page)) html.set(e.page, readPage(root, e.page) ?? '')
    return stands(html.get(e.page) ?? '', all)(e)
  })
}

// ---- marks
export const readMarks = (root: string): MarksDoc => {
  const d = json<Partial<MarksDoc> | null>(at(root, 'marks.json'), null)
  return { next: d?.next ?? 1, marks: Array.isArray(d?.marks) ? d.marks : [] }
}

/** Change the marks and answer what `fn` does. A file that can't be read is never written over. */
export const withMarks = <T,>(root: string, fn: (doc: MarksDoc) => T): T =>
  locked(root, () => {
    const file = at(root, 'marks.json')
    if (existsSync(file) && !json(file, null)) {
      throw new Error(`${file} can't be read; it was left as it is`)
    }
    const doc = readMarks(root)
    const out = fn(doc)
    write(file, doc)
    return out
  })

/** Elements that open marks are on, looked up again when a page is copied anew: their numbers move. */
export const trackedOn = (root: string): TrackedMark[] =>
  readMarks(root)
    .marks.filter((m) => m.element && m.status !== 'done')
    .map((m) => ({
      id: m.id,
      page: m.page,
      selector: m.element?.selector,
      text: m.element?.text,
    }))

export const followMarks = (
  root: string,
  page: string,
  found: Record<string, number> = {},
): void => {
  if (
    readMarks(root).marks.some(
      (m) => m.page === page && found[m.id] != null && m.element?.lp !== found[m.id],
    )
  ) {
    withMarks(root, (doc) => {
      for (const m of doc.marks) {
        if (m.page === page && found[m.id] != null && m.element) {
          m.element.lp = found[m.id]
        }
      }
    })
  }
}

const day = (): string => new Date().toISOString()

export const addMark = (
  root: string,
  mark: Pick<BookMark, 'page' | 'note'> & Partial<Omit<BookMark, 'id'>>,
): BookMark =>
  withMarks(root, (doc) => {
    const m: BookMark = { id: `U${doc.next++}`, status: 'saved', at: day(), ...mark }
    doc.marks.push(m)
    return m
  })

export const sendMarks = (root: string): BookMark[] =>
  withMarks(root, (doc) =>
    doc.marks
      .filter((m) => m.status === 'saved' || m.status === 'sent')
      .map((m) => Object.assign(m, { status: 'sent', sentAt: m.sentAt ?? day() })),
  )

/** Marks sent and not yet read (or `all` that are still open); reading them says so, and keeps their pages. */
export const takeMarks = (root: string, { all = false } = {}): BookMark[] => {
  const got = withMarks(root, (doc) =>
    doc.marks
      .filter((m) => m.status === 'sent' || (all && m.status !== 'done'))
      .map((m) => Object.assign(m, m.status === 'sent' ? { status: 'read', readAt: day() } : {})),
  )
  for (const id of new Set(got.map((m) => m.page))) keep(root, id)
  if (got.length) keep(root, 'theme')
  return got
}

export const finishMark = (root: string, id: string, answer?: string): BookMark | null => {
  const m = withMarks(root, (doc) => {
    const hit = doc.marks.find((x) => x.id === id)
    return hit && Object.assign(hit, { status: 'done', doneAt: day(), ...(answer ? { answer } : {}) })
  })
  if (m) keep(root, m.page)
  return m ?? null
}

export const isWaiting = (root: string): boolean => {
  try {
    return Date.now() - statSync(at(root, WAITING)).mtimeMs < 15000
  } catch {
    return false
  }
}

export const placeOf = (e: BookMarkElement | undefined): string =>
  [
    e?.component?.length ? e.component.join(' in ') : '',
    e?.source?.file
      ? `${e.source.file}${e.source.line ? `:${e.source.line}` : ''}${e.source.guess ? ' (found by its text)' : ''}`
      : '',
  ]
    .filter(Boolean)
    .join(', ')

/** A mark for whoever does it: what, where, which element, which file. */
export const tell = (root: string, m: BookMark): string => {
  const p = readBook(root)?.pages.find((x) => x.id === m.page)
  const e = m.element
  return [
    `${m.id} on "${p?.name ?? m.page}" at ${m.size}: ${m.note}`,
    e &&
      `   element: ${e.what}${e.text ? ` "${e.text.slice(0, 80)}"` : ''}${placeOf(e) ? `, ${placeOf(e)}` : ''}`,
    e && `   in the mock: data-lp="${e.lp}" (${e.selector})`,
    m.area && `   area: ${m.area.map(Math.round).join(', ')} (left, top, width, height)`,
    `   page: ${fileOf(root, m.page).replaceAll('\\', '/')}${p?.files?.length ? `   code: ${p.files.join(', ')}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n')
}

const picture = (root: string, op: BookEditOp): string =>
  `${at(root, 'assets', (op.src ?? '').split('/').pop() ?? '').replaceAll('\\', '/')}${op.name ? ` (the user's ${op.name})` : ''}; put it with the app's own pictures and write its alternative text`

const KIND_LABELS: Record<BookThingKind, string> = {
  heading: 'a heading',
  text: 'a text',
  button: 'a button',
  picture: 'a picture',
  box: 'a box',
  circle: 'a circle',
  line: 'a line',
}

const added = (root: string, e: BookEditRecord): string =>
  `${e.op.kind ? KIND_LABELS[e.op.kind] : 'an element'} was added ${e.op.inside ? 'in' : 'after'} it (data-lp ${e.made})${e.op.kind === 'picture' ? `: ${picture(root, e.op)}` : ''}`

export const tellEdits = (root: string, page: string | null = null): string[] =>
  openEdits(root, page).map((e) => {
    const desc =
      e.op.op === 'style'
        ? Object.entries(e.op.props ?? {})
            .map(([k, v]) => `${k} ${v || 'as it was'}`)
            .join(', ')
        : e.op.op === 'text'
          ? `text is now "${e.op.text}"`
          : e.op.op === 'alt'
            ? `it is described as "${e.op.text}"`
            : e.op.op === 'picture'
              ? `the picture is now ${picture(root, e.op)}`
              : e.op.op === 'add'
                ? added(root, e)
                : e.op.op === 'remove'
                  ? 'removed'
                  : e.op.op === 'copy'
                    ? 'doubled'
                    : `moved ${e.op.after ? 'after' : 'before'} data-lp ${e.op.to}`
    return `${e.page}: ${e.element?.what ?? 'element'}${e.element?.text ? ` "${e.element.text.slice(0, 60)}"` : ''}${placeOf(e.element) ? ` (${placeOf(e.element)})` : ''}: ${desc}`
  })

/** What changed, for the booklet that is open: asked every second. */
export function stamps(root: string): BookStamps {
  const t = (p: string): string => {
    try {
      const s = statSync(p)
      return `${Math.round(s.mtimeMs)}.${s.size}`
    } catch {
      return ''
    }
  }
  const theme = t(at(root, 'theme.css'))
  const pages: Record<string, string> = {}
  for (const p of readBook(root)?.pages ?? []) {
    pages[p.id] = createHash('sha1')
      .update(t(fileOf(root, p.id)) + theme)
      .digest('hex')
      .slice(0, 10)
  }
  let fresh = ''
  try {
    fresh = readdirSync(at(root, 'fresh')).join()
  } catch {}
  return {
    book: t(at(root, 'book.json')) + fresh,
    marks: t(at(root, 'marks.json')) + t(at(root, 'plan.json')) + t(at(root, 'checks.json')),
    pages,
  }
}
