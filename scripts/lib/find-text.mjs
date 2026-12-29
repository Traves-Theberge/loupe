// Loupe — where in the project an element is written, when the framework doesn't say: by its id,
// its words, its classes, or the id of what it is in. A quick look at the source, never more than a second.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SKIP = /^(node_modules|\..*|dist|build|out|coverage|vendor|target|__pycache__|venv|env|site-packages|obj|bench|tests?|__tests__|docs)$/i
const SOURCE = /\.(html?|[cm]?[jt]sx?|vue|svelte|astro|php|erb|twig|liquid|hbs|ejs|py|rb|go|rs|cs|cshtml|razor|blade\.php|md|mdx|json|ya?ml)$/i

export function findText(project, { text = '', id = '', near = '', classes = [], first = [] }) {
  const line = text.split(/ {2}|\n/)[0].trim(), words = line.length >= 4 && line.length <= 90 ? line : ''
  const named = (x) => x && [`id="${x}"`, `id: '${x}'`, `id='${x}'`]
  const wants = [named(id), words && [words], classes.length && [`"${classes.join(' ')}"`, `'${classes.join(' ')}'`], named(near)].filter(Boolean)
  if (!wants.length) return null
  const files = [], end = Date.now() + 1000
  const walk = (dir, depth) => { if (depth > 8 || files.length > 3000 || Date.now() > end) return; let all = []; try { all = readdirSync(dir, { withFileTypes: true }) } catch {} for (const e of all) if (e.isDirectory()) { if (!SKIP.test(e.name)) walk(join(dir, e.name), depth + 1) } else if (SOURCE.test(e.name) && !/lock|\.min\.|CHANGELOG/i.test(e.name)) files.push(join(dir, e.name)) }
  for (const f of first) files.push(join(project, f))
  walk(project, 0)
  const found = wants.map(() => null)
  for (const f of new Set(files)) {
    if (Date.now() > end) break
    let s
    try { if (statSync(f).size > 600000) continue; s = readFileSync(f, 'utf8') } catch { continue }
    wants.forEach((w, i) => { if (found[i]) return; const n = w.map((x) => s.indexOf(x)).filter((x) => x >= 0).sort((a, b) => a - b)[0]; if (n !== undefined) found[i] = { file: relative(project, f).replaceAll('\\', '/'), line: s.slice(0, n).split('\n').length } })
    if (found[0]) break
  }
  return found.find(Boolean) ?? null
}
