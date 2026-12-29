// Loupe — what the booklet's own check found, .loupe/book/checks.json: page id → { page (hash of
// what was checked), built (which build), at, found, failed, left }. A page is checked once it is
// redrawn and its marks are done, and once more when it is built; lib/book-check.mjs does it.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { at, locked, readPage, write } from './book.mjs'

export interface CheckStandard {
  name: string
  says: string
  url: string
}

export interface CheckFinding {
  id: string
  title: string
  detail: string
  fix: string
  severity: 'high' | 'medium' | 'low'
  selector: string
  size: string
  standard: CheckStandard | null
}

export interface CheckEntry {
  page?: string
  built?: string
  at?: string
  found?: CheckFinding[]
  failed?: string
  left?: string[]
}

export type CheckResult = Omit<CheckEntry, 'at' | 'left'>

export interface PagePathState {
  state: string
  at?: string
}

export const hash = (t: string | null | undefined): string =>
  createHash('sha1')
    .update(t ?? '')
    .digest('hex')
    .slice(0, 12)

export const themeOf = (root: string): string =>
  (readPage(root, 'theme') ?? '').replace(/\/\*[\s\S]*?\*\//g, '').trim()

const LINK = '<link rel="stylesheet" href="/book/theme.css">'

/** A page with what theme.css adds to it written in. */
export const themed = (root: string, html: string): string => {
  const theme = themeOf(root)
  return html.replace(LINK, () =>
    theme ? `<style>${theme.replaceAll('</', '<\\/')}</style>` : '',
  )
}

export const readChecks = (root: string): Record<string, CheckEntry> => {
  try {
    const parsed = JSON.parse(readFileSync(at(root, 'checks.json'), 'utf8')) as {
      pages?: Record<string, CheckEntry>
    }
    return parsed.pages ?? {}
  } catch {
    return {}
  }
}

const withChecks = (root: string, fn: (pages: Record<string, CheckEntry>) => void): void =>
  locked(root, () => {
    const pages = readChecks(root)
    fn(pages)
    write(at(root, 'checks.json'), { pages })
  })

export const looksLike = (root: string, id: string): string =>
  hash(`${readPage(root, id)}${themeOf(root)}`)

export const noteCheck = (root: string, id: string, result: CheckResult): void =>
  withChecks(root, (p) => {
    p[id] = {
      ...(p[id]?.left ? { left: p[id].left } : {}),
      at: new Date().toISOString(),
      ...result,
    }
  })

/** The user leaves one as it is: it isn't brought up again on this page. */
export const leave = (root: string, page: string, id: string): void =>
  withChecks(root, (p) => {
    if (p[page]) {
      p[page].left = [...new Set([...(p[page].left ?? []), id])]
    }
  })

/** What a page was in the app before it was built, until the build is checked. */
export const beforeFile = (root: string, id: string): string =>
  at(root, 'before', `${id}.html`)

/** Pages to check: redrawn or built since they were last checked. `paths` is pathsOf(root). */
export function due(root: string, paths: Record<string, PagePathState>): string[] {
  const was = readChecks(root)
  return Object.keys(paths).filter((id) => {
    const { state, at: built } = paths[id]
    if (state === 'built') {
      return was[id]?.built !== built && existsSync(beforeFile(root, id))
    }
    return (
      ['redrawn', 'themed', 'approved', 'asked', 'building'].includes(state) &&
      was[id]?.page !== looksLike(root, id)
    )
  })
}

export type ActiveCheck = { failed: string } | { found: CheckFinding[] }

/** Page id → { failed } or { found: [...] } for pages that are still as they were checked. */
export function checksNow(root: string): Record<string, ActiveCheck> {
  const all = readChecks(root)
  return Object.fromEntries(
    Object.entries(all)
      .filter(([id, c]) => c.page === looksLike(root, id))
      .map(([id, c]): [string, ActiveCheck] => [
        id,
        c.failed
          ? { failed: c.failed }
          : { found: (c.found ?? []).filter((f) => !c.left?.includes(f.id)) },
      ]),
  )
}
