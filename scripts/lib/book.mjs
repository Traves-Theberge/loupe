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
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { withLock } from './lock.mjs'

export const SIZE = '1440x900' // the size pages are copied at
export const WAITING = 'marks.waiting'
const VERSIONS = 80
export const ID = /^[a-z0-9][\w-]{0,120}$/i
export const bookDir = (root) => join(root, 'book')
export const at = (root, ...p) => join(bookDir(root), ...p)
const json = (p, or) => { try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return or } }
export const write = (file, body) => {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, typeof body === 'string' || Buffer.isBuffer(body) ? body : `${JSON.stringify(body, null, 1)}\n`)
  // Windows refuses while someone reads it: a moment later it works.
  for (let n = 0; ; n++) try { return renameSync(tmp, file) } catch (e) { if (n > 40) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10) }
}
export const locked = (root, change) => withLock(at(root, 'book'), change)

export const readBook = (root) => { const b = json(at(root, 'book.json'), null); return b && Array.isArray(b.pages) ? { ...b, pages: b.pages.filter((p) => ID.test(p?.id ?? '')) } : null }
export const fileOf = (root, id) => (id === 'theme' ? at(root, 'theme.css') : at(root, 'pages', `${id}.html`))
export const readPage = (root, id) => { try { return readFileSync(fileOf(root, id), 'utf8') } catch { return null } }
export const knownOf = (root, id) => json(at(root, 'known', `${id}.json`), {})

// ---- versions
const versions = (root, id) => { try { return readdirSync(at(root, 'versions', id)).filter((f) => /^\d+-\w+$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b)) } catch { return [] } }
const pointer = (root, id) => at(root, 'versions', id, 'now')
const nowAt = (root, id, all) => { const n = Number(json(pointer(root, id), NaN)); const i = all.findIndex((f) => parseInt(f) === n); return i < 0 ? all.length - 1 : i }
const body = (root, id, f) => readFileSync(at(root, 'versions', id, f), 'utf8')
/** Keep what the page is now as a version, when it isn't one already. An agent's edit to the file is found this way. */
function keepNow(root, id, by) {
  const text = readPage(root, id)
  if (text === null) return
  const all = versions(root, id), i = nowAt(root, id, all)
  if (all.length && body(root, id, all[i]) === text) return
  // A page that was only ever copied has no history worth keeping: the new copy takes its place.
  const mere = by === 'copy' && all.length && all.every((f) => f.endsWith('-copy'))
  for (const f of mere ? all : all.slice(i + 1)) rmSync(at(root, 'versions', id, f), { force: true })
  const kept = mere ? [] : all.slice(0, i + 1), n = kept.length ? parseInt(kept.at(-1)) + 1 : 1
  write(at(root, 'versions', id, `${String(n).padStart(4, '0')}-${by}`), text)
  write(pointer(root, id), String(n))
  // The first is what the app really looks like: it always stays.
  for (const f of kept.slice(1, Math.max(1, kept.length - VERSIONS))) rmSync(at(root, 'versions', id, f), { force: true })
}
export const keep = (root, id, by = 'agent') => locked(root, () => keepNow(root, id, by))
/** Write a page as `by` (copy, you, agent), keeping what it was. */
export const savePage = (root, id, text, by) => locked(root, () => { keepNow(root, id, 'agent'); write(fileOf(root, id), text); keepNow(root, id, by) })
/** One version back or on. False when there is none. */
export const step = (root, id, by) => locked(root, () => {
  keepNow(root, id, 'agent')
  const all = versions(root, id), to = all[nowAt(root, id, all) + by]
  if (!to) return false
  write(fileOf(root, id), body(root, id, to)); write(pointer(root, id), String(parseInt(to)))
  return true
})
/** The app as last copied, at or before where the page is now. */
const base = (root, id, all, i) => all.slice(0, i + 1).findLast((f) => f.endsWith('-copy')) ?? all[0]
export const original = (root, id) => { const all = versions(root, id); return all.length ? body(root, id, base(root, id, all, nowAt(root, id, all))) : null }
export const historyOf = (root, id) => { const all = versions(root, id), i = nowAt(root, id, all), text = readPage(root, id); return { back: i > 0, on: i < all.length - 1, changed: all.length > 0 && text !== null && text !== body(root, id, base(root, id, all, i)), behind: existsSync(at(root, 'fresh', `${id}.html`)) } }
/** Take the app's new version of a redrawn page; undo brings the drawing back. `built`: it is what was drawn. */
export const takeFresh = (root, id, { built = false } = {}) => {
  const file = at(root, 'fresh', `${id}.html`)
  if (!existsSync(file)) return false
  savePage(root, id, readFileSync(file, 'utf8'), 'copy'); write(at(root, 'known', `${id}.json`), json(file.replace(/html$/, 'json'), {}))
  rmSync(file, { force: true })
  locked(root, () => { const doc = json(at(root, 'edits.json'), { edits: [] }); if (doc.edits.some((e) => e.page === id && !e.built)) { for (const e of doc.edits) if (e.page === id && !e.built) { e.built = true; if (!built) e.dropped = true } write(at(root, 'edits.json'), doc) } })
  return true
}

