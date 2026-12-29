// Loupe — the design system as the app draws it, at /system in the gallery (lib/system.mjs measures it).
import { statSync } from 'node:fs'
import { join } from 'node:path'
import type { BookPageEntry } from './book.mjs'
import { aimsOf } from './system-aims.mjs'
import type { SystemAim } from './system-aims.mjs'
import { pictureFile, readChanges, readFound } from './system.mjs'
import type { SystemComponentVariant } from './system.mjs'

export interface SystemPageHelpers {
  esc: (v: unknown) => string
  pngSize: (file: string | null) => { w: number; h: number } | null
}

const CSS = `.sys section{margin-top:56px}.sys section>h2{margin-bottom:20px}.sys ul,.sys ol{list-style:none;margin:0;padding:0}
.sys small{display:block;color:var(--mute);font-size:12.5px;overflow-wrap:anywhere}
.sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:20px 16px}.sw i{display:block;height:72px;border-radius:var(--r3);box-shadow:inset 0 0 0 1px var(--frame);margin-bottom:8px}.sw b{font-weight:500;font-size:13.5px;overflow-wrap:anywhere}
.ty li{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:24px;align-items:center;padding:14px 0;border-bottom:1px solid var(--line)}.ty span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ty small b{display:block;font-weight:500;color:var(--fg)}
.sp{display:flex;flex-wrap:wrap;align-items:flex-end;gap:16px 20px}.sp i{display:block;background:var(--accent);opacity:.75;border-radius:2px;corner-shape:round;margin-bottom:6px}.sp li{font-size:13px}
.co{display:flex;flex-wrap:wrap;gap:20px 28px}.co i{display:block;width:84px;height:64px;background:var(--surface);border:1px solid var(--field);margin-bottom:8px;corner-shape:round}.co small{max-width:180px}
.parts>li{display:grid;grid-template-columns:220px minmax(0,1fr);gap:16px 32px;padding:24px 0;border-top:1px solid var(--line)}.parts h3{font-size:16px;color:var(--fg);margin:0}.looks{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}.looks li{max-width:min(100%,420px)}
.looks img{display:block;max-width:100%;max-height:220px;width:auto;height:auto;border-radius:var(--r1);box-shadow:0 0 0 1px var(--frame);margin-bottom:6px}
.parts details{margin-top:12px;font-size:13px;color:var(--mute)}.parts summary{cursor:pointer;padding:4px 0}.parts details a{display:inline-block;padding:3px 0;margin-right:16px}
.ch li{padding:14px 0;border-top:1px solid var(--line);font-size:14px;overflow-wrap:anywhere}.ch p{margin:4px 0 0}
.aims li{display:flex;justify-content:space-between;gap:24px;padding:14px 0;border-top:1px solid var(--line)}.aims b{font-weight:600;font-size:14.5px}.aims p{margin:2px 0;overflow-wrap:anywhere}.aims i{display:inline-block;width:14px;height:14px;margin-right:6px;vertical-align:-2px;border-radius:4px;box-shadow:inset 0 0 0 1px var(--frame)}.aims .st{flex:none;display:flex;align-items:center;gap:8px;font-size:13px;color:var(--mute)}
.sys button{min-height:36px;padding:6px 14px;border:1px solid var(--line2);border-radius:var(--r2);background:var(--surface);color:var(--fg);font:500 13.5px var(--sans);cursor:pointer}.sys button:hover{border-color:var(--edge)}.sys button.yes{background:var(--cta);border-color:var(--cta);color:var(--cta-fg)}
.say{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px;margin-top:20px}.say label{flex:1 1 180px;font-size:13px;color:var(--mute)}.say label+label{flex-grow:2}.say input{display:block;width:100%;min-height:36px;margin-top:4px;padding:6px 10px;border:1px solid var(--edge);border-radius:var(--r1);background:var(--surface);color:var(--fg);font:14px var(--sans)}.sys section>details{margin-top:16px;font-size:14px}.sys summary{cursor:pointer}
@media(max-width:640px){.aims li{flex-direction:column;gap:8px}.parts>li{grid-template-columns:minmax(0,1fr)}.ty li{grid-template-columns:minmax(0,1fr);gap:4px}}`

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** Changes when the system was measured anew, or something was drawn or decided. */
export const systemStamp = (root: string): string =>
  [
    ['system', 'found.json'],
    ['system', 'aims.json'],
    ['system', 'drawn.json'],
    ['book', 'plan.json'],
  ]
    .map((p) => {
      try {
        return Math.round(statSync(join(root, ...p)).mtimeMs)
      } catch {
        return 0
      }
    })
    .join('.')

const STATE: Record<string, string> = {
  proposed: 'Proposed',
  decided: 'Decided',
  drawn: 'Drawn',
  'in the app': 'In the app',
}

const chip = (v: string | undefined): string =>
  /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v ?? '') ? `<i style="background:${v}"></i>` : ''

