// The demo at the top: the app is read, two marks, a headline changed by hand, and all the way to the code. Every moment is worked
// out from the time alone, so it can be paused, and a step can be gone to.

type RectPct = [number, number, number, number]
type PointPct = [number, number]
type Camera = [number, number, number]
type TrackPoint<T extends number[]> = [number, T]

interface DemoMark {
  type: number
  zoom: number
  box: RectPct
  pin: [PointPct, PointPct]
  eye: PointPct
  note: string
  answer: string
  at: number
  from: number
  drawn: number
  ask: number
  typed: number
  added: number
  near: number
  redraw: number
  done: number
}

const findLastIndex = <T>(list: readonly T[], fn: (item: T, index: number) => boolean): number => {
  for (let i = list.length - 1; i >= 0; i--) {
    if (fn(list[i], i)) return i
  }
  return -1
}

const scene = document.getElementById('scene')!
const hold = document.getElementById('hold')!
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => scene.querySelector<T>(s)!
const $$ = <T extends HTMLElement = HTMLElement>(s: string): T[] => [...scene.querySelectorAll<T>(s)]
const beats = [...document.querySelectorAll<HTMLButtonElement>('.beats li button')]
const sheet = $('.sheet')
const view = $('.view')
// All places are left, top, width and height in % of the page, as bench/readme.mjs prints them.
const OLD: RectPct = [26, 21.4, 48, 17.6]
const WORDS: RectPct = [33, 21.6, 34, 9.8] // the headline as it was, and as it is typed
// What is found on the page, from the top down.
const FOUND: RectPct[] = [[0.4, 0.6, 99.2, 7.4], OLD, [38.4, 50.8, 23.2, 8], [7.4, 65, 85.2, 28.6]]
// at: when it starts. pin: where its number is, before and after the page is redrawn. eye: the middle of what is redrawn.
const MARKS: DemoMark[] = [
  {
    type: 1.5,
    zoom: 1.12,
    box: [17, 14, 66, 38],
    pin: [
      [83, 14],
      [96, 9],
    ],
    eye: [34, 26],
    note: 'Make it feel like a night out. Dark, with big type',
    answer: 'Night colours, and the city in large type.',
    at: 0,
    from: 0,
    drawn: 0,
    ask: 0,
    typed: 0,
    added: 0,
    near: 0,
    redraw: 0,
    done: 0,
  },
  {
    type: 1.3,
    zoom: 1.12,
    box: [7, 56, 86, 30],
    pin: [
      [93, 56],
      [96, 38],
    ],
    eye: [40, 66],
    note: 'Show tonight’s gigs here, as a wall of posters',
    answer: 'Four gigs, each with its time, place and price.',
    at: 0,
    from: 0,
    drawn: 0,
    ask: 0,
    typed: 0,
    added: 0,
    near: 0,
    redraw: 0,
    done: 0,
  },
]
// The order it goes in: the page is read, the marks are written, the words are changed, then all is sent, then redrawn one by one, then the page is approved, then built.
const SWEEP: [number, number] = [0.4, 2.6]
const READ = 3.6
let clock = READ
for (const m of MARKS) {
  m.at = clock
  m.from = m.at + 0.8
  m.drawn = m.from + 0.8
  m.ask = m.drawn + 0.1
  m.typed = m.ask + 0.25 + m.type
  m.added = m.typed + 0.75
  clock = m.added + 0.45
}
const EDIT = clock
const CLICK = EDIT + 0.9
const CLEAR = CLICK + 0.7
const TYPED = CLEAR + 1.3
const EDITED = TYPED + 0.6
const SEND = EDITED + 0.7
clock = SEND + 0.5
for (const m of MARKS) {
  m.near = clock
  m.redraw = clock + 0.6
  m.done = m.redraw + 1.7
  clock = m.done + 1.1
}
const CHECKED = clock
const OK = CHECKED + 1.6
const BUILT = OK + 1.3
const END = BUILT + 3
const STEPS = [0, READ, EDIT, SEND, CHECKED, BUILT]
const part = (t: number, a: number, b: number): number => {
  const n = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return n * n * (3 - 2 * n)
}
const mix = <T extends number[]>(a: T, b: T, n: number): T => a.map((v, i) => v + (b[i] - v) * n) as T
const show = (el: HTMLElement, n: number): void => {
  el.style.opacity = String(n)
  el.style.visibility = n > 0 ? 'visible' : 'hidden'
}
const place = (el: HTMLElement, [x, y, w, h]: RectPct): void => {
  Object.assign(el.style, { left: x + '%', top: y + '%', width: w + '%', height: h + '%' })
}
$('.told .mine').after($('.mine').cloneNode(true))
const parts = $$('.new')
const found = $$('.found')
const rows = $$('.first li')
const fills = beats.map((b) => b.querySelector<HTMLElement>('i i')!)
const mine = $$('.mine')
const tools = $$('.tools b')
const pins = MARKS.map((_m, i) => {
  const b = document.createElement('b')
  b.className = 'pin'
  b.textContent = String(i + 1)
  sheet.append(b)
  return b
})
FOUND.forEach((f, i) => place(found[i], f))
MARKS.forEach((m, i) => {
  const [note, , answer] = mine[i].children as unknown as [HTMLElement, HTMLElement, HTMLElement]
  const n = document.createElement('b')
  n.textContent = String(i + 1)
  note.append(n, m.note)
  answer.textContent = m.answer
})

