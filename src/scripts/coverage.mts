#!/usr/bin/env node
// Loupe — did the run look at everything it said it would?
//
//   node scripts/coverage.mjs <run> [--stage review|critique] [--json out.json]
//       Checks the files a stage must leave behind, for every screen in scope.md
//       at every size in run.json, and names each one missing with the command
//       that makes it. Exit 1 while anything is missing — a stage isn't done
//       until this exits 0. The default stage is run.json's own.
//         review    shots and scroll lists at desktop and mobile; fit, tooltips and
//                   controls at every size; every interactive component in every
//                   state at desktop and mobile (components sweep); inventory,
//                   components, styles, health, tells; a11y and stress on primary screens; at
//                   least one user task in scope.md; and when the project lists its whole app
//                   (.loupe/app.json), every listed screen of the groups this run chose
//         critique  review's list, plus: the standard behind each component kind read
//                   and judged (standards.json), a verdict for each size
//                   (screens[].judged), and a marked image wherever findings are —
//                   at desktop and mobile both; every task walked step by step
//                   (walkthrough.json), each "no" with its finding; and impact,
//                   confidence and accept on every finding of Loupe's own
//   node scripts/coverage.mjs skip <run> <item> "<reason>"
//       Record why something can't be done (item: as printed, `*` allowed at the
//       end). Skips are printed every time and belong in the report.
//   Reads files only; no browser. Exit 2 on usage.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_SIZES,
  args,
  captureSizes,
  helpOrUsage,
  jsonOut,
  loadProfile,
  profileSizes,
  requireNode22,
  sizeKey,
  usageError,
  writeJson,
} from './lib/cdp-connect.mjs'
import { readApp } from './lib/app-list.mjs'
import { installed } from './checkers.mjs'
import { foundAt } from './lib/findings.mjs'
import type { LoupeProfile, RunMeta } from './lib/types.mjs'

export interface ScopedScreen {
  id: string
  ticked: boolean
  primary: boolean
}

export interface CoverageItem {
  item: string
  ok: boolean
  how?: string
  skipped?: string
}

export interface CoverageSkipped {
  item: string
  reason: string
}

export interface CoverageAppSummary {
  listed: number
  left: number
}

export interface CoverageResult {
  app?: CoverageAppSummary
  run: string
  stage: string
  total: number
  done: number
  missing: CoverageItem[]
  skipped: CoverageSkipped[]
}

interface SkipEntry {
  item: string
  reason: string
}

const usage = 'usage: coverage.mjs <run> [--stage review|critique] [--json out.json] | skip <run> <item> "<reason>"'

const readJson = <T = any,>(f: string, d: T = null as T): T => {
  try {
    return JSON.parse(readFileSync(f, 'utf8')) as T
  } catch {
    return d
  }
}

// scope.md's checklist: `- [ ] <screen-id> · <name> · <route> · <how to reach> · primary`
export function scopeOf(runDir: string): ScopedScreen[] {
  let text = ''
  try {
    text = readFileSync(join(runDir, 'scope.md'), 'utf8')
  } catch {
    return []
  }
  return [...text.matchAll(/^\s*[-*]\s*\[([ xX])\]\s*`?([a-z0-9][\w-]*)`?\s*(.*)$/gm)].map((m) => ({
    id: m[2],
    ticked: m[1] !== ' ',
    primary: /·\s*primary\b/.test(m[3]),
  }))
}

// UI files changed after the first screenshot was taken: the pictures may show an older screen.
export function staleSince(runDir: string, repo = '.'): string[] {
  const shots = scopeOf(runDir).flatMap((s) => {
    try {
      return [statSync(join(runDir, `inventory-${s.id}.json`)).mtimeMs]
    } catch {
      return []
    }
  })
  if (!shots.length) return []
  let files = ''
  try {
    files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], {
      cwd: repo,
      encoding: 'utf8',
      maxBuffer: 1 << 26,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return []
  }
  const first = Math.min(...shots)
  return files
    .split('\0')
    .filter(
      (f) =>
        /\.(html?|css|scss|sass|less|[cm]?[jt]sx?|vue|svelte|astro)$/i.test(f) &&
        !/(^|\/)(\.loupe|node_modules|bench|tests?|__tests__)\/|\.(test|spec)\./.test(f),
    )
    .filter((f) => {
      try {
        return statSync(join(repo, f)).mtimeMs > first
      } catch {
        return false
      }
    })
}

// scope.md's tasks: `- task: <task-id> · <what the user wants done> · <who> · starts <screen-id>`
export function tasksOf(runDir: string): string[] {
  let text = ''
  try {
    text = readFileSync(join(runDir, 'scope.md'), 'utf8')
  } catch {
    return []
  }
  return [...text.matchAll(/^\s*[-*]\s*task:\s*`?([a-z0-9][\w-]*)`?/gim)].map((m) => m[1])
}

