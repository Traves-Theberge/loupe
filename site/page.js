// The demo at the top: one mark, from drawing it to the code. Every moment is worked out from the time alone,
// so it can be paused, and a step can be gone to.
const scene = document.getElementById('scene'), hold = document.getElementById('hold'), $ = (s) => scene.querySelector(s)
const beats = [...document.querySelectorAll('.beats li button')], STARTS = [0, 2.9, 6.5, 10.3], END = 16
const NOTE = 'Put the rooms being cleaned first, with their times', BOX = [67.7, 26.2, 26.3, 38.2] // % of the page: left, top, width, height
const part = (t, a, b) => { const n = Math.min(1, Math.max(0, (t - a) / (b - a))); return n * n * (3 - 2 * n) }
const show = (el, n) => { el.style.opacity = n; el.style.visibility = n ? 'visible' : 'hidden' }
$('.mine span').textContent = NOTE

// Where the hand goes, and when it gets there. The places are measured, as they move with the size of the window.
const places = () => {
  const o = scene.getBoundingClientRect(), s = $('.sheet').getBoundingClientRect()
  const page = (x, y) => [s.left - o.left + s.width * x / 100, s.top - o.top + s.height * y / 100]
  const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left - o.left + r.width * .6, r.top - o.top + r.height * .6] }
  const from = page(58, 86), a = page(BOX[0], BOX[1]), b = page(BOX[0] + BOX[2], BOX[1] + BOX[3]), add = mid($('.add')), ok = mid($('.approve'))
  return [[0, from], [.6, from], [1.6, a], [1.8, a], [2.8, b], [5.4, b], [6.2, add], [6.9, add], [10.3, add], [11.2, ok], [END, ok]]
}
let at = places(), width = $('.sheet').offsetWidth
const draw = (t) => {
  const end = 1 - part(t, END - .6, END - .1), i = Math.max(1, at.findIndex(([when]) => when >= t)), [t0, p] = at[i - 1], [t1, q] = at[i], n = part(t, t0, t1)
  const press = Math.max(...[6.4, 11.4].map((c) => 1 - Math.min(1, Math.abs(t - c) / .16)))
  const hand = $('.hand'); hand.style.transform = `translate(${p[0] + (q[0] - p[0]) * n}px,${p[1] + (q[1] - p[1]) * n}px) scale(${1 - press * .16})`
  show(hand, part(t, .2, .6) * (1 - part(t, 6.7, 7) + part(t, 10.1, 10.4)) * (1 - part(t, 12.6, 13)))
  const drawn = part(t, 1.8, 2.8), box = $('.box'); box.style.cssText = `left:${BOX[0]}%;top:${BOX[1]}%;width:${BOX[2] * drawn}%;height:${BOX[3] * drawn}%`; show(box, drawn ? 1 - part(t, 6.4, 6.7) : 0)
  show($('.pin'), part(t, 6.5, 6.8) * end); $('.pin').classList.toggle('done', t > 9)
  const grown = part(t, 7.1, 9) * width * .18, lens = $('.lens'); $('.part img').style.clipPath = `circle(${grown}px at 80.85% 45.3%)`; show($('.part'), end); lens.style.width = grown * 2 + 'px'; show(lens, grown ? part(t, 7.1, 7.3) * (1 - part(t, 8.8, 9.2)) : 0)
  show($('.first'), Math.max(1 - part(t, 2.7, 2.9), part(t, END - .3, END))); show($('.ask'), part(t, 2.9, 3.1) * (1 - part(t, 6.45, 6.6))); show($('.told'), part(t, 6.6, 6.8) * end)
  const said = NOTE.slice(0, Math.max(0, Math.round((t - 3.3) / 2 * NOTE.length))); if ($('.field span').textContent !== said) $('.field span').textContent = said
  show($('.busy'), 1 - part(t, 8.9, 9.1)); show($('.answer'), part(t, 9.1, 9.4)); show($('.good'), part(t, 9.8, 10.1))
  $('.add').style.scale = 1 - (t < 8 ? press : 0) * .05; $('.approve').style.scale = 1 - (t > 8 ? press : 0) * .03
  const built = part(t, 11.5, 11.9) * end, [ask, done] = $('.approve').children; show(ask, 1 - built); show(done, built)
  const now = STARTS.findLastIndex((s) => t >= s); beats.forEach((b, k) => (k === now ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')))
}

let t = 0, last = 0, seen = false, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, going = false
const tick = (now) => { if (!playing || !seen) { going = false; last = 0; return } t = (t + (last ? Math.min(60, now - last) / 1000 : 0)) % END; last = now; draw(t); requestAnimationFrame(tick) }
const go = () => { hold.textContent = playing ? 'Pause' : 'Play'; if (playing && seen && !going) { going = true; requestAnimationFrame(tick) } }
hold.hidden = false; hold.onclick = () => { playing = !playing; go() }
// With less motion asked for, a step shows how it ends and stays there.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
beats.forEach((b, i) => (b.onclick = () => { if (calm.matches) { playing = false; t = [2.85, 6, 10.2, 13.5][i] } else { playing = true; t = STARTS[i] } draw(t); go() }))
if (!playing) t = 13.5
new ResizeObserver(() => { at = places(); width = $('.sheet').offsetWidth; draw(t) }).observe(scene)
new IntersectionObserver(([e]) => { seen = e.isIntersecting; go() }).observe(scene)
draw(t)
for (const pre of document.querySelectorAll('pre')) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy: ' + document.getElementById(pre.getAttribute('aria-labelledby')).textContent)
  b.onclick = async () => { try { await navigator.clipboard.writeText(pre.innerText); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(pre); b.textContent = 'Selected, now copy it' } setTimeout(() => (b.textContent = 'Copy'), 2200) }
  const box = document.createElement('div'); box.className = 'copy'; box.setAttribute('aria-live', 'polite'); box.append(b); pre.after(box)
}
