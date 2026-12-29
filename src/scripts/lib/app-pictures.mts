// Loupe — the pictures screens.mjs took, on one page: every screen and what opens inside it, by
// group, one size at a time. The same page is .loupe/screens/index.html and /app/pictures.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { esc, shell } from '../report.mjs'

export interface PictureInside {
  name: string
  pictures: Record<string, string>
}

export interface PictureScreen {
  id?: string
  group: string
  name: string
  pictures: Record<string, string>
  inside?: PictureInside[]
  notOpened?: { label: string }[]
}

export interface PicturesDoc {
  name?: string
  at: string
  sizes: string[]
  screens: PictureScreen[]
}

export interface PicturesPageOptions {
  base?: string
  nav?: string
  sidecar?: boolean
  board?: ((screen: PictureScreen) => string | null | undefined) | null
}

const STYLE = `<style>
.pics{margin-top:32px}.pics section{margin-top:44px}.pics h2{font-size:24px}.pics h3{font-size:14px;color:var(--fg);margin:22px 0 10px}
.pics .bar{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-size:13px;color:var(--mute)}.pics :is(select,input){font:inherit;color:var(--fg);background:var(--surface);border:1px solid var(--line2);border-radius:var(--r2);padding:5px 11px;min-height:32px}.pics input{width:min(260px,100%)}.pics ::placeholder{color:var(--mute)}
.pics .set{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card)),1fr));gap:18px}.pics figure{margin:0;min-width:0}.pics figure a{display:block;border:1px solid var(--line);border-radius:var(--r3);overflow:hidden;background:var(--sunk);aspect-ratio:var(--shape)}.pics figure a:hover{border-color:var(--mute)}.pics img{display:block;width:100%}
.pics figcaption{margin-top:7px;font-size:13px;overflow-wrap:anywhere}.pics .no{margin:10px 0 0;font-size:13px;color:var(--mute)}.pics [hidden]{display:none!important}
</style>`
const SCRIPT = `<script>(()=>{const box=document.querySelector('.pics'),size=document.getElementById('pic-size'),q=document.getElementById('pic-find'),count=document.getElementById('pic-count');if(!size)return
const draw=()=>{const [w,h]=size.value.split('x').map(Number),words=q.value.toLowerCase().split(/\\s+/).filter(Boolean);box.style.setProperty('--card',w<600?'210px':'320px');box.style.setProperty('--shape',w+'/'+h);let n=0
for(const f of box.querySelectorAll('figure')){const src=f.dataset[('s'+size.value).toLowerCase()];f.hidden=!src||!words.every((x)=>f.dataset.words.includes(x));if(src){f.querySelector('a').href=src;const i=f.querySelector('img');if(i.getAttribute('src')!==src)i.src=src}if(!f.hidden)n++}
for(const s of box.querySelectorAll('.screen,section'))s.hidden=!s.querySelector('figure:not([hidden])');count.textContent=n+(n===1?' picture':' pictures')}
size.onchange=q.oninput=draw;draw()})()</script>`

/** screens.json, or null. */
export const readPictures = (loupe: string): PicturesDoc | null => {
  try {
    const d = JSON.parse(readFileSync(join(loupe, 'screens', 'screens.json'), 'utf8')) as PicturesDoc
    return Array.isArray(d?.screens) ? d : null
  } catch {
    return null
  }
}

export const pictureFiles = (doc: PicturesDoc): Set<string> =>
  new Set(
    doc.screens.flatMap((s) =>
      [s.pictures, ...(s.inside ?? []).map((i) => i.pictures)].flatMap((p) => Object.values(p ?? {})),
    ),
  )

export function picturesPage(
  doc: PicturesDoc | null | undefined,
  { base = '', nav = '', sidecar = false, board = null }: PicturesPageOptions = {},
): string {
  const wrap = (body: string, name = ''): string =>
    shell(`Pictures${name ? `, ${name}` : ''}`, `${STYLE}<header><h1>Pictures</h1></header>${body}`, {
      crumb: name ? (board ? `<a href="/app">${esc(name)}</a>` : `<span>${esc(name)}</span>`) : '',
      nav,
      sidecar,
      tail: SCRIPT,
    })
  if (!doc?.screens.length) {
    return wrap('<p class="empty">No pictures yet. Ask Claude for “a picture of every screen”.</p>')
  }
  const src = (f: string): string => base + f.split('/').map(encodeURIComponent).join('/')
  const card = (s: PictureScreen, name: string, pictures: Record<string, string>): string =>
    `<figure data-words="${esc(`${s.group} ${s.name} ${name}`.toLowerCase())}"${Object.entries(pictures)
      .map(([z, f]) => ` data-s${esc(z)}="${esc(src(f))}"`)
      .join('')}><a target="_blank" rel="noopener"><img alt="${esc(name === s.name ? s.name : `${s.name}, ${name}`)}" loading="lazy"></a><figcaption>${esc(name)}</figcaption></figure>`
  const groups = new Map<string, PictureScreen[]>()
  for (const s of doc.screens) {
    const list = groups.get(s.group)
    if (list) list.push(s)
    else groups.set(s.group, [s])
  }
  const day = new Date(doc.at).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
  return wrap(
    `<div class="pics"><div class="bar"><input id="pic-find" type="search" placeholder="Find a screen" aria-label="Find a screen"><select id="pic-size" aria-label="Size">${doc.sizes.map((z) => `<option value="${esc(z)}">${esc(z.replace('x', ' × '))}</option>`).join('')}</select><span id="pic-count" role="status"></span><span>Taken ${esc(day)}</span></div>
${[...groups]
  .map(
    ([name, list]) =>
      `<section><h2>${esc(name)}</h2>${list
        .map((s) => {
          const href = board?.(s)
          return `<div class="screen"><h3>${href ? `<a href="${esc(href)}">${esc(s.name)}</a>` : esc(s.name)}</h3><div class="set">${card(s, s.name, s.pictures)}${(s.inside ?? []).map((i) => card(s, i.name, i.pictures)).join('')}</div>${s.notOpened?.length ? `<p class="no">Not opened, as it could change something: ${esc(s.notOpened.map((x) => x.label).join(', '))}</p>` : ''}</div>`
        })
        .join('')}</section>`,
  )
  .join('')}</div>`,
    doc.name,
  )
}
