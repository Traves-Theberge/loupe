// Loupe — the booklet's side of the gallery: /book and what it asks for.
//
//   GET  /book                    the booklet
//   GET  /book/data.json          its pages, marks, and what each page's history holds
//   GET  /book/now.json?page=<id>  what changed, asked twice a second; while it is asked, the
//                                 app's files are followed (lib/book-live.mjs)
//   GET  /book/page/<id>          a page to design in; ?original=1 as it was copied
//   GET  /book/known/<id>.json    where its elements come from
//   GET  /book/styles|assets/…    what the pages share
//   POST /book/marks              { add } | { change, note or area } | { remove } | { reopen }
//   POST /book/send               hand the marks to the agent; answers how they went
//   POST /book/edit               { page, op, element }: the user's own change to an element
//   GET  /book/pictures.json      the pictures there are: the user's own first, then the app's
//   GET  /book/thumb/<id>         a page, small, for the list
//   POST /book/picture            { data }: a picture of the user's, as base64; answers its address
//   POST /book/finding            { page, items: [{ run, id, element }], accept }: a mark of each, or denied
//   POST /book/approve            { page, back }: this is how it should be; or not yet after all
//   POST /book/build              hand the approved pages to the agent
//   POST /book/check              { page }: ask for a review of it
//   POST /book/accept             { page }: built well enough, whatever still differs
//   POST /book/fresh              { page }: take the app's new version of a redrawn page
//   POST /book/aim                { add: { what, to } } | { agree } | { drop } | { ask }: the design system's decisions (/system)
//   POST /book/step               { page, by: -1 | 1 }: undo, redo
//
// A page comes from the project's app, so it is served sandboxed, without its scripts and as an
// origin of its own: it can't read or call the gallery.
import { randomBytes } from 'node:crypto'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ID, PICTURE, addMark, at, bookDir, edit, historyOf, isWaiting, knownOf, original, openEdits, readBook, readMarks, readPage, sendMarks, stamps, step, takeFresh, tell, withMarks, write } from './book.mjs'
import { answerFinding, findingsOn, lookedAt } from './book-findings.mjs'
import { checksNow, due } from './book-checks.mjs'
import { reviewStamp } from './app-findings.mjs'
import { approve, askBuild, askCheck, built, checked, pathsOf, readPlan, takeBack, tellAsked } from './book-plan.mjs'
import { inside } from './book-inside.mjs'
import { bookPage } from './book-page.mjs'
import { createLive } from './book-live.mjs'
import { readThumbs, thumbFile } from './book-thumbs.mjs'
import { captureSizes, loadProfile } from './cdp-connect.mjs'
import { sendToChat } from './orca.mjs'
import { findText } from './find-text.mjs'
import { addAim, answerAim, askAims, readAims, settleAims, tellAsk, tellPage } from './system-aims.mjs'

const JSON_TYPE = 'application/json', HTML = 'text/html; charset=utf-8'
const TYPES = { '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' }
const SAY = fileURLToPath(new URL('../book.mjs', import.meta.url)).replaceAll('\\', '/')
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, n) : '')
const num = (v) => (Number.isFinite(v) ? v : 0)

const MOST = 12e6
/** The kind of picture by what is in the file, whatever it is called. */
const kindOf = (b) => { const s = b.toString('latin1', 0, 12); return s.startsWith('\x89PNG') ? 'png' : s.startsWith('\xff\xd8\xff') ? 'jpg' : /^GIF8/.test(s) ? 'gif' : /^RIFF....WEBP/s.test(s) ? 'webp' : /^....ftypavi[fs]/s.test(s) ? 'avif' : /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(b.toString('utf8', 0, 2000)) ? 'svg' : null }
const pictures = (r) => { try { return readdirSync(at(r, 'assets')).filter((f) => PICTURE.test(`/book/assets/${f}`)).map((f) => ({ f, s: statSync(at(r, 'assets', f)) })).filter(({ f, s }) => f.startsWith('mine-') || s.size > 90).sort((a, b) => b.f.startsWith('mine-') - a.f.startsWith('mine-') || b.s.mtimeMs - a.s.mtimeMs).slice(0, 80).map(({ f }) => ({ src: `/book/assets/${f}`, mine: f.startsWith('mine-') })) } catch { return [] } }

