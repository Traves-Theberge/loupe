// Loupe — accessibility that can be measured, found in the page itself (with PAGE_HELPERS).
// Used by cdp.mjs a11y and by the booklet's own check, lib/book-check.mjs.

// Ambient helpers injected alongside `auditPage` when serialized into a browser page.
declare function elementPath(el: Element): string
declare function hitSize(el: Element): { w: number; h: number }

export interface AuditContrastItem {
  path: string
  text: string
  ratio: number
  need: number
  size: number
  sc: string
}

export interface AuditEdgeItem {
  path: string
  ratio: number
  need: number
  sc: string
}

export interface AuditRect {
  x: number
  y: number
  w: number
  h: number
}

export interface AuditUnknownBgItem {
  path: string
  text: string
  why: string
  on: string
  size: number
  need: number
  fg: [number, number, number, number]
  rects: AuditRect[]
  offscreen?: boolean
}

export interface AuditNameItem {
  path: string
  role: string
  placeholderOnly: boolean
  symbolOnly?: string
  sc: string
}

export interface AuditAltItem {
  path: string
  src: string
  sc: string
}

export interface AuditTargetItem {
  path: string
  name: string
  size: string
  sc: string
}

export interface AuditMediaItem {
  issue: string
  path: string
  sc: string
}

export interface AuditFieldItem {
  path: string
  sc: string
}

export interface AuditStructureItem {
  issue: string
  path?: string
  sc: string
}

export interface AuditPageResult {
  url: string
  viewport: { w: number; h: number }
  contrast: AuditContrastItem[]
  edges: AuditEdgeItem[]
  unknownBackground: AuditUnknownBgItem[]
  names: AuditNameItem[]
  alt: AuditAltItem[]
  targets: AuditTargetItem[]
  media: AuditMediaItem[]
  fields: AuditFieldItem[]
  structure: AuditStructureItem[]
}