// ---- a change to one element, on the text of the page, so whatever else is in it stays as it is
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i
/** Where a tag that starts at i ends; quotes may hold a ">". */
function tagEnd(s, i) { let q = ''; for (; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = '' } else if (c === '"' || c === "'") q = c; else if (c === '>') return i + 1 } return -1 }
/** { start, open, close, end } of the element numbered lp: its tag is start..open, its content open..close. */
export function range(html, lp) {
  const m = new RegExp(`<([a-zA-Z][\\w:-]*)(?=[\\s/>])(?:[^>"']|"[^"]*"|'[^']*')*?\\sdata-lp="${Number(lp)}"`).exec(html)
  if (!m) return null
  const start = m.index, name = m[1], open = tagEnd(html, start)
  if (open < 0) return null
  if (VOID.test(name) || html[open - 2] === '/') return { name, start, open, close: open, end: open }
  const re = new RegExp(`<!--[\\s\\S]*?-->|<(/?)${name}(?=[\\s/>])`, 'gi')
  re.lastIndex = open
  for (let depth = 1, t; (t = re.exec(html));) {
    if (t[0].startsWith('<!--')) continue
    const stop = tagEnd(html, t.index)
    if (stop < 0) return null
    if (t[1]) { if (!--depth) return { name, start, open, close: t.index, end: stop } } else if (html[stop - 2] !== '/') depth++
    re.lastIndex = stop
  }
  return null
}
const encode = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const decode = (t) => t.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
export const STYLES = ['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'gap', 'border-radius', 'width', 'height', 'max-width', 'opacity', 'display', 'flex-direction', 'justify-content', 'align-items', 'border-width', 'border-color', 'border-style', 'box-shadow']
const LETTERS = /^[\w\s.,%#()+*/-]{0,120}$/
export function change(html, op) {
  const r = range(html, op.lp)
  if (!r) throw new Error('That element is no longer on the page')
  const tag = html.slice(r.start, r.open)
  if (op.op === 'style') {
    const had = /\sstyle="([^"]*)"/.exec(tag), css = new Map()
    // Split at ";" outside brackets: a data: address holds one.
    for (const d of decode(had?.[1] ?? '').match(/(?:[^;(]|\([^)]*\))+/g) ?? []) { const c = d.indexOf(':'); if (c > 0) css.set(d.slice(0, c).trim(), d.slice(c + 1).trim()) }
    for (const [k, v] of Object.entries(op.props ?? {})) {
      if (!STYLES.includes(k) || typeof v !== 'string' || !LETTERS.test(v) || /url|expression/i.test(v)) throw new Error(`${k}: that value can't be used`)
      css.delete(k); if (v) css.set(k, `${v} !important`)
    }
    const style = ` style="${[...css].map(([k, v]) => `${k}:${v}`).join(';').replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`
    const next = had ? tag.replace(had[0], () => style) : tag.replace(/^<[^\s/>]+/, (m) => m + style)
    return html.slice(0, r.start) + next + html.slice(r.open)
  }
  if (op.op === 'text') {
    if (/<[a-z]/i.test(html.slice(r.open, r.close).replace(/<br[^>]*>/gi, ''))) throw new Error('Choose the text itself; this holds other elements')
    return html.slice(0, r.open) + encode(String(op.text ?? '').slice(0, 5000)).replace(/\n/g, '<br>') + html.slice(r.close)
  }
  if (op.op === 'remove') return html.slice(0, r.start) + html.slice(r.end)
  if (op.op === 'copy') {
    let n = Math.max(...[...html.matchAll(/\sdata-lp="(\d+)"/g)].map((m) => Number(m[1])))
    const twin = html.slice(r.start, r.end).replace(/\sdata-lp="(\d+)"(?:\sdata-lp-of="(\d+)")?/g, (_, lp, of) => ` data-lp="${++n}" data-lp-of="${of ?? lp}"`)
    return html.slice(0, r.end) + twin + html.slice(r.end)
  }
  if (op.op === 'move') {
    const o = range(html, op.to), me = html.slice(r.start, r.end)
    if (!o || (o.start >= r.start && o.start < r.end) || (r.start >= o.start && r.start < o.end)) throw new Error("It can't move there")
    const spot = op.after ? o.end : o.start
    return spot > r.start ? html.slice(0, r.start) + html.slice(r.end, spot) + me + html.slice(spot) : html.slice(0, spot) + me + html.slice(spot, r.start) + html.slice(r.end)
  }
  throw new Error('No such change')
}
/** The user's own change: made on the page, and written down for whoever builds it. */
export const edit = (root, id, op, element) => locked(root, () => {
  const was = readPage(root, id)
  if (was === null) throw new Error('No such page')
  keepNow(root, id, 'agent')
  const next = change(was, op)
  if (next === was) return
  write(fileOf(root, id), next); keepNow(root, id, 'you')
  const doc = json(at(root, 'edits.json'), { edits: [] }), last = doc.edits.at(-1), now = new Date().toISOString()
  // The same knob turned again is one change.
  if (last && !last.built && last.page === id && last.op.op === op.op && last.op.lp === op.lp && op.op === 'style') { last.op.props = { ...last.op.props, ...op.props }; last.at = now } else if (last && !last.built && last.page === id && op.op === 'text' && last.op.op === 'text' && last.op.lp === op.lp) { last.op = op; last.at = now } else doc.edits.push({ page: id, op, element, at: now })
  write(at(root, 'edits.json'), doc)
})
export const readEdits = (root) => json(at(root, 'edits.json'), { edits: [] }).edits

