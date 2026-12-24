#!/usr/bin/env node
// Loupe — Native Antigravity MCP App server (SEP-1865 / stdio JSON-RPC 2.0, zero npm deps).
//
// Exposes:
//   - Resource `ui://loupe/app.html` (MIME `text/html;profile=mcp-app`)
//   - Tool `loupe_open` (aux_pane + global left-sidebar entrypoints, auto-opens side pane)
//   - App-only tools `loupe_get_run`, `loupe_save_feedback`, `loupe_list_projects`
//
// Reads & writes the exact same `.loupe/runs/<id>/` files and `feedback.json` schema
// as `scripts/gallery.mjs` and `scripts/feedback.mjs`.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = resolve(here, '..')
const appHtmlPath = process.env.LOUPE_APP_HTML || join(pluginRoot, 'assets', 'mcp-app.html')

const dataDirArg = process.argv.find((a) => a.startsWith('--data_dir='))?.slice('--data_dir='.length)
const dataDir = dataDirArg ? resolve(dataDirArg) : join(tmpdir(), 'loupe')
const stateFile = join(dataDir, 'mcp-state.json')
const sharedStateFile = join(tmpdir(), 'loupe', 'sidecar-state.json')

const APP_URI = 'ui://loupe/app.html'
const KINDS = ['issue', 'idea', 'keep']
const DECISIONS = ['approve', 'deny']
const MIME_IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }

const readJson = (p) => {
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null }
}

const safeJoin = (base, rel) => {
  let p
  try { p = normalize(join(base, decodeURIComponent(rel))) } catch { return null }
  return p.startsWith(base + sep) || p === base ? p : null
}

const projectName = (rootPath) => {
  if (!rootPath) return ''
  const b = basename(rootPath)
  return b === '.loupe' ? basename(dirname(rootPath)) || rootPath : b
}

function loadState() {
  const s1 = readJson(stateFile) ?? {}
  const s2 = readJson(sharedStateFile) ?? {}
  const mergedRecent = [...(Array.isArray(s1.recent) ? s1.recent : []), ...(Array.isArray(s2.recent) ? s2.recent : [])]
    .filter((p) => typeof p === 'string' && p.length > 0 && existsSync(p))
  const uniqueRecent = [...new Set(mergedRecent)].slice(0, 12)
  const candidates = [s1.root, s2.root, resolve('.loupe'), ...uniqueRecent].filter((p) => typeof p === 'string' && p.length > 0 && existsSync(p))
  return { root: candidates[0] ?? null, recent: uniqueRecent }
}

function saveState(nextRoot) {
  const st = loadState()
  const resolved = resolve(nextRoot)
  const recent = [resolved, ...st.recent.filter((p) => p !== resolved)].slice(0, 12)
  const doc = { root: resolved, recent, updated: new Date().toISOString() }
  for (const f of [stateFile, sharedStateFile]) {
    try {
      mkdirSync(dirname(f), { recursive: true })
      writeFileSync(f, JSON.stringify(doc, null, 2))
    } catch {}
  }
  return doc
}

function listRuns(root) {
  if (!root) return []
  const dir = join(root, 'runs')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const id = d.name
      const runDir = join(dir, id)
      const run = readJson(join(runDir, 'run.json')) ?? {}
      const data = readJson(join(runDir, 'findings.json'))
      const fb = readJson(join(runDir, 'feedback.json'))
      const findings = data?.findings ?? []
      return {
        id,
        request: run.request ?? data?.request ?? id,
        mode: run.mode ?? data?.mode ?? 'audit',
        stage: run.stage ?? (data ? 'summary' : 'review'),
        created: run.created ?? null,
        counts: {
          high: findings.filter((f) => f.severity === 'high').length,
          medium: findings.filter((f) => f.severity === 'medium').length,
          low: findings.filter((f) => f.severity === 'low').length,
          total: findings.length,
        },
        feedbackCount: fb ? Object.keys(fb.verdicts ?? {}).length + (fb.marks?.length ?? 0) : 0,
      }
    })
    .sort((a, b) => b.id.localeCompare(a.id))
}

