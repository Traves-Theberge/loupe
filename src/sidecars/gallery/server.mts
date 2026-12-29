#!/usr/bin/env node
// Loupe — Antigravity sidecar UI extension server.
//
// Launched by Antigravity from sidecars/gallery/sidecar.json with
// ANTIGRAVITY_SIDECAR_WEB_PORT set to the loopback port the host proxies into
// the Loupe side pane. Reuses scripts/gallery.mjs directly (zero npm deps).
//
// How it stays synced with the active workspace:
//   - Writes its server info to <tmpdir>/loupe/sidecar.json while running.
//   - Persists the active .loupe root and recent projects in
//     <tmpdir>/loupe/sidecar-state.json.
//   - When any Loupe skill or CLI invokes `node scripts/gallery.mjs .loupe`,
//     gallery.mjs detects this running sidecar and POSTs the workspace's .loupe
//     path to /__root — the side pane switches and live-reloads immediately.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { createGalleryServer, loupeTmpDir, sidecarInfoFile } from '../../scripts/gallery.mjs'

interface SidecarState {
  root: string | null
  recent: string[]
}

interface SidecarInfo {
  name?: string
  url?: string
  port?: number
  pid?: number
  started_at?: string
  root?: string | null
}

const stateFile = join(loupeTmpDir, 'sidecar-state.json')
const MAX_RECENT = 10

const readJson = (p: string): unknown => {
  try {
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch {
    return null
  }
}

const loadState = (): SidecarState => {
  const raw = readJson(stateFile)
  const s = raw && typeof raw === 'object' ? (raw as { root?: unknown; recent?: unknown }) : {}
  const recent = Array.isArray(s.recent)
    ? s.recent
        .filter((p): p is string => typeof p === 'string' && p.length > 0 && existsSync(p))
        .slice(0, MAX_RECENT)
    : []
  const root = typeof s.root === 'string' && s.root.length > 0 ? s.root : (recent[0] ?? null)
  return { root, recent }
}

const state = loadState()

const saveState = (): void => {
  try {
    mkdirSync(loupeTmpDir, { recursive: true })
    writeFileSync(
      stateFile,
      JSON.stringify({ root: state.root, recent: state.recent, updated: new Date().toISOString() }, null, 2),
    )
  } catch {}
}

const writeInfo = (port: number): void => {
  try {
    mkdirSync(loupeTmpDir, { recursive: true })
    writeFileSync(
      sidecarInfoFile,
      JSON.stringify(
        {
          name: 'loupe/gallery',
          url: `http://127.0.0.1:${port}/`,
          port,
          pid: process.pid,
          started_at: new Date().toISOString(),
          root: state.root,
        },
        null,
        2,
      ),
    )
  } catch {}
}

const removeInfo = (): void => {
  try {
    const info = readJson(sidecarInfoFile) as SidecarInfo | null
    if (info?.pid === process.pid) rmSync(sidecarInfoFile, { force: true })
  } catch {}
}

const port = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || process.env.LOUPE_GALLERY_PORT || 0)

let actualPort = port
const server = createGalleryServer({
  root: state.root,
  port,
  sidecar: true,
  getRoot: () => state.root,
  setRoot: (next: string) => {
    const resolved = resolve(next)
    state.root = resolved
    state.recent = [resolved, ...state.recent.filter((p) => p !== resolved)].slice(0, MAX_RECENT)
    saveState()
    if (actualPort) writeInfo(actualPort)
  },
  getRecent: () => state.recent,
})

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    removeInfo()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 500).unref()
  })
}
process.on('exit', removeInfo)

server.on('error', (err: Error) => {
  console.error(`loupe sidecar error: ${err.message}`)
  removeInfo()
  process.exit(1)
})

server.listen(port, '127.0.0.1', () => {
  const addr = server.address() as AddressInfo | null
  actualPort = addr?.port ?? port
  writeInfo(actualPort)
  console.error(`loupe sidecar listening on http://127.0.0.1:${actualPort}/ (root: ${state.root ?? 'none yet'})`)
})
