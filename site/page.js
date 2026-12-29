// The demo at the top: three marks, from drawing them to the code. Every moment is worked out from the time alone,
// so it can be paused, and a step can be gone to.
const scene = document.getElementById('scene'), hold = document.getElementById('hold'), $ = (s) => scene.querySelector(s)
const beats = [...document.querySelectorAll('.beats li button')], sheet = $('.sheet'), view = $('.view')
// box: left, top, width and height in % of the page. at: when it starts. The first goes slowest.
const MARKS = [
  { type: 1.3, zoom: 1.9, box: [70, 16.3, 24.1, 8.2], note: 'Only New booking should stand out', answer: 'Print and More are quiet outlines now.' },
  { type: 1.5, zoom: 1.6, box: [67.7, 26.2, 26.3, 38.2], note: 'Put the rooms being cleaned first, with their times', answer: 'The rooms to chase lead, each with its time.' },
  { type: 1.1, zoom: 1.3, box: [6, 25.8, 60.8, 59.7], note: 'Lead with when each guest arrives', answer: 'The times come first, large enough to scan.' },
]
// The order it goes in: all marks are written, then sent, then redrawn one by one, then the page is approved, then built.
let clock = .4
for (const m of MARKS) { m.at = clock; m.from = m.at + .8; m.drawn = m.from + .8; m.ask = m.drawn + .1; m.typed = m.ask + .25 + m.type; m.added = m.typed + .75; clock = m.added + .45 }
const SEND = clock + .7; clock = SEND + .5
for (const m of MARKS) { m.near = clock; m.redraw = clock + .6; m.done = m.redraw + 1.3; clock = m.done + .8 }
const CHECKED = clock, OK = CHECKED + 1.6, BUILT = OK + 1.3, END = BUILT + 3.2
const part = (t, a, b) => { const n = Math.min(1, Math.max(0, (t - a) / (b - a))); return n * n * (3 - 2 * n) }
const mix = (a, b, n) => a.map((v, i) => v + (b[i] - v) * n), show = (el, n) => { el.style.opacity = n; el.style.visibility = n > 0 ? 'visible' : 'hidden' }
const copy = (el) => { const c = el.cloneNode(true); el.after(c); return c }
const each = (s) => { const list = [$(s)]; while (list.length < MARKS.length) list.push(copy(list.at(-1))); return list }
const parts = each('.part'), mine = each('.mine'), pins = MARKS.map((m, i) => { const b = document.createElement('b'); b.className = 'pin'; b.textContent = i + 1; b.style.left = m.box[0] + m.box[2] + '%'; b.style.top = m.box[1] + '%'; sheet.append(b); return b })
MARKS.forEach((m, i) => { const [x, y, w, h] = m.box, [note, , answer] = mine[i].children; parts[i].style.clipPath = `inset(${y}% ${100 - x - w}% ${100 - y - h}% ${x}%)`; const n = document.createElement('b'); n.textContent = i + 1; note.append(n, m.note); answer.textContent = m.answer })