// The four questions of a cognitive walkthrough, asked at every step.
export const STEP_QUESTIONS: readonly string[] = ['tries', 'notices', 'connects', 'progress']

// The project's own list of screens, held against this run's choice of them (run.json → app).
function listed(
  runDir: string,
  run: RunMeta & { app?: { asked?: { groups?: string[]; screens?: string[]; all?: boolean } } },
  inScope: Set<string>,
  add: (item: string, ok: unknown, how: string) => void,
): CoverageAppSummary | null {
  if (run.mode === 'fix' || basename(dirname(resolve(runDir))) !== 'runs') return null
  const app = readApp(resolve(runDir, '..', '..', '..'))
  if (!app.from) return null
  if (app.errors.length || app.pending) {
    add(
      'app-list',
      false,
      app.pending
        ? 'app list --refresh, with the app running: its screens were never read'
        : `app check — ${app.errors[0].message}`,
    )
    return null
  }
  if (!run.app) {
    add('app-list', false, "app scope <run> — take the screens from the app's own list")
    return null
  }
  const { groups = [], screens = [], all = false } = run.app.asked ?? {}
  const chosen = app.screens.filter(
    (s) =>
      all ||
      (!groups.length && !screens.length) ||
      screens.includes(s.id) ||
      groups.some((g) => g.toLowerCase() === s.group.toLowerCase()),
  )
  for (const s of chosen) {
    add(`${s.id}:in-scope`, inScope.has(s.id), 'app scope <run>, then capture what it adds')
  }
  return { listed: app.screens.length, left: app.screens.length - chosen.length }
}

