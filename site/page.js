// The demo at the top: the app is read, two marks, a headline changed by hand, and all the way to the code. Every moment is worked
// out from the time alone, so it can be paused, and a step can be gone to.
const scene = document.getElementById('scene'), hold = document.getElementById('hold'), $ = (s) => scene.querySelector(s), $$ = (s) => [...scene.querySelectorAll(s)]
const beats = [...document.querySelectorAll('.beats li button')], sheet = $('.sheet'), view = $('.view')
// All places are left, top, width and height in % of the page, as bench/readme.mjs prints them.
const OLD = [26, 21.4, 48, 17.6], WORDS = [33, 21.6, 34, 9.8] // the headline as it was, and as it is typed
// What is found on the page, from the top down.
const FOUND = [[.4, .6, 99.2, 7.4], OLD, [38.4, 50.8, 23.2, 8], [7.4, 65, 85.2, 28.6]]
// at: when it starts. pin: where its number is, before and after the page is redrawn. eye: the middle of what is redrawn.
const MARKS = [
  { type: 1.5, zoom: 1.12, box: [17, 14, 66, 38], pin: [[83, 14], [96, 9]], eye: [34, 26], note: 'Make it feel like a night out. Dark, with big type', answer: 'Night colours, and the city in large type.' },
  { type: 1.3, zoom: 1.12, box: [7, 56, 86, 30], pin: [[93, 56], [96, 38]], eye: [40, 66], note: 'Show tonight’s gigs here, as a wall of posters', answer: 'Four gigs, each with its time, place and price.' },
]
// The order it goes in: the page is read, the marks are written, the words are changed, then all is sent, then redrawn one by one, then the page is approved, then built.
const SWEEP = [.4, 2.6], READ = 3.6
let clock = READ
for (const m of MARKS) { m.at = clock; m.from = m.at + .8; m.drawn = m.from + .8; m.ask = m.drawn + .1; m.typed = m.ask + .25 + m.type; m.added = m.typed + .75; clock = m.added + .45 }
const EDIT = clock, CLICK = EDIT + .9, CLEAR = CLICK + .7, TYPED = CLEAR + 1.3, EDITED = TYPED + .6, SEND = EDITED + .7; clock = SEND + .5
for (const m of MARKS) { m.near = clock; m.redraw = clock + .6; m.done = m.redraw + 1.7; clock = m.done + 1.1 }
const CHECKED = clock, OK = CHECKED + 1.6, BUILT = OK + 1.3, END = BUILT + 3
const STEPS = [0, READ, EDIT, SEND, CHECKED, BUILT]
const part = (t, a, b) => { const n = Math.min(1, Math.max(0, (t - a) / (b - a))); return n * n * (3 - 2 * n) }
const mix = (a, b, n) => a.map((v, i) => v + (b[i] - v) * n), show = (el, n) => { el.style.opacity = n; el.style.visibility = n > 0 ? 'visible' : 'hidden' }
const place = (el, [x, y, w, h]) => Object.assign(el.style, { left: x + '%', top: y + '%', width: w + '%', height: h + '%' })
$('.told .mine').after($('.mine').cloneNode(true))
const parts = $$('.new'), found = $$('.found'), rows = $$('.first li'), fills = beats.map((b) => b.querySelector('i i')), mine = $$('.mine'), tools = $$('.tools b'), pins = MARKS.map((m, i) => { const b = document.createElement('b'); b.className = 'pin'; b.textContent = i + 1; sheet.append(b); return b })
FOUND.forEach((f, i) => place(found[i], f))
MARKS.forEach((m, i) => { const [note, , answer] = mine[i].children, n = document.createElement('b'); n.textContent = i + 1; note.append(n, m.note); answer.textContent = m.answer })

