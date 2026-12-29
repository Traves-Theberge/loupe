// Loupe — where a project's design system is going, .loupe/system/aims.json. What the app uses is
// measured (lib/system.mjs); what it should use comes from people and research, and is kept here:
//
//   a page redrawn for a mark, or changed by hand   what is different on it, element by element
//                                                   (system/drawn.json); decided once it is approved
//   the user, in words or in the booklet            decided at once
//   research                                        proposed, until the user agrees
//
//   proposed → decided → in the app     or dropped, with nothing left of it in system.json
//
// A decision is written into system.json, the yardstick every review and every drawing goes by. It
// is "in the app" when the measuring finds it there, or when the page it came from is built.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hash, looksLike } from './book-checks.mjs'
import { pathsOf } from './book-plan.mjs'
import type { PagePathState } from './book-plan.mjs'
import { historyOf, readBook, readEdits, readMarks } from './book.mjs'
import { writeJson } from './cdp-connect.mjs'
import { withLock } from './lock.mjs'
import type { LookComponentCss, LookElementSnapshot } from './system-look.mjs'
import { fill, readFound } from './system.mjs'
import type { SystemFound } from './system.mjs'

export type AimKind =
  | 'colour'
  | 'type'
  | 'weight'
  | 'spacing'
  | 'corner'
  | 'shadow'
  | 'component'
  | 'rule'

export type AimState = 'proposed' | 'decided' | 'drawn' | 'in the app' | 'dropped'

export interface SystemAim {
  id: string
  kind: AimKind
  what: string
  was?: string
  to: string
  why?: string
  from: 'user' | 'research' | 'page'
  source?: string
  state: AimState
  at: string
  answered?: string
  done?: string
  asked?: string
  read?: string
  pages?: string[]
  n?: number
}

export interface AimsDoc {
  next: number
  aims: SystemAim[]
}

export interface AddAimInput {
  what: string
  to: string
  was?: string
  why?: string
  from?: string
  source?: string
  kind?: string
}

export interface DrawnChange {
  kind: AimKind
  prop: string
  was: string
  to: string
  n: number
  on: string[]
}

interface DrawnPageRecord {
  page: string
  at: string
  why: Array<{ mark: string; note: string }>
  hand?: boolean
  changes: DrawnChange[]
}

const file = (root: string, n: string): string => join(root, 'system', n)

const json = <T,>(f: string, d: T): T => {
  try {
    return JSON.parse(readFileSync(f, 'utf8')) as T
  } catch {
    return d
  }
}

const now = (): string => new Date().toISOString()
const short = (t: unknown, n = 200): string => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

export const KINDS: readonly AimKind[] = [
  'colour',
  'type',
  'weight',
  'spacing',
  'corner',
  'shadow',
  'component',
  'rule',
]

export const readAims = (root: string): AimsDoc => {
  const d = json<Partial<AimsDoc>>(file(root, 'aims.json'), {})
  return { next: d.next ?? 1, aims: Array.isArray(d.aims) ? d.aims : [] }
}

const readDrawn = (root: string): Record<string, DrawnPageRecord> =>
  json<Record<string, DrawnPageRecord>>(file(root, 'drawn.json'), {})

const change = <T,>(root: string, fn: (d: AimsDoc) => T): T =>
  withLock(file(root, 'aims'), () => {
    const d = readAims(root)
    const before = JSON.stringify(d)
    const out = fn(d)
    if (JSON.stringify(d) !== before) writeJson(file(root, 'aims.json'), d)
    return out
  })

