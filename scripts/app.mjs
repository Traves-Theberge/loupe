#!/usr/bin/env node
// Loupe — a project's whole app as one list (.loupe/app.json), for the board and the review.
//
//   node scripts/app.mjs check [project]
//       Is app.json right? Prints each problem with its code. Exit 1 while there is one.
//   node scripts/app.mjs list [project] [--group <name>] [--refresh] [--json out.json]
//       Every screen: id, group, name, address. --refresh asks the running page again
//       when the list comes from screensFrom.
//   node scripts/app.mjs init [project]
//       Writes .loupe/app.json from the routes discover.mjs finds, for you to finish.
//       Never overwrites one.
//
// Opening the board: gallery.mjs .loupe --app. Exit 2 on usage.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { args, helpOrUsage, jsonOut, main, requireNode22, usageError, writeJson } from './lib/cdp-connect.mjs'
import { DEFAULT_FILE, groupsOf, loadApp, resolveScreens } from './lib/app-list.mjs'

const usage = 'usage: app.mjs check [project] | list [project] [--group <name>] [--refresh] [--json out.json] | init [project]'
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The list, asked of the page when it was never read (or `refresh`). */
async function current(project, refresh = false) {
  const app = await loadApp(project)
  return app.screensFrom && !app.errors.length && (refresh || app.pending) ? resolveScreens(project) : app
}
const problems = (app) => { for (const e of app.errors) console.log(`error    ${e.code}: ${e.message}`); for (const w of app.warnings) console.log(`warning  ${w.code}: ${w.message}`) }

await main(async () => {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const out = jsonOut(a), refresh = a.has('refresh'), group = a.flag('group', '')
  const [what, dir] = a.argv
  const project = resolve(dir ?? '.')
  if (!existsSync(project)) usageError(usage, `no such folder: ${project}`)

  if (what === 'check' || what === 'list') {
    const app = await current(project, refresh)
    problems(app)
    if (app.errors.length) { process.exitCode = 1; return }
    const groups = groupsOf(app.screens).filter((g) => !group || g.name.toLowerCase() === group.toLowerCase())
    if (group && !groups.length) usageError(usage, `no group called "${group}" — ${groupsOf(app.screens).map((g) => g.name).join(', ')}`)
    if (out) writeJson(out, { name: app.name, url: app.url, from: app.from, screens: groups.flatMap((g) => g.screens) })
    if (what === 'list') for (const s of groups.flatMap((g) => g.screens)) console.log(`${s.id}\t${s.group}\t${s.name}\t${s.url}`)
    console.log(`${app.name}: ${plural(groups.reduce((n, g) => n + g.screens.length, 0), 'screen')} in ${plural(groups.length, 'group')}${app.guessed ? ' — guessed from the routes; write .loupe/app.json (app.mjs init) to say what the app really has' : ''}`)
  } else if (what === 'init') {
    const app = await loadApp(project)
    if (app.from === 'app.json') usageError(usage, `${app.file} is already there — change it by hand, then run: app.mjs check`)
    writeJson(join(project, DEFAULT_FILE), { name: app.name, url: app.url, watch: ['src', 'app', 'pages', 'public'].filter((d) => existsSync(join(project, d))), screens: app.screens.map(({ group, name, path }) => ({ group: app.guessed ? 'Screens' : group, name, path, files: [] })), playbook: [], journeys: [], checks: [] })
    console.log(`wrote ${DEFAULT_FILE} with ${plural(app.screens.length, 'screen')} from the routes.\nNext: name and group them as people know them, add the states each has (empty, loading, error, many), then set "app": "${DEFAULT_FILE}" in .claude/loupe.json and run: app.mjs check`)
  } else usageError(usage)
})