function imgDataUri(absPath) {
  if (!absPath || !existsSync(absPath)) return null
  try {
    const stat = statSync(absPath)
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) return null
    const mime = MIME_IMG[extname(absPath).toLowerCase()] ?? 'image/png'
    return `data:${mime};base64,${readFileSync(absPath).toString('base64')}`
  } catch {
    return null
  }
}

function getRunPayload(root, runId) {
  const st = loadState()
  const activeRoot = root ? resolve(root) : st.root
  if (root && existsSync(activeRoot)) saveState(activeRoot)
  const runs = listRuns(activeRoot)
  const id = runId && runs.some((r) => r.id === runId) ? runId : runs[0]?.id ?? null

  const projects = [...new Set([activeRoot, ...st.recent].filter((p) => p && existsSync(p)))].map((p) => ({
    root: p,
    name: projectName(p),
    runs: listRuns(p).length,
    active: p === activeRoot,
  }))

  // Load references from .loupe/references/
  const refs = []
  if (activeRoot && existsSync(join(activeRoot, 'references'))) {
    for (const d of readdirSync(join(activeRoot, 'references'), { withFileTypes: true }).filter((x) => x.isDirectory())) {
      const base = join(activeRoot, 'references', d.name)
      const ref = readJson(join(base, 'ref.json')) ?? {}
      const img = readdirSync(base).find((f) => /^(desktop|420x900|1440x900|mobile)\.(png|jpe?g|webp)$/.test(f)) ?? readdirSync(base).find((f) => /\.(png|jpe?g|webp)$/.test(f))
      refs.push({
        slug: d.name,
        name: ref.name ?? d.name,
        source: ref.source ?? '',
        viewports: ref.viewports ?? [],
        borrow: ref.borrow ?? [],
        avoid: ref.avoid ?? [],
        image: img ? imgDataUri(join(base, img)) : null,
      })
    }
  }

  if (!activeRoot || !id) {
    return { root: activeRoot, project: projectName(activeRoot), projects, runs, run: null, refs }
  }

  const runDir = join(activeRoot, 'runs', id)
  const runMeta = readJson(join(runDir, 'run.json')) ?? { run: id, mode: 'audit', request: id, steps: [] }
  const findingsDoc = readJson(join(runDir, 'findings.json')) ?? { run: id, screens: [], findings: [] }
  const fb = readJson(join(runDir, 'feedback.json')) ?? { updated: null, marks: [], verdicts: {}, note: '', submittedAt: null, appliedAt: null }

  const markedDir = join(runDir, 'marked')
  const shotsDir = join(runDir, 'shots')
  const markedFiles = existsSync(markedDir) ? readdirSync(markedDir) : []
  const shotFiles = existsSync(shotsDir) ? readdirSync(shotsDir) : []

  const screens = (findingsDoc.screens ?? []).map((s) => {
    const images = []
    const addImg = (relPath, absPath, viewport, marked) => {
      const dataUrl = imgDataUri(absPath)
      if (!dataUrl) return
      const sidecar = marked ? readJson(absPath.replace(/\.png$/i, '.json')) : null
      const boxes = Array.isArray(sidecar) ? sidecar : Array.isArray(sidecar?.marks) ? sidecar.marks : []
      images.push({ rel: relPath.replaceAll('\\', '/'), viewport: String(viewport || ''), marked, dataUrl, boxes })
    }

    // Prefer marked images; fall back to raw shots
    const foundMarked = markedFiles.filter((f) => f.endsWith('.png') && f.startsWith(`${s.id}-`))
    for (const f of foundMarked) {
      const vw = f.slice(s.id.length + 1, -4)
      addImg(`marked/${f}`, join(markedDir, f), vw, true)
    }
    if (!images.length) {
      for (const [vw, rel] of Object.entries(s.shots ?? {})) {
        const abs = isAbsolute(rel) ? rel : join(runDir, rel)
        addImg(rel, abs, vw, false)
      }
    }
    // Also grab latest after-fix cycle shot if present
    const afterHits = shotFiles.filter((f) => new RegExp(`^${s.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-c(\\d+)-\\d+\\.png$`).test(f)).sort().reverse()
    const afterShot = afterHits[0] ? imgDataUri(join(shotsDir, afterHits[0])) : null

    return { ...s, images, afterShot }
  })

  return {
    root: activeRoot,
    project: projectName(activeRoot),
    projects,
    runs,
    refs,
    run: {
      id,
      meta: runMeta,
      screens,
      findings: findingsDoc.findings ?? [],
      feedback: fb,
    },
  }
}

