// Loupe — study one reference the way a designer would: the whole page and not only what shows
// first, its header with every menu open, its sections, its footer, its controls, and the pages
// behind it, at desktop and phone. Public pages only. It looks: nothing is sent, consent is never
// given (the notice is hidden), and pages robots.txt keeps to itself are left alone.
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_NEVER,
  PAGE_HELPERS,
  capture,
  decodePng,
  encodePng,
  isTouchWidth,
  parseSize,
  settle,
  wait,
  writeFile,
  writeJson,
} from './cdp-connect.mjs'
import { find, go, press, shoot, tab } from './quiet-tab.mjs'
import { errorMessage } from './types.mjs'

export interface PageLink {
  url: string
  label: string
  where: number
}

export interface ChosenPage {
  url: string
  label: string
  kind: string
  score: number
}

export interface StudyPart {
  name: string
  kind: string
  path: string[]
  pictures: Record<string, string>
  height?: number
}

export interface StudyScreen {
  id: string
  group: string
  name: string
  url: string
  folder: string
  kind?: string
  pictures: Record<string, string>
  inside: StudyPart[]
  notOpened: unknown[]
  measured?: Record<string, MeasuredRole>
}

export interface MeasuredRole {
  font: string
  size: number
  weight: number
  line: number | 'normal'
  spacing: number
  colour: string
}

export interface MeasuredTopEntry<T = string | number> {
  value: T
  count: number
}

export interface StudyMeasured {
  background: MeasuredTopEntry<string>[]
  color: MeasuredTopEntry<string>[]
  border: MeasuredTopEntry<string>[]
  fontSize: MeasuredTopEntry<number>[]
  borderRadius: MeasuredTopEntry<number>[]
  gap: MeasuredTopEntry<number>[]
  contentWidth: MeasuredTopEntry<number>[]
  roles: Record<string, MeasuredRole>
  pageHeight: number
}

export interface StudyControl {
  kind: 'field' | 'button'
  label: string
  height: number
  padding: string
  radius: string
  size: string
  weight: string
}

export interface StudyDoc {
  name: string
  url: string
  at: string
  sizes: string[]
  screens: StudyScreen[]
  measured: Record<string, StudyMeasured>
  controls: StudyControl[]
  absent: Record<string, string>
  failed: Array<{ url: string; why: string }>
}

export interface StudyOptions {
  url: string
  dir: string
  sizes: string[]
  pages?: number
  want?: string[]
  say?: (msg: string) => void
  id?: number
}

export interface RefJsonLike {
  learned?: Array<{ picture?: string; note?: string }>
  borrow?: unknown[]
  avoid?: unknown[]
}

interface RawImage {
  width: number
  height: number
  px: Buffer
  bpp?: number
}

const slug = (t: unknown): string =>
  String(t)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
    .replace(/-+$/, '') || 'part'

const tidy = (t: unknown, n = 60): string => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const plain = 'a[href],button,[role=button],summary'

