#!/usr/bin/env node
// Standards: every WCAG 2.2 A and AA requirement has a check, a finding names what it rests on, the
// scan finds what it says it does, and Lighthouse and IBM Equal Access join in where installed.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cdp, freePort } from '../scripts/lib/quiet-tab.mjs'
import { WCAG, checkFor, standardOf } from '../scripts/lib/standards.mjs'
import { installed, merge, readLighthouse } from '../scripts/checkers.mjs'

interface A11yDoc {
  media: unknown[]
  structure: unknown
  fields: unknown[]
}

interface CheckersDoc {
  lighthouse: {
    mobile: { scores: { accessibility: number } }
    desktop: unknown
  }
  found: Array<{ sc: string | null; selector: string; tools: string[] }>
}

const root = join(import.meta.dirname, '..')
const dir = mkdtempSync(join(tmpdir(), 'loupe-standards-'))
let n = 0,
  failed = 0
const check = (name: string, ok: unknown, more: unknown = ''): void => {
  n++
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`}`)
}
const node = (
  script: string,
  a: Array<string | number>,
  env: Record<string, string> = {},
): Promise<{ code: number | null; out: string }> =>
  new Promise((done) => {
    const p = spawn(process.execPath, [join(root, 'scripts', script), ...a.map(String)], {
      cwd: dir,
      env: { ...process.env, ...env },
    })
    let out = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', (d: Buffer | string) => (out += String(d)))
    p.on('close', (code) => done({ code, out }))
  })

check(
  'WCAG 2.2 has 55 A and AA requirements, and each has a check',
  Object.keys(WCAG).length === 55 && Object.keys(WCAG).every(checkFor),
  Object.keys(WCAG).filter((x) => !checkFor(x)),
)
check(
  'a finding names its standard',
  standardOf({ evidence: { rubric: 'A1' } })?.name === 'WCAG 1.4.3' &&
    standardOf({ evidence: { rubric: 'A6', source: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html' } })?.name ===
      'WCAG 2.4.3' &&
    standardOf({ evidence: { rubric: 'I17', source: 'https://www.nngroup.com/articles/recognition-and-recall/' } })?.name ===
      'Nielsen Norman Group',
)
check('and nothing where it is Loupe’s own judgement', standardOf({ evidence: { rubric: 'L2', measured: '28 vs 16' } }) === null)
const two = merge([
  { tool: 'Lighthouse', rule: 'image-alt', sc: '1.1.1', selector: 'img', severity: 'high', size: 'mobile' },
  { tool: 'IBM Equal Access', rule: 'img_alt_valid', sc: '1.1.1', selector: 'img', size: '1440x900' },
] as Parameters<typeof merge>[0])
check(
  'what both tools see is one problem',
  two.length === 1 && two[0].tools.length === 2 && two[0].rubric === 'A4' && two[0].severity === 'high',
  two,
)
const l = readLighthouse({
  categories: { accessibility: { score: 0.5, auditRefs: [{ id: 'image-alt' }, { id: 'fine' }] } },
  audits: {
    fine: { id: 'fine', score: 1 },
    'image-alt': {
      id: 'image-alt',
      score: 0,
      scoreDisplayMode: 'binary',
      title: 'No alt',
      details: {
        debugData: { impact: 'critical', tags: ['wcag2a', 'wcag111'] },
        items: [{ node: { selector: 'img', snippet: '<img>' } }],
      },
    },
  },
} as unknown as Parameters<typeof readLighthouse>[0])
check(
  'a Lighthouse report is read',
  l.scores.accessibility === 50 && l.found.length === 1 && l.found[0].sc === '1.1.1' && l.found[0].severity === 'high',
  l,
)

const server = createServer((_q, r) => {
  r.setHeader('content-type', 'text/html')
  r.end(
    '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,maximum-scale=1"></head><body><main><h1>Sample</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="60" height="60"><video src="/none.mp4" width="200" height="100" autoplay controls></video><video src="/none.mp4" width="200" height="100" muted autoplay></video><form><label>Email <input type="email" name="email"></label><label>Phone <input type="tel" autocomplete="tel"></label></form><p style="color:#bbb">Too faint to read</p></main></body></html>',
  )
})
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
const port = await freePort()
const run = join(dir, 'run')
mkdirSync(run)
writeFileSync(join(run, 'run.json'), '{}')
try {
  await cdp(port, 'launch', url, '--headless')
  await new Promise((r) => setTimeout(r, 800))
  await node('cdp.mjs', ['a11y', join(run, 'a11y-home.json'), '--port', port])
  const a = JSON.parse(readFileSync(join(run, 'a11y-home.json'), 'utf8')) as A11yDoc
  const says = JSON.stringify([a.media, a.structure])
  check(
    'the scan finds a video without captions, and sound that starts by itself, once each',
    a.media.length === 2 && /no captions/.test(says) && /starts by itself/.test(says),
    a.media,
  )
  check(
    'and blocked zoom, a missing title, and a personal field that can’t fill itself in',
    /zooming is blocked/.test(says) && /no title/.test(says) && a.fields.length === 1,
    [a.structure, a.fields],
  )
  const none = await node('checkers.mjs', [run, 'home', '--port', port], { LOUPE_TOOLS: join(dir, 'none') })
  check('without the two tools it says so, and fetches nothing', none.code === 3 && /Ask the user/.test(none.out), none)
  if (installed()) {
    const r = await node('checkers.mjs', [run, 'home', '--port', port])
    const f = r.code ? null : (JSON.parse(readFileSync(join(run, 'checkers-home.json'), 'utf8')) as CheckersDoc)
    check(
      'both look at the page, at both sizes',
      f && f.lighthouse.mobile.scores.accessibility < 100 && f.lighthouse.desktop && f.found.some((x) => x.tools.includes('IBM Equal Access')),
      r,
    )
    check(
      'the picture without a description is found by both, once',
      f?.found.filter((x) => x.sc === '1.1.1' && /img/.test(x.selector)).length === 1 &&
        f.found.find((x) => x.sc === '1.1.1')!.tools.length === 2,
      f?.found,
    )
    check('and faint text too', f?.found.some((x) => x.sc === '1.4.3'), f?.found)
  } else console.log('     Lighthouse and IBM Equal Access are not installed: their part was left out')
} finally {
  await cdp(port, 'close').catch(() => {})
  server.close()
  await new Promise((r) => setTimeout(r, 300))
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  } catch {}
}
console.log(`\n${n - failed} of ${n} checks passed`)
process.exit(failed ? 1 : 0)