export function createBooklet({ root, sidecar = false, nav = () => '', send, sameOrigin, readBody, version = '' }) {
  const live = createLive()
  /** All that is asked for again and again: what the booklet shows changes when this does. */
  const all = (r) => ({ ...stamps(r), reviews: reviewStamp(r) })
  const data = (r) => {
    const seen = lookedAt(r), plan = readPlan(r), answered = Object.keys(plan).filter((id) => plan[id].check && !plan[id].check.done && Date.parse(seen[id]) > Date.parse(plan[id].check.at))
    if (answered.length) checked(r, answered)
    // Taken before the rest is read: a change made meanwhile is then seen at the next look.
    const now = all(r), paths = pathsOf(r), checks = checksNow(r), waits = new Set(due(r, paths))
    const book = readBook(r), { marks } = readMarks(r), open = openEdits(r)
    return { name: book?.name ?? basename(dirname(r)), at: book?.at ?? null, sizes: [...new Set(['1440x900', '390x844', ...captureSizes(loadProfile(dirname(r)))])], marks, waiting: isWaiting(r), edits: open.length, pages: (book?.pages ?? []).map(({ files, ...p }) => ({ ...p, files: files ?? [], ...historyOf(r, p.id), step: paths[p.id], check: waits.has(p.id) ? 'due' : checks[p.id] ? (checks[p.id].failed ? 'failed' : checks[p.id].found.length ? 'worse' : 'good') : '', seen: seen[p.id] ?? null })), findings: findingsOn(r), thumbs: readThumbs(r), command: `node "${SAY}" copy`, now }
  }
  /** What the page says of an element, checked, with where it comes from. */
  const elementOf = (r, page, e) => {
    if (!e || typeof e !== 'object' || !Number.isInteger(e.lp)) return null
    const known = knownOf(r, page), chain = (Array.isArray(e.chain) ? e.chain : []).filter(Number.isInteger).slice(0, 200)
    const k = chain.map((n) => known[n]).find(Boolean), out = { lp: e.lp, what: str(e.what, 40) || 'Element', text: str(e.text, 160), selector: str(e.selector, 400) }
    if (k?.component?.length) out.component = k.component
    if (k?.file) out.source = { file: k.file, line: k.line || 0 }
    else { const f = findText(dirname(r), { text: str(e.piece, 90) || out.text, id: str(e.id, 80), near: str(e.near, 80), classes: (Array.isArray(e.classes) ? e.classes : []).map((c) => str(c, 60)), first: readBook(r)?.pages.find((p) => p.id === page)?.files ?? [] }); if (f) out.source = { ...f, guess: true } }
    return out
  }
  async function posted(req, res, path, r) {
    const no = (code, why) => { send(res, code, 'text/plain', why); return true }
    if (!sameOrigin(req)) return no(403, 'only the booklet itself can change it')
    if (!/^application\/json\b/.test(String(req.headers['content-type'] ?? ''))) return no(415, 'send application/json')
    const b = JSON.parse(await readBody(req, path === '/book/picture' ? MOST * 1.4 : undefined)), pages = readBook(r)?.pages ?? [], page = pages.find((p) => p.id === b.page)?.id
    const ok = (more = {}) => { send(res, 200, JSON_TYPE, JSON.stringify({ ok: true, ...more, now: all(r) })); return true }
    /** Give it to whoever listens: an agent that waits, the chat, or the next message. */
    const hand = async (text, short) => {
      if (isWaiting(r)) return ok({ via: 'waiting', text })
      const chat = await sendToChat(r, `${short} Read what is asked with: node "${SAY}" read "${r.replaceAll('\\', '/')}"`).catch((e) => ({ why: e.message }))
      return ok({ via: chat?.sent ? 'chat' : 'next', text })
    }
    if (path === '/book/refresh') { if (readBook(r)) live.again(r, page); return ok() }
    if (path === '/book/picture') {
      const body = Buffer.from(typeof b.data === 'string' ? b.data : '', 'base64'), kind = body.length <= MOST ? kindOf(body) : null
      if (!kind) return no(400, body.length > MOST ? 'That picture is larger than 12 MB' : 'That is no picture Loupe can use. Try a PNG, JPG, WebP, GIF or SVG.')
      const name = `mine-${createHash('sha1').update(body).digest('hex').slice(0, 12)}.${kind}`
      if (!existsSync(at(r, 'assets', name))) write(at(r, 'assets', name), body)
      return ok({ src: `/book/assets/${name}` })
    }
    if (path === '/book/marks') {
      if (b.add) {
        const a = b.add, on = pages.find((p) => p.id === a.page)?.id, note = str(a.note, 4000).trim()
        if (!on || !note) return no(400, 'a mark needs a page and a note')
        const area = Array.isArray(a.area) && a.area.length === 4 ? a.area.map(num) : null
        return ok({ mark: addMark(r, { page: on, size: /^\d+x\d+$/.test(a.size) ? a.size : '1440x900', note, element: elementOf(r, on, a.element), area }) })
      }
      const id = b.change ?? b.remove ?? b.reopen
      const found = withMarks(r, (doc) => {
        const m = doc.marks.find((x) => x.id === id)
        if (!m) return false
        if (b.remove) doc.marks = doc.marks.filter((x) => x !== m)
        else {
          if (b.change) { const note = str(b.note, 4000).trim(), box = Array.isArray(b.area) && b.area.length === 4 && m.area ? b.area.map(num) : null; if (!note && !box) return false; if (note) m.note = note; if (box) m.area = box }
          // Changed after it was sent, or not done as meant: it goes again.
          for (const k of ['sentAt', 'readAt', 'doneAt']) delete m[k]
          m.status = 'saved'
        }
        return true
      })
      return found ? ok() : no(404, 'no such mark')
    }
    if (path === '/book/send') {
      const marks = sendMarks(r)
      if (!marks.length) return no(400, 'nothing to send')
      const all = marks.map((m) => tell(r, m)).join('\n'), many = `${marks.length} mark${marks.length === 1 ? '' : 's'}`
      const text = `Loupe booklet: ${many} to do.\n${all}\nChange the pages of the booklet (their HTML, or theme.css for all pages), then answer each: node "${SAY}" done <mark> "what changed" "${r.replaceAll('\\', '/')}"`
      return hand(text, `Continue the Loupe booklet: ${many} from me (${marks.map((m) => m.id).join(', ')}).`)
    }
    if (path === '/book/build') {
      const ids = askBuild(r)
      if (!ids.length) return no(400, 'no page is approved')
      const many = `${ids.length} page${ids.length === 1 ? '' : 's'}`
      return hand(tellAsked(r, { build: ids, check: [] }, `node "${SAY}"`, tellPage), `Build ${many} I approved in the Loupe booklet (${ids.join(', ')}).`)
    }
    if (path === '/book/aim') {
      if (b.add) { const what = str(b.add.what, 120).trim(), to = str(b.add.to, 600).trim(); return what && to ? ok({ aim: addAim(r, { what, to }) }) : no(400, 'say what, and how it should be') }
      if (b.ask) { const ids = askAims(r); return ids.length ? hand(tellAsk(readAims(r).aims.filter((a) => ids.includes(a.id)), `node "${SAY}"`), `Make the app follow what I decided for its design system (${ids.join(', ')}).`) : no(400, 'nothing is waiting') }
      const id = String(b.agree ?? b.drop ?? '')
      return answerAim(r, id, b.agree ? 'decided' : 'dropped') ? ok() : no(404, 'no such decision')
    }
    if (!page) return no(404, 'no such page')
    if (path === '/book/finding') {
      const open = findingsOn(r), made = []
      for (const i of (Array.isArray(b.items) ? b.items : []).slice(0, 100)) {
        const f = open.find((x) => x.page === page && x.run === i?.run && x.id === i?.id)
        if (!f) continue
        answerFinding(r, f.run, f.id, b.accept ? 'approve' : 'deny', page)
        if (b.accept) made.push(addMark(r, { page, size: f.size || '1440x900', note: `${f.title.replace(/[.\s]*$/, '')}. ${f.fix}`.trim(), element: elementOf(r, page, i.element), area: null, from: { run: f.run, id: f.id } }))
        else made.push(f.id)
      }
      return made.length ? ok({ made }) : no(404, 'no such finding')
    }
    if (path === '/book/approve') { try { b.back ? takeBack(r, page) : approve(r, page) } catch (e) { return no(400, e.message) } settleAims(r); return ok() }
    if (path === '/book/accept') return built(r, page) ? (settleAims(r), ok()) : no(409, 'The app still looks as it did')
    if (path === '/book/check') { askCheck(r, page); return hand(tellAsked(r, { build: [], check: [page] }, `node "${SAY}"`), `Check the page "${pages.find((p) => p.id === page).name}" of the Loupe booklet.`) }
    if (path === '/book/edit') { if (b.seen && b.seen !== stamps(r).pages[page]) return no(409, 'The page changed just now. Try that again.'); const op = b.op ?? {}; if (op.name) op.name = str(op.name, 80); let made; try { made = edit(r, page, op, elementOf(r, page, b.element)) } catch (e) { return no(400, e.message) } return ok({ history: historyOf(r, page), made }) }
    if (path === '/book/fresh') return takeFresh(r, page) ? ok({ history: historyOf(r, page) }) : no(409, 'the app has nothing newer')
    if (path === '/book/step') return step(r, page, b.by === 1 ? 1 : -1) ? ok({ history: historyOf(r, page) }) : no(409, 'nothing there')
    return no(404, 'not found')
  }

  return async function handle(req, res, path) {
    if (path !== '/book' && !path.startsWith('/book/')) return false
    const r = root(), end = (code, type, body) => { send(res, code, type, body); return true }
    if (req.method === 'POST') return r && readBook(r) ? posted(req, res, path, r) : end(404, 'text/plain', 'no booklet')
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, 'text/plain', 'GET or POST')
    if (path === '/book' || path === '/book/') return end(200, HTML, bookPage({ nav: nav(), sidecar, data: r && data(r) }))
    if (!r) return end(404, 'text/plain', 'no project')
    // Its data is for the booklet alone; a page's own files are asked for by the sandboxed page.
    const own = /^\/book\/(styles|assets)\/([\w-]+\.\w+)$/.exec(path) ?? (path === '/book/theme.css' ? [0, '', 'theme.css'] : null)
    if (own) {
      const file = join(bookDir(r), own[1], own[2])
      if (!existsSync(file)) return end(own[1] ? 404 : 200, TYPES['.css'], '')
      const type = TYPES[extname(file).toLowerCase()]
      if (!type) return end(404, 'text/plain', 'not found')
      // Fonts are only given to a page of another origin when it is allowed; "null" is the sandbox.
      if (type.startsWith('font/')) res.setHeader('access-control-allow-origin', 'null')
      if (type === TYPES['.svg']) res.setHeader('content-security-policy', "sandbox; script-src 'none'")
      return end(200, type, readFileSync(file))
    }
    // A page opened by its address is as closed as one in the booklet.
    if (!sameOrigin(req) && !(path.startsWith('/book/page/') && req.headers['sec-fetch-site'] === 'none')) return end(403, 'text/plain', 'only the booklet itself')
    if (path === '/book/data.json') return end(200, JSON_TYPE, JSON.stringify(data(r)))
    if (path === '/book/now.json') return end(200, JSON_TYPE, JSON.stringify({ ...all(r), version, waiting: isWaiting(r), live: readBook(r) ? live.look(r, new URL(req.url, 'http://x').searchParams.get('page')) : null, thumbs: readThumbs(r) }))
    if (path === '/book/pictures.json') return end(200, JSON_TYPE, JSON.stringify(pictures(r)))
    const small = /^\/book\/thumb\/([\w-]+)$/.exec(path)
    if (small) { const f = ID.test(small[1]) && thumbFile(r, small[1]); return f && existsSync(f) ? end(200, 'image/jpeg', readFileSync(f)) : end(404, 'text/plain', 'not yet') }
    const m = /^\/book\/(page|known)\/([\w-]+)(\.json)?$/.exec(path)
    if (m && ID.test(m[2]) && readBook(r)?.pages.some((p) => p.id === m[2])) {
      if (m[1] === 'known') return end(200, JSON_TYPE, JSON.stringify(knownOf(r, m[2])))
      const first = new URL(req.url, 'http://x').searchParams.has('original')
      let html = first ? original(r, m[2]) : readPage(r, m[2])
      if (html !== null) {
        const nonce = randomBytes(16).toString('base64'), tool = `<script nonce="${nonce}">(${inside.toString()})()</script>`
        if (first) html = html.replace('<link rel="stylesheet" href="/book/theme.css">', '')
        const cut = html.search(/<\/body>(?![\s\S]*<\/body>)/i)
        html = cut < 0 ? html + tool : html.slice(0, cut) + tool + html.slice(cut)
        res.setHeader('content-security-policy', `sandbox allow-scripts; default-src 'none'; script-src 'nonce-${nonce}'; style-src * 'unsafe-inline' data:; img-src * data: blob:; font-src * data:; base-uri 'none'; form-action 'none'`)
        return end(200, HTML, html)
      }
    }
    return end(404, 'text/plain', 'not found')
  }
}
