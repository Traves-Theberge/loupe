// Loupe — watch a few folders of a project: which file changed last, and a stamp that is
// new after each change has settled. A save writes a file several times; that is one change.
import { existsSync, readdirSync, statSync, watch } from 'node:fs'
import { join, relative } from 'node:path'

const SKIP = /(^|[\\/])(node_modules|\.git|\.loupe|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|dist|coverage)([\\/]|$)|[~]$|\.(tmp|swp|log)$|\.tmp\./i
const QUIET = 150, LONGEST = 1000

export function createWatch(project, names) {
  const born = Date.now()
  let n = 0, last = null, timer = null, since = 0
  const open = new Map()
  const settle = (file) => {
    since ||= Date.now()
    last = { file: relative(project, file).replaceAll('\\', '/'), at: Date.now() }
    clearTimeout(timer)
    timer = setTimeout(() => { n++; since = 0 }, Math.max(0, Math.min(QUIET, since + LONGEST - Date.now())))
    timer.unref?.()
  }
  const isFolder = (p) => { try { return statSync(p).isDirectory() } catch { return false } }

  /** Where the system can't watch a whole folder: look at every file's time, now and then. */
  const look = (dir) => {
    const times = new Map()
    const walk = (d, seen) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (SKIP.test(relative(project, p))) continue; if (e.isDirectory()) walk(p, seen); else { try { seen.set(p, statSync(p).mtimeMs) } catch {} } } return seen }
    const first = walk(dir, times)
    let was = first
    const every = setInterval(() => { try { const now = walk(dir, new Map()); for (const [p, t] of now) if (was.get(p) !== t) settle(p); for (const p of was.keys()) if (!now.has(p)) settle(p); was = now } catch {} }, 2000)
    every.unref()
    return { close: () => clearInterval(every) }
  }
  const start = (name) => {
    const at = join(project, name)
    if (!existsSync(at)) return null // not there yet: tried again at the next ask
    const folder = isFolder(at)
    try {
      const w = watch(at, { recursive: folder, persistent: false }, (_, file) => {
        const p = folder ? (file ? join(at, String(file)) : at) : at
        if (!SKIP.test(relative(project, p)) && !isFolder(p)) settle(p)
      })
      w.on('error', () => { w.close(); open.delete(name) })
      return w
    } catch { return folder ? look(at) : null }
  }
  return {
    names: names.join('\n'),
    now() {
      for (const name of names) if (!open.has(name)) { const w = start(name); if (w) open.set(name, w) }
      return { stamp: `${born}:${n}`, changes: n, last }
    },
    close() { clearTimeout(timer); for (const w of open.values()) w.close(); open.clear() },
  }
}
