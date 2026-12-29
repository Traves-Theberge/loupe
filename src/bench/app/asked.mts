// The board of an app that keeps its own list: screensFrom, followed as the page changes.
import { appJson, browser, gallery, project, serveApp } from './sample.mjs'
import type { BenchContext, BrowserHandle, GalleryHandle } from './sample.mjs'

export default async function ({ check, ports }: BenchContext): Promise<void> {
  const p = project()
  const app = await serveApp(p.dir, ports.app)
  p.write('.loupe/app.json', appJson(app.url))
  let g: GalleryHandle | undefined, b: BrowserHandle | undefined
  try {
    g = await gallery(p.loupe, ports.gallery)
    b = await browser(ports.cdp)
    const { js, until } = b
    const notice = (): Promise<string> => js(`document.getElementById('notice').hidden ? '' : document.getElementById('notice').innerText`)
    await b.size(1440, 900)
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
