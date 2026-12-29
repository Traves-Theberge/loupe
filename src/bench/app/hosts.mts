// The board everywhere Loupe shows: gallery.mjs --app, the Antigravity sidecar, and what the
// Orca panel and the MCP App say of it (their pages can't hold the live app, so they point to it).
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { request } from 'node:http'
import type { OutgoingHttpHeaders, Server } from 'node:http'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createGalleryServer } from '../../scripts/gallery.mjs'
import { rootKey } from '../../scripts/lib/app-data.mjs'
import { wait } from '../../scripts/lib/cdp-connect.mjs'
import { appJson, browser, gallery, node, project, root, script, serveApp } from './sample.mjs'
import type { BenchContext, BrowserHandle, GalleryHandle } from './sample.mjs'

const raw = (port: number, path: string, headers: OutgoingHttpHeaders): Promise<number> =>
  new Promise((ok) => {
    const r = request({ port, host: '127.0.0.1', path, headers }, (res) => { res.resume(); ok(res.statusCode ?? 0) })
    r.on('error', () => ok(0))
    r.end()
  })

const boardAt = (port: number): Promise<{ root?: string; pid?: number; [key: string]: unknown } | null> =>
  fetch(`http://127.0.0.1:${port}/__status`).then((r) => r.json() as Promise<{ root?: string; pid?: number }>, () => null)