/** Where it is going: what research proposes, what is drawn, what was decided, and what of that arrived. */
function aimsHtml(
  all: SystemAim[],
  names: Map<string, string>,
  esc: (v: unknown) => string,
  book: boolean,
): string {
  const row = (a: SystemAim): string =>
    `<li><div><b>${esc(a.what)}</b><p>${a.was ? `${chip(a.was)}${esc(a.was)} <span class="mute">to</span> ` : ''}${chip(a.to)}${esc(a.to)}</p><small>${esc([a.from === 'research' ? 'From research' : a.from === 'user' ? 'You said so' : '', a.why].filter(Boolean).join('. '))}${/^https?:\/\//.test(a.source ?? '') ? ` <a href="${esc(a.source)}" target="_blank" rel="noopener noreferrer">Source</a>` : a.source ? ` (${esc(a.source)})` : ''}${a.pages ? ` ${a.pages.slice(0, 6).map((id) => `<a href="/book#page=${encodeURIComponent(id)}">${esc(names.get(id) ?? id)}</a>`).join(', ')}` : ''}</small></div>
<span class="st">${book && a.state === 'proposed' ? `<button type="button" class="yes" data-aim='{"agree":"${esc(a.id)}"}'>Agree</button><button type="button" data-aim='{"drop":"${esc(a.id)}"}'>No</button>` : `${STATE[a.state] ?? a.state}${book && a.state === 'decided' && !a.pages ? `<button type="button" data-aim='{"drop":"${esc(a.id)}"}'>Take back</button>` : ''}`}</span></li>`
  const of = (...s: string[]): SystemAim[] => all.filter((a) => s.includes(a.state))
  const next = [...of('proposed'), ...of('decided'), ...of('drawn')]
  const came = of('in the app').slice(-40).reverse()
  const waits = of('decided').filter((a) => !a.pages && !(a.kind === 'rule' && a.asked)).length
  const say = book
    ? `<form class="say"><label>What<input name="what" placeholder="Buttons" required maxlength="120"></label><label>How it should be<input name="to" placeholder="Fully round, one colour" required maxlength="600"></label><button type="submit">Decide</button></form>${waits ? `<p><button type="button" class="yes" data-aim='{"ask":true}'>Apply ${waits === 1 ? 'the decision' : `${waits} decisions`}</button></p>` : ''}<p class="told mute" role="status"></p>`
    : ''
  if (!next.length && !came.length && !book) return ''
  const js = book
    ? `<script>(()=>{const told=document.querySelector('.told'),post=async(b)=>{const r=await(window.sidecar?.fetch?.bind(window.sidecar)??fetch)('/book/aim',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});if(!r.ok){told.textContent='That was not saved: '+await r.text();return null}return r.json()};document.querySelector('.say').onsubmit=async(e)=>{e.preventDefault();const f=e.target,d=await post({add:{what:f.what.value,to:f.to.value}});if(d){sessionStorage.setItem('loupe-y',String(scrollY));location.reload()}};for(const b of document.querySelectorAll('[data-aim]'))b.onclick=async()=>{const a=JSON.parse(b.dataset.aim);b.disabled=true;const d=await post(a);if(!d){b.disabled=false;return}if(a.ask){told.textContent=d.via==='next'?'Your agent gets it with your next message.':'Sent to your agent.';return}sessionStorage.setItem('loupe-y',String(scrollY));location.reload()}})()</script>`
    : ''
  return `<section><h2>Where it is going</h2>${next.length ? `<ul class="aims">${next.map(row).join('')}</ul>` : ''}${say}${came.length ? `<details><summary>${plural(came.length, 'decision')} in the app</summary><ul class="aims">${came.map(row).join('')}</ul></details>` : ''}${js}</section>`
}

