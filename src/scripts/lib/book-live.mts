// Loupe — keeps the booklet true to the app while someone looks at it. It watches the project's
// files (app.json's `watch`, else the usual folders) and has the pages a change concerns copied
// again, the one on the desk first. A page that was redrawn or built is checked once it has been
// still for a moment (lib/book-check.mjs). A minute after the last look it stops, browser and all.
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readApp } from './app-list.mjs'
import { createWatch } from './app-watch.mjs'
import { readBook, stamps } from './book.mjs'
import { due } from './book-checks.mjs'
import { staleThumbs } from './book-thumbs.mjs'
import { pathsOf } from './book-plan.mjs'
import type { BookPageEntry } from './book-take.mjs'

export interface LiveState {
  busy: boolean
  screen?: string | null
  left?: number
  problem?: string | null
  at?: number
  file?: string
  watching?: boolean
}

export interface LiveWatcher {
  look: (r: string, page: string | null) => LiveState
  stop: () => void
  again: (r: string, page: string | null) => void
}

interface WorkerMessage {
  at?: string
  left?: number
  changed?: string[]
  problem?: string
  done?: boolean
}

interface FileWatcher {
  now: () => { stamp: string; changes: number; last: { file: string; at: number } | null }
  close: () => void
}

const script = fileURLToPath(new URL('./book-follow.mjs', import.meta.url))
const USUAL = ['src', 'app', 'pages', 'components', 'lib', 'public', 'styles']

export function createLive({ idle = 60000 }: { idle?: number } = {}): LiveWatcher {
  let root: string | null = null
  let watch: FileWatcher | null = null
  let changes = 0
  let child: ChildProcess | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let state: LiveState = { busy: false }
  let still = { key: '', at: 0, asked: false }

  const stop = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    watch?.close()
    watch = null
    root = null
    still = { key: '', at: 0, asked: false }
    if (child) {
      const c = child
      child = null
      try {
        c.send({ end: true })
      } catch {
        c.kill()
      }
    }
    state = { busy: false }
  }

  const start = (r: string): void => {
    const app = readApp(dirname(r))
    const names: string[] = app.watch?.length
      ? app.watch
      : USUAL.filter((d) => existsSync(join(dirname(r), d)))
    root = r
    watch = createWatch(dirname(r), names)
    changes = watch.now().changes
  }

  // Detached: Windows would end it with the gallery, before it has closed its browser.
  const worker = (): ChildProcess => {
    if (child) return child
    const isElectron = Boolean((process.versions as Record<string, string | undefined>).electron)
    const c = (child = fork(script, [], {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
      detached: true,
      env: isElectron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
    }))
    c.on('message', (m: WorkerMessage) => {
      if (m.at) state = { ...state, busy: true, screen: m.at, left: m.left, problem: null }
      if (m.changed?.length) state = { ...state, at: Date.now() }
      if (m.problem) state = { ...state, busy: false, problem: m.problem }
      if (m.done) state = { ...state, busy: false, screen: null, left: 0 }
    })
    c.on('exit', () => {
      if (child === c) {
        child = null
        state = { ...state, busy: false }
      }
    })
    c.on('error', () => {})
    c.unref()
    ;(c.channel as { unref?: () => void } | null | undefined)?.unref?.()
    return c
  }

  const ask = (first: string | null, only: string[] | null, saved = true): void => {
    state = { ...state, busy: true, screen: first, problem: null }
    worker().send({ root, first, only, saved })
  }

  /** The booklet asks how things are; `page` is the one on its desk. */
  const look = (r: string, page: string | null): LiveState => {
    if (root !== r) {
      stop()
      start(r)
    }
    if (timer) clearTimeout(timer)
    timer = setTimeout(stop, idle)
    timer.unref?.()

    const now = watch!.now()
    if (now.changes !== changes) {
      changes = now.changes
      const pages: BookPageEntry[] = readBook(r)?.pages ?? []
      const file = now.last?.file
      const own = pages
        .filter((p) => !p.of && file != null && p.files?.includes(file))
        .map((p) => p.screen)
      const first = pages.find((p) => p.id === page)?.screen ?? null
      state = { ...state, file }
      // A file some screens name is theirs; any other may be in all of them.
      if (pages.length) ask(first, own.length ? own : null)
    }

    const s = stamps(r)
    const key = JSON.stringify([s.marks, s.pages])
    if (key !== still.key) {
      still = { key, at: Date.now(), asked: false }
    } else if (!still.asked && Date.now() - still.at > 1500) {
      still.asked = true
      if (due(r, pathsOf(r)).length) worker().send({ root: r, check: true, first: page })
      if (staleThumbs(r, page, s.pages).length) worker().send({ root: r, thumbs: true, first: page })
    }
    return { ...state, watching: true }
  }

  return {
    look,
    stop,
    again: (r: string, page: string | null): void => {
      look(r, page)
      const pages: BookPageEntry[] = readBook(r)?.pages ?? []
      ask(pages.find((p) => p.id === page)?.screen ?? null, null, false)
    },
  }
}
