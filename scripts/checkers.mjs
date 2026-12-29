#!/usr/bin/env node
// Loupe — Lighthouse and IBM Equal Access, as two more pairs of eyes on a screen.
//
//   node scripts/checkers.mjs status
//       Are they installed, and which versions.
//   node scripts/checkers.mjs install
//       Fetches both from npm (about 120 MB), at the versions named below, into ~/.loupe/tools
//       (LOUPE_TOOLS for another place). Loupe never does this by itself: ask the user first.
//   node scripts/checkers.mjs <run-dir> <screen-id> [--only ibm,lighthouse] [--sizes 1440x900,390x844]
//                             [--port N] [--page TEXT]
//       IBM Equal Access looks at the page as it is now, at each size (WCAG 2.2 A and AA).
//       Lighthouse opens the page's address anew in a tab of its own, as a phone and as a
//       desktop: speed, accessibility (axe), good practice and search. It keeps the
//       browser's storage and sends nothing anywhere.
//       Writes <run>/checkers-<screen-id>.json:
//         found[]     what failed: { tools, rule, title, sc, standard, rubric, severity,
//                     selector, snippet, sizes }; the same thing from both is one entry
//         look[]      what a tool only asks a person to look at: { tool, title, sc, count }
//         lighthouse  { mobile, desktop } → { scores, metrics, improve[] }
// Exit 0 whatever it finds; 1 on errors, 2 on usage, 3 when they aren't installed.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAGE_HELPERS, args, captureSizes, connect, emulate, helpOrUsage, loadProfile, main, parseSize, requireNode22, settle, target, usageError, writeJson } from './lib/cdp-connect.mjs'
import { checkFor, wcag } from './lib/standards.mjs'

const usage = 'usage: checkers.mjs status | install | <run-dir> <screen-id> [--only ibm,lighthouse] [--sizes WxH,…] [--port N] [--page TEXT]'
const WANT = { lighthouse: '13.9.1', 'accessibility-checker-engine': '4.0.36' }
const NAMES = { lighthouse: 'Lighthouse', 'accessibility-checker-engine': 'IBM Equal Access' }
export const toolsDir = () => resolve(process.env.LOUPE_TOOLS || join(homedir(), '.loupe', 'tools'))
const inTools = (...p) => join(toolsDir(), 'node_modules', ...p)
const versionOf = (name) => { try { return JSON.parse(readFileSync(inTools(name, 'package.json'), 'utf8')).version } catch { return null } }
export const installed = () => Object.keys(WANT).every(versionOf)

const run = (cmd, a, more = {}) => new Promise((ok, no) => { const p = spawn(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...more }); let said = ''; const end = setTimeout(() => p.kill(), more.ms ?? 120000); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (said += d)); p.on('error', no); p.on('close', (code) => { clearTimeout(end); code ? no(new Error(said.trim().slice(-600) || `it ended with ${code}`)) : ok(said) }) })
async function install() {
  mkdirSync(toolsDir(), { recursive: true })
  const file = join(toolsDir(), 'package.json')
  if (!existsSync(file)) writeFileSync(file, '{ "private": true }\n')
  // Nothing they bring is run while installing. The words are fixed, so a shell (npm.cmd needs one) is safe.
  const words = ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', ...Object.entries(WANT).map(([n, v]) => `${n}@${v}`)]
  await (process.platform === 'win32' ? run(`npm ${words.join(' ')}`, [], { cwd: toolsDir(), shell: true, ms: 600000 }) : run('npm', words, { cwd: toolsDir(), ms: 600000 }))
  status()
}
function status() { for (const [n, v] of Object.entries(WANT)) { const has = versionOf(n); console.log(`${NAMES[n]}: ${has ? `${has}${has === v ? '' : ` (Loupe is tried with ${v})`}` : 'not installed'}`) } }