/** The kinds of page worth seeing, best first; one of each. */
export const KINDS: ReadonlyArray<readonly [string, RegExp]> = [
  ['product', /\b(product|features?|platform|solutions?|tour|how-it-works|overview|use-cases?)\b/i],
  ['pricing', /\b(pricing|plans?|buy|shop|store)\b/i],
  ['help', /\b(docs?|documentation|help|support|guides?|learn|manual|academy)\b/i],
  ['changelog', /\b(changelog|whats-new|what's new|releases?|updates?)\b/i],
  ['sign-up', /\b(sign-?up|sign up|register|get started|start|log-?in|log in|sign in)\b/i],
  ['examples', /\b(customers?|templates?|gallery|showcase|examples?|stories|work|projects?)\b/i],
  ['about', /\b(about|company|team|mission|contact)\b/i],
  ['writing', /\b(blog|journal|news|articles?)\b/i],
]

const LEAVE =
  /\b(log-?out|sign-?out|unsubscribe|delete|cart|careers?|jobs?|privacy|terms|cookies?|legal|status|rss)\b|\.(pdf|zip|dmg|exe|png|jpe?g|svg|xml|json|txt)$/i

// ------------------------------------------------------------------ in the page
// Functions below are serialized via .toString() into Chrome via CDP; keep them
// self-contained ES2023 with no external module references or TS runtime helpers.

/** Hide consent notices. Answering one would agree to something for the user. */
function hideConsent(): number {
  let n = 0
  const words = /cookie|consent|gdpr|your privacy|tracking technolog/i
  for (const el of document.querySelectorAll('body *')) {
    const e = el as HTMLElement
    const c = getComputedStyle(e)
    if (c.position !== 'fixed' && c.position !== 'sticky' && !e.matches('dialog[open],[role=dialog]')) {
      continue
    }
    const own = /cookie|consent|onetrust|didomi|usercentrics|cky-/i.test(
      `${e.id} ${e.getAttribute('class') ?? ''}`,
    )
    if ((own || (words.test(e.innerText ?? '') && e.innerText.length < 1800)) && !e.querySelector('nav,main,h1')) {
      e.style.setProperty('display', 'none', 'important')
      n++
    }
  }
  if (n) {
    for (const e of [document.documentElement, document.body]) {
      if (getComputedStyle(e).overflow === 'hidden') {
        e.style.setProperty('overflow', 'visible', 'important')
      }
    }
  }
  return n
}

/** To the end and back, so that what loads or appears on the way is there. */
async function walkDown(): Promise<void> {
  const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  const step = Math.round(innerHeight * 0.8)
  const end = Date.now() + 6000
  for (
    let y = 0;
    y < Math.min(document.documentElement.scrollHeight, 16000) && Date.now() < end;
    y += step
  ) {
    scrollTo(0, y)
    await pause(90)
  }
  scrollTo(0, 0)
  await pause(150)
}

/** Header, sections and footer: [{ kind, name, box: [x, y, w, h] }] in page pixels. */
function partsOf(tallest: number): Array<{ kind: string; name: string; box: [number, number, number, number] }> {
  const W = innerWidth
  const H = innerHeight
  const page = Math.min(tallest, document.documentElement.scrollHeight)
  const box = (e: Element): [number, number, number, number] => {
    const r = e.getBoundingClientRect()
    return [
      Math.max(0, Math.round(r.left)),
      Math.max(0, Math.round(r.top + scrollY)),
      Math.round(Math.min(W, r.width)),
      Math.round(r.height),
    ]
  }
  const seen = (e: Element): boolean => {
    const r = e.getBoundingClientRect()
    const c = getComputedStyle(e)
    return (
      r.width > W * 0.4 &&
      r.height > 24 &&
      c.visibility === 'visible' &&
      c.display !== 'none' &&
      Number(c.opacity) > 0.05
    )
  }
  const out: Array<{ kind: string; name: string; box: [number, number, number, number] }> = []
  const name = (e: Element): string =>
    ((e.querySelector('h1,h2,h3,[role=heading]') as HTMLElement | null)?.innerText ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50)

  let head = [...document.querySelectorAll('header,[role=banner]')]
    .filter(seen)
    .find((e) => {
      const r = e.getBoundingClientRect()
      return r.top < 160 && r.height < 320 && Boolean(e.querySelector('a,button'))
    }) as HTMLElement | undefined
  if (!head) {
    head = [...document.querySelectorAll('nav')]
      .filter(seen)
      .find((e) => e.getBoundingClientRect().top < 160 && e.getBoundingClientRect().height < 320) as
      | HTMLElement
      | undefined
    while (
      head?.parentElement &&
      head.parentElement !== document.body &&
      head.parentElement.getBoundingClientRect().height < 200
    ) {
      head = head.parentElement
    }
  }
  if (head) {
    head.dataset.loupeHeader = ''
    out.push({ kind: 'header', name: 'Header', box: box(head) })
  }
  const foot = [...document.querySelectorAll('footer,[role=contentinfo]')]
    .filter(seen)
    .filter((e) => {
      const b = box(e)
      return b[1] + b[3] > document.documentElement.scrollHeight * 0.8
    })
    .sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0]

  const top = head ? box(head)[1] + box(head)[3] : 0
  const end = foot ? box(foot)[1] : page
  const found: Array<{ e: Element; b: [number, number, number, number] }> = []
  const split = (e: Element, depth: number): void => {
    for (const c of e.children) {
      if (c === head || c === foot || /^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(c.tagName)) continue
      if (getComputedStyle(c).display === 'contents') {
        split(c, depth)
        continue
      }
      if (!seen(c)) continue
      const b = box(c)
      if (b[1] >= end - 20 || b[1] + b[3] <= top + 20) continue
      const big = [...c.children].filter((k) => seen(k) && k.getBoundingClientRect().height > 120)
      if (depth < 9 && ((head && c.contains(head)) || (foot && c.contains(foot)) || (b[3] > H * 1.7 && big.length > 0))) {
        split(c, depth + 1)
      } else if (b[3] > 90 && getComputedStyle(c).position !== 'fixed') {
        found.push({ e: c, b })
      }
    }
  }
  split(document.body, 0)
  found.sort((a, b) => a.b[1] - b.b[1])
  let last = -1
  let n = 0
  for (const { e, b } of found) {
    if (b[1] < last - 40 || n >= 16) continue
    last = b[1] + b[3]
    out.push({ kind: 'section', name: name(e) || `Section ${n + 1}`, box: b })
    n++
  }
  // A last section full of links is a footer, whatever it is called.
  const end2 = found.at(-1)
  const tail = out.at(-1)
  if (
    !foot &&
    tail?.kind === 'section' &&
    n > 1 &&
    end2 &&
    end2.e.querySelectorAll('a[href]').length >= 4 &&
    tail.box[1] + tail.box[3] > page * 0.85
  ) {
    Object.assign(tail, { kind: 'footer', name: 'Footer' })
  }
  if (foot) out.push({ kind: 'footer', name: 'Footer', box: box(foot) })
  return out
    .filter((p) => p.box[1] < page)
    .map((p) => ({
      ...p,
      box: [p.box[0], p.box[1], p.box[2], Math.min(p.box[3], page - p.box[1])] as [
        number,
        number,
        number,
        number,
      ],
    }))
}

/** The type, colour and space in use, by the job each does. */
function measure(): StudyMeasured {
  const seen = (e: Element): boolean => {
    const r = e.getBoundingClientRect()
    return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility === 'visible'
  }
  const c2d = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext(
    '2d',
    { willReadFrequently: true },
  )!
  const hex = (c: string): string => {
    c2d.clearRect(0, 0, 1, 1)
    c2d.fillStyle = c
    c2d.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = c2d.getImageData(0, 0, 1, 1).data
    return a ? '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('') : ''
  }
  const top = <T extends string | number>(m: Map<T, number>, n: number): MeasuredTopEntry<T>[] =>
    [...m]
      .filter(([k]) => k !== '')
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([value, count]) => ({ value, count: Math.round(count) }))
  const add = <T,>(m: Map<T, number>, k: T, n = 1): void => {
    m.set(k, (m.get(k) ?? 0) + n)
  }
  const font = (e: Element): MeasuredRole => {
    const s = getComputedStyle(e)
    const px = parseFloat(s.fontSize)
    return {
      font: s.fontFamily.split(',')[0].replace(/["']/g, ''),
      size: Math.round(px * 10) / 10,
      weight: Number(s.fontWeight),
      line: s.lineHeight === 'normal' ? 'normal' : Math.round((parseFloat(s.lineHeight) / px) * 100) / 100,
      spacing:
        s.letterSpacing === 'normal'
          ? 0
          : Math.round((parseFloat(s.letterSpacing) / px) * 1000) / 1000,
      colour: hex(s.color),
    }
  }
  const bg = new Map<string, number>()
  const fg = new Map<string, number>()
  const border = new Map<string, number>()
  const sizes = new Map<number, number>()
  const radii = new Map<number, number>()
  const gaps = new Map<number, number>()
  const widths = new Map<number, number>()
  for (const e of [...document.querySelectorAll('body, body *')].slice(0, 6000)) {
    if (!seen(e)) continue
    const s = getComputedStyle(e)
    const r = e.getBoundingClientRect()
    add(bg, hex(s.backgroundColor), Math.min(r.width * r.height, 4e6) / 1000)
    if ([...e.childNodes].some((n) => n.nodeType === 3 && (n as Text).data.trim())) {
      const len = (e.textContent ?? '').trim().length
      add(fg, hex(s.color), len)
      add(sizes, Math.round(parseFloat(s.fontSize) * 10) / 10, len)
    }
    if (parseFloat(s.borderTopWidth) && s.borderTopStyle !== 'none') {
      add(border, hex(s.borderTopColor))
    }
    const rad = Math.round(parseFloat(s.borderTopLeftRadius))
    if (rad) add(radii, rad)
    if (/flex|grid/.test(s.display) && parseFloat(s.columnGap)) {
      add(gaps, Math.round(parseFloat(s.columnGap)))
    }
    if (r.width > 280 && r.width < innerWidth - 40 && Math.abs(r.left - (innerWidth - r.right)) < 3) {
      add(widths, Math.round(r.width))
    }
  }
  const roles: Record<string, MeasuredRole> = {}
  for (const [role, q] of [
    ['h1', 'h1'],
    ['h2', 'h2'],
    ['h3', 'h3'],
    ['text', 'main p, p'],
    ['nav', 'header a, nav a'],
    ['button', 'main button, main a[class*=button i], main a[class*=btn i], button'],
  ] as const) {
    const e = [...document.querySelectorAll(q)].find(
      (x) => seen(x) && ((x as HTMLElement).innerText?.trim().length ?? 0) > (role === 'text' ? 40 : 1),
    )
    if (e) roles[role] = font(e)
  }
  return {
    background: top(bg, 6),
    color: top(fg, 6),
    border: top(border, 4),
    fontSize: top(sizes, 8),
    borderRadius: top(radii, 6),
    gap: top(gaps, 5),
    contentWidth: top(widths, 4),
    roles,
    pageHeight: document.documentElement.scrollHeight,
  }
}

/** What in the header may hold a menu; marked so it can be found again. */
function menuItems(phone: boolean): Array<{ n: number; label: string; link: boolean; says: boolean }> {
  const head = document.querySelector('[data-loupe-header]') ?? document.querySelector('header')
  if (!head) return []
  const seen = (e: Element): boolean => {
    const r = e.getBoundingClientRect()
    return r.width > 8 && r.height > 8 && r.top < innerHeight && getComputedStyle(e).visibility === 'visible'
  }
  const out: Array<{ n: number; label: string; link: boolean; says: boolean }> = []
  const done = new Set<Element>()
  for (const el of head.querySelectorAll(
    'button,[role=button],[aria-haspopup],[aria-expanded],summary,nav a,li a,label',
  )) {
    const e = el as HTMLElement
    if (!seen(e) || [...done].some((d) => d.contains(e))) continue
    const label = (e.getAttribute('aria-label') || e.innerText || e.title || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40)
    const link = e.tagName === 'A' && e.hasAttribute('href')
    const says =
      e.hasAttribute('aria-expanded') ||
      !['false', null].includes(e.getAttribute('aria-haspopup')) ||
      e.tagName === 'SUMMARY'
    if (
      phone
        ? link || !(says || /menu|nav/i.test(label + (e.getAttribute('class') ?? '') + e.id) || !label)
        : !says && link && !e.closest('nav,li')
    ) {
      continue
    }
    if (/log ?in|sign ?(in|up)|get started|buy|cart|accept|theme|dark|light mode|language/i.test(label)) {
      continue
    }
    done.add(e)
    e.dataset.loupeMenu = String(out.length)
    out.push({ n: out.length, label: label || 'Menu', link, says })
  }
  return out.sort((a, b) => Number(b.says) - Number(a.says)).slice(0, phone ? 2 : 9)
}

/** The words that lie over the page and can be seen: a menu adds some, a film that moves on doesn't. */
function overWords(): string[] {
  const out: string[] = []
  for (const e of document.querySelectorAll('body *')) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && (n as Text).data.trim())) continue
    const r = e.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
    const c = getComputedStyle(e)
    if (c.visibility !== 'visible') continue
    let over = false
    let clear = 1
    for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (/absolute|fixed/.test(s.position)) over = true
      clear *= Number(s.opacity)
    }
    const hit = document.elementFromPoint(x, y)
    if (over && clear > 0.5 && hit && (e.contains(hit) || hit.contains(e))) {
      out.push(
        (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) +
          '@' +
          Math.round(x / 8) +
          ',' +
          Math.round(y / 8),
      )
    }
  }
  return out
}