export default async function ({ check, ports, shots }: BenchContext): Promise<void> {
  const p = project(), other = project({ app: null, profile: { app: undefined } })
  const app = await serveApp(p.dir, ports.app)
  p.write('.loupe/app.json', appJson(app.url)); mkdirSync(other.loupe, { recursive: true })
  const f = (id: string, status = 'open') => ({ id, screen: 'loans-overdue', viewport: '1440x900', axis: 'layout', severity: 'high', status, title: `${id} is wrong`, selector: 'h1', fix: 'f', evidence: { rubric: 'L2' } })
  p.write('.loupe/runs/20261201-0900-a/findings.json', { run: 'a', screens: [{ id: 'loans-overdue', name: 'Loans' }, { id: 'home-saved', name: 'Home' }], findings: [f('F1'), f('F2')] })
  p.write('.loupe/runs/20261201-0900-a/run.json', { run: 'a', mode: 'audit', request: 'look at loans', stage: 'done' })
  let g: GalleryHandle | undefined, b: BrowserHandle | undefined, side: Server | undefined, panel: ChildProcess | undefined, mcp: ChildProcess | undefined
  try {
    // ---- the command
    g = await gallery(p.loupe, ports.gallery, ['--app'])
    for (const end = Date.now() + 5000; !/app board:/.test(g.out()) && Date.now() < end;) await wait(50)
    check('gallery --app says where the board is', g.out().includes(`app board: http://127.0.0.1:${ports.gallery}/app`), g.out())
    const again = await node(script('gallery.mjs'), [p.loupe, '--port', String(ports.gallery), '--no-open', '--app'], { env: { ...process.env, LOUPE_ORCA_STATE: join(p.dir, 'orca.json') } })
    check('and again when the gallery already runs', again.code === 0 && again.stdout.includes(`app board: http://127.0.0.1:${ports.gallery}/app`), again)
    p.write('.loupe/app.json', appJson(app.url.replace('127.0.0.1', 'localhost')))
    const local = await node(script('gallery.mjs'), [p.loupe, '--port', String(ports.gallery), '--no-open', '--app'], { env: { ...process.env, LOUPE_ORCA_STATE: join(p.dir, 'orca.json') } })
    check('an app on localhost gets a board on localhost, so its sign-in cookies work', local.stdout.includes(`app board: http://localhost:${ports.gallery}/app`), local)
    p.write('.loupe/app.json', appJson(app.url))

    // ---- Antigravity's sidecar
    let at = p.loupe
    const sidePort = ports.gallery + 20
    side = createGalleryServer({ port: sidePort, sidecar: true, getRoot: () => at, setRoot: (r) => { at = r }, getRecent: () => [at] })
    await new Promise<void>((ok) => side!.listen(sidePort, '127.0.0.1', () => ok()))
    b = await browser(ports.cdp)
    const { js, until, click } = b
    await b.size(420, 900)
    await b.open(`http://127.0.0.1:${sidePort}/app#screen=loans-overdue`)
    check('the sidecar has the board, in a narrow pane', await until(`document.querySelector('#one iframe')?.src.endsWith('state=overdue')`) && await js(`document.documentElement.scrollWidth <= innerWidth`))
    if (shots) await b.shot(join(shots, 'sidecar-420x900.png'))
    const r = await fetch(`http://127.0.0.1:${sidePort}/__root`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ root: other.loupe }) })
    check('and follows a change of project', r.ok && await until(`document.querySelectorAll('#list button[data-id]').length < 300 && /guessed/.test(document.getElementById('count').textContent)`, 8000), await js(`document.getElementById('count').textContent`))
    check('it answers this computer only', await raw(sidePort, '/app/data.json', { host: 'evil.example' }) === 403 && await raw(sidePort, '/app/data.json', { host: '127.0.0.1:1', 'sec-fetch-site': 'cross-site' }) === 403 && await raw(sidePort, '/app/data.json', { host: `127.0.0.1:${sidePort}` }) === 200)

    // ---- Orca's panel, answered by the real worker
    const env = { ...process.env, LOUPE_NO_BROWSER: '1', LOUPE_GALLERY_PORT: String(ports.gallery + 40), ORCA_AGENT_SESSION_ID: 'not-this-one', TEMP: join(p.dir, 'tmp'), TMP: join(p.dir, 'tmp'), TMPDIR: join(p.dir, 'tmp') }
    mkdirSync(join(p.dir, 'tmp'), { recursive: true })
    const panelPort = ports.gallery + 30
    panel = spawn(process.execPath, [join(root, 'bench', 'panel-host.mjs'), p.dir, String(panelPort)], { env, stdio: ['ignore', 'pipe', 'inherit'] })
    await new Promise<void>((ok) => panel!.stdout!.once('data', () => ok()))
    await b.open(`http://127.0.0.1:${panelPort}/`)
    await until(`!document.getElementById('runBtn').disabled`)
    await click('#runBtn')
    const sheet = (): Promise<string> => js(`document.getElementById('sheet').innerText`)
    check('the panel’s list says how much of the app was reviewed', await until(`/whole app/i.test(document.getElementById('sheet').innerText)`) && /2 of 300 screens reviewed/.test(await sheet()) && /2 open findings/.test(await sheet()), await sheet())
    check('and names the screens with open findings', /Loans › Overdue/.test(await sheet()), await sheet())
    check('and opens the board', await (async () => {
      await click('#sheet [data-k="board"]')
      return until(`document.getElementById('toast').textContent === 'Opened in your browser'`, 20000)
    })(), await js(`document.getElementById('toast').textContent`))
    const own = await boardAt(ports.gallery + 40)
    check('of this project, in a gallery of its own', own?.root && rootKey(own.root) === rootKey(p.loupe), own)
    check('which leaves alone the chat that feedback goes to', !existsSync(join(p.loupe, 'panel-host.json')))
    if (shots) await b.shot(join(shots, 'panel-420x900.png'))
    await click('#sheet [data-app="loans-overdue"]')
    check('a screen there opens its review', await until(`document.getElementById('sheet').hidden || !document.getElementById('sheet').offsetParent`))

    // ---- the MCP App gets the same summary
    mcp = spawn(process.execPath, [script('mcp-server.mjs'), `--data_dir=${join(p.dir, 'tmp')}`], { cwd: p.dir, env, stdio: ['pipe', 'pipe', 'inherit'] })
    const lines = new Map<number, any>(), reply = async (id: number): Promise<any> => { for (const end = Date.now() + 20000; !lines.has(id) && Date.now() < end;) await wait(50); return lines.get(id) }
    createInterface({ input: mcp.stdout! }).on('line', (l) => { const m = JSON.parse(l); lines.set(m.id, m.result) })
    for (const m of [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/call', params: { name: 'loupe_get_run', arguments: { root: p.loupe } } }, { id: 3, method: 'tools/call', params: { name: 'loupe_open_board', arguments: { root: p.loupe } } }, { id: 4, method: 'tools/call', params: { name: 'loupe_open_board', arguments: { root: p.dir } } }]) mcp.stdin!.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
    const got = (await reply(2)).structuredContent.app
    check('the MCP App gets the same summary', got?.listed === 300 && got.reviewed === 2 && got.open === 2, got)
    const opened = (await reply(3))?.structuredContent
    check('and opens the board that already runs', opened?.url === `http://127.0.0.1:${ports.gallery + 40}/app`, opened)
    check('a folder without .loupe is an answer, not a crash', (await reply(4))?.isError === true, await reply(4))
  } finally {
    panel?.kill(); mcp?.kill()
    const left = await boardAt(ports.gallery + 40)
    if (left?.root && left.pid && rootKey(left.root) === rootKey(p.loupe)) { process.kill(left.pid); await wait(300) }
    await b?.close(); g?.stop(); side?.closeAllConnections(); side?.close(); await app.stop(); p.remove(); other.remove()
  }
}