// ---- marks
export const readMarks = (root) => { const d = json(at(root, 'marks.json'), null); return { next: d?.next ?? 1, marks: Array.isArray(d?.marks) ? d.marks : [] } }
/** Change the marks and answer what `fn` does. A file that can't be read is never written over. */
export const withMarks = (root, fn) => locked(root, () => {
  const file = at(root, 'marks.json')
  if (existsSync(file) && !json(file, null)) throw new Error(`${file} can't be read; it was left as it is`)
  const doc = readMarks(root), out = fn(doc)
  write(file, doc)
  return out
})
/** Elements that open marks are on, looked up again when a page is copied anew: their numbers move. */
export const trackedOn = (root) => readMarks(root).marks.filter((m) => m.element && m.status !== 'done').map((m) => ({ id: m.id, page: m.page, selector: m.element.selector, text: m.element.text }))
export const followMarks = (root, page, found = {}) => {
  if (readMarks(root).marks.some((m) => m.page === page && found[m.id] != null && m.element?.lp !== found[m.id])) withMarks(root, (doc) => { for (const m of doc.marks) if (m.page === page && found[m.id] != null) m.element.lp = found[m.id] })
}
const day = () => new Date().toISOString()
export const addMark = (root, mark) => withMarks(root, (doc) => { const m = { id: `U${doc.next++}`, status: 'saved', at: day(), ...mark }; doc.marks.push(m); return m })
export const sendMarks = (root) => withMarks(root, (doc) => doc.marks.filter((m) => m.status === 'saved' || m.status === 'sent').map((m) => Object.assign(m, { status: 'sent', sentAt: m.sentAt ?? day() })))
/** Marks sent and not yet read (or `all` that are still open); reading them says so, and keeps their pages. */
export const takeMarks = (root, { all = false } = {}) => {
  const got = withMarks(root, (doc) => doc.marks.filter((m) => m.status === 'sent' || (all && m.status !== 'done')).map((m) => Object.assign(m, m.status === 'sent' ? { status: 'read', readAt: day() } : {})))
  for (const id of new Set(got.map((m) => m.page))) keep(root, id)
  if (got.length) keep(root, 'theme')
  return got
}
export const finishMark = (root, id, answer) => {
  const m = withMarks(root, (doc) => { const m = doc.marks.find((x) => x.id === id); return m && Object.assign(m, { status: 'done', doneAt: day(), ...(answer ? { answer } : {}) }) })
  if (m) keep(root, m.page)
  return m ?? null
}
export const isWaiting = (root) => { try { return Date.now() - statSync(at(root, WAITING)).mtimeMs < 15000 } catch { return false } }