/** One of each kind of control, with what it looks like. */
function controlsOf(sel: string): Array<StudyControl & { n: number }> {
  const seen = (e: Element): boolean => {
    const r = e.getBoundingClientRect()
    return (
      r.width > 20 &&
      r.height > 14 &&
      r.width < 700 &&
      r.height < 120 &&
      getComputedStyle(e).visibility === 'visible' &&
      !e.closest('[aria-hidden=true]')
    )
  }
  const looks = new Map<string, StudyControl & { n: number }>()
  for (const el of document.querySelectorAll(`${sel},input:not([type=hidden]),select,textarea`)) {
    const e = el as HTMLElement & { placeholder?: string }
    if (!seen(e)) continue
    const s = getComputedStyle(e)
    const field = e.matches('input,select,textarea')
    const filled = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0
    if (!field && !filled) continue
    const look = [
      field,
      s.backgroundColor,
      s.borderTopColor,
      s.borderTopWidth,
      s.borderTopLeftRadius,
      s.fontSize,
    ].join()
    if (looks.has(look)) continue
    e.dataset.loupeControl = String(looks.size)
    const r = e.getBoundingClientRect()
    looks.set(look, {
      n: looks.size,
      kind: field ? 'field' : 'button',
      label: (e.innerText || e.placeholder || e.getAttribute('aria-label') || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40),
      height: Math.round(r.height),
      padding: s.padding,
      radius: s.borderTopLeftRadius,
      size: s.fontSize,
      weight: s.fontWeight,
    })
    if (looks.size >= 6) break
  }
  return [...looks.values()]
}