function saveFeedbackTool({ root, run: runId, marks = [], verdicts = {}, note = '', submitted = false }) {
  const st = loadState()
  const activeRoot = root ? resolve(root) : st.root
  if (!activeRoot) throw new Error('No active .loupe workspace')
  const runs = listRuns(activeRoot)
  const id = runId || runs[0]?.id
  if (!id || !/^[\w.-]+$/.test(id)) throw new Error('Invalid or missing run id')
  const runDir = join(activeRoot, 'runs', id)
  if (!existsSync(runDir)) throw new Error(`Run not found: ${id}`)

  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
  const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString())

  const seen = new Set()
  const outMarks = (Array.isArray(marks) ? marks : []).slice(0, 500).map((m, i) => {
    const mid = text(m.id, 12)
    if (!/^U\d{1,5}$/.test(mid) || seen.has(mid)) throw new Error(`Mark ${i + 1} needs a unique id like U1`)
    seen.add(mid)
    const mnote = text(m.note, 2000).trim()
    if (!mnote) throw new Error(`${mid} needs a note`)
    const kind = KINDS.includes(m.kind) ? m.kind : 'issue'
    const image = text(m.image, 300).replaceAll('\\', '/')
    if (!image || image.startsWith('/') || image.split('/').includes('..') || !safeJoin(runDir, image)) throw new Error(`${mid}: invalid image path`)
    const b = m.box ?? {}
    const box = Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, Math.round(Number(b[k]))]))
    return { id: mid, screen: text(m.screen, 200), viewport: text(String(m.viewport ?? ''), 12), image, box, kind, note: mnote, at: iso(m.at) }
  })

  const outVerdicts = {}
  for (const [fid, v] of Object.entries(verdicts && typeof verdicts === 'object' ? verdicts : {})) {
    if (!/^[\w.-]{1,40}$/.test(fid)) continue
    if (!v || !DECISIONS.includes(v.decision)) continue
    outVerdicts[fid] = { decision: v.decision, note: text(v.note, 2000), at: iso(v.at) }
  }

  const now = new Date().toISOString()
  const existing = readJson(join(runDir, 'feedback.json')) ?? {}
  const doc = { updated: now, marks: outMarks, verdicts: outVerdicts }
  const cleanNote = text(note, 4000).trim()
  if (cleanNote) doc.note = cleanNote
  if (submitted) doc.submittedAt = now
  else if (existing.submittedAt) doc.submittedAt = existing.submittedAt
  if (existing.appliedAt) doc.appliedAt = existing.appliedAt

  const file = join(runDir, 'feedback.json')
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(doc, null, 2))
  renameSync(tmp, file)
  return { ok: true, run: id, marks: outMarks.length, verdicts: Object.keys(outVerdicts).length, updated: now, submittedAt: doc.submittedAt ?? null, appliedAt: doc.appliedAt ?? null }
}

// ---------------------------------------------------------------- JSON-RPC 2.0 stdio server

const TOOLS = [
  {
    name: 'loupe_open',
    title: 'Loupe',
    description: 'Open Loupe\'s interactive Architectural Monochrome visual QA inspector in Antigravity\'s side pane (auto-opens next to chat) or left sidebar. Works with empty {} to open the latest run, or pass { root, run } to focus a workspace/run.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'Optional absolute path to a workspace .loupe directory' },
        run: { type: 'string', description: 'Optional run id to display' },
      },
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Loupe', hideFloatingComposer: true },
          { type: 'global', title: 'Loupe' },
        ],
      },
    },
  },
  {
    name: 'loupe_get_run',
    title: 'Load Loupe run data',
    description: 'App-only tool: loads full screenshots (data URIs), mark sidecars, findings, feedback, and references for a run.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        run: { type: 'string' },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'loupe_save_feedback',
    title: 'Save Loupe feedback',
    description: 'App-only tool: persists verdicts, U1..Un screenshot annotation marks, and general note to <run>/feedback.json.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        run: { type: 'string' },
        marks: { type: 'array' },
        verdicts: { type: 'object' },
        note: { type: 'string' },
        submitted: { type: 'boolean' },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'loupe_list_projects',
    title: 'List Loupe workspaces',
    description: 'App-only tool: lists active and recent .loupe workspaces.',
    inputSchema: { type: 'object', properties: {} },
    _meta: { ui: { visibility: ['app'] } },
  },
]

