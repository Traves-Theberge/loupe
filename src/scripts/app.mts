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
//   node scripts/app.mjs scope <run> [--group <name>]… [--screen <id>]… [--all]
//       Writes the run's scope.md from the list: one line per screen, the first of each group
//       primary. More than 40 screens are reviewed by group: without --group (or --all) it
//       names the groups and stops. The choice, and what it leaves out, goes in run.json → app;
//       coverage.mjs then fails for a chosen screen that wasn't captured. Run again without
//       options it brings scope.md up to date, and keeps ticks, added lines and tasks.
//
// Opening the board: gallery.mjs .loupe --app. Exit 2 on usage.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { args, helpOrUsage, jsonOut, main, requireNode22, usageError, writeJson } from './lib/cdp-connect.mjs'
import type { ParsedArgs } from './lib/cdp-connect.mjs'
import { scopeOf } from './coverage.mjs'
import { reviewsOf } from './lib/app-findings.mjs'
import { DEFAULT_FILE, groupsOf, loadApp, resolveScreens } from './lib/app-list.mjs'
import type { AppScreen, LoadedApp } from './lib/app-list.mjs'

const usage =
  'usage: app.mjs check [project] | list [project] [--group <name>] [--refresh] [--json out.json] | init [project] | scope <run> [--group <name>]… [--screen <id>]… [--all]'
const LONG = 40
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** The list, asked of the page when it was never read (or `refresh`). */
async function current(project: string, refresh = false): Promise<LoadedApp> {
  const app = await loadApp(project)
  return app.screensFrom && !app.errors.length && (refresh || app.pending) ? resolveScreens(project) : app
}

const problems = (app: LoadedApp): void => {
  for (const e of app.errors) console.log(`error    ${e.code}: ${e.message}`)
  for (const w of app.warnings) console.log(`warning  ${w.code}: ${w.message}`)
}

const every = (a: ParsedArgs, name: string): string[] => {
  const out: string[] = []
  for (let v: string | undefined; (v = a.flag(name, undefined)) !== undefined; ) out.push(v)
  return out
}

const line = (s: AppScreen, primary: boolean): string => {
  const words = (t: string): string => t.replace(/\s+/g, ' ').replaceAll('·', '-')
  const url = s.url ?? ''
  return `- [ ] ${s.id} · ${words(s.group)} › ${words(s.name)} · ${url} · cdp nav "${url}"${url.includes('#') ? ', then cdp reload' : ''}${primary ? ' · primary' : ''}`
}

interface ScopeOptions {
  groups: string[]
  ids: string[]
  all: boolean
}

interface RunAppMeta {
  run?: string
  app?: {
    asked?: { groups?: string[]; screens?: string[]; all?: boolean }
    [key: string]: unknown
  }
  [key: string]: unknown
}