const linksOf = (): PageLink[] =>
  [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
    .filter((a) => /^https?:$/.test(a.protocol) && !a.hasAttribute('download'))
    .map((a) => ({
      url: a.href.replace(/#.*$/, ''),
      label: (a.innerText || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      where: a.closest('[data-loupe-header],header') ? 2 : a.closest('footer') ? 0 : 1,
    }))

// ------------------------------------------------------------------ choosing pages
/** example.co.uk for www.example.co.uk: near enough to keep to one site. */
const site = (host: string): string => {
  const p = host.split('.')
  if (p.length < 3 || /^[\d.]+$/.test(host)) return host
  return p.slice(p.at(-1)!.length === 2 && p.at(-2)!.length <= 3 ? -3 : -2).join('.')
}

export function choosePages(
  links: PageLink[],
  home: string,
  want: string[] = [],
  most = 5,
): { chosen: ChosenPage[]; found: number } {
  const at = new URL(home)
  const here = (u: URL): string => u.origin + u.pathname.replace(/\/$/, '')
  const taken = new Set<string>([here(at)])
  const list: ChosenPage[] = []
  for (const l of links) {
    let u: URL
    try {
      u = new URL(l.url)
    } catch {
      continue
    }
    const words = `${u.hostname === at.hostname ? '' : u.hostname.split('.')[0]} ${decodeURIComponent(u.pathname).replace(/[/_-]+/g, ' ')} ${l.label}`
    if (site(u.hostname) !== site(at.hostname) || taken.has(here(u)) || LEAVE.test(words) || LEAVE.test(u.pathname)) {
      continue
    }
    taken.add(here(u))
    const kind = KINDS.find(([, re]) => re.test(words))?.[0] ?? 'other'
    const depth = u.pathname.split('/').filter(Boolean).length
    const asked = want.filter((w) => new RegExp(`\\b${w.replace(/[^\w ]/g, '')}`, 'i').test(words)).length
    list.push({
      url: u.href,
      label: l.label || u.pathname,
      kind,
      score: asked * 10 + l.where * 2 - depth + (kind === 'other' ? -4 : 0),
    })
  }
  list.sort((a, b) => b.score - a.score)
  const out = list.filter((l) => l.score >= 8).slice(0, most)
  for (const [kind] of KINDS) {
    if (out.length < most && !out.some((o) => o.kind === kind)) {
      const l = list.find((x) => x.kind === kind && !out.includes(x))
      if (l) out.push(l)
    }
  }
  for (const l of list) {
    if (out.length < most && !out.includes(l)) out.push(l)
  }
  return { chosen: out.slice(0, most), found: list.length }
}

/** What robots.txt asks everyone to leave alone. */
export function readRobots(text: string): (path: string) => boolean {
  const rules: Array<{ allow: boolean; path: string }> = []
  let mine = false
  let reading = false
  for (const line of String(text).split(/\r?\n/)) {
    const [, key, value] = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line) ?? []
    if (!key) continue
    if (/^user-agent$/i.test(key)) {
      if (reading) mine = false
      reading = false
      mine ||= value.trim() === '*'
    } else {
      reading = true
      if (mine && /^(dis)?allow$/i.test(key) && value.trim()) {
        rules.push({ allow: /^allow$/i.test(key), path: value.trim() })
      }
    }
  }
  const fits = (rule: { path: string }, path: string): boolean =>
    new RegExp(
      '^' +
        rule.path
          .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')
          .replace(/\$(?!$)/g, '\\$'),
    ).test(path)
  return (path: string): boolean => {
    const hit = rules
      .filter((r) => fits(r, path))
      .sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0]
    return !hit || hit.allow
  }
}

// ------------------------------------------------------------------ the study
function crop(im: RawImage & { bpp: number }, [x, y, w, h]: [number, number, number, number]): RawImage | null {
  const l = Math.max(0, x)
  const t = Math.max(0, y)
  const width = Math.min(w, im.width - l)
  const height = Math.min(h, im.height - t)
  if (width < 8 || height < 8) return null
  const px = Buffer.alloc(width * height * 3)
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      im.px.copy(
        px,
        (r * width + c) * 3,
        ((t + r) * im.width + l + c) * im.bpp,
        ((t + r) * im.width + l + c) * im.bpp + 3,
      )
    }
  }
  return { width, height, px }
}

