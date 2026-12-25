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
// Everything it knows about .loupe lives in scripts/lib/app-data.mjs, which Orca's
// plugin worker (orca/worker.mjs) shares.
import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { createStore, getRunPayload, listRuns, projectName, saveFeedback } from './lib/app-data.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const pluginRoot = resolve(here, '..')
const appHtmlPath = process.env.LOUPE_APP_HTML || join(pluginRoot, 'assets', 'mcp-app.html')

const dataDirArg = process.argv.find((a) => a.startsWith('--data_dir='))?.slice('--data_dir='.length)
const dataDir = dataDirArg ? resolve(dataDirArg) : join(tmpdir(), 'loupe')
const { loadState, saveState } = createStore([join(dataDir, 'mcp-state.json'), join(tmpdir(), 'loupe', 'sidecar-state.json')])

const APP_URI = 'ui://loupe/app.html'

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
        serverInfo: { name: 'loupe', version: '0.14.1' },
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
        const st = loadState()
        const activeRoot = a.root ? resolve(a.root) : st.root
        if (a.root && existsSync(activeRoot)) saveState(activeRoot)
        const payload = getRunPayload({ root: activeRoot, run: a.run, recent: st.recent })
        return ok(id, {
          content: [{ type: 'text', text: `Loaded Loupe data for ${payload.project || 'workspace'}` }],
          structuredContent: payload,
        })
      }
      if (name === 'loupe_save_feedback') {
        const res = saveFeedback({ ...a, root: a.root ? resolve(a.root) : loadState().root })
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