// The view goes to what is being worked on, and never past the page's edge. On a phone the page is wider than its frame.
let W, H, vw, vh, far
const camera = ([x, y, w, h], z) => { const clamp = (v, low) => Math.min(0, Math.max(low, v)); return [clamp(vw / 2 - z * W * (x + w / 2) / 100, vw - z * W), clamp(vh / 2 - z * H * (y + h / 2) / 100, vh - z * H), z] }
const along = (list, t) => { const i = Math.max(1, list.findIndex(([when]) => when >= t)), [t0, p] = list[i - 1], [t1, q] = list[i]; return mix(p, q, part(t, t0, t1)) }
// Where the hand and the view go, and when they get there. Measured, as the places move with the size of the window.
let hands, views
const measure = () => {
  W = sheet.offsetWidth; H = sheet.offsetHeight; vw = view.clientWidth; vh = view.clientHeight
  const o = scene.getBoundingClientRect(), v = view.getBoundingClientRect(), mid = (el) => { const r = el.getBoundingClientRect(); return [r.left - o.left + r.width * .6, r.top - o.top + r.height * .6] }
  const small = W > vw * 1.1, page = (c, px, py) => [Math.min(v.right - o.left - 12, Math.max(v.left - o.left + 6, v.left - o.left + c[0] + c[2] * W * px / 100)), v.top - o.top + c[1] + c[2] * H * py / 100]
  const add = mid($('.add')), button = mid($('.approve')), head = camera(OLD, small ? 1 : 1.45), all = (m) => camera([small ? 0 : m.eye[0], small ? 0 : m.eye[1], 0, 0], 1)
  far = Math.hypot(W, H) * 1.02
  const start = camera([0, 0, 0, 0], 1), from = page(start, small ? 40 : 60, 50)
  hands = [[0, from], [READ, from]]
  views = [[0, start], [SWEEP[0], start], [READ - .2, camera([small ? 100 : 0, 0, 0, 0], 1)]]
  for (const m of MARKS) {
    const [x, y, w, h] = m.box, c = camera(m.box, small ? 1 : m.zoom)
    hands.push([m.from - .1, page(c, x, y)], [m.from, page(c, x, y)], [m.drawn, page(c, x + w, y + h)], [m.typed, page(c, x + w, y + h)], [m.added - .15, add], [m.added + .2, add])
    views.push([m.at, views.at(-1)[1]], [m.at + .6, c])
  }
  hands.push([CLICK - .1, page(head, 60, 33)], [EDITED, page(head, 60, 33)]); views.push([EDIT, views.at(-1)[1]], [EDIT + .7, head])
  hands.push([SEND - .15, button], [END, button]); views.push([MARKS[0].near, views.at(-1)[1]])
  for (const m of MARKS) views.push([m.near + .6, all(m)], [m.done + 1, all(m)])
  const last = camera([small ? 0 : 50, small ? 0 : 60, 0, 0], 1); views.push([CHECKED + .7, last], [END - .7, last], [END, start])
}
const draw = (t) => {
  const end = 1 - part(t, END - .7, END - .1), k = Math.max(0, MARKS.findLastIndex((m) => t >= m.at)), m = MARKS[k], sent = t >= SEND, first = MARKS[0]
  const cam = along(views, t); sheet.style.transform = `translate(${cam[0]}px,${cam[1]}px) scale(${cam[2]})`
  // the hand
  const press = (c) => 1 - Math.min(1, Math.abs(t - c) / .16), added = Math.max(...MARKS.map((n) => press(n.added))), pressed = Math.max(press(SEND), press(OK)), hand = $('.hand'), [x, y] = along(hands, t)
  hand.style.transform = `translate(${x}px,${y}px) scale(${1 - Math.max(added, pressed, press(CLICK)) * .16})`
  show(hand, part(t, READ - .1, READ + .3) * (1 - part(t, SEND + .2, SEND + .5)) + part(t, OK - .9, OK - .5) * (1 - part(t, OK + .4, OK + .8)))
  // the page is read
  const down = (t - SWEEP[0]) / (SWEEP[1] - SWEEP[0]) * 100, left = 1 - part(t, READ - .5, READ - .1)
  $('.sweep').style.top = down + '%'; show($('.sweep'), down > 0 && down < 100 ? 1 : 0)
  FOUND.forEach((f, j) => show(found[j], part(down, f[1], f[1] + 8) * left)); rows.forEach((r, j) => show(r, part(t, .6 + j * .45, .85 + j * .45)))
  // the words, typed on the page itself
  const letters = 16, n = t < CLEAR ? 0 : Math.min(letters, Math.floor((t - CLEAR) / (TYPED - CLEAR) * letters)) / letters, typing = t >= CLICK && t < EDITED
  show($('.blank'), t >= CLEAR ? end : 0); show($('.words'), n ? end : 0); $('.words').style.clipPath = n < 1 ? `inset(0 ${100 - WORDS[0] - WORDS[2] * n}% 0 0)` : 'none'
  place($('.pick'), t < CLEAR ? OLD : [WORDS[0] - 1, WORDS[1], WORDS[2] + 2, WORDS[3]]); $('.pick').style.background = t > CLICK + .4 && t < CLEAR ? '#2f6fed33' : 'none'; show($('.pick'), typing ? 1 - part(t, EDITED - .2, EDITED) : 0)
  Object.assign($('.caret').style, { left: WORDS[0] + WORDS[2] * n + '%', top: WORDS[1] + 1 + '%', height: WORDS[3] - 2 + '%' }); show($('.caret'), t >= CLEAR && typing && (n < 1 || t % .8 < .5) ? 1 : 0)
  tools.forEach((b, j) => b.classList.toggle('on', j === (t >= READ && t < EDIT ? 1 : 0)))
  // the mark being drawn
  const drawn = part(t, m.from, m.drawn), [bx, by, bw, bh] = m.box
  place($('.box'), [bx, by, bw * drawn, bh * drawn]); show($('.box'), drawn ? 1 - part(t, m.added, m.added + .25) : 0)
  // what is redrawn: the ring opens over it, and leaves the new page behind
  const lens = $('.lens'); let ring = 0
  MARKS.forEach((n, j) => {
    const [ex, ey] = n.eye, r = part(t, n.redraw, n.done) * far
    parts[j].style.clipPath = t >= n.done ? 'none' : `circle(${r}px at ${ex}% ${ey}%)`; show(parts[j], r ? end : 0)
    const [px, py] = n.pin[t >= (first.redraw + first.done) / 2 ? 1 : 0]; Object.assign(pins[j].style, { left: px + '%', top: py + '%' })
    show(pins[j], part(t, n.added, n.added + .3) * (1 - part(t, OK, OK + .4))); pins[j].classList.toggle('done', t >= n.done)
    const seen = part(t, n.redraw, n.redraw + .2) * (1 - part(t, n.done - .2, n.done))
    if (seen) { ring = seen; Object.assign(lens.style, { left: ex + '%', top: ey + '%', width: r * 2 + 'px' }) }
    const [, busy, answer] = mine[j].children, next = MARKS[j + 1], now = t >= n.near && (!next || t < next.near)
    mine[j].hidden = t < n.added; mine[j].classList.toggle('done', t >= n.done); busy.hidden = !now || t >= n.done; answer.hidden = !now || t < n.done; show(answer, part(t, n.done, n.done + .25))
  })
  show(lens, ring)
  // the side
  const asking = part(t, m.ask, m.ask + .2) * (1 - part(t, m.added + .05, m.added + .2)), edit = part(t, CLICK, CLICK + .2) * (1 - part(t, EDITED - .2, EDITED))
  show($('.first'), t < first.added ? 1 - part(t, first.ask - .2, first.ask) : 0); show($('.edit'), edit); show($('.ask'), t >= first.ask ? asking : 0)
  show($('.told'), t < first.added ? 0 : t >= m.added ? part(t, m.added + .2, m.added + .35) * end * (t < CLICK ? 1 - part(t, CLICK - .2, CLICK) : part(t, EDITED, EDITED + .2)) : 1 - part(t, m.ask - .2, m.ask))
  const said = m.note.slice(0, Math.max(0, Math.round((t - m.ask - .25) / m.type * m.note.length))), field = $('.field span'); if (field.textContent !== said) field.textContent = said
  show($('.good'), part(t, CHECKED, CHECKED + .3))
  // its button
  const button = $('.approve'), says = [[first.added + .2, SEND + .25], [CHECKED + .2, OK], [OK, BUILT], [BUILT, END]]
  $('.add').style.scale = 1 - added * .05; button.style.scale = 1 - pressed * .03
  says.forEach(([from, to], j) => { button.children[j].hidden = t < from || t >= to }); show(button, sent && t < CHECKED + .2 ? 1 - part(t, SEND + .05, SEND + .25) : t < SEND ? part(t, says[0][0], says[0][0] + .3) : part(t, says[1][0], says[1][0] + .3) * end)
  const now = STEPS.findLastIndex((s) => t >= s); beats.forEach((b, j) => { j === now ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); fills[j].style.scale = `${Math.min(1, Math.max(0, (t - STEPS[j]) / ((STEPS[j + 1] ?? END) - STEPS[j])))} 1` })
}