// The view goes to what is being worked on, and never past the page's edge. On a phone the page is wider than its frame.
let W = 0
let H = 0
let vw = 0
let vh = 0
let far = 0
const camera = ([x, y, w, h]: RectPct, z: number): Camera => {
  const clamp = (v: number, low: number) => Math.min(0, Math.max(low, v))
  return [
    clamp(vw / 2 - (z * W * (x + w / 2)) / 100, vw - z * W),
    clamp(vh / 2 - (z * H * (y + h / 2)) / 100, vh - z * H),
    z,
  ]
}
const along = <T extends number[]>(list: TrackPoint<T>[], t: number): T => {
  const i = Math.max(
    1,
    list.findIndex(([when]) => when >= t),
  )
  const [t0, p] = list[i - 1]
  const [t1, q] = list[i]
  return mix(p, q, part(t, t0, t1))
}
// Where the hand and the view go, and when they get there. Measured, as the places move with the size of the window.
let hands: TrackPoint<PointPct>[] = []
let views: TrackPoint<Camera>[] = []
const measure = (): void => {
  W = sheet.offsetWidth
  H = sheet.offsetHeight
  vw = view.clientWidth
  vh = view.clientHeight
  const o = scene.getBoundingClientRect()
  const v = view.getBoundingClientRect()
  const mid = (el: HTMLElement): PointPct => {
    const r = el.getBoundingClientRect()
    return [r.left - o.left + r.width * 0.6, r.top - o.top + r.height * 0.6]
  }
  const small = W > vw * 1.1
  const page = (c: Camera, px: number, py: number): PointPct => [
    Math.min(v.right - o.left - 12, Math.max(v.left - o.left + 6, v.left - o.left + c[0] + (c[2] * W * px) / 100)),
    v.top - o.top + c[1] + (c[2] * H * py) / 100,
  ]
  const add = mid($('.add'))
  const button = mid($('.approve'))
  const head = camera(OLD, small ? 1 : 1.45)
  const all = (m: DemoMark) => camera([small ? 0 : m.eye[0], small ? 0 : m.eye[1], 0, 0], 1)
  far = Math.hypot(W, H) * 1.02
  const start = camera([0, 0, 0, 0], 1)
  const from = page(start, small ? 40 : 60, 50)
  hands = [
    [0, from],
    [READ, from],
  ]
  views = [
    [0, start],
    [SWEEP[0], start],
    [READ - 0.2, camera([small ? 100 : 0, 0, 0, 0], 1)],
  ]
  for (const m of MARKS) {
    const [x, y, w, h] = m.box
    const c = camera(m.box, small ? 1 : m.zoom)
    hands.push(
      [m.from - 0.1, page(c, x, y)],
      [m.from, page(c, x, y)],
      [m.drawn, page(c, x + w, y + h)],
      [m.typed, page(c, x + w, y + h)],
      [m.added - 0.15, add],
      [m.added + 0.2, add],
    )
    views.push([m.at, views.at(-1)![1]], [m.at + 0.6, c])
  }
  hands.push([CLICK - 0.1, page(head, 60, 33)], [EDITED, page(head, 60, 33)])
  views.push([EDIT, views.at(-1)![1]], [EDIT + 0.7, head])
  hands.push([SEND - 0.15, button], [END, button])
  views.push([MARKS[0].near, views.at(-1)![1]])
  for (const m of MARKS) views.push([m.near + 0.6, all(m)], [m.done + 1, all(m)])
  const last = camera([small ? 0 : 50, small ? 0 : 60, 0, 0], 1)
  views.push([CHECKED + 0.7, last], [END - 0.7, last], [END, start])
}
const draw = (t: number): void => {
  const end = 1 - part(t, END - 0.7, END - 0.1)
  const k = Math.max(
    0,
    findLastIndex(MARKS, (m) => t >= m.at),
  )
  const m = MARKS[k]
  const sent = t >= SEND
  const first = MARKS[0]
  const cam = along(views, t)
  sheet.style.transform = `translate(${cam[0]}px,${cam[1]}px) scale(${cam[2]})`
  // the hand
  const press = (c: number) => 1 - Math.min(1, Math.abs(t - c) / 0.16)
  const added = Math.max(...MARKS.map((n) => press(n.added)))
  const pressed = Math.max(press(SEND), press(OK))
  const hand = $('.hand')
  const [x, y] = along(hands, t)
  hand.style.transform = `translate(${x}px,${y}px) scale(${1 - Math.max(added, pressed, press(CLICK)) * 0.16})`
  show(
    hand,
    part(t, READ - 0.1, READ + 0.3) * (1 - part(t, SEND + 0.2, SEND + 0.5)) +
      part(t, OK - 0.9, OK - 0.5) * (1 - part(t, OK + 0.4, OK + 0.8)),
  )
  // the page is read
  const down = ((t - SWEEP[0]) / (SWEEP[1] - SWEEP[0])) * 100
  const left = 1 - part(t, READ - 0.5, READ - 0.1)
  $('.sweep').style.top = down + '%'
  show($('.sweep'), down > 0 && down < 100 ? 1 : 0)
  FOUND.forEach((f, j) => show(found[j], part(down, f[1], f[1] + 8) * left))
  rows.forEach((r, j) => show(r, part(t, 0.6 + j * 0.45, 0.85 + j * 0.45)))
  // the words, typed on the page itself
  const letters = 16
  const n = t < CLEAR ? 0 : Math.min(letters, Math.floor(((t - CLEAR) / (TYPED - CLEAR)) * letters)) / letters
  const typing = t >= CLICK && t < EDITED
  show($('.blank'), t >= CLEAR ? end : 0)
  show($('.words'), n ? end : 0)
  $('.words').style.clipPath = n < 1 ? `inset(0 ${100 - WORDS[0] - WORDS[2] * n}% 0 0)` : 'none'
  place($('.pick'), t < CLEAR ? OLD : [WORDS[0] - 1, WORDS[1], WORDS[2] + 2, WORDS[3]])
  $('.pick').style.background = t > CLICK + 0.4 && t < CLEAR ? '#2f6fed33' : 'none'
  show($('.pick'), typing ? 1 - part(t, EDITED - 0.2, EDITED) : 0)
  Object.assign($('.caret').style, { left: WORDS[0] + WORDS[2] * n + '%', top: WORDS[1] + 1 + '%', height: WORDS[3] - 2 + '%' })
  show($('.caret'), t >= CLEAR && typing && (n < 1 || t % 0.8 < 0.5) ? 1 : 0)
  tools.forEach((b, j) => b.classList.toggle('on', j === (t >= READ && t < EDIT ? 1 : 0)))
  // the mark being drawn
  const drawn = part(t, m.from, m.drawn)
  const [bx, by, bw, bh] = m.box
  place($('.box'), [bx, by, bw * drawn, bh * drawn])
  show($('.box'), drawn ? 1 - part(t, m.added, m.added + 0.25) : 0)
  // what is redrawn: the ring opens over it, and leaves the new page behind
  const lens = $('.lens')
  let ring = 0
  MARKS.forEach((n, j) => {
    const [ex, ey] = n.eye
    const r = part(t, n.redraw, n.done) * far
    parts[j].style.clipPath = t >= n.done ? 'none' : `circle(${r}px at ${ex}% ${ey}%)`
    show(parts[j], r ? end : 0)
    const [px, py] = n.pin[t >= (first.redraw + first.done) / 2 ? 1 : 0]
    Object.assign(pins[j].style, { left: px + '%', top: py + '%' })
    show(pins[j], part(t, n.added, n.added + 0.3) * (1 - part(t, OK, OK + 0.4)))
    pins[j].classList.toggle('done', t >= n.done)
    const seen = part(t, n.redraw, n.redraw + 0.2) * (1 - part(t, n.done - 0.2, n.done))
    if (seen) {
      ring = seen
      Object.assign(lens.style, { left: ex + '%', top: ey + '%', width: r * 2 + 'px' })
    }
    const [, busy, answer] = mine[j].children as unknown as [HTMLElement, HTMLElement, HTMLElement]
    const next = MARKS[j + 1]
    const now = t >= n.near && (!next || t < next.near)
    mine[j].hidden = t < n.added
    mine[j].classList.toggle('done', t >= n.done)
    busy.hidden = !now || t >= n.done
    answer.hidden = !now || t < n.done
    show(answer, part(t, n.done, n.done + 0.25))
  })
  show(lens, ring)
  // the side
  const asking = part(t, m.ask, m.ask + 0.2) * (1 - part(t, m.added + 0.05, m.added + 0.2))
  const edit = part(t, CLICK, CLICK + 0.2) * (1 - part(t, EDITED - 0.2, EDITED))
  show($('.first'), t < first.added ? 1 - part(t, first.ask - 0.2, first.ask) : 0)
  show($('.edit'), edit)
  show($('.ask'), t >= first.ask ? asking : 0)
  show(
    $('.told'),
    t < first.added
      ? 0
      : t >= m.added
        ? part(t, m.added + 0.2, m.added + 0.35) *
          end *
          (t < CLICK ? 1 - part(t, CLICK - 0.2, CLICK) : part(t, EDITED, EDITED + 0.2))
        : 1 - part(t, m.ask - 0.2, m.ask),
  )
  const said = m.note.slice(0, Math.max(0, Math.round(((t - m.ask - 0.25) / m.type) * m.note.length)))
  const field = $('.field span')
  if (field.textContent !== said) field.textContent = said
  show($('.good'), part(t, CHECKED, CHECKED + 0.3))
  // its button
  const button = $('.approve')
  const says: Array<[number, number]> = [
    [first.added + 0.2, SEND + 0.25],
    [CHECKED + 0.2, OK],
    [OK, BUILT],
    [BUILT, END],
  ]
  $('.add').style.scale = String(1 - added * 0.05)
  button.style.scale = String(1 - pressed * 0.03)
  says.forEach(([from, to], j) => {
    ;(button.children[j] as HTMLElement).hidden = t < from || t >= to
  })
  show(
    button,
    sent && t < CHECKED + 0.2
      ? 1 - part(t, SEND + 0.05, SEND + 0.25)
      : t < SEND
        ? part(t, says[0][0], says[0][0] + 0.3)
        : part(t, says[1][0], says[1][0] + 0.3) * end,
  )
  const now = findLastIndex(STEPS, (s) => t >= s)
  beats.forEach((b, j) => {
    if (j === now) b.setAttribute('aria-current', 'step')
    else b.removeAttribute('aria-current')
    fills[j].style.scale = `${Math.min(1, Math.max(0, (t - STEPS[j]) / ((STEPS[j + 1] ?? END) - STEPS[j])))} 1`
  })
}

