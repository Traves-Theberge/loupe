// Loupe — put copied screens into the booklet. A page nobody redrew becomes the new copy; one
// that was redrawn stays, and the new copy waits beside it (fresh/<id>.html) until it is wanted.
// Shared by `book.mjs copy` and the live copying (lib/book-follow.mjs).
import { existsSync, rmSync } from 'node:fs'
import {
  SIZE,
  at,
  followMarks,
  historyOf,
  original,
  readBook,
  readMarks,
  readPage,
  savePage,
  trackedOn,
  write,
} from './book.mjs'
import type { AppScreen, LoadedApp } from './app-list.mjs'
import { copyPage } from './book-copy.mjs'
import type { CopyPageResult } from './book-copy.mjs'
import type { QuietTab } from './quiet-tab.mjs'
import { onItsWay } from './book-plan.mjs'
import { keepLook, pictures, refreshSystem } from './system.mjs'
import { settleAims } from './system-aims.mjs'

export type { AppScreen }

export interface BookPageEntry {
  id: string
  screen: string
  name: string
  of?: string
  path?: string[]
  short?: string
  group?: string
  title?: string
  state?: string
  theme?: string
  url?: string | null
  files?: string[]
}

export interface VisitInside {
  path: string[]
  copy: CopyPageResult
}

export interface VisitResult {
  copy: CopyPageResult
  inside: VisitInside[]
}

export interface TakeInOptions {
  again?: boolean
  flat?: boolean
}

export interface TakeInResult {
  pages: BookPageEntry[]
  changed: string[]
  stayed: string[]
  system: unknown
}

export const slug = (t: string): string =>
  t
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'part'

/** The `copy` rule for quiet-tab's visit(). */
export const copier = (
  root: string,
  seen: Map<string, string | null> = new Map(),
): ((t: QuietTab) => Promise<CopyPageResult>) => {
  const put = (kind: 'styles' | 'assets', name: string, body: string | Buffer): void => {
    const f = at(root, kind, name)
    if (!existsSync(f)) write(f, body)
  }
  return (t: QuietTab) =>
    copyPage(t, {
      put,
      seen,
      track: trackedOn(root),
      made: (lookData, take) => pictures(root, lookData, take),
    })
}

/** `got`: screen id → what visit() found. Answers { pages, changed: [ids], stayed: [ids], system }. */
export function takeIn(
  root: string,
  app: Pick<LoadedApp, 'name' | 'screens'>,
  chosen: AppScreen[],
  got: Map<string, VisitResult>,
  { again = false, flat = false }: TakeInOptions = {},
): TakeInResult {
  const book = readBook(root)
  const old: BookPageEntry[] = book?.pages ?? []
  const fresh = new Map<string, BookPageEntry[]>()
  const changed: string[] = []
  const stayed: string[] = []

  const add = (page: BookPageEntry, c: CopyPageResult): BookPageEntry => {
    if (c.look) keepLook(root, page, c.look) // the app as it is, whatever was drawn on the page
    const known = old.some((p) => p.id === page.id)
    const beside = at(root, 'fresh', `${page.id}.html`)
    if (known && !again && (historyOf(root, page.id).changed || onItsWay(root, page.id))) {
      stayed.push(page.id)
      if (c.html === original(root, page.id)) {
        rmSync(beside, { force: true })
      } else if (c.html !== readPage(root, page.id) || onItsWay(root, page.id)) {
        write(beside, c.html)
        write(at(root, 'fresh', `${page.id}.json`), c.known)
      }
      return page
    }
    rmSync(beside, { force: true })
    if (c.html !== readPage(root, page.id)) {
      savePage(root, page.id, c.html, 'copy')
      write(at(root, 'known', `${page.id}.json`), c.known)
      followMarks(root, page.id, c.found)
      changed.push(page.id)
    }
    return page
  }

  for (const s of chosen) {
    const v = got.get(s.id)
    if (!v) continue
    const own = {
      group: s.group,
      title: s.title,
      state: s.state,
      theme: s.theme,
      url: s.url,
      files: s.files,
    }
    const list: BookPageEntry[] = [
      add({ id: slug(s.id), screen: s.id, name: s.name, ...own }, v.copy),
    ]
    for (const i of v.inside) {
      let id = `${slug(s.id)}--${i.path.map(slug).join('--')}`
      for (let n = 2; list.some((p) => p.id === id); n++) {
        id = `${id.replace(/-\d+$/, '')}-${n}`
      }
      list.push(
        add(
          {
            id,
            screen: s.id,
            of: slug(s.id),
            path: i.path,
            name: `${s.name}, ${i.path.join(', ')}`,
            short: i.path.join(', '),
            ...own,
          },
          i.copy,
        ),
      )
    }
    fresh.set(s.id, list)
  }

  // What was drawn on, or marked, stays although the app no longer opens it.
  const order = [...new Set([...app.screens.map((s) => s.id), ...old.map((p) => p.screen)])]
  const marked = new Set<string>(readMarks(root).marks.map((m: { page: string }) => m.page))
  // So does a screen that left the app's list, or was renamed in it.
  const listed = new Set(app.screens.map((s) => s.id))
  const mine = (p: BookPageEntry): boolean => marked.has(p.id) || historyOf(root, p.id).changed
  const pages = order.flatMap((id) => {
    const now = fresh.get(id)
    const was = old.filter((p) => p.screen === id && (listed.has(id) || !listed.size || mine(p)))
    return now
      ? [...now, ...was.filter((p) => !now.some((n) => n.id === p.id) && (flat || mine(p)))]
      : was
  })

  if (!book || book.name !== app.name || JSON.stringify(pages) !== JSON.stringify(old)) {
    write(at(root, 'book.json'), {
      name: app.name,
      at: new Date().toISOString(),
      size: SIZE,
      pages,
    })
  }
  if (!existsSync(at(root, 'theme.css'))) {
    write(
      at(root, 'theme.css'),
      '/* Loaded last on every page of the booklet: a change here is a change everywhere. */\n',
    )
  }
  const system = refreshSystem(root, new Set(pages.map((p) => p.id)))
  settleAims(root)
  return { pages, changed, stayed, system }
}