const COLOUR = /^(#[0-9a-f]{3,8}|(rgb|hsl|oklch|oklab|lab|lch|color)a?\(.*\))$/i

const guess = (what: string, to: string): AimKind =>
  COLOUR.test(to)
    ? 'colour'
    : !/^[\d.]+(px|rem)?$/i.test(to)
      ? 'rule'
      : /space|spacing|gap|padding|margin/i.test(what)
        ? 'spacing'
        : /corner|radius|round/i.test(what)
          ? 'corner'
          : /weight|bold/i.test(what)
            ? 'weight'
            : /font|text|type|size|heading|body/i.test(what)
              ? 'type'
              : 'rule'

const hex = (v: string): string => {
  const m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v)
  return (m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}` : v).toLowerCase()
}

const norm = (kind: AimKind, v: string): string => {
  v = short(v)
  if (!v) return ''
  if (kind === 'colour' && COLOUR.test(v)) return hex(v)
  if (['type', 'weight', 'spacing', 'corner'].includes(kind) && /^[\d.]+(px|rem)?$/i.test(v)) {
    return String(parseFloat(v) * (/rem$/i.test(v) ? 16 : 1))
  }
  return v
}

/** The user's own word, or what research proposes. The same thing decided anew takes the old one's place. */
export const addAim = (
  root: string,
  { what, to, was = '', why = '', from = 'user', source = '', kind = '' }: AddAimInput,
): SystemAim => {
  const a = change(root, (d) => {
    what = short(what, 120)
    const k: AimKind = (KINDS as readonly string[]).includes(kind)
      ? (kind as AimKind)
      : guess(what, short(to))
    const old = d.aims.find(
      (x) =>
        ['proposed', 'decided'].includes(x.state) &&
        x.kind === k &&
        x.what.toLowerCase() === what.toLowerCase() &&
        (k !== 'rule' || x.to === short(to, 600)),
    )
    // What the user decided isn't undone by a proposal: that stands beside it until they answer.
    if (old && !(from === 'research' && old.state === 'decided')) {
      d.aims = d.aims.filter((x) => x !== old)
    }
    const n: SystemAim = {
      id: `S${d.next++}`,
      kind: k,
      what,
      ...(was && { was: norm(k, was) }),
      to: k === 'rule' ? short(to, 600) : norm(k, to),
      why: short(why, 600),
      from: from === 'research' ? 'research' : 'user',
      ...(source && { source: short(source, 300) }),
      state: from === 'research' ? 'proposed' : 'decided',
      at: now(),
    }
    d.aims.push(n)
    return n
  })
  settleAims(root)
  return a
}

/** The user agrees, or doesn't; or the agent says that something nobody can measure is done. */
export const answerAim = (root: string, id: string, state: AimState): SystemAim | null => {
  const a = change(root, (d) => {
    const x = d.aims.find((y) => y.id === id)
    if (!x || x.state === 'in the app') return x ?? null
    // Agreed: an older decision about the same thing gives way.
    if (state === 'decided' && x.kind !== 'rule') {
      d.aims = d.aims.filter(
        (y) =>
          y === x ||
          !(
            y.state === 'decided' &&
            y.kind === x.kind &&
            y.what.toLowerCase() === x.what.toLowerCase()
          ),
      )
    }
    return Object.assign(x, {
      state,
      ...(state === 'in the app' ? { done: now() } : { answered: now() }),
    })
  })
  settleAims(root)
  return a
}

const openAims = (root: string): SystemAim[] =>
  aimsOf(root).filter((a) => a.state === 'decided' && !a.pages && !(a.kind === 'rule' && a.asked))

/** Ask for what is decided and not in the app: answers how many. */
export const askAims = (root: string): string[] => {
  const ids = openAims(root).map((a) => a.id)
  change(root, (d) => {
    for (const a of d.aims) {
      if (ids.includes(a.id)) {
        a.asked = now()
        delete a.read
      }
    }
  })
  return ids
}

export const aimsAsked = (root: string): SystemAim[] =>
  readAims(root).aims.filter((a) => a.state === 'decided' && a.asked && !a.read)

export const takeAims = (root: string): SystemAim[] => {
  const got = aimsAsked(root)
  if (got.length) {
    change(root, (d) => {
      for (const a of d.aims) {
        if (got.some((g) => g.id === a.id)) a.read = now()
      }
    })
  }
  return got
}

// ---------------------------------------------------------------- what is drawn

type DiffProp =
  | 'color'
  | 'background'
  | 'border'
  | 'family'
  | 'size'
  | 'weight'
  | 'radius'
  | 'shadow'
  | 'padding'

const PROPS: Record<DiffProp, readonly [AimKind, string]> = {
  color: ['colour', 'text'],
  background: ['colour', 'background'],
  border: ['colour', 'line'],
  family: ['type', 'typeface'],
  size: ['type', 'text size'],
  weight: ['weight', 'weight'],
  radius: ['corner', 'corners'],
  shadow: ['shadow', 'shadow'],
  padding: ['spacing', 'padding'],
}

const PROP_KEYS = Object.keys(PROPS) as DiffProp[]

/** Two measurings of one page, as it was and as it is drawn: what is different, the most used first. */
export function difference(
  was: LookElementSnapshot[],
  is: LookElementSnapshot[],
): DrawnChange[] {
  const old = new Map(was.map((e) => [e.lp, e]))
  const out = new Map<
    string,
    { prop: DiffProp; was: string | number; to: string | number; n: number; on: Record<string, number> }
  >()
  const names = new Set(was.map((e) => e.name))
  const values: Partial<Record<DiffProp, Set<string | number | undefined>>> = {}
  for (const e of was) {
    for (const p of PROP_KEYS) {
      ;(values[p] ??= new Set()).add(e[p])
    }
  }
  const put = (p: DiffProp, a: string | number, b: string | number, name: string): void => {
    const k = `${p}|${a}|${b}`
    const v = out.get(k) ?? { prop: p, was: a, to: b, n: 0, on: {} }
    v.n++
    v.on[name] = (v.on[name] ?? 0) + 1
    out.set(k, v)
  }
  const fresh = new Map<string, number>()
  for (const e of is) {
    const o = e.lp >= 0 ? (old.get(e.lp) ?? null) : null
    if (!o && !names.has(e.name) && !/^(Text|Heading|Page)$/.test(e.name)) {
      fresh.set(e.name, (fresh.get(e.name) ?? 0) + 1)
    }
    for (const p of PROP_KEYS) {
      const v = e[p]
      if (o) {
        const ov = o[p]
        if (v !== undefined && ov !== undefined && v !== ov) put(p, ov, v, e.name)
      } else if (v && !values[p]?.has(v)) {
        put(p, '', v, e.name)
      }
    }
  }
  // One new value in place of several old ones is one change.
  const one = new Map<
    string,
    { prop: DiffProp; was: Set<string | number>; to: string | number; n: number; on: Record<string, number> }
  >()
  for (const v of out.values()) {
    const k = `${v.prop}|${v.to}`
    const o = one.get(k)
    if (!o) {
      one.set(k, { ...v, was: new Set([v.was]), on: { ...v.on } })
      continue
    }
    o.n += v.n
    o.was.add(v.was)
    for (const [n, c] of Object.entries(v.on)) o.on[n] = (o.on[n] ?? 0) + c
  }
  const list: DrawnChange[] = [...one.values()]
    .map((v) => ({ ...v, was: [...v.was].filter(Boolean).slice(0, 3).join(', ') }))
    .filter((v) => v.to !== '')
    .map(({ prop, was: w, to, n, on }) => ({
      kind: PROPS[prop][0],
      prop: PROPS[prop][1],
      was: String(w),
      to: String(to),
      n,
      on: Object.entries(on)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k]) => k),
    }))
  return [
    ...list,
    ...[...fresh].map(
      ([name, n]): DrawnChange => ({
        kind: 'component',
        prop: '',
        was: '',
        to: name,
        n,
        on: [name],
      }),
    ),
  ]
    .sort((a, b) => b.n - a.n)
    .slice(0, 40)
}

/** Kept with a page each time it is looked at after a change; `why`: the marks it was drawn for. */
export function noteDrawn(root: string, id: string, changes: DrawnChange[]): void {
  const why = readMarks(root)
    .marks.filter((m) => m.page === id && !m.built)
    .map((m) => ({ mark: m.id, note: short(m.note) }))
  const hand = readEdits(root).some((e) => e.page === id && !e.built)
  withLock(file(root, 'aims'), () => {
    const d = readDrawn(root)
    d[id] = { page: looksLike(root, id), at: now(), why, ...(hand && { hand }), changes }
    writeJson(file(root, 'drawn.json'), d)
  })
}

const reason = (p: DrawnPageRecord): string =>
  [...p.why.map((w) => `${w.mark}: ${w.note}`), p.hand && 'Changed by hand']
    .filter(Boolean)
    .join(' / ')

const same = (c: DrawnChange): string => `${c.kind}|${c.prop}|${c.was}|${c.to}`

/** What pages bring to the system, the same change on many pages as one. */
function fromPages(
  root: string,
  keep: (id: string, d: DrawnPageRecord, p: PagePathState) => AimState | null | false,
): SystemAim[] {
  const drawn = readDrawn(root)
  const book = readBook(root)?.pages ?? []
  const paths = pathsOf(root, book)
  const by = new Map<string, Omit<SystemAim, 'why'> & { why: string[]; pages: string[]; n: number }>()
  for (const [id, d] of Object.entries(drawn)) {
    const state = paths[id] && keep(id, d, paths[id])
    if (!state) continue
    for (const c of d.changes) {
      const k = same(c)
      const v = by.get(k) ?? {
        id: `P${hash(k).slice(0, 6)}`,
        kind: c.kind,
        what: c.kind === 'component' ? 'New component' : `${c.on.join(', ')} ${c.prop}`,
        ...(c.was && { was: c.was }),
        to: c.to,
        n: 0,
        why: [],
        from: 'page' as const,
        pages: [],
        state: 'drawn' as AimState,
        at: d.at,
      }
      v.n += c.n
      v.pages.push(id)
      const r = reason(d)
      if (r && !v.why.includes(r)) v.why.push(r)
      if (state !== 'drawn') v.state = state
      by.set(k, v)
    }
  }
  return [...by.values()].map((v) => ({ ...v, why: v.why.join(' / ') }))
}

/** All of it as it stands: the pages' own changes first, then what was said or proposed. */
export function aimsOf(root: string | null | undefined): SystemAim[] {
  if (!root) return []
  const drawn = fromPages(
    root,
    (id, d, p) =>
      d.page === looksLike(root, id) &&
      (['approved', 'asked', 'building'].includes(p.state)
        ? 'decided'
        : ['redrawn', 'themed'].includes(p.state)
          ? 'drawn'
          : null),
  )
  return [...drawn, ...readAims(root).aims]
}

const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean)

/** Is it what the app uses now? A rule in words can't be measured: null. */
function inApp(a: SystemAim, f: SystemFound | null): boolean | null {
  if (!f || a.kind === 'rule') return null
  const token = f.tokens.find((t) => t.name === a.what || t.name === `--${a.what}`)
  if (token) {
    return (
      hex(token.color && a.kind === 'colour' ? token.color : token.value) === a.to ||
      norm(a.kind, token.value) === a.to
    )
  }
  if (a.kind === 'component') {
    return f.components.some((c) => c.name.toLowerCase() === a.to.toLowerCase())
  }
  // Said of a component, it counts there; else anywhere.
  const part = f.components.find((c) => words(a.what).includes(c.name.toLowerCase()))
  const keyMap: Partial<Record<AimKind, Array<keyof LookComponentCss>>> = {
    corner: ['radius'],
    type: ['size'],
    weight: ['weight'],
    spacing: ['padding'],
    colour: /text/i.test(a.what)
      ? ['color']
      : /line|border|edge/i.test(a.what)
        ? ['border']
        : /background|fill/i.test(a.what)
          ? ['background']
          : ['background', 'color', 'border'],
  }
  const key = keyMap[a.kind]
  if (part && key) {
    const has = (v: string): boolean =>
      part.variants.some((l) => key.some((k) => String(l.css[k]).split(' ').includes(v)))
    return has(a.to) && !(a.was && has(a.was))
  }
  const allMap: Partial<Record<AimKind, string[]>> = {
    colour: f.colors.map((c) => c.value),
    type: f.type.flatMap((t) => [String(t.size), t.family]),
    weight: f.type.map((t) => String(t.weight)),
    spacing: f.spacing.map((s) => String(s.value)),
    corner: f.radii.map((r) => String(r.value)),
    shadow: f.shadows.map((s) => s.value),
  }
  const all = allMap[a.kind] ?? []
  return all.includes(a.to) && !(a.was && all.includes(a.was))
}

/** Bring it up to date: built pages' changes are in the app, decisions found there too, and system.json says what holds. */
export function settleAims(root: string): void {
  if (!existsSync(join(root, 'system'))) return
  const f = readFound(root)
  const done = fromPages(root, (_id, d, p) => (p.state === 'built' && p.at && p.at > d.at ? 'in the app' : null))
  const gone = Object.entries(readDrawn(root)).filter(([id]) => {
    const p = pathsOf(root, [{ id }])[id]
    return p.state === 'built' ? true : !p.state && !historyOf(root, id).changed
  })
  if (done.length || f) {
    change(root, (d) => {
      for (const { n: _n, id: _id, ...a } of done) {
        d.aims.push({ ...a, id: `S${d.next++}`, done: now() })
      }
      for (const a of d.aims) {
        if (a.state === 'decided' && inApp(a, f)) Object.assign(a, { state: 'in the app', done: now() })
      }
      const settled = d.aims.filter((a) => a.state === 'in the app' && a.kind !== 'rule').slice(-200)
      d.aims = d.aims.filter(
        (a) => a.state !== 'in the app' || a.kind === 'rule' || settled.includes(a),
      )
    })
  }
  if (gone.length) {
    withLock(file(root, 'aims'), () => {
      const d = readDrawn(root)
      for (const [id] of gone) delete d[id]
      writeJson(file(root, 'drawn.json'), d)
    })
  }
  fill(root, f, aimsOf(root))
}

// ---------------------------------------------------------------- in words

export const sayAim = (a: Pick<SystemAim, 'what' | 'was' | 'to'>): string =>
  `${a.what}: ${a.was ? `${a.was} → ` : ''}${a.to}`

const FROM: Record<SystemAim['from'], string> = {
  user: 'you said',
  research: 'research',
  page: 'drawn',
}

export function tellAims(root: string): string {
  const all = aimsOf(root)
  const part = (t: string, state: AimState): string => {
    const xs = all.filter((a) => a.state === state)
    return xs.length
      ? `\n${t}\n${xs
          .map(
            (a) =>
              `  ${a.pages ? '' : `${a.id} `}${sayAim(a)}  (${[a.pages ? `on ${a.pages.join(', ')}` : FROM[a.from].replace('you', 'the user'), a.why, a.source].filter(Boolean).join('; ')})`,
          )
          .join('\n')}`
      : ''
  }
  return [
    part('Decided, and not in the app yet: draw and build with these', 'decided'),
    part('Drawn, not approved', 'drawn'),
    part('Proposed, for the user to answer', 'proposed'),
  ]
    .filter(Boolean)
    .join('\n')
}

/** What a page to be built brings: said with it, so that it is changed where it is defined. */
export const tellPage = (root: string, id: string): string => {
  const xs = aimsOf(root).filter((a) => a.pages?.includes(id))
  return xs.length
    ? `- in the design system (change the token or the component once, not each place): ${xs.slice(0, 12).map(sayAim).join('; ')}`
    : ''
}

export const tellAsk = (list: SystemAim[], say = 'book.mjs'): string =>
  list.length
    ? `The user wants the app to follow what was decided for its design system:\n${list.map((a) => `- ${a.id} ${sayAim(a)}${a.why ? `. Why: ${a.why}` : ''}`).join('\n')}\nDraw it on the booklet's pages first (theme.css for all of them), for the user to approve; then build. What can't be measured: ${say} system done <S…> once it is in the code.`
    : ''
