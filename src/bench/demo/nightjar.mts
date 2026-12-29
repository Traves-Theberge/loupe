// A small app for finding gigs, made up for the pictures: Loupe is run on it for the README and the web page.
// It begins as an agent often makes one. Its pages are files in a project of its own, so that what Loupe
// builds into them is a real change.
import { appendFileSync, cpSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'

export interface NightjarScreen {
  id: string
  group: string
  name: string
  path: string
  files: string[]
}

export interface NightjarApp {
  url: string
  style: (css: string) => void
  close: () => void
}

export const SCREENS: NightjarScreen[] = [['Gigs', 'Tonight', '', 'index'], ['Gigs', 'A gig', 'gig', 'gig'], ['You', 'Venues', 'venues', 'venues'], ['You', 'Tickets', 'tickets', 'tickets']].map(([group, name, path, file]) => ({ id: path || 'tonight', group, name, path, files: [`src/${file}.html`] }))
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2' }

/** Puts the app in `project` and serves it from there; answers its address. */
export const openApp = async (project: string): Promise<NightjarApp> => {
  const src = join(project, 'src'); cpSync(join(import.meta.dirname, 'nightjar'), src, { recursive: true }); cpSync(join(import.meta.dirname, '..', '..', 'assets', 'fonts'), join(src, 'fonts'), { recursive: true })
  const server = createServer((q, r) => {
    const p = (q.url ?? '/').split('?')[0], f = join(src, extname(p) ? p : (p === '/' ? '/index' : p) + '.html')
    if (!TYPES[extname(f)] || !existsSync(f)) { r.writeHead(404).end(); return }
    r.setHeader('content-type', TYPES[extname(f)])
    r.end(readFileSync(f))
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok()))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, style: (css) => appendFileSync(join(src, 'app.css'), css), close: () => { server.closeAllConnections(); server.close() } }
}

/** What is asked for, made on a page: `d` is the app's own page or the booklet's. Runs in the browser. */
export const CHANGES: Record<'words' | 'night' | 'wall', (d: Document) => void> = {
  words: (d) => { d.querySelector('h1')!.textContent = 'Tonight in Leeds' },
  night: (d) => {
    d.body.className = 'night'; d.querySelector('.tag')?.remove(); d.querySelector('.hero p')!.remove()
    d.querySelector('h1')!.innerHTML = 'Tonight<br>in <em>Leeds</em>'
    d.querySelector('.acts')!.outerHTML = '<div class="days"><button aria-pressed="true">Tonight</button><button>Friday</button><button>Saturday</button><button>Pick a day</button></div>'
  },
  wall: (d) => {
    const gigs = [['harbour', 'Slow<br>Harbour', '8 pm', 'The Print Room', '£14'], ['moth', 'MOTH<br>CLUB', '9 pm', 'Under the Arches', '£11'], ['ada', 'Ada<br>Fenn', '7.30 pm', 'St Jude’s Hall', '£18'], ['tin', 'Tin<br>Orchard', '10 pm', 'The Basement', '£9']]
    d.querySelector('.cards')!.outerHTML = '<section class="wall">\n' + gigs.map(([id, name, at, where, price]) => `  <a href="/gig"><b class="poster ${id}">${name}</b><span>${at}<small>${where}</small></span><span>${price}</span></a>`).join('\n') + '\n</section>'
  },
}
export const STYLES: Record<'night' | 'wall', string> = {
  night: `
.night{background:#15110f;color:#f7eee2;font-family:"Instrument Sans",sans-serif}.night header{padding:24px 56px 10px;border:0}.night .logo{font:400 30px Newsreader,serif;letter-spacing:-.03em;color:inherit}.night nav{color:#cfc2b2}.night nav [aria-current]{color:inherit}
.night .hero{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:24px;padding:18px 56px 34px;background:none;text-align:left}.night h1{max-width:none;margin:0;padding:0;font:400 118px/.88 Newsreader,serif;letter-spacing:-.055em;color:inherit;background:none}.night h1 em{color:#ff8a3c}
.days{display:flex;flex-wrap:wrap;gap:8px}.days button{min-height:48px;padding:10px 20px;border-radius:99px;background:none;color:inherit;box-shadow:inset 0 0 0 1px #75655a;font:500 17px "Instrument Sans",sans-serif}.days [aria-pressed]{background:#f7eee2;color:#15110f;font-weight:600}
.night .cards{padding:0 56px 50px;gap:20px}.night .cards div{border-color:#3a302a;background:#1e1916;box-shadow:none}.night .cards i{background:#332a24}.night .cards p{color:#cfc2b2}
@media(max-width:640px){.night header{padding:18px 18px 6px}.night .logo{font-size:25px}.night .hero{padding:18px 18px 24px}.night h1{font-size:82px}.night .cards{padding:0 18px 32px}.days button{padding:10px 15px;font-size:16px}}
`,
  wall: `
.wall{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;padding:0 56px 48px}.wall a{display:grid;grid-template-columns:1fr auto;gap:14px 10px;font-size:18px;font-weight:600}.wall small{display:block;font-size:17px;font-weight:400;color:#cfc2b2}
.poster{grid-column:1/-1;height:440px;padding:24px;border-radius:10px;font:700 50px/.9 Bahnschrift,"Arial Narrow",sans-serif;font-stretch:75%;letter-spacing:-.02em;box-shadow:0 30px 60px -20px #000}
.harbour{color:#fff3d9;background:radial-gradient(circle at 50% 118%,#ffd36b 0 24%,#ff8a3c 24.5% 38%,#f0503a 38.5% 53%,#b52b52 53.5% 69%,#5d1f5c 69.5% 85%,#2c1747 85.5%)}
.moth{color:#e9ff5a;background:linear-gradient(#10231c 30%,transparent 30%),repeating-radial-gradient(ellipse at 50% 66%,#e9ff5a 0 9px,#10231c 9.5px 24px)}
.ada{color:#16233f;background:radial-gradient(circle at 68% 60%,#ff5b45 0 26%,transparent 26.4%),radial-gradient(circle at 34% 78%,#1c4fd8 0 32%,transparent 32.4%),#f3e6d0}
.tin{color:#fff;background:conic-gradient(from 210deg at 42% 100%,#0f7a68 0 8%,#ffc7dc 8% 13%,#0f7a68 13% 19%,#ffc7dc 19% 25%,#0f7a68 25% 45.5%,#ffc7dc 45.5% 54%,#0f7a68 54%)}
@media(max-width:1000px){.wall{grid-template-columns:repeat(2,1fr)}}@media(max-width:640px){.wall{gap:18px 12px;padding:0 18px 32px}.wall a{font-size:16px;gap:10px 6px}.wall small{font-size:15px}.poster{height:230px;padding:14px;font-size:27px}}
`,
}
