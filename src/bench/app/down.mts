// The board while the app is down, a page of it fails, or the gallery itself stops.
import { join } from 'node:path'
import { appJson, browser, gallery, project, serveApp } from './sample.mjs'
import type { BenchContext, BrowserHandle, GalleryHandle } from './sample.mjs'
import { waitFor } from './board.mjs'

export default async function ({ check, ports, shots }: BenchContext): Promise<void> {
  const p = project()
  let app = await serveApp(p.dir, ports.app)
  p.write('.loupe/app.json', appJson(app.url))
  let g: GalleryHandle | undefined, b: BrowserHandle | undefined
  try {
    g = await gallery(p.loupe, ports.gallery)
    b = await browser(ports.cdp)
    const { js, until } = b
    const inside = (re: RegExp, ms?: number): Promise<boolean> => waitFor(() => b!.framed('document.body.innerText'), re, ms).then((t) => re.test(String(t)))
    const notice = (): Promise<string> => js(`document.getElementById('notice').hidden ? '' : document.getElementById('notice').innerText`)
    await b.size(1440, 900)
    await b.open(`${g.base}/app#screen=loans-overdue`)
    await inside(/Overdue/)

    // ---- not running, then running again
    await app.stop()
    check('a stopped app is said, with how to start it', await until(`/isn't running/.test(document.getElementById('notice').innerText) && /npm run dev/.test(document.getElementById('notice').innerText)`, 8000), await notice())
    if (shots) await b.shot(join(shots, 'not-running-1440x900.png'))
    check('as text to copy; nothing was run', await js(`!!document.querySelector('#notice code') && document.querySelector('#notice button').textContent === 'Copy'`))
    app = await serveApp(p.dir, ports.app)
    check('and when it is back, so is the screen', await until(`document.getElementById('notice').hidden`, 8000) && await inside(/Overdue/))
    app.state.mode = 'slow'
    check('a slow answer is said, and hides nothing', await until(`/taking a long time/.test(document.getElementById('notice').innerText)`, 9000) && await js(`!!document.querySelector('#one iframe') && !document.getElementById('one').hidden`), await notice())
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
    check('and it picks up again by itself', await until(`document.getElementById('live').textContent === '' && document.getElementById('notice').hidden`, 8000))
  } finally {
    await b?.close(); g?.stop(); await app.stop().catch(() => {}); p.remove()
  }
}