const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n')
const ok = (id, result) => send({ jsonrpc: '2.0', id, result })
const err = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } })

function handleRequest(req) {
  const { id, method, params = {} } = req
  // Notifications have no id
  if (id === undefined || id === null) return

  try {
    if (method === 'initialize') {
      return ok(id, {
        protocolVersion: params.protocolVersion || '2025-03-26',
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: { name: 'loupe', version: '0.13.0' },
      })
    }
    if (method === 'ping') return ok(id, {})
    if (method === 'resources/list') {
      return ok(id, {
        resources: [
          {
            uri: APP_URI,
            name: 'Loupe Inspector',
            description: 'Interactive visual QA inspector, screenshot annotator, and feedback dock for Loupe.',
            mimeType: 'text/html;profile=mcp-app',
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      })
    }
    if (method === 'resources/read') {
      if (params.uri !== APP_URI) return err(id, -32602, `Unknown resource: ${params.uri}`)
      const html = readFileSync(appHtmlPath, 'utf8')
      return ok(id, {
        contents: [
          {
            uri: APP_URI,
            mimeType: 'text/html;profile=mcp-app',
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      })
    }
    if (method === 'tools/list') {
      return ok(id, { tools: TOOLS })
    }
    if (method === 'tools/call') {
      const { name, arguments: a = {} } = params
      if (name === 'loupe_open') {
        const st = loadState()
        const activeRoot = a.root ? resolve(a.root) : st.root
        if (a.root && existsSync(activeRoot)) saveState(activeRoot)
        const runs = listRuns(activeRoot)
        const runId = a.run && runs.some((r) => r.id === a.run) ? a.run : runs[0]?.id ?? null
        const summary = runId
          ? `Opened Loupe inspector for ${projectName(activeRoot)} · run ${runId} (${runs.length} total runs).`
          : `Opened Loupe inspector (${activeRoot ? projectName(activeRoot) : 'no runs yet'}).`
        return ok(id, {
          content: [{ type: 'text', text: summary }],
          structuredContent: { root: activeRoot, run: runId, project: projectName(activeRoot), runsCount: runs.length },
        })
      }
      if (name === 'loupe_get_run') {
        const payload = getRunPayload(a.root, a.run)
        return ok(id, {
          content: [{ type: 'text', text: `Loaded Loupe data for ${payload.project || 'workspace'}` }],
          structuredContent: payload,
        })
      }
      if (name === 'loupe_save_feedback') {
        const res = saveFeedbackTool(a)
        return ok(id, {
          content: [{ type: 'text', text: `Saved feedback for ${res.run} (${res.verdicts} verdicts, ${res.marks} marks)` }],
          structuredContent: res,
        })
      }
      if (name === 'loupe_list_projects') {
        const st = loadState()
        const projects = [...new Set([st.root, ...st.recent].filter((p) => p && existsSync(p)))].map((p) => ({
          root: p,
          name: projectName(p),
          runs: listRuns(p).length,
          active: p === st.root,
        }))
        return ok(id, {
          content: [{ type: 'text', text: `${projects.length} Loupe workspaces` }],
          structuredContent: { root: st.root, projects },
        })
      }
      return err(id, -32602, `Unknown tool: ${name}`)
    }
    return err(id, -32601, `Method not found: ${method}`)
  } catch (e) {
    return ok(id, {
      isError: true,
      content: [{ type: 'text', text: String(e?.message ?? e) }],
    })
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  const trimmed = line.trim()
  if (!trimmed) return
  try {
    handleRequest(JSON.parse(trimmed))
  } catch (e) {
    process.stderr.write(`loupe-mcp parse error: ${e.message}\n`)
  }
})
