// The lens follows the pointer, a finger or the arrow keys. Until then it goes around once by itself.
const stage = document.getElementById('stage'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let x = 78, y = 47, own = true
const put = () => { stage.style.setProperty('--x', x + '%'); stage.style.setProperty('--y', y + '%'); stage.setAttribute('aria-valuenow', Math.round(x)) }
const words = () => stage.setAttribute('aria-valuetext', x > 60 && y > 30 ? 'Over the rooms: those being cleaned come first, with their times' : x > 60 ? 'Over the buttons: only New booking is red now' : y > 40 ? 'Over the guests: a room being cleaned says when it is ready' : 'Over the heading, which stays as it was')
const to = (e) => { own = false; const r = stage.getBoundingClientRect(); x = Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100)); y = Math.min(100, Math.max(0, (e.clientY - r.top) / r.height * 100)); put() }
stage.addEventListener('pointermove', to); stage.addEventListener('pointerdown', to)
stage.addEventListener('keydown', (e) => {
  const by = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]
  if (!by) return
  e.preventDefault(); own = false; x = Math.min(100, Math.max(0, x + by[0])); y = Math.min(100, Math.max(0, y + by[1])); put(); words()
})
if (!calm) {
  let seen = false; new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && own) requestAnimationFrame(look) }).observe(stage)
  let last = 0, t = 0
  const look = (now) => { if (!own || !seen || t > 12.5) return void (last = 0); t += last ? Math.min(50, now - last) / 1000 : 0; last = now; x = 74 + 9 * Math.cos(t * .5); y = 38 + 17 * Math.sin(t * .5); put(); requestAnimationFrame(look) }
}
for (const pre of document.querySelectorAll('pre')) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy: ' + document.getElementById(pre.getAttribute('aria-labelledby')).textContent)
  b.onclick = async () => { try { await navigator.clipboard.writeText(pre.innerText); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(pre); b.textContent = 'Selected, now copy it' } setTimeout(() => (b.textContent = 'Copy'), 2200) }
  const box = document.createElement('div'); box.className = 'copy'; box.setAttribute('aria-live', 'polite'); box.append(b); pre.after(box)
}