/** The body of the page; `book`: the booklet's pages. `pngSize` reads a picture's; `esc` makes text safe: all of this comes from the app. */
export function systemPage(
  root: string | null | undefined,
  book: BookPageEntry[],
  { esc, pngSize }: SystemPageHelpers,
): string {
  const f = root ? readFound(root) : null
  const ask = `<script>(()=>{let v=${JSON.stringify(root ? systemStamp(root) : '0')};setInterval(async()=>{try{const t=await(await(window.sidecar?.fetch?.bind(window.sidecar)??fetch)('/system/now',{cache:'no-store'})).text();if(t!==v&&!document.hidden&&!document.querySelector('.say input:focus,.say :not(:placeholder-shown)')){sessionStorage.setItem('loupe-y',String(scrollY));location.reload()}}catch{}},2000)})()</script>`
  const names = new Map(
    book.map((p) => [
      p.id,
      [p.name, ...(p.path ?? [])].filter((x, i, a) => a.indexOf(x) === i).join(' › '),
    ]),
  )
  const going = root ? aimsHtml(aimsOf(root), names, esc, book.length > 0) : ''
  if (!f || !root) {
    return `<style>${CSS}</style><div class="sys"><header><h1>Design system</h1><p class="lede">Nothing is measured yet. Make the booklet first: Loupe measures every page and everything that opens in it, and shows what they are made of here.</p></header>${going}</div>${ask}`
  }

  // Only values that are plainly a colour, a number or a family go into a style.
  const colour = (c: string): string =>
    /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c) || /^(color|oklch|oklab|lab|lch)\([\w\s.%/-]+\)$/.test(c)
      ? c
      : 'transparent'
  const n = (v: unknown): number => Number(v) || 0
  const family = (v: unknown): string => String(v).replace(/[^\w\s-]/g, '')
  const shadow = (v: string): string => (/^[\w\s.,()#%-]+$/.test(v) && !/url/i.test(v) ? v : 'none')
  const where = (x: { uses: number; on: string[] }): string =>
    `${plural(x.uses, 'use')} on ${plural(x.on.length, 'page')}`
  const part = (title: string, inner: string): string =>
    inner ? `<section><h2>${title}</h2>${inner}</section>` : ''
  const sized = (p: string): string => {
    const s = pngSize(pictureFile(root, p))
    return s ? ` width="${s.w}" height="${s.h}"` : ''
  }

  const colours = f.colors.map(
    (c) =>
      `<li><i style="background:${colour(c.value)}"></i><b>${esc(c.token ?? c.value)}</b><small>${c.token ? `${esc(c.value)}<br>` : ''}${esc(Object.keys(c.as).join(', '))}<br>${where(c)}${c.like ? `<br>Almost ${esc(c.like)}` : ''}</small></li>`,
  )
  const type = f.type.map(
    (t) =>
      `<li><span style="font:${n(t.weight)} ${Math.min(n(t.size), 72)}px/1.3 '${family(t.family)}',var(--sans);letter-spacing:${n(t.spacing)}px">${esc(t.sample || t.family)}</span><small><b>${esc(t.family)} ${n(t.size)} px</b>Weight ${n(t.weight)}, line ${esc(t.line)}<br>${where(t)}</small></li>`,
  )
  const spacing = f.spacing.map(
    (s) =>
      `<li><i style="width:${n(s.value)}px;height:${Math.min(n(s.value), 48)}px"></i>${n(s.value)}<small>${plural(s.uses, 'use')}</small></li>`,
  )
  const corners = [
    ...f.radii.map(
      (r) =>
        `<li><i style="border-radius:${r.value === 'full' ? '99px' : `${n(r.value)}px`}"></i>${r.value === 'full' ? 'Fully round' : `${esc(r.value)}${typeof r.value === 'number' ? ' px' : ''}`}<small>${plural(r.uses, 'use')}</small></li>`,
    ),
    ...f.shadows
      .slice(0, 12)
      .map(
        (s) =>
          `<li><i style="border:0;border-radius:10px;box-shadow:${shadow(s.value)}"></i>Shadow<small>${esc(s.value)}</small></li>`,
      ),
  ]
  const parts = f.components.map(
    (c) =>
      `<li><div><h3>${esc(c.name)}</h3><small>${c.variants.length > 1 ? `${c.variants.length} looks, ` : ''}${where(c)}${c.file ? `<br><span class="mono">${esc(c.file)}${c.line ? `:${n(c.line)}` : ''}</span>` : ''}${c.holds.length ? `<br>Holds ${esc(c.holds.join(', '))}` : ''}</small><details><summary>Where it is used</summary>${c.on.map((id) => `<a href="/book#page=${encodeURIComponent(id)}">${esc(names.get(id) ?? id)}</a>`).join('')}</details></div>
<ul class="looks">${c.variants
        .filter((v): v is SystemComponentVariant & { picture: string } => Boolean(v.picture))
        .slice(0, 24)
        .map(
          (v) =>
            `<li><img src="/system/pictures/${esc(v.picture)}" alt="${esc(`${c.name}: ${v.text || 'no words'}`)}" loading="lazy"${sized(v.picture)}><small>${v.disabled ? 'Off, ' : ''}${plural(v.uses, 'use')}</small></li>`,
        )
        .join('')}</ul></li>`,
  )
  const day = (at: string): string => esc(String(at).slice(0, 16).replace('T', ' '))
  const lines = (t: string, xs: string[]): string =>
    xs.length
      ? `<p>${t}: ${xs.slice(0, 20).map(esc).join('; ')}${xs.length > 20 ? ` and ${xs.length - 20} more` : ''}</p>`
      : ''
  const changes = readChanges(root)
    .slice(-30)
    .reverse()
    .map(
      (c) =>
        `<li><small>${day(c.at)}</small>${lines('Changed', c.changed)}${lines('New', c.added)}${lines('Gone', c.gone)}</li>`,
    )
  const list = (cls: string, xs: string[]): string =>
    xs.length ? `<ul class="${cls}">${xs.join('')}</ul>` : ''

  return `<style>${CSS}</style><div class="sys"><header><h1>Design system</h1><p class="lede">Measured on ${plural(f.screens, 'screen')} and everything that opens in them. It follows the app as you change it.</p></header>
${going}${part('Colours', list('sw', colours))}${part('Type', list('ty', type))}${part('Spacing', list('sp', spacing))}${part('Corners and shadows', list('co', corners))}${part('Components', list('parts', parts))}${part('What changed', list('ch', changes))}</div>${ask}`
}
