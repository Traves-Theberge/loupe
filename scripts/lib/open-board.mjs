// Loupe — open the app board (/app in the gallery) from a side panel. Neither panel can hold
// live pages, so the board gets a gallery of its own project, in the user's browser. One that
// already runs is used again. Shared by orca/worker.mjs and scripts/mcp-server.mjs.
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const gallery = fileURLToPath(new URL('../gallery.mjs', import.meta.url))
let n = 0

/** Answers { url } once the board, or with `page: 'book'` the booklet, can be opened; throws a sentence when it can't. */
export async function openBoard(root, { page = 'app', at = '', show = process.env.LOUPE_NO_BROWSER !== '1', timeout = 18000 } = {}) {
  if (!root || basename(root) !== '.loupe' || !existsSync(root)) throw new Error('This project has no .loupe folder')
  const dir = join(tmpdir(), 'loupe'), log = join(dir, `board-${process.pid}-${++n}.log`)
  mkdirSync(dir, { recursive: true })
  // The gallery notes which chat it was started from, for "Send feedback". This one was started from none.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA_/i.test(k)))
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1' // Orca's worker runs on Orca's own program
  const read = () => { try { return readFileSync(log, 'utf8') } catch { return '' } }
  // To a file, not a pipe: the gallery goes on after whoever started it.
  const out = openSync(log, 'w')
  let ended = null
  try {
    const child = spawn(process.execPath, [gallery, root, page === 'book' ? '--book' : '--app', ...(page === 'book' && /^[\w.-]+$/.test(at ?? '') ? ['--at', at] : []), '--standalone', ...(show ? [] : ['--no-open'])], { cwd: dirname(root), env, detached: true, windowsHide: true, stdio: ['ignore', out, out] })
    child.on('error', (e) => { ended = e.message })
    child.on('exit', (code) => { ended ??= `it ended with ${code}` })
    child.unref()
  } finally { closeSync(out) }
  try {
    for (const end = Date.now() + timeout; Date.now() < end;) {
      const url = /app board: (\S+)/.exec(read())?.[1]
      if (url) return { url }
      if (ended) break
      await new Promise((r) => setTimeout(r, 80))
    }
    throw new Error(`The app board did not start: ${read().trim().split('\n').at(-1) || ended || 'no answer yet'}`)
  } finally { try { rmSync(log, { force: true }) } catch { /* Windows: still open in the gallery */ } }
}