let t = 0, last = 0, seen = false, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, going = false
const tick = (now) => { if (!playing || !seen) { going = false; last = 0; return } t = (t + (last ? Math.min(60, now - last) / 1000 : 0)) % END; last = now; draw(t); requestAnimationFrame(tick) }
const go = () => { hold.textContent = playing ? 'Pause' : 'Play'; if (playing && seen && !going) { going = true; requestAnimationFrame(tick) } }
hold.hidden = false; hold.onclick = () => { playing = !playing; go() }
// With less motion asked for, a step shows how it ends and stays there.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
beats.forEach((b, i) => (b.onclick = () => { if (calm.matches) { playing = false; t = [READ - .6, MARKS[1].typed + .1, TYPED + .3, CHECKED - .1, OK - .2, BUILT + 1][i] } else { playing = true; t = STEPS[i] } draw(t); go() }))
if (!playing) t = BUILT + 1
new ResizeObserver(() => { measure(); draw(t) }).observe(scene)
new IntersectionObserver(([e]) => { seen = e.isIntersecting; go() }).observe(scene)
measure(); draw(t)
for (const pre of document.querySelectorAll('.install pre')) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy: ' + document.getElementById(pre.getAttribute('aria-labelledby')).textContent)
  b.onclick = async () => { try { await navigator.clipboard.writeText(pre.innerText); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(pre); b.textContent = 'Selected, now copy it' } setTimeout(() => (b.textContent = 'Copy'), 2200) }
  const box = document.createElement('div'); box.className = 'copy'; box.setAttribute('aria-live', 'polite'); box.append(b); pre.after(box)
}
