// Loupe — open the app board (/app in the gallery) from a side panel. Neither panel can hold
// live pages, so the board gets a gallery of its own project, in the user's browser. One that
// already runs is used again. Shared by orca/worker.mjs and scripts/mcp-server.mjs.
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const gallery = fileURLToPath(new URL('../gallery.mjs', import.meta.url))
let n = 0

export interface NodeProgramOptions {
  exec?: string
  versions?: Record<string, string | undefined>
  env?: Record<string, string | undefined>
  platform?: NodeJS.Platform | string
  home?: string
  has?: (path: string) => boolean
}

export interface OpenBoardOptions {
  page?: 'app' | 'book'
  at?: string
  show?: boolean
  timeout?: number
}

/** The program that can run a script. Orca's plugin host was Electron, which can; now it is a program of its own, which can't, so Node is looked up. */
export function nodeProgram({
  exec = process.execPath,
  versions = process.versions,
  env = process.env,
  platform = process.platform,
  home = homedir(),
  has = existsSync,
}: NodeProgramOptions = {}): string {
  if (versions.electron || /(^|[\\/])node(\.exe)?$/i.test(exec)) return exec
  const win = platform === 'win32'
  const get = (k: string): string | undefined =>
    Object.entries(env).find(([name]) => (win ? name.toUpperCase() === k : name === k))?.[1]
  const dirs = [
    ...(get('PATH') ?? '')
      .split(win ? ';' : ':')
      .map((d) => d.replace(/^"|"$/g, ''))
      .filter(Boolean),
    ...(win
      ? [
          `${get('PROGRAMFILES') ?? 'C:\\Program Files'}\\nodejs`,
          ...(get('APPDATA') ? [`${get('APPDATA')}\\fnm\\aliases\\default`] : []),
          `${home}\\.volta\\bin`,
        ]
      : [
          '/opt/homebrew/bin',
          '/usr/local/bin',
          '/usr/bin',
          `${home}/.volta/bin`,
          `${home}/.local/share/fnm/aliases/default/bin`,
        ]),
  ]
  const found = dirs.map((d) => d.replace(/[\\/]+$/, '') + (win ? '\\node.exe' : '/node')).find((f) => has(f))
  if (!found) {
    throw new Error(
      'The app board needs Node, and it was not found on this computer. Install it from nodejs.org, then restart Orca',
    )
  }
  return found
}

/** Answers { url } once the board, or with `page: 'book'` the booklet, can be opened; throws a sentence when it can't. */
export async function openBoard(
  root: string | null | undefined,
  { page = 'app', at = '', show = process.env.LOUPE_NO_BROWSER !== '1', timeout = 18000 }: OpenBoardOptions = {},
): Promise<{ url: string }> {
  if (!root || basename(root) !== '.loupe' || !existsSync(root)) {
    throw new Error('This project has no .loupe folder')
  }
  const dir = join(tmpdir(), 'loupe')
  const log = join(dir, `board-${process.pid}-${++n}.log`)
  const program = nodeProgram()
  mkdirSync(dir, { recursive: true })
  // The gallery notes which chat it was started from, for "Send feedback". This one was started from none.
  const env: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^ORCA_/i.test(k)),
  )
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1' // an Orca whose plugins run on Electron
  const read = (): string => {
    try {
      return readFileSync(log, 'utf8')
    } catch {
      return ''
    }
  }
  // To a file, not a pipe: the gallery goes on after whoever started it.
  const out = openSync(log, 'w')
  let ended: string | null = null
  try {
    const child = spawn(
      program,
      [
        gallery,
        root,
        page === 'book' ? '--book' : '--app',
        ...(page === 'book' && /^[\w.-]+$/.test(at ?? '') ? ['--at', at] : []),
        '--standalone',
        ...(show ? [] : ['--no-open']),
      ],
      { cwd: dirname(root), env, detached: true, windowsHide: true, stdio: ['ignore', out, out] },
    )
    child.on('error', (e) => {
      ended = e.message
    })
    child.on('exit', (code) => {
      ended ??= `it ended with ${code}`
    })
    child.unref()
  } finally {
    closeSync(out)
  }
  try {
    for (const end = Date.now() + timeout; Date.now() < end; ) {
      const url = /app board: (\S+)/.exec(read())?.[1]
      if (url) return { url }
      if (ended) break
      await new Promise((r) => setTimeout(r, 80))
    }
    throw new Error(`The app board did not start: ${read().trim().split('\n').at(-1) || ended || 'no answer yet'}`)
  } finally {
    try {
      rmSync(log, { force: true })
    } catch {
      /* Windows: still open in the gallery */
    }
  }
}