/** One colour all over: nothing to see. */
function flat({ px, bpp = 3 }: { px: Buffer; bpp?: number }): boolean {
  const first = [px[0], px[1], px[2]]
  let other = 0
  let n = 0
  for (let i = 0; i + 2 < px.length; i += bpp * 7) {
    n++
    if (
      Math.abs(px[i] - first[0]) + Math.abs(px[i + 1] - first[1]) + Math.abs(px[i + 2] - first[2]) >
      24
    ) {
      other++
    }
  }
  return other < Math.max(12, n * 0.001)
}

/**
 * Study `url` into `dir`. Returns the study: { name, url, at, sizes, screens: [one per page, with
 * its parts and what opened as `inside`], measured, controls, absent: { part: why }, failed }.
 * Throws a sentence when the page can't be had.
 */
export async function study(
  port: number,
  { url, dir, sizes, pages = 5, want = [], say = () => {}, id = 0 }: StudyOptions,
): Promise<StudyDoc> {
  const wide = sizes.toSorted((a, b) => parseInt(b, 10) - parseInt(a, 10))[0]
  const narrow = sizes.toSorted((a, b) => parseInt(a, 10) - parseInt(b, 10))[0]
  const phone = (parseSize(narrow)?.[0] ?? 1440) < 600
  const doc: StudyDoc = {
    name: '',
    url,
    at: new Date().toISOString(),
    sizes,
    screens: [],
    measured: {},
    controls: [],
    absent: {},
    failed: [],
  }
  const allowed = new Map<string, (path: string) => boolean>()
  const may = async (u: string): Promise<boolean> => {
    const { origin, pathname } = new URL(u)
    if (!allowed.has(origin)) {
      const txt = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(5000) }).then(
        (r) => (r.ok ? r.text() : ''),
        () => '',
      )
      allowed.set(origin, readRobots(txt))
    }
    return allowed.get(origin)!(pathname)
  }
  const page = (name: string, u: string, folder: string): StudyScreen => {
    const p: StudyScreen = { id: folder, group: 'Pages', name, url: u, folder, pictures: {}, inside: [], notOpened: [] }
    doc.screens.push(p)
    return p
  }
  const save = (p: StudyScreen, kind: string, name: string, z: string, png: Buffer): StudyPart => {
    let part = p.inside.find((i) => i.kind === kind && i.name === name && !i.pictures[z])
    if (!part) {
      part = { name, kind, path: [name], pictures: {} }
      p.inside.push(part)
    }
    const file = `${p.folder}/${kind}-${slug(name)}-${p.inside.indexOf(part) + 1}-${z}.png`
    writeFile(join(dir, file), png)
    part.pictures[z] = file
    return part
  }

  /** One tab and what it can do; a site is studied by two, side by side. */
  const hand = async (n: number) => {
    const t = await tab(port, `study${id}-${n}`, { own: false, apart: true })
    const { conn } = t
    const run = <A extends unknown[], R>(fn: (...args: A) => R, ...a: A): Promise<R> =>
      conn.evaluate(
        `(() => { ${PAGE_HELPERS} return (${fn.toString()})(${a.map((x) => JSON.stringify(x)).join(',')}) })()`,
      ) as Promise<R>
    const size = async (z: string): Promise<void> => {
      const parsed = parseSize(z)
      if (!parsed) throw new Error(`Invalid size: ${z}`)
      const [w, h] = parsed
      await conn.call('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: isTouchWidth(w),
      })
    }
    const point = (type: string, x: number, y: number) =>
      conn.call('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: type === 'mouseMoved' ? 'none' : 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: type === 'mouseMoved' ? 0 : 1,
      })
    const load = async (u: string, z: string): Promise<void> => {
      await size(z)
      await go(t, u)
      if (/^chrome-error:/.test(t.home ?? '')) {
        throw new Error('the site did not load (check the address)')
      }
      const status = Number(
        await conn.evaluate('performance.getEntriesByType("navigation")[0]?.responseStatus ?? 0'),
      )
      const title = String(await conn.evaluate('document.title'))
      if (status >= 400) {
        throw new Error(
          `the site answers ${status}${[401, 403, 429].includes(status) ? ': it turns automated visits away' : ''}`,
        )
      }
      if (/just a moment|attention required|are you (a )?(human|robot)|verify you are|access denied/i.test(title)) {
        throw new Error('the site asks for proof of a person; Loupe does not get round that')
      }
      await run(hideConsent)
      await conn.evaluate(`(${walkDown.toString()})()`)
      await settle(conn, 200, 2500)
      await run(hideConsent)
    }
    /** The page at one size: whole, and in parts. */
    const look = async (p: StudyScreen, z: string) => {
      const parsedZ = parseSize(z)
      if (!parsedZ) throw new Error(`Invalid size: ${z}`)
      const view = await capture(conn)
      const whole = await shoot(conn, view, parsedZ, false)
      const parts = await run(partsOf, 10000)
      const im = decodePng(whole)
      if (!im) throw new Error('Could not decode screenshot')
      const file = `${p.folder}/page-${z}.png`
      writeFile(join(dir, file), whole)
      p.pictures[z] = file
      for (const part of parts) {
        let c = crop(im, part.box)
        if (!c) continue
        if (flat(c)) {
          // drawn only while it is on screen: go there
          await conn.evaluate(`scrollTo({ top: ${part.box[1]}, behavior: 'instant' })`)
          await wait(500)
          await settle(conn, 120, 900)
          const scrolled = decodePng(await capture(conn))
          if (!scrolled || flat(scrolled)) continue
          c = crop(scrolled, [0, 0, scrolled.width, scrolled.height])
          if (!c) continue
        }
        save(p, part.kind, part.name, z, encodePng(c)).height = part.box[3]
      }
      await conn.evaluate("scrollTo({ top: 0, behavior: 'instant' })")
      return { view, parts }
    }
    /** The header's menus: pointed at, then pressed when it isn't a link. */
    const menus = async (p: StudyScreen, z: string, onPhone: boolean): Promise<void> => {
      const items = await run(menuItems, onPhone)
      let n = 0
      const shown = new Set<string>()
      for (const item of items) {
        await point('mouseMoved', 2, (parseSize(z)?.[1] ?? 900) - 4)
        await settle(conn, 100, 700)
        const at = (await conn.evaluate(
          `(() => { const e = document.querySelector('[data-loupe-menu="${item.n}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })()`,
        )) as [number, number, number, number] | null
        if (!at) continue
        const had = new Set(await run(overWords))
        const x = (at[0] + at[2]) / 2
        const y = (at[1] + at[3]) / 2
        const came = async (): Promise<string> =>
          (await run(overWords)).filter((w) => !had.has(w)).sort().join('|')
        let words = ''
        let pressed = false
        if (!onPhone) {
          await point('mouseMoved', x, y)
          await wait(220)
          await settle(conn, 120, 900)
          words = await came()
        }
        // A menu goes when the pointer does. What stays is something on the page that moves by itself.
        if (words) {
          await point('mouseMoved', 2, (parseSize(z)?.[1] ?? 900) - 4)
          await wait(260)
          await settle(conn, 100, 700)
          const left = await came()
          if (left === words) continue
          await point('mouseMoved', x, y)
          await wait(220)
          await settle(conn, 120, 900)
          if (!(words = await came())) continue
        }
        if (!words && !item.link) {
          pressed = true
          await point('mouseMoved', x, y)
          await point('mousePressed', x, y)
          await point('mouseReleased', x, y)
          await wait(200)
          await settle(conn, 150, 1200)
        }
        if ((await conn.evaluate('location.href')) !== t.home) {
          await load(p.url, z)
          await run(partsOf, 10000)
          await run(menuItems, onPhone)
          continue
        }
        words ||= await came()
        if (words && !shown.has(words)) {
          shown.add(words)
          save(p, 'menu', item.label, z, await capture(conn))
          n++
        }
        for (const type of ['rawKeyDown', 'keyUp']) {
          await conn.call('Input.dispatchKeyEvent', {
            type,
            key: 'Escape',
            code: 'Escape',
            windowsVirtualKeyCode: 27,
          })
        }
        // One left open would lie over the next: press it shut.
        if (pressed && words && !onPhone) {
          await settle(conn, 80, 500)
          if (await came()) {
            await point('mousePressed', x, y)
            await point('mouseReleased', x, y)
          }
        }
      }
      if (!n) {
        doc.absent[onPhone ? 'phone menu' : 'menus'] = items.length
          ? `${items.length} header items tried; none opened anything`
          : 'nothing in the header opens'
      }
    }
    /** Tabs and sections that unfold: what else the page holds. */
    const inside = async (p: StudyScreen, z: string): Promise<void> => {
      const items = (await find(t, { never: DEFAULT_NEVER, own: '' }))
        .filter((i) => !i.refused && i.kind !== 'button')
        .slice(0, 5)
      for (const item of items) {
        const got = await press(t, item).catch(() => null)
        if ((await conn.evaluate('location.href')) !== t.home) {
          await load(p.url, z)
          await find(t, { never: DEFAULT_NEVER, own: '' })
          continue
        }
        if (got) save(p, 'opened', item.label, z, got.view)
      }
    }
    const controls = async (p: StudyScreen, z: string): Promise<void> => {
      const list = await run(controlsOf, plain)
      for (const c of list) {
        const at = (await conn.evaluate(
          `(() => { const e = document.querySelector('[data-loupe-control="${c.n}"]'); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })()`,
        )) as [number, number, number, number] | null
        if (!at || at[1] < 0) continue
        const clip: [number, number, number, number] = [
          Math.round(at[0] - 14),
          Math.round(at[1] - 14),
          Math.round(at[2] + 28),
          Math.round(at[3] + 28),
        ]
        await point('mouseMoved', 2, 2)
        await settle(conn, 80, 500)
        const restPng = decodePng(await capture(conn))
        const rest = restPng ? crop(restPng, clip) : null
        await point('mouseMoved', at[0] + at[2] / 2, at[1] + at[3] / 2)
        await wait(120)
        await settle(conn, 80, 500)
        const overPng = decodePng(await capture(conn))
        const over = overPng ? crop(overPng, clip) : null
        const name = `${c.kind === 'field' ? 'Field' : 'Button'} ${c.label || c.n + 1}`
        if (rest) save(p, 'control', name, z, encodePng(rest))
        if (over && rest && !over.px.equals(rest.px)) {
          save(p, 'control', `${name}, pointed at`, z, encodePng(over))
        }
        const { n: _n, ...said } = c
        doc.controls.push(said)
      }
      if (!list.length) doc.absent.controls = 'no button or field with a look of its own'
      await conn.evaluate('scrollTo(0, 0)')
    }
    return { t, conn, run, load, look, menus, inside, controls }
  }

  type StudyHand = Awaited<ReturnType<typeof hand>>
  const hands: StudyHand[] = []
  try {
    if (!(await may(url))) throw new Error("the site's robots.txt asks to be left alone here")
    hands.push(await hand(1))
    const [one] = hands
    await one.load(url, wide)
    // What was there before is replaced only once there is something new.
    for (const d of studyOf(dir)?.screens ?? []) {
      if (/^[\w-]+$/.test(d.folder ?? '')) rmSync(join(dir, d.folder), { recursive: true, force: true })
    }
    mkdirSync(dir, { recursive: true })
    doc.name = tidy(
      await one.conn.evaluate(
        `(() => { const s = document.querySelector('meta[property="og:site_name"]')?.content?.trim(), h = location.hostname.replace(/[^a-z0-9]/gi, '').toLowerCase(); return s || document.title.split(/\\s+[–—|:·-]\\s+|:\\s+/).map((x) => x.trim()).find((x) => x && h.includes(x.replace(/[^a-z0-9]/gi, '').toLowerCase() || '-')) || '' })()`,
      ),
      40,
    )
    const home = page('Home', url, 'home')
    const start = one.t.home ?? url
    const links: PageLink[] = []
    const see = async (h: StudyHand, z: string, there = false): Promise<void> => {
      if (!there) await h.load(url, z)
      const { view } = await h.look(home, z)
      writeFile(join(dir, `${z}.png`), view)
      if (z === wide) writeFile(join(dir, 'desktop.png'), view)
      if (z === narrow && phone) writeFile(join(dir, 'mobile.png'), view)
      doc.measured[z] = await h.run(measure)
      writeJson(join(dir, `styles-${z}.json`), doc.measured[z])
      if (z === wide) writeJson(join(dir, 'styles.json'), doc.measured[z])
      links.push(...(await h.run(linksOf)))
      if (z === wide) {
        await h.menus(home, z, false)
        links.push(...(await h.run(linksOf)))
        await h.load(url, z)
        await h.controls(home, z)
        await h.inside(home, z)
      } else if (z === narrow && phone) {
        await h.menus(home, z, true)
      }
    }
    const others = sizes.filter((z) => z !== wide)
    // allSettled: a tab still at work must not be closed under it.
    const all = async (jobs: Promise<unknown>[]): Promise<void> => {
      const bad = (await Promise.allSettled(jobs)).find(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      )
      if (bad) throw bad.reason
    }
    if (others.length) hands.push(await hand(2))
    await all([
      see(one, wide, true),
      (async () => {
        for (const z of others) await see(hands[1], z)
      })(),
    ])
    if (!home.inside.some((i) => i.kind === 'header')) {
      doc.absent.header = 'the page has none Loupe could find'
    }
    if (!home.inside.some((i) => i.kind === 'footer')) {
      doc.absent.footer = 'the page has none Loupe could find'
    }
    say(`${doc.name || url}: home, ${home.inside.length} parts`)

    const { chosen, found } = choosePages(links, start, want, pages + 3)
    let had = 0
    let busy = 0
    let n = 0
    const visit = async (h: StudyHand): Promise<void> => {
      while (had < pages && (chosen.length || busy)) {
        // One that fails is made up for by the next, so wait for those under way.
        const c = had + busy < pages ? chosen.shift() : null
        if (!c) {
          if (!busy) return
          await wait(100)
          continue
        }
        busy++
        const folder = slug(`${c.kind}-${++n}`)
        let p: StudyScreen | undefined
        try {
          if (!(await may(c.url))) throw new Error('robots.txt asks to be left alone')
          for (const z of [...new Set([wide, narrow])]) {
            await h.load(c.url, z)
            p ??= Object.assign(page(tidy(c.label, 50), c.url, folder), { kind: c.kind })
            if (z === wide) p.measured = (await h.run(measure)).roles
            await h.look(p, z)
          }
          had++
          if (p) say(`${doc.name || url}: ${p.name}, ${p.inside.length} parts`)
        } catch (e: unknown) {
          if (p) {
            doc.screens.splice(doc.screens.indexOf(p), 1)
            rmSync(join(dir, folder), { recursive: true, force: true })
          }
          doc.failed.push({ url: c.url, why: errorMessage(e).split('\n')[0] })
        } finally {
          busy--
        }
      }
    }
    await all(hands.map(visit))
    if (pages && had < Math.min(pages, 4)) {
      doc.absent.pages = found
        ? `${found} other pages linked, ${had} could be had`
        : 'no other page of this site is linked'
    }
    // In the order they were chosen, asked-for first.
    doc.screens.sort(
      (a, b) => Number(/\d+$/.exec(a.folder)?.[0] ?? 0) - Number(/\d+$/.exec(b.folder)?.[0] ?? 0),
    )
    writeJson(join(dir, 'study.json'), doc)
    return doc
  } finally {
    await Promise.all(hands.map((h) => h.t.end()))
  }
}