let t = 0
let last = 0
let seen = false
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
let going = false
const tick = (now: number): void => {
  if (!playing || !seen) {
    going = false
    last = 0
    return
  }
  t = (t + (last ? Math.min(60, now - last) / 1000 : 0)) % END
  last = now
  draw(t)
  requestAnimationFrame(tick)
}
const go = (): void => {
  hold.textContent = playing ? 'Pause' : 'Play'
  if (playing && seen && !going) {
    going = true
    requestAnimationFrame(tick)
  }
}
hold.hidden = false
hold.onclick = () => {
  playing = !playing
  go()
}
// With less motion asked for, a step shows how it ends and stays there.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
beats.forEach(
  (b, i) =>
    (b.onclick = () => {
      if (calm.matches) {
        playing = false
        t = [READ - 0.6, MARKS[1].typed + 0.1, TYPED + 0.3, CHECKED - 0.1, OK - 0.2, BUILT + 1][i]
      } else {
        playing = true
        t = STEPS[i]
      }
      draw(t)
      go()
    }),
)
if (!playing) t = BUILT + 1
new ResizeObserver(() => {
  measure()
  draw(t)
}).observe(scene)
new IntersectionObserver(([e]) => {
  seen = e.isIntersecting
  go()
}).observe(scene)
measure()
draw(t)
for (const pre of document.querySelectorAll<HTMLPreElement>('.install pre')) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = 'Copy'
  const labelId = pre.getAttribute('aria-labelledby')
  const labelText = labelId ? (document.getElementById(labelId)?.textContent ?? '') : ''
  b.setAttribute('aria-label', 'Copy: ' + labelText)
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.innerText)
      b.textContent = 'Copied'
    } catch {
      getSelection()?.selectAllChildren(pre)
      b.textContent = 'Selected, now copy it'
    }
    setTimeout(() => (b.textContent = 'Copy'), 2200)
  }
  const box = document.createElement('div')
  box.className = 'copy'
  box.setAttribute('aria-live', 'polite')
  box.append(b)
  pre.after(box)
}