async function scope(runDir: string, { groups, ids, all }: ScopeOptions): Promise<void> {
  if (!existsSync(runDir)) usageError(usage, `no run folder at ${runDir}`)
  const project = resolve(runDir, '..', '..', '..')
  const app = await current(project)
  if (app.errors.length) {
    problems(app)
    process.exitCode = 1
    return
  }
  if (app.guessed) {
    usageError(
      usage,
      `there is no .loupe/app.json, only a guess from the routes (${plural(app.screens.length, 'screen')}). Write scope.md from what the live app has, or make the list first: app.mjs init`,
    )
  }
  const file = join(runDir, 'run.json')
  const scopeFile = join(runDir, 'scope.md')
  const run: RunAppMeta = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as RunAppMeta) : {}
  const known = groupsOf(app.screens)
  const names = known.map((g) => g.name)
  if (!groups.length && !ids.length && !all && run.app) {
    ;({ groups = [], screens: ids = [], all = false } = run.app.asked ?? {})
  }
  const strange = [
    ...groups.filter((g) => !names.some((n) => n.toLowerCase() === g.toLowerCase())),
    ...ids.filter((i) => !app.screens.some((s) => s.id === i)),
  ]
  if (strange.length) usageError(usage, `not in the list: ${strange.join(', ')}. Its groups: ${names.join(', ')}`)
  if (!groups.length && !ids.length && !all && app.screens.length > LONG) {
    const seen = reviewsOf(join(project, '.loupe'), app)
    usageError(
      usage,
      `${plural(app.screens.length, 'screen')} is too many for one run. Choose groups with --group, or --all:\n${known
        .map(
          (g) =>
            `  ${g.name}  ${g.screens.length}${g.screens.some((s) => seen.has(s.id)) ? `, ${g.screens.filter((s) => seen.has(s.id)).length} reviewed before` : ''}`,
        )
        .join('\n')}`,
    )
  }
  const wanted = (s: AppScreen): boolean =>
    all ||
    (!groups.length && !ids.length) ||
    groups.some((g) => g.toLowerCase() === s.group.toLowerCase()) ||
    ids.includes(s.id)
  const chosen = app.screens.filter(wanted)
  const left = known.filter((g) => !g.screens.some(wanted)).map((g) => g.name)

  // Up to date, without losing what the reviewer added.
  const had = scopeOf(runDir)
  const keepIds = new Set(chosen.map((s) => s.id))
  const drop = new Set(
    had
      .filter((h) => !h.ticked && !keepIds.has(h.id) && app.screens.some((s) => s.id === h.id))
      .map((h) => h.id),
  )
  const idOf = (l: string): string | undefined => /^\s*[-*]\s*\[[ xX]\]\s*`?([a-z0-9][\w-]*)/.exec(l)?.[1]
  const lines = (
    existsSync(scopeFile) ? readFileSync(scopeFile, 'utf8').trimEnd() : `# Scope — ${run.run ?? ''}`.trimEnd()
  )
    .split('\n')
    .filter((l) => {
      const id = idOf(l)
      return !(id && drop.has(id)) && !/^Left out: /.test(l)
    })
  const firsts = new Set(groupsOf(chosen).map((g) => g.screens[0].id))
  const there = new Set(had.map((h) => h.id))
  const fresh = chosen.filter((s) => !there.has(s.id)).map((s) => line(s, firsts.has(s.id)))
  const last = lines.findLastIndex((l) => Boolean(idOf(l)))
  const rest = app.screens.length - chosen.length
  lines.splice(
    last < 0 ? 1 : last + 1,
    0,
    ...fresh,
    ...(rest
      ? [`Left out: ${rest} of the app's ${app.screens.length} screens${left.length ? ` (${left.join(', ')})` : ''}`]
      : []),
  )
  writeFileSync(scopeFile, lines.join('\n') + '\n')
  writeJson(file, {
    ...run,
    app: {
      listed: app.screens.length,
      chosen: chosen.length,
      groups: groupsOf(chosen).map((g) => g.name),
      left,
      asked: { groups, screens: ids, all },
    },
    updated: new Date().toISOString(),
  })
  console.log(
    `scope.md: ${plural(chosen.length, 'screen')} from ${app.file}, ${fresh.length} added${rest ? `; ${rest} left out${left.length ? ` (${left.join(', ')})` : ''}` : ''}\nNext: check which are primary, add the menus and dialogs a click opens, and write ## Tasks.`,
  )
}

await main(async () => {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const out = jsonOut(a)
  const refresh = a.has('refresh')
  const all = a.has('all')
  const groups = every(a, 'group')
  const ids = every(a, 'screen')
  const group = groups[0] ?? ''
  const [what, dir] = a.argv
  if (what === 'scope') {
    if (!dir) usageError(usage)
    return scope(resolve(dir), { groups, ids, all })
  }
  const project = resolve(dir ?? '.')
  if (!existsSync(project)) usageError(usage, `no such folder: ${project}`)

  if (what === 'check' || what === 'list') {
    const app = await current(project, refresh)
    problems(app)
    if (app.errors.length) {
      process.exitCode = 1
      return
    }
    const matchedGroups = groupsOf(app.screens).filter(
      (g) => !group || g.name.toLowerCase() === group.toLowerCase(),
    )
    if (group && !matchedGroups.length) {
      usageError(usage, `no group called "${group}" — ${groupsOf(app.screens).map((g) => g.name).join(', ')}`)
    }
    if (out) {
      writeJson(out, {
        name: app.name,
        url: app.url,
        from: app.from,
        screens: matchedGroups.flatMap((g) => g.screens),
      })
    }
    if (what === 'list') {
      for (const s of matchedGroups.flatMap((g) => g.screens)) {
        console.log(`${s.id}\t${s.group}\t${s.name}\t${s.url ?? ''}`)
      }
    }
    console.log(
      `${app.name}: ${plural(matchedGroups.reduce((n, g) => n + g.screens.length, 0), 'screen')} in ${plural(matchedGroups.length, 'group')}${app.guessed ? ' — guessed from the routes; write .loupe/app.json (app.mjs init) to say what the app really has' : ''}`,
    )
  } else if (what === 'init') {
    const app = await loadApp(project)
    if (app.from === 'app.json') {
      usageError(usage, `${app.file} is already there — change it by hand, then run: app.mjs check`)
    }
    writeJson(join(project, DEFAULT_FILE), {
      name: app.name,
      url: app.url,
      watch: ['src', 'app', 'pages', 'public'].filter((d) => existsSync(join(project, d))),
      screens: app.screens.map(({ group: g, title: name, path }) => ({ group: g, name, path, files: [] })),
      playbook: [],
      journeys: [],
      checks: [],
    })
    console.log(
      `wrote ${DEFAULT_FILE} with ${plural(app.screens.length, 'screen')} from the routes.\nNext: name and group them as people know them, add the states each has (empty, loading, error, many), then set "app": "${DEFAULT_FILE}" in .loupe/profile.json and run: app.mjs check`,
    )
  } else {
    usageError(usage)
  }
})
