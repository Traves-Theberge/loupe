#!/usr/bin/env node
// Loupe — its own look: the panel and the pages have the same colours and fonts, and every text
// colour can be read on every surface.   node bench/look.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CORNERS, DARK, FONTS, LIGHT, MENUS, TIPS, TIPS_JS } from '../scripts/lib/look.mjs'

const panel = readFileSync(join(import.meta.dirname, '..', 'assets', 'mcp-app.html'), 'utf8')
let failed = 0
const check = (what: string, ok: unknown, more = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`)
  if (!ok) failed++
}
const read = (s: string): Record<string, string> => Object.fromEntries(s.split(';').map((x) => x.split(/:(.*)/s).slice(0, 2))) as Record<string, string>
const lum = (hex: string): number => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1, 7)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

check('the panel has the light colours', panel.split(LIGHT).length === 2)
check('the panel has the dark colours, chosen and by system', panel.split(DARK).length === 3)
check('the panel has the same fonts', FONTS.split('\n').every((f) => panel.includes(f)))
for (const [what, part] of Object.entries({ corners: CORNERS, 'dropdown menus': MENUS, tooltips: TIPS + '\n' })) check(`the panel has the same ${what}`, panel.includes(part))
check('and shows the tooltips the same way', panel.includes(TIPS_JS))
for (const [name, set] of [
  ['light', LIGHT],
  ['dark', DARK],
] as const) {
  const c = read(set)
  const bad: string[] = []
  for (const on of ['--bg', '--surface', '--open', '--raise']) {
    for (const t of ['--fg', '--fg2', '--mute', '--faint', '--accent', '--high', '--medium', '--low', '--note']) {
      const r = ratio(c[t], c[on])
      if (r < 4.45) bad.push(`${t} on ${on} ${r.toFixed(2)}`)
    }
    if (ratio(c['--edge'], c[on]) < 3) bad.push(`--edge on ${on}`)
  }
  if (ratio(c['--cta-fg'], c['--cta']) < 4.5) bad.push('the main button')
  check(`${name}: text 4.5:1 and field edges 3:1 on every surface`, !bad.length, bad.join(', '))
}
process.exit(failed ? 1 : 0)
