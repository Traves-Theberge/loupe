// The board while the project changes, and while the app is down or a page of it fails.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { wait } from '../../scripts/lib/cdp-connect.mjs'
import { appJson, browser, gallery, project, serveApp } from './sample.mjs'
import { waitFor } from './board.mjs'

export default async function ({ check, ports, shots }) {
  const p = project()
  let app = await serveApp(p.dir, ports.app)
  p.write('.loupe/app.json', appJson(app.url))
  let g, b
  try {
    g = await gallery(p.loupe, ports.gallery)
    b = await browser(ports.cdp)
    const { js, until, click } = b
    const inside = (re, ms) => waitFor(() => b.framed('document.body.innerText'), re, ms).then((t) => re.test(String(t)))
    const notice = () => js(`document.getElementById('notice').hidden ? '' : document.getElementById('notice').innerText`)
    const loads = () => app.state.hits.filter((h) => h === '/').length
    await b.size(1440, 900)
    await b.open(`${g.base}/app#screen=loans-overdue&size=1280x640`)
    await inside(/Overdue/)
    await until(`/^Live/.test(document.getElementById('live').textContent)`)
    check('it says it is live', await js(`/^Live/.test(document.getElementById('live').textContent)`))
    await wait(1500)
    const before = loads()
    await wait(2200)
    check('nothing reloads while nothing changes', loads() === before, `${before} → ${loads()}`)

    // ---- a change
    await js(`document.getElementById('q').value = 'loans'; document.getElementById('q').dispatchEvent(new Event('input'))`)
    const t0 = Date.now()
    p.write('src/app.js', p.read('src/app.js').replace("'Orbital'", "'Orbital','The Bee Sting'"))
    check('a changed file reloads the screen', await inside(/The Bee Sting/, 6000), await b.framed('document.body.innerText'))
    const took = Date.now() - t0
    check('within about two seconds', took < 2600, `${took} ms`)
    check('and keeps the place: screen, size, search', await js(`document.querySelector('#list [aria-current=true]').dataset.id === 'loans-overdue' && document.getElementById('size').value === '1280x640' && document.getElementById('q').value === 'loans' && document.querySelectorAll('#one iframe').length === 1`))
    check('it names the file and when', await js(`/src\\/app\\.js/.test(document.getElementById('live').textContent) && /\\d:\\d\\d/.test(document.getElementById('live').textContent)`), await js(`document.getElementById('live').textContent`))
    await wait(1500)
    const settled = loads()
    for (let i = 0; i < 12; i++) { appendFileSync(join(p.dir, 'src/app.css'), '\n'); await wait(20) }
    await wait(2600)
    check('a burst of saves is one or two reloads, not twelve', loads() - settled >= 1 && loads() - settled <= 2, loads() - settled)
    const quiet = loads()
    mkdirSync(join(p.dir, 'src/node_modules/x'), { recursive: true }); writeFileSync(join(p.dir, 'src/node_modules/x/a.js'), '1')
    p.write('docs/other.md', 'x'); p.write('.loupe/runs/r1/run.json', {})
    await wait(2200)
    check('files it does not watch reload nothing', loads() === quiet, loads() - quiet)

    // ---- the whole group keeps where it was scrolled to
    await b.open('about:blank'); await b.open(`${g.base}/app#screen=shelves-all-everyday&view=group`)
    await until(`document.querySelectorAll('#grid iframe').length > 3`)
    await js(`document.getElementById('grid').scrollTo(0, 2000)`); await wait(600)
    p.write('src/app.js', p.read('src/app.js').replace('The Bee Sting', 'Clear'))
    check('a group reloads what is in view, and stays scrolled', await until(`/app\\.js/.test(document.getElementById('live').textContent)`) && await js(`document.getElementById('grid').scrollTop`) === 2000 && await js(`document.querySelectorAll('#grid iframe').length`) < 30)

    // ---- the list itself
    await b.open('about:blank'); await b.open(`${g.base}/app#screen=loans-overdue`)
    await inside(/Overdue/)
    const doc = appJson(app.url); doc.screens.unshift({ group: 'New', name: 'Just added', path: '#view=home&state=saved' })
    p.write('.loupe/app.json', doc)
    check('a changed app.json updates the list and keeps the screen', await until(`document.querySelector('#list [data-id="new-just-added"]') !== null`) && await js(`document.querySelector('#list [aria-current=true]').dataset.id === 'loans-overdue'`))

    // ---- not running, then running again
    await app.stop()
    check('a stopped app is said, with how to start it', await until(`/isn't running/.test(document.getElementById('notice').innerText) && /npm run dev/.test(document.getElementById('notice').innerText)`, 8000), await notice())
    if (shots) await b.shot(join(shots, 'not-running-1440x900.png'))
    check('as text to copy; nothing was run', await js(`!!document.querySelector('#notice code') && document.querySelector('#notice button').textContent === 'Copy'`))
    app = await serveApp(p.dir, ports.app)
    check('and when it is back, so is the screen', await until(`document.getElementById('notice').hidden`, 8000) && await inside(/Overdue/))
    app.state.mode = 'broken'
    check('a page that fails is said', await until(`/fails with 500/.test(document.getElementById('notice').innerText)`, 8000), await notice())
    app.state.mode = 'unframed'
    check('an app that forbids frames is said, with its tab link', await until(`/in a tab/.test(document.getElementById('notice').innerText)`, 8000) && await js(`document.getElementById('tab').href.endsWith('state=overdue')`), await notice())
    app.state.mode = ''
    await until(`document.getElementById('notice').hidden`, 8000)

    // ---- the gallery itself stops
    g.stop()
    check('a stopped gallery is said', await until(`/gallery isn't answering/.test(document.getElementById('live').textContent + document.getElementById('notice').innerText)`, 8000))
    g = await gallery(p.loupe, ports.gallery)
    check('and it picks up again by itself', await until(`/^Live/.test(document.getElementById('live').textContent)`, 8000))

    // ---- screensFrom: the page's own list, read again when the files change
    const { screens, ...rest } = appJson(app.url)
    p.write('.loupe/app.json', { ...rest, screensFrom: { expression: "TOUR.map(([group, name, hash]) => ({ group, name, path: '#' + hash }))" } })
    await b.open('about:blank'); await b.open(`${g.base}/app#screen=loans-overdue`)
    check('screensFrom fills the board', await until(`document.querySelectorAll('#list button[data-id]').length === 300`, 20000), await notice())
    check('at the place in the address', await js(`document.querySelector('#list [aria-current=true]').dataset.id`) === 'loans-overdue')
    p.write('src/tour.js', p.read('src/tour.js').replace('[[', '[["Home","Brand new","view=home&state=brand-new"],['))
    check('and follows the page when it changes', await until(`document.querySelectorAll('#list button[data-id]').length === 301 && document.querySelector('#list [aria-current=true]').dataset.id === 'loans-overdue'`, 25000), await js(`document.getElementById('count').textContent`))
    p.write('src/tour.js', 'const TOUR = [')
    check('a page with an error says so', await until(`/may have an error/.test(document.getElementById('notice').innerText)`, 30000), await notice())
    p.write('src/tour.js', 'const TOUR = [["Home","Back","view=home&state=saved"]]')
    check('and recovers when it is fixed', await until(`document.getElementById('notice').hidden && document.querySelectorAll('#list button[data-id]').length === 1`, 30000), await notice())
  } finally {
    await b?.close(); g?.stop(); await app.stop().catch(() => {}); p.remove()
  }
}