/** What a studied reference still lacks: [sentence]. `ref` is its ref.json. */
export function missing(doc: StudyDoc | null | undefined, ref: RefJsonLike | null | undefined, dir: string): string[] {
  if (!doc) return ['not studied: run research.mjs on its address']
  const out: string[] = []
  const all = doc.screens ?? []
  const home = all[0]
  const has = (kind: string, z?: string): boolean =>
    Boolean(home?.inside.some((i) => i.kind === kind && (!z || i.pictures[z])))
  const phone = doc.sizes.find((z) => parseInt(z, 10) < 600)
  const need = (part: string, ok: boolean): void => {
    if (!ok && !doc.absent[part]) out.push(`no picture of: ${part}`)
  }
  need('header', has('header'))
  need('footer', has('footer'))
  need('menus', Boolean(home?.inside.some((i) => i.kind === 'menu')))
  need('controls', has('control'))
  if (phone) need('phone menu', has('menu', phone))
  else out.push('no phone size was studied')
  if (!doc.sizes.some((z) => parseInt(z, 10) >= 1024)) out.push('no desktop size was studied')
  need('pages', all.length >= 5)
  const files = new Set(
    all.flatMap((s) => [s.pictures, ...s.inside.map((i) => i.pictures)].flatMap(Object.values)),
  )
  const gone = [...files].filter((f) => {
    try {
      return !readFileSync(join(dir, f)).length
    } catch {
      return true
    }
  })
  if (gone.length) out.push(`${gone.length} pictures are gone: study it again`)
  // Looked at, not only taken.
  const learned = (Array.isArray(ref?.learned) ? ref.learned : []).filter(
    (l): l is { picture: string; note?: string } =>
      Boolean(l?.picture && files.has(l.picture) && tidy(l?.note).length > 14),
  )
  const kinds = (k: string): boolean =>
    all.some((s) =>
      s.inside.some(
        (i) =>
          i.kind === k &&
          Object.values(i.pictures).some((f) => learned.some((l) => l.picture === f)),
      ),
    )
  for (const k of ['header', 'section', 'footer', 'menu']) {
    if (all.some((s) => s.inside.some((i) => i.kind === k)) && !kinds(k)) {
      out.push(
        `nothing learned from a ${k}: open one and write { picture, note } under "learned" in ref.json`,
      )
    }
  }
  const other = new Set(
    all
      .slice(1)
      .filter((s) => learned.some((l) => l.picture.startsWith(`${s.folder}/`)))
      .map((s) => s.folder),
  ).size
  const want = Math.min(2, all.length - 1)
  if (other < want) out.push(`learned from ${other} of its other pages; ${want} are needed`)
  if (!ref?.borrow?.length) out.push('nothing to borrow is written down')
  if (!ref?.avoid?.length) out.push('nothing to avoid is written down')
  return out
}

export const studyOf = (dir: string): StudyDoc | null => {
  try {
    return JSON.parse(readFileSync(join(dir, 'study.json'), 'utf8')) as StudyDoc
  } catch {
    return null
  }
}

export const studied = (refs: string): string[] => {
  try {
    return readdirSync(refs, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  } catch {
    return []
  }
}