/** In the page: IBM's engine is there already. Only failures it is sure of are failures. */
async function askIbm() {
  const k = new ace.Checker(), set = k.rulesets.find((r) => r.id === 'WCAG_2_2'), of = {}
  for (const c of set.checkpoints) if (/^A{1,2}$/.test(c.wcagLevel)) for (const r of c.rules ?? []) of[r.id] ??= c.num
  const r = await k.check(document, ['WCAG_2_2']), found = [], look = {}
  for (const x of r.results) {
    if (x.value[1] === 'PASS' || !of[x.ruleId] || /loupe-/.test(x.snippet ?? '')) continue
    if (x.value[0] === 'VIOLATION' && x.value[1] === 'FAIL') {
      let e = null; try { e = document.evaluate(x.path.dom, document, null, 9).singleNodeValue } catch {}
      found.push({ rule: x.ruleId, title: x.message, sc: of[x.ruleId], selector: e ? elementPath(e) : x.path.dom, snippet: (x.snippet ?? '').slice(0, 160) })
    } else { const l = (look[x.ruleId] ??= { title: x.message, sc: of[x.ruleId], count: 0 }); l.count++ }
  }
  return JSON.stringify({ found, look: Object.values(look) })
}

const axeSc = (tags = []) => { for (const t of tags) { const m = /^wcag(\d)(\d)(\d{1,2})$/.exec(t); if (m && wcag(m.slice(1).join('.'))) return m.slice(1).join('.') } return null }
/** What Lighthouse's report says, in the shape of the file. */
export function readLighthouse(l) {
  const refs = (c) => (l.categories[c]?.auditRefs ?? []).map((r) => l.audits[r.id]).filter((a) => a && a.score !== null && a.score < 0.9 && !['informative', 'manual', 'notApplicable', 'error'].includes(a.scoreDisplayMode))
  const found = refs('accessibility').flatMap((a) => { const d = a.details?.debugData ?? {}, sc = axeSc(d.tags), severity = !sc ? 'low' : /critical|serious/.test(d.impact) ? 'high' : d.impact === 'minor' ? 'low' : 'medium'; return (a.details?.items?.length ? a.details.items : [{}]).slice(0, 40).map((i) => ({ rule: a.id, title: a.title, sc, severity, selector: i.node?.selector ?? '', snippet: (i.node?.snippet ?? '').slice(0, 160) })) })
  const m = (id) => l.audits[id]?.displayValue ?? null
  return {
    found,
    scores: Object.fromEntries(Object.entries(l.categories).map(([k, v]) => [k, v.score === null ? null : Math.round(v.score * 100)])),
    metrics: { largestContent: m('largest-contentful-paint'), layoutShift: m('cumulative-layout-shift'), blocking: m('total-blocking-time') },
    improve: ['performance', 'best-practices', 'seo'].flatMap((c) => refs(c).filter((a) => !/^(first-contentful|largest-contentful|cumulative|total-blocking|speed-index|interactive)/.test(a.id)).map((a) => ({ area: c, title: a.title, ...(a.displayValue ? { value: a.displayValue } : {}) }))),
  }
}
const RANK = { high: 3, medium: 2, low: 1 }
/** The same element failing the same requirement is one problem, whoever saw it. */
export function merge(list) {
  const all = new Map()
  for (const f of list) {
    const key = `${f.sc ?? f.rule}|${f.selector || f.rule}`, had = all.get(key)
    if (!had) { all.set(key, { tools: [f.tool], rule: f.rule, title: f.title, sc: f.sc, standard: f.sc ? wcag(f.sc) : null, rubric: f.sc ? checkFor(f.sc) : 'A9', severity: f.severity ?? 'medium', selector: f.selector, snippet: f.snippet, sizes: [f.size] }); continue }
    if (!had.tools.includes(f.tool)) had.tools.push(f.tool)
    if (!had.sizes.includes(f.size)) had.sizes.push(f.size)
    if ((RANK[f.severity] ?? 0) > RANK[had.severity]) had.severity = f.severity
  }
  return [...all.values()].sort((a, b) => RANK[b.severity] - RANK[a.severity])
}

