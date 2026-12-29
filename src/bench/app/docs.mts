// The instructions agree with the code and with each other: versions, counts, the hidden skill,
// and every place that has to name the board. Files only.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readApp } from '../../scripts/lib/app-list.mjs'
import { root } from './sample.mjs'
import type { BenchContext } from './sample.mjs'

export default async function ({ check }: BenchContext): Promise<void> {
  const read = (p: string): string => readFileSync(join(root, p), 'utf8')
  const version: string = JSON.parse(read('plugin.json')).version
  const mcpServerText = read('scripts/mcp-server.mjs')
  const mcpServerVersion = /name:\s*['"]loupe['"],\s*version:\s*VERSION\b/.test(mcpServerText)
    ? version
    : /name:\s*['"]loupe['"],\s*version:\s*['"]([\d.]+)['"]/.exec(mcpServerText)?.[1]
  const said: Record<string, string | undefined> = {
    'package.json': JSON.parse(read('package.json')).version,
    '.claude-plugin/plugin.json': JSON.parse(read('.claude-plugin/plugin.json')).version,
    'orca-plugin.json': JSON.parse(read('orca-plugin.json')).version,
    'README.md': /badge\/version-([\d.]+)-/.exec(read('README.md'))?.[1],
    'mcp-server.mjs': mcpServerVersion,
    'mcp-app.html': /name:\s*['"]Loupe['"],\s*version:\s*['"]([\d.]+)['"]/.exec(read('assets/mcp-app.html'))?.[1],
    'CHANGELOG.md': /^## (\d[\d.]+)/m.exec(read('CHANGELOG.md'))?.[1],
  }
  check(`every version is ${version}`, Object.values(said).every((v) => v === version), said)

  const skills = readdirSync(join(root, 'skills')), open = skills.filter((s) => /^\d-/.test(s)), hidden = skills.filter((s) => !/^\d-/.test(s))
  const shown = hidden.filter((s) => { const t = read(`skills/${s}/SKILL.md`).split('---')[1] ?? ''; return !/^user-invocable: false$/m.test(t) || !/^disable-slash-command: true$/m.test(t) })
  check('every skill but the five is hidden in all hosts', open.length === 5 && !shown.length, shown)
  const providerLine = 'Provider runtime: follow [docs/providers.md](../../docs/providers.md)'
  const unadapted = skills.filter((s) => {
    const text = read(`skills/${s}/SKILL.md`)
    return !text.includes(providerLine) || text.includes('${CLAUDE_PLUGIN_ROOT}')
  })
  check('every skill uses the shared provider runtime', !unadapted.length, unadapted)
  const providers = read('docs/providers.md')
  for (const host of ['Claude Code', 'GitHub Copilot', 'Google Antigravity']) {
    check(`${host} has provider runtime instructions`, providers.includes(host))
  }
  check('Copilot has a marketplace plugin install path', read('README.md').includes('copilot plugin marketplace add Traves-Theberge/loupe') && read('README.md').includes('copilot plugin install loupe@loupe'))
  check('Copilot sees a legacy-compatible root plugin', JSON.parse(read('plugin.json')).name === 'loupe')
  check('Copilot opens Loupe in the side-panel browser canvas', /Copilot[\s\S]*Browser canvas[\s\S]*side panel/.test(providers))
  check('the booklet opens the Copilot canvas by default', read('skills/book/SKILL.md').includes('Browser canvas in the side panel by default'))
  const counts: [string, number][] = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'README.md', 'rules/AGENTS.md'].flatMap((f) => [...read(f).matchAll(/(?:other (\d+) (?:skills|specialized))|(?:\+ (\d+) hidden)|(?:Hidden \((\d+)\))/g)].map((m): [string, number] => [f, Number(m[1] ?? m[2] ?? m[3])]))
  check(`every count of hidden skills is ${hidden.length}`, counts.length >= 6 && counts.every(([, n]) => n === hidden.length), counts)
  const scripts = readdirSync(join(root, 'scripts')).filter((f) => f.endsWith('.mjs')).length
  const tools: [string, number][] = ['AGENTS.md', 'README.md', 'GEMINI.md'].flatMap((f) => [...read(f).matchAll(/(?:All (\d+) scripts)|(?:(\d+) zero-dependency Node)|(?:(\d+)-script)/g)].map((m): [string, number] => [f, Number(m[1] ?? m[2] ?? m[3])]))
  check(`every count of scripts is ${scripts}`, tools.length >= 3 && tools.every(([, n]) => n === scripts), tools)

  const names: Record<string, string[]> = { 'AGENTS.md': ['app.mjs', '--app', '/app', 'bench/app.mjs'], 'rules/AGENTS.md': ['app.mjs', '--app', 'loupe:app', '/app'], 'CLAUDE.md': ['app.mjs', '--app', 'bench/app.mjs'], 'GEMINI.md': ['app.mjs', '--app'], 'README.md': ['app.mjs', '--app', '.loupe/app.json', 'bench/app.mjs'],
    'docs/pipeline.md': ['app.mjs', '.loupe/app.json', 'screensFrom', '/app/playbook', '`app`', 'app scope <run>', 'in-scope', 'loupe:app'], 'templates/loupe.json': ['"app"'],
    'skills/look/SKILL.md': ['loupe:app'], 'skills/stage-discover/SKILL.md': ['app.mjs', 'scope <run>', '--group'], 'skills/stage-review/SKILL.md': ['in-scope'], 'skills/stage-onboard/SKILL.md': ['.loupe/app.json', 'app.mjs'], 'skills/gallery/SKILL.md': ['--app'],
    'skills/app/SKILL.md': ['show me the whole app', 'where do I change this', '--app', 'app.mjs', '.loupe/app.json'] }
  const absent = Object.entries(names).flatMap(([f, xs]) => { const t = read(f); return xs.filter((x) => !t.includes(x)).map((x) => `${f}: ${x}`) })
  check('every place that has to name the board does', !absent.length, absent)
  const own = readApp(root), served = read('bench/own-ui.mjs')
  const unknown = own.screens.map((s) => /[?&]state=(\w+)/.exec(s.url ?? '')?.[1]).filter((s): s is string => Boolean(s) && !new RegExp(`^\\s+${s}:\\s*\\{`, 'm').test(served))
  check('Loupe’s own list is right, and every state in it is served', !own.errors.length && own.screens.length > 20 && !unknown.length, { errors: own.errors, unknown })
  check('the template is still JSON', !!JSON.parse(read('templates/loupe.json')).app)
  check('Loupe names no project of its owner', !/raven ?post/i.test(['bench/app', 'scripts', 'scripts/lib', 'skills/app'].flatMap((d) => readdirSync(join(root, d), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => (e.name === 'docs.mjs' ? '' : read(join(d, e.name))))).join('') + read('README.md') + read('CHANGELOG.md') + read('docs/pipeline.md')))
}