// The view goes to what is being redrawn, and never past the page's edge. On a phone the page is wider than its frame.
let W, H, vw, vh
const camera = (m, close) => {
  const z = close ? Math.max(1, m.zoom * vw / W) : 1, [x, y, w, h] = m.box, clamp = (v, low) => Math.min(0, Math.max(low, v))
  return [clamp(vw / 2 - z * W * (x + w / 2) / 100, vw - z * W), clamp(vh / 2 - z * H * (y + h / 2) / 100, vh - z * H), z]
}
const along = (list, t) => { const i = Math.max(1, list.findIndex(([when]) => when >= t)), [t0, p] = list[i - 1], [t1, q] = list[i]; return mix(p, q, part(t, t0, t1)) }
// Where the hand and the view go, and when they get there. Measured, as the places move with the size of the window.
let hands, views
const measure = () => {
  W = sheet.offsetWidth; H = sheet.offsetHeight; vw = view.clientWidth; vh = view.clientHeight
  const o = scene.getBoundingClientRect(), v = view.getBoundingClientRect(), mid = (el) => { const r = el.getBoundingClientRect(); return [r.left - o.left + r.width * .6, r.top - o.top + r.height * .6] }
  const add = mid($('.add')), button = mid($('.approve')), rest = camera(MARKS[1])
  hands = []; views = [[0, camera(MARKS[0])]]
  for (const m of MARKS) {
    const [x, y, w, h] = m.box, c = camera(m), page = (px, py) => [v.left - o.left + c[0] + W * px / 100, v.top - o.top + c[1] + H * py / 100]
    if (!hands.length) hands.push([0, page(x + w / 2, y + h + 14)], [m.at, page(x + w / 2, y + h + 14)])
    hands.push([m.from - .1, page(x, y)], [m.from, page(x, y)], [m.drawn, page(x + w, y + h)], [m.typed, page(x + w, y + h)], [m.added - .15, add], [m.added + .2, add])
    views.push([m.at, views.at(-1)[1]], [m.at + .6, c])
  }
  hands.push([SEND - .15, button], [END, button]); views.push([MARKS[0].near, views.at(-1)[1]])
  for (const m of MARKS) views.push([m.near + .6, camera(m, true)], [m.done + .8, camera(m, true)])
  views.push([CHECKED + .7, rest], [END - .7, rest], [END, camera(MARKS[0])])
}
const draw = (t) => {
  const end = 1 - part(t, END - .7, END - .1), k = Math.max(0, MARKS.findLastIndex((m) => t >= m.at)), m = MARKS[k], sent = t >= SEND
  const cam = along(views, t); sheet.style.transform = `translate(${cam[0]}px,${cam[1]}px) scale(${cam[2]})`
  // the hand
  const press = (c) => 1 - Math.min(1, Math.abs(t - c) / .16), added = press(m.added), pressed = Math.max(press(SEND), press(OK)), hand = $('.hand'), [x, y] = along(hands, t)
  hand.style.transform = `translate(${x}px,${y}px) scale(${1 - Math.max(added, pressed) * .16})`
  show(hand, part(t, .1, .4) * (1 - part(t, SEND + .2, SEND + .5)) + part(t, OK - .9, OK - .5) * (1 - part(t, OK + .4, OK + .8)))
  // the mark being drawn
  const drawn = part(t, m.from, m.drawn), [bx, by, bw, bh] = m.box, box = $('.box')
  Object.assign(box.style, { left: bx + '%', top: by + '%', width: bw * drawn + '%', height: bh * drawn + '%' }); show(box, drawn ? 1 - part(t, m.added, m.added + .25) : 0)
  // what is redrawn: the ring opens over it, and leaves the new one behind
  const lens = $('.lens'); let ring = 0
  MARKS.forEach((n, j) => {
    const [x, y, w, h] = n.box, r = part(t, n.redraw, n.done) * (Math.hypot(W * w, H * h) / 200 + 14)
    parts[j].firstElementChild.style.clipPath = `circle(${r}px at ${x + w / 2}% ${y + h / 2}%)`; show(parts[j], r ? end : 0)
    show(pins[j], part(t, n.added, n.added + .3) * end); pins[j].classList.toggle('done', t >= n.done)
    const seen = part(t, n.redraw, n.redraw + .2) * (1 - part(t, n.done - .2, n.done + .2))
    if (seen) { ring = seen; Object.assign(lens.style, { left: x + w / 2 + '%', top: y + h / 2 + '%', width: r * 2 + 'px' }) }
    const [, busy, answer] = mine[j].children, next = MARKS[j + 1], now = t >= n.near && (!next || t < next.near)
    mine[j].hidden = t < n.added; mine[j].classList.toggle('done', t >= n.done); busy.hidden = !now || t >= n.done; answer.hidden = !now || t < n.done; show(answer, part(t, n.done, n.done + .25))
  })
  show(lens, ring)
  // the side
  const asking = part(t, m.ask, m.ask + .2) * (1 - part(t, m.added + .05, m.added + .2)), begun = 1 - part(t, m.ask - .2, m.ask)
  show($('.first'), k ? part(t, END - .3, END) : begun); show($('.ask'), asking); show($('.told'), t >= m.added ? part(t, m.added + .2, m.added + .35) * end : k ? begun : 0)
  const said = m.note.slice(0, Math.max(0, Math.round((t - m.ask - .25) / m.type * m.note.length))), field = $('.field span'); if (field.textContent !== said) field.textContent = said
  show($('.good'), part(t, CHECKED, CHECKED + .3))
  // its button
  const button = $('.approve'), says = [[MARKS[0].added + .2, SEND + .25], [CHECKED + .2, OK], [OK, BUILT], [BUILT, END]]
  $('.add').style.scale = 1 - added * .05; button.style.scale = 1 - pressed * .03
  says.forEach(([from, to], j) => { button.children[j].hidden = t < from || t >= to }); show(button, sent && t < CHECKED + .2 ? 1 - part(t, SEND + .05, SEND + .25) : t < SEND ? part(t, says[0][0], says[0][0] + .3) : part(t, says[1][0], says[1][0] + .3) * end)
  const now = t >= BUILT ? 3 : t >= CHECKED ? 2 : sent ? 1 : 0; beats.forEach((b, j) => (j === now ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')))
}

let t = 0, last = 0, seen = false, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, going = false
const tick = (now) => { if (!playing || !seen) { going = false; last = 0; return } t = (t + (last ? Math.min(60, now - last) / 1000 : 0)) % END; last = now; draw(t); requestAnimationFrame(tick) }
const go = () => { hold.textContent = playing ? 'Pause' : 'Play'; if (playing && seen && !going) { going = true; requestAnimationFrame(tick) } }
hold.hidden = false; hold.onclick = () => { playing = !playing; go() }
// With less motion asked for, a step shows how it ends and stays there.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
beats.forEach((b, i) => (b.onclick = () => { if (calm.matches) { playing = false; t = [MARKS[2].typed + .1, CHECKED - .1, OK - .2, BUILT + 1][i] } else { playing = true; t = [0, SEND, CHECKED, BUILT][i] } draw(t); go() }))
if (!playing) t = BUILT + 1
new ResizeObserver(() => { measure(); draw(t) }).observe(scene)
new IntersectionObserver(([e]) => { seen = e.isIntersecting; go() }).observe(scene)
measure(); draw(t)
for (const pre of document.querySelectorAll('pre')) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy: ' + document.getElementById(pre.getAttribute('aria-labelledby')).textContent)
  b.onclick = async () => { try { await navigator.clipboard.writeText(pre.innerText); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(pre); b.textContent = 'Selected, now copy it' } setTimeout(() => (b.textContent = 'Copy'), 2200) }
  const box = document.createElement('div'); box.className = 'copy'; box.setAttribute('aria-live', 'polite'); box.append(b); pre.after(box)
}