async function check(where, dir, id, only, sizes) {
  if (!installed()) { console.error('Lighthouse and IBM Equal Access are not installed. Ask the user, then: node checkers.mjs install (about 120 MB, once, into ~/.loupe/tools)'); process.exitCode = 3; return }
  const conn = await connect(where), url = await conn.evaluate('location.href'), list = [], look = new Map(), out = { at: new Date().toISOString(), url, versions: Object.fromEntries(Object.keys(WANT).map((n) => [NAMES[n], versionOf(n)])) }
  try {
    if (only.includes('ibm')) {
      const engine = readFileSync(inTools('accessibility-checker-engine', 'ace.js'), 'utf8')
      for (const size of sizes) {
        const held = await emulate(conn, size)
        try {
          await settle(conn, 200, 3000)
          const r = JSON.parse(await conn.evaluate(`(async () => { ${PAGE_HELPERS}\n${engine}\n; return (${askIbm.toString()})() })()`))
          list.push(...r.found.map((f) => ({ ...f, tool: NAMES['accessibility-checker-engine'], size })))
          for (const l of r.look) look.set(l.title, { tool: NAMES['accessibility-checker-engine'], ...l })
        } finally { await held.release().catch(() => {}) }
      }
    }
    if (only.includes('lighthouse')) {
      const tmp = mkdtempSync(join(tmpdir(), 'loupe-lighthouse-')); out.lighthouse = {}
      try {
        // One after the other: side by side they would slow each other down, and speed is measured.
        for (const as of ['mobile', 'desktop']) {
          const file = join(tmp, `${as}.json`)
          await run(process.execPath, [inTools('lighthouse', 'cli', 'index.js'), url, `--port=${where.port}`, '--output=json', `--output-path=${file}`, '--quiet', '--no-enable-error-reporting', '--disable-storage-reset', '--disable-full-page-screenshot', ...(as === 'desktop' ? ['--preset=desktop'] : [])])
          const { found, ...rest } = readLighthouse(JSON.parse(readFileSync(file, 'utf8')))
          const paths = JSON.parse(await conn.evaluate(`(() => { ${PAGE_HELPERS} return JSON.stringify(${JSON.stringify(found.map((f) => f.selector))}.map((s) => { try { const e = document.querySelector(s); return e ? elementPath(e) : s } catch { return s } })) })()`))
          list.push(...found.map((f, i) => ({ ...f, selector: paths[i], tool: 'Lighthouse', size: as })))
          out.lighthouse[as] = rest
        }
      } finally { rmSync(tmp, { recursive: true, force: true }) }
    }
  } finally { conn.close() }
  out.found = merge(list); out.look = [...look.values()]
  writeJson(join(dir, `checkers-${id}.json`), out)
  for (const [as, l] of Object.entries(out.lighthouse ?? {})) console.log(`Lighthouse, ${as}: ${Object.entries(l.scores).map(([k, v]) => `${k} ${v ?? 'none'}`).join(', ')}`)
  console.log(`${out.found.length} failed, ${out.look.length} to look at by eye`)
  for (const f of out.found.slice(0, 20)) console.log(`  ${f.severity} ${f.standard?.name ?? 'good practice'} ${f.title}  ${f.selector}  (${f.tools.join(', ')})`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const profile = loadProfile(), where = target(a, profile), only = a.flag('only', 'ibm,lighthouse').split(','), sizesFlag = a.flag('sizes', ''), [dir, id] = a.argv
  await main(async () => {
    if (dir === 'install' && !id) return install()
    if (dir === 'status' && !id) return status()
    if (!dir || !/^[\w][\w.-]*$/.test(id ?? '')) usageError(usage)
    if (!existsSync(dir)) usageError(usage, `no run folder at ${dir}`)
    if (only.some((o) => !['ibm', 'lighthouse'].includes(o))) usageError(usage, '--only takes ibm, lighthouse or both')
    let run = {}
    try { run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) } catch {}
    const sizes = sizesFlag ? sizesFlag.split(',').map((x) => x.trim()) : [...new Set(captureSizes(profile, run))]
    if (!sizes.every(parseSize)) usageError(usage, '--sizes must be a comma-separated list of WxH')
    await check(where, dir, id, only, sizes)
  })
}