export const placeOf = (e) => [e?.component?.length ? e.component.join(' in ') : '', e?.source?.file ? `${e.source.file}${e.source.line ? `:${e.source.line}` : ''}${e.source.guess ? ' (found by its text)' : ''}` : ''].filter(Boolean).join(', ')
/** A mark for whoever does it: what, where, which element, which file. */
export const tell = (root, m) => {
  const p = readBook(root)?.pages.find((x) => x.id === m.page), e = m.element
  return [`${m.id} on "${p?.name ?? m.page}" at ${m.size}: ${m.note}`,
    e && `   element: ${e.what}${e.text ? ` "${e.text.slice(0, 80)}"` : ''}${placeOf(e) ? `, ${placeOf(e)}` : ''}`,
    e && `   in the mock: data-lp="${e.lp}" (${e.selector})`,
    m.area && `   area: ${m.area.map(Math.round).join(', ')} (left, top, width, height)`,
    `   page: ${fileOf(root, m.page).replaceAll('\\', '/')}${p?.files?.length ? `   code: ${p.files.join(', ')}` : ''}`].filter(Boolean).join('\n')
}
export const tellEdits = (root, page = null) => readEdits(root).filter((e) => !e.built && (!page || e.page === page)).map((e) => `${e.page}: ${e.element?.what ?? 'element'}${e.element?.text ? ` "${e.element.text.slice(0, 60)}"` : ''}${placeOf(e.element) ? ` (${placeOf(e.element)})` : ''}: ${e.op.op === 'style' ? Object.entries(e.op.props).map(([k, v]) => `${k} ${v || 'as it was'}`).join(', ') : e.op.op === 'text' ? `text is now "${e.op.text}"` : { remove: 'removed', copy: 'doubled', move: `moved ${e.op.after ? 'after' : 'before'} data-lp ${e.op.to}` }[e.op.op]}`)

/** What changed, for the booklet that is open: asked every second. */
export function stamps(root) {
  const t = (p) => { try { const s = statSync(p); return `${Math.round(s.mtimeMs)}.${s.size}` } catch { return '' } }
  const theme = t(at(root, 'theme.css')), pages = {}
  for (const p of readBook(root)?.pages ?? []) pages[p.id] = createHash('sha1').update(t(fileOf(root, p.id)) + theme).digest('hex').slice(0, 10)
  let fresh = ''; try { fresh = readdirSync(at(root, 'fresh')).join() } catch {}
  return { book: t(at(root, 'book.json')) + fresh, marks: t(at(root, 'marks.json')) + t(at(root, 'plan.json')) + t(at(root, 'checks.json')), pages }
}