export function auditPage(): AuditPageResult {
  type RGBA = [number, number, number, number]
  type BackgroundResult = { unknown: true; why: string; on: string } | { unknown?: false; color: RGBA }

  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const rgba = (c: string): RGBA => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    const d = ctx.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2], d[3] / 255]
  }
  const over = (top: RGBA, under: RGBA): RGBA => {
    const a = top[3] + under[3] * (1 - top[3])
    if (!a) return [0, 0, 0, 0]
    return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) as RGBA
  }
  const lum = ([r, g, b]: RGBA): number => {
    const f = (v: number): number => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const ratio = (a: RGBA, b: RGBA): number => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }
  const path = elementPath
  // Rendered anywhere on the page — below the fold or scrolled out of a panel
  // still counts. Not: zero/1px boxes (sr-only) or boxes pushed off the
  // document's top/left edge (skip links at -9999px).
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect()
    if (r.width <= 1 || r.height <= 1 || r.right + scrollX <= 0 || r.bottom + scrollY <= 0) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05
  }
  const text = (s: string | null | undefined): string => (s || '').replace(/\s+/g, ' ').trim()
  // Background behind an element: composite ancestors' colours; images/gradients make it unknown.
  const background = (el: Element): BackgroundResult => {
    const layers: RGBA[] = []
    for (let e: Element | null = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        return { unknown: true, why: cs.backgroundImage.startsWith('url') ? 'image' : 'gradient', on: path(e) }
      }
      const c = rgba(cs.backgroundColor)
      // Glass: a translucent layer blurring whatever is behind it — only the pixels know.
      if (c[3] < 0.999 && cs.backdropFilter && cs.backdropFilter !== 'none') {
        return { unknown: true, why: 'glass', on: path(e) }
      }
      if (c[3] > 0) layers.push(c)
      if (c[3] >= 0.999) break
    }
    let bg: RGBA = [255, 255, 255, 1]
    const page = rgba(getComputedStyle(document.documentElement).backgroundColor)
    if (page[3] > 0) bg = over(page, bg)
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg)
    return { color: bg }
  }

  const contrast: AuditContrastItem[] = []
  const unknownBg: AuditUnknownBgItem[] = []
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('#loupe-overlay')) continue
    const own = [...el.childNodes]
      .filter((n) => n.nodeType === 3 && n.textContent!.trim())
      .map((n) => n.textContent)
      .join(' ')
    if (!own.trim() || !visible(el)) continue
    const cs = getComputedStyle(el)
    let fg = rgba(cs.color)
    let opacity = 1
    for (let e: Element | null = el; e && e.nodeType === 1; e = e.parentElement) {
      opacity *= parseFloat(getComputedStyle(e).opacity)
    }
    fg = [fg[0], fg[1], fg[2], fg[3] * opacity]
    const bg = background(el)
    const size = parseFloat(cs.fontSize)
    const bold = parseInt(cs.fontWeight, 10) >= 700
    const large = size >= 24 || (bold && size >= 18.66)
    const need = large ? 3 : 4.5
    const disabled = el.closest('[disabled],[aria-disabled="true"]')
    if (bg.unknown) {
      // Measured later from the pixels behind the text's own line boxes.
      if (disabled || unknownBg.length >= 60) continue
      const rects: AuditRect[] = []
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent!.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(n)
        for (const q of range.getClientRects()) {
          if (q.width > 1 && q.height > 1 && q.bottom > 0 && q.top < innerHeight) {
            rects.push({ x: q.left, y: q.top, w: q.width, h: q.height })
          }
        }
      }
      // Off screen now: no pixels to read — reported as unmeasured, not dropped.
      unknownBg.push({
        path: path(el),
        text: text(own).slice(0, 40),
        why: bg.why,
        on: bg.on,
        size,
        need,
        fg,
        rects: rects.slice(0, 12),
        ...(rects.length ? {} : { offscreen: true }),
      })
      continue
    }
    const shown = over(fg, bg.color)
    const r = ratio(shown, bg.color)
    if (r < need && !disabled) {
      contrast.push({
        path: path(el),
        text: text(own).slice(0, 50),
        ratio: Math.round(r * 100) / 100,
        need,
        size,
        sc: '1.4.3',
      })
    }
  }

  // A field is found by its edge or its fill: one of them must stand out from the page (1.4.11).
  const edges: AuditEdgeItem[] = []
  for (const el of document.querySelectorAll(
    'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),textarea,[role=textbox],[role=combobox]',
  )) {
    if (!visible(el) || el.closest('#loupe-overlay,[aria-hidden="true"],[disabled],[aria-disabled="true"]') || !el.parentElement) {
      continue
    }
    const around = background(el.parentElement)
    if (around.unknown) continue
    const cs = getComputedStyle(el)
    const best: number[] = []
    for (const side of ['Bottom', 'Left']) {
      if (
        parseFloat((cs as unknown as Record<string, string>)[`border${side}Width`]) > 0 &&
        (cs as unknown as Record<string, string>)[`border${side}Style`] !== 'none'
      ) {
        best.push(ratio(over(rgba((cs as unknown as Record<string, string>)[`border${side}Color`]), around.color), around.color))
      }
    }
    // Without an edge of its own, a wrapper may draw it (an input group): not judged here.
    if (!best.length) continue
    best.push(ratio(over(rgba(cs.backgroundColor), around.color), around.color))
    const top = Math.max(...best)
    if (top < 3) edges.push({ path: path(el), ratio: Math.round(top * 100) / 100, need: 3, sc: '1.4.11' })
  }

  const nameOf = (el: Element): string => {
    const by = el.getAttribute('aria-labelledby')
    if (by) {
      return text(
        by
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' '),
      )
    }
    if (el.getAttribute('aria-label')) return text(el.getAttribute('aria-label'))
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
      if (l) return text(l.textContent)
    }
    const wrap = el.closest('label')
    if (wrap) return text(wrap.textContent)
    if (/^(input|textarea|select)$/i.test(el.tagName)) return text(el.getAttribute('title') || '')
    const img = el.querySelector<HTMLImageElement>('img[alt]')
    if (img && img.alt) return text(img.alt)
    return text(el.textContent || el.getAttribute('title') || '')
  }

  const names: AuditNameItem[] = []
  const targets: AuditTargetItem[] = []
  const controls = document.querySelectorAll(
    'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=checkbox],[role=switch],[role=tab],[role=menuitem],[role=radio],[tabindex]:not([tabindex="-1"])',
  )
  for (const el of controls) {
    if (!visible(el) || el.closest('[aria-hidden="true"]')) continue
    const name = nameOf(el)
    // A glyph is not a name: "✕", "…", "→" or a lone letter is read aloud as
    // "multiplication x", "horizontal ellipsis" — say what the control does instead.
    const symbolOnly = !!name && (/^[\p{P}\p{S}\s]+$/u.test(name) || name.length === 1)
    if (!name || symbolOnly) {
      names.push({
        path: path(el),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        placeholderOnly: !name && !!el.getAttribute('placeholder'),
        ...(symbolOnly ? { symbolOnly: name } : {}),
        sc: '4.1.2',
      })
    }
    const r = el.getBoundingClientRect()
    const inline = getComputedStyle(el).display === 'inline' && el.closest('p,li,td')
    const hit = hitSize(el)
    if (!inline && (hit.w < 24 || hit.h < 24)) {
      targets.push({
        path: path(el),
        name: name.slice(0, 30),
        size: `${Math.round(r.width)}×${Math.round(r.height)}`,
        sc: '2.5.8',
      })
    }
  }

  const alt: AuditAltItem[] = [...document.querySelectorAll<HTMLImageElement>('img')]
    .filter((i) => visible(i) && !i.hasAttribute('alt') && i.getAttribute('role') !== 'presentation')
    .map((i) => ({ path: path(i), src: (i.currentSrc || i.src).slice(-60), sc: '1.1.1' }))

  // Sound: who can't hear it needs captions, and nobody wants it unasked.
  const media: AuditMediaItem[] = []
  for (const m of document.querySelectorAll<HTMLMediaElement>('video,audio')) {
    if (m.closest('[aria-hidden="true"]') || (!m.muted && !m.src && !m.currentSrc && !m.querySelector('source'))) {
      continue
    }
    const silent = m.muted || m.defaultMuted
    if (
      m.localName === 'video' &&
      !silent &&
      visible(m) &&
      ![...m.textTracks].some((t) => /captions|subtitles/.test(t.kind)) &&
      !m.querySelector('track[kind=captions],track[kind=subtitles],track:not([kind])')
    ) {
      media.push({ issue: 'video with sound, no captions', path: path(m), sc: '1.2.2' })
    }
    if (m.autoplay && !silent) media.push({ issue: 'sound starts by itself', path: path(m), sc: '1.4.2' })
  }

  // A personal field says so, and the browser fills it in.
  const fields: AuditFieldItem[] = []
  for (const f of document.querySelectorAll<HTMLInputElement>(
    'input[type=email],input[type=tel],input:not([type]),input[type=text]',
  )) {
    if (!visible(f) || f.autocomplete || f.closest('[role=search],[aria-hidden="true"]')) continue
    if (
      f.type === 'email' ||
      f.type === 'tel' ||
      /^(first|last|full|given|family|sur)[-_ ]?name$|^(postal|zip)[-_ ]?code$|^postcode$|^street([-_ ]?address)?$/i.test(
        f.name || f.id,
      )
    ) {
      fields.push({ path: path(f), sc: '1.3.5' })
    }
  }

  const structure: AuditStructureItem[] = []
  if (!document.title.trim()) structure.push({ issue: 'the page has no title', sc: '2.4.2' })
  const view = document.querySelector<HTMLMetaElement>('meta[name=viewport]')?.content ?? ''
  const most = /maximum-scale\s*=\s*([\d.]+)/i.exec(view)
  if (/user-scalable\s*=\s*(no|0)\b/i.test(view) || (most && Number(most[1]) < 2)) {
    structure.push({ issue: 'zooming is blocked by the viewport meta', sc: '1.4.4' })
  }
  if (!document.documentElement.lang) structure.push({ issue: 'no lang on <html>', sc: '3.1.1' })
  if (
    ![...document.querySelectorAll('main,[role=main]')].some(
      (m) => visible(m) || (getComputedStyle(m).display === 'contents' && [...m.children].some(visible)),
    )
  ) {
    structure.push({ issue: 'no <main> landmark', sc: '1.3.1' })
  }
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter(visible)
  if (!hs.some((h) => h.tagName === 'H1' || h.getAttribute('aria-level') === '1')) {
    structure.push({ issue: 'no h1 on the page', sc: '1.3.1' })
  }
  let last = 0
  for (const h of hs) {
    const lvl = Number(h.getAttribute('aria-level') || h.tagName.slice(1)) || 2
    if (last && lvl > last + 1) structure.push({ issue: `heading jumps h${last} → h${lvl}`, path: path(h), sc: '1.3.1' })
    last = lvl
  }
  const ids: Record<string, number> = {}
  for (const el of document.querySelectorAll('[id]')) ids[el.id] = (ids[el.id] || 0) + 1
  const dups = Object.entries(ids)
    .filter(([, n]) => n > 1)
    .map(([id]) => id)
  if (dups.length) {
    structure.push({
      issue: `duplicate ids: ${dups.slice(0, 8).join(', ')}`,
      sc: 'best practice — breaks label for= and aria references',
    })
  }

  return {
    url: location.href,
    viewport: { w: innerWidth, h: innerHeight },
    contrast,
    edges,
    unknownBackground: unknownBg,
    names,
    alt,
    targets: targets.slice(0, 40),
    media,
    fields,
    structure,
  }
}