export function coverage(
  runDir: string,
  { stage, profile = {} }: { stage?: string; profile?: LoupeProfile } = {},
): CoverageResult {
  const run = readJson<RunMeta & { app?: { asked?: { groups?: string[]; screens?: string[]; all?: boolean } } }>(
    join(runDir, 'run.json'),
    {},
  )
  const want = String(stage || run.stage || 'review').replace(/^(loupe:)?stage-/, '')
  const judged = !['onboard', 'discover', 'review'].includes(want)
  const [desktop, mobile] = captureSizes(profile, run)
  const capture = [...new Set([desktop, mobile])]
  const sizes = profileSizes(profile, run) ?? DEFAULT_SIZES
  const w = (size: string): string => size.split('x')[0]
  const screens = scopeOf(runDir)
  const items: CoverageItem[] = []
  const add = (item: string, ok: unknown, how: string): void => {
    items.push({ item, ok: !!ok, how })
  }
  const has = (f: string): boolean => existsSync(join(runDir, f))

  if (!screens.length) {
    add(
      'scope',
      false,
      'write scope.md: one "- [ ] <screen-id> · <name> · <route> · <how to reach>" line per screen (stage-discover)',
    )
  }
  const app = listed(runDir, run, new Set(screens.map((s) => s.id)), add)

  // A quick single-defect fix doesn't need every component; everything else does.
  const parts = run.mode !== 'fix'
  for (const s of screens) {
    for (const size of capture) {
      add(`${s.id}:shot:${w(size)}`, has(`shots/${s.id}-${w(size)}.png`), `cdp shot <run>/shots/${s.id}-${w(size)}.png ${size}`)
      add(
        `${s.id}:scroll:${w(size)}`,
        has(`scroll-${s.id}-${w(size)}.json`),
        `scroll --viewport ${size} list --json <run>/scroll-${s.id}-${w(size)}.json`,
      )
    }
    for (const size of sizes) {
      const k = sizeKey(size, sizes)
      if (!capture.includes(size)) {
        add(`${s.id}:shot:${k}`, has(`shots/${s.id}-${k}.png`), `fit sweep <run> ${s.id} --sizes ${size}`)
      }
      add(
        `${s.id}:fit:${k}`,
        ['fit', 'tooltips', 'controls'].every((f) => has(`${f}-${s.id}-${k}.json`)),
        `fit sweep <run> ${s.id} --sizes ${size}`,
      )
    }
    if (parts) {
      for (const size of capture) {
        add(`${s.id}:states:${sizeKey(size, capture)}`, has(`sweep-${s.id}-${sizeKey(size, capture)}.json`), `components sweep <run> ${s.id}`)
      }
    }
    add(`${s.id}:inventory`, has(`inventory-${s.id}.json`), `cdp inventory <run>/inventory-${s.id}.json`)
    add(`${s.id}:components`, has(`components-${s.id}.json`), `components map <run>/components-${s.id}.json --repo .`)
    add(`${s.id}:styles`, has(`styles-${s.id}.json`), `cdp styles <run>/styles-${s.id}.json --tokens .loupe/system.json`)
    add(`${s.id}:health`, has(`health-${s.id}.json`), `health <run>/health-${s.id}.json --reload --seconds 6`)
    if (s.primary || run.mode === 'a11y') add(`${s.id}:a11y`, has(`a11y-${s.id}.json`), `cdp a11y <run>/a11y-${s.id}.json`)
    if (parts) add(`${s.id}:tells`, has(`tells-${s.id}.json`), `tells <run> ${s.id} --viewport ${desktop}`)
    if (parts && s.primary) add(`${s.id}:stress`, has(`stress-${s.id}.json`), `stress <run> ${s.id}`)
    if ((s.primary || run.mode === 'a11y') && parts && installed()) {
      add(`${s.id}:checkers`, has(`checkers-${s.id}.json`), `checkers <run> ${s.id}`)
    }
  }

  const tasks = tasksOf(runDir)
  // Verify repeats the last run's tasks when it has them; a one-defect fix has none.
  if (parts && run.mode !== 'verify' && !tasks.length) {
    add(
      'tasks',
      false,
      'add the user\'s top tasks to scope.md: one "- task: <task-id> · <what they want done> · <who> · starts <screen-id>" line each (stage-discover)',
    )
  }

  if (judged) {
    const doc = readJson<Record<string, any> | null>(join(runDir, 'findings.json'))
    add('findings', doc, 'write findings.json (stage-critique)')
    const compIndex = readJson<Record<string, { kind?: string }>>(join(runDir, 'components.json'), {})
    const met = parts ? [...new Set(Object.values(compIndex).map((e) => e?.kind).filter((k): k is string => Boolean(k)))] : []
    const std: Array<Record<string, any>> = readJson<Record<string, any>>(join(runDir, 'standards.json'), {}).kinds ?? []
    const known = new Set<string>(((doc?.findings ?? []) as Array<{ id: string }>).map((f) => f.id))

    for (const kind of met) {
      const e = std.find((x) => x.kind === kind)
      const read =
        Array.isArray(e?.read) &&
        e.read.some((r: { url?: string; learned?: unknown }) => /^https?:\/\//.test(r?.url ?? '') && String(r?.learned ?? '').trim())
      const bad = ((e?.findings ?? []) as string[]).filter((id) => !known.has(id))
      add(
        `standard:${kind}`,
        read && String(e?.verdict ?? '').trim() && !bad.length,
        !e
          ? 'components standards <run>'
          : !read
            ? `open ${e.sources?.[0]} and record it in standards.json → ${kind}.read as { url, learned }`
            : bad.length
              ? `standards.json → ${kind}.findings names ${bad.join(', ')}, which findings.json doesn't have`
              : `judge the ${kind} against its rules and write standards.json → ${kind}.verdict`,
      )
    }

    const walks: Array<Record<string, any>> = readJson<Record<string, any>>(join(runDir, 'walkthrough.json'), {}).tasks ?? []
    for (const id of parts ? tasks : []) {
      const walk = walks.find((t) => t.id === id)
      const steps: Array<Record<string, any>> = walk?.steps ?? []
      const open = steps.findIndex((st) => STEP_QUESTIONS.some((q) => typeof st?.[q] !== 'boolean'))
      const loose = steps.findIndex((st) => STEP_QUESTIONS.some((q) => st?.[q] === false) && !known.has(st.finding))
      add(
        `task:${id}`,
        steps.length && open < 0 && loose < 0 && String(walk?.verdict ?? '').trim(),
        !steps.length
          ? `walk "${id}" step by step on the live screens and write walkthrough.json → tasks[${id}].steps`
          : open >= 0
            ? `walkthrough.json → ${id}, step ${open + 1}: answer ${STEP_QUESTIONS.join(', ')} with true or false`
            : loose >= 0
              ? `walkthrough.json → ${id}, step ${loose + 1} fails a question: write the finding and name it in "finding"`
              : `walkthrough.json → ${id}: write "verdict", one sentence on whether they get it done`,
      )
    }

    const bare = parts
      ? ((doc?.findings ?? []) as Array<Record<string, any>>)
          .filter((f) => f.source !== 'user' && ['impact', 'confidence', 'accept'].some((k) => !String(f[k] ?? '').trim()))
          .map((f) => f.id as string)
      : []
    if (doc) {
      add(
        'argued',
        !bare.length,
        `findings.json: give ${bare.join(', ')} an impact (who it hurts, doing what), a confidence (measured, observed, judgement) and an accept (how to tell it is fixed)`,
      )
    }

    for (const s of doc ? screens : []) {
      const e = ((doc!.screens ?? []) as Array<Record<string, any>>).find((x) => x.id === s.id)
      add(`${s.id}:listed`, e, `add ${s.id} to findings.json → screens`)
      for (const size of new Set([...sizes, ...capture])) {
        const v = e?.judged?.[size]
        add(
          `${s.id}:judged:${size}`,
          typeof v === 'string' && v.trim().length >= 12,
          `look at ${s.id} at ${size} and write findings.json → screens[${s.id}].judged["${size}"]: one sentence on how well it works there`,
        )
      }
      const mine = ((doc!.findings ?? []) as Array<Record<string, any>>).filter((f) => f.screen === s.id)
      const markSizes = new Set<string>([
        ...capture,
        ...mine
          .flatMap((f) => [f.viewport, ...((f.alsoAt as unknown[]) ?? [])])
          .filter((v): v is string => /^\d+x\d+$/.test(String(v ?? ''))),
      ])
      for (const size of markSizes) {
        const here = mine.filter((f) => f.selector && foundAt(f, size))
        const name = `${s.id}-${sizeKey(size, sizes)}`
        if (here.length) {
          add(
            `${s.id}:marked:${size}`,
            has(`marked/${name}.png`),
            `cdp mark <run>/findings.json ${s.id} <run>/marked/${name}.png ${size} — draws ${here.map((f) => f.id).join(', ')}`,
          )
        }
      }
    }
  }

  const skips = (readJson<SkipEntry[]>(join(runDir, 'skips.json'), []) ?? []).filter(
    (x) => x?.item && String(x.reason ?? '').trim(),
  )
  const skipOf = (item: string): SkipEntry | undefined =>
    skips.find((x) => (x.item.endsWith('*') ? item.startsWith(x.item.slice(0, -1)) : item === x.item))
  for (const it of items) {
    if (!it.ok) {
      const k = skipOf(it.item)
      if (k) {
        it.skipped = k.reason
        delete it.how
      }
    }
  }
  const missing = items.filter((x) => !x.ok && !x.skipped)
  return {
    ...(app ? { app } : {}),
    run: run.run ?? '',
    stage: want,
    total: items.length,
    done: items.filter((x) => x.ok).length,
    missing,
    skipped: items.filter((x) => x.skipped).map(({ item, skipped }) => ({ item, reason: skipped! })),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const stage = a.flag('stage', '')
  const out = jsonOut(a)

  if (a.argv[0] === 'skip') {
    const [, runDir, item, reason] = a.argv
    if (!runDir || !item || !String(reason ?? '').trim()) usageError(usage, 'skip needs <run> <item> "<reason>"')
    if (item === '*') usageError(usage, 'a skip names what it skips — "*" alone would switch the check off')
    if (!existsSync(runDir)) usageError(usage, `no run folder at ${runDir}`)
    const file = join(runDir, 'skips.json')
    const list = (readJson<SkipEntry[]>(file, []) ?? []).filter((x) => x.item !== item)
    writeFileSync(file, JSON.stringify([...list, { item, reason: reason.trim() }], null, 2) + '\n')
    console.log(`skipped ${item} — ${reason.trim()}`)
  } else {
    const [runDir] = a.argv
    if (!runDir) usageError(usage)
    if (!existsSync(runDir)) usageError(usage, `no run folder at ${runDir}`)
    if (stage && !['review', 'critique'].includes(stage)) usageError(usage, '--stage must be review or critique')
    const r = coverage(runDir, { stage, profile: loadProfile() })
    if (out) writeJson(out, r)
    const dir = runDir.replaceAll('\\', '/').replace(/\/$/, '')
    // One line per command: the same command often covers several items.
    const by = new Map<string, string[]>()
    for (const m of r.missing) {
      const how = (m.how ?? '').replaceAll('<run>', dir)
      by.set(how, [...(by.get(how) ?? []), m.item])
    }
    for (const [how, list] of by) console.log(`missing  ${list.join(' ')}\n         → ${how}`)
    const stale = staleSince(runDir)
    if (stale.length) {
      console.log(
        `note     ${stale.length} UI file${stale.length === 1 ? '' : 's'} changed after the first capture (${stale.slice(0, 3).join(', ')}${stale.length > 3 ? '…' : ''}) — if that changes these screens, capture them again`,
      )
    }
    if (r.app?.left) {
      console.log(`note     ${r.app.left} of the app’s ${r.app.listed} screens were left out of this run — say so in the report`)
    }
    for (const s of r.skipped) console.log(`skipped  ${s.item} — ${s.reason}`)
    console.log(
      `${r.missing.length ? 'INCOMPLETE' : 'complete'} — ${r.stage}: ${r.done} of ${r.total} done${r.skipped.length ? `, ${r.skipped.length} skipped with a reason` : ''}${r.missing.length ? `, ${r.missing.length} missing` : ''}`,
    )
    if (r.missing.length) process.exitCode = 1
  }
}
