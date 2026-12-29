// The side panel in a stand-in Orca, answered by the real worker — for running Loupe on Loupe.
//
//   node bench/panel-host.mjs <project-with-.loupe> [port]
//
// http://127.0.0.1:<port>/ is Orca's dark theme, /light its light one. The page is read
// from assets/mcp-app.html (or LOUPE_PANEL, to try a copy) on every load, so an edit only needs a reload.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const project = resolve(process.argv[2] ?? '.')
const port = process.argv[3] ?? 4720
process.env.LOUPE_ORCA_STATE = join(project, '.loupe', 'panel-host.json')
const lib = await import('../scripts/lib/orca.mjs')
const { createHandlers } = await import('../orca/worker.mjs')
const h = createHandlers(
  { host: { call: async (m) => (m === 'workspace.readContext' ? { workspaceId: 'w' } : m === 'workspace.list' ? { workspaces: [{ id: 'w', path: project, hostId: 'local' }] } : { agents: [] }) } },
  { ...lib, orcaCli: (async (a: string[]) => (a[1] === 'list' ? { agents: [] } : {})) as typeof lib.orcaCli },
) as unknown as Record<string, (input?: any) => Promise<unknown>>
const dark: Record<string, string> = { background: '#0a0a0a', foreground: '#fafafa', card: '#171717', muted: '#262626', 'muted-foreground': '#a1a1a1', border: 'rgba(255,255,255,.07)', input: 'rgba(255,255,255,.15)', accent: '#404040', primary: '#e5e5e5', 'primary-foreground': '#171717' }
const light: Record<string, string> = { background: '#ffffff', foreground: '#0a0a0a', card: '#fff', muted: '#f5f5f5', 'muted-foreground': '#737373', border: '#e5e5e5', input: '#e5e5e5', accent: '#f5f5f5', primary: '#171717', 'primary-foreground': '#fafafa' }
createServer(async (q, r) => {
  if (q.url === '/rpc') {
    let b = ''
    for await (const c of q) b += c
    const { name, args } = JSON.parse(b) as { name: string; args: Record<string, unknown> | null | undefined }
    try {
      return r.end(JSON.stringify(await h[name](args)))
    } catch (e) {
      r.statusCode = 500
      return r.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
    }
  }
  const isLight = (q.url ?? '').includes('light')
  const t = isLight ? light : dark
  const vars = Object.entries(t)
    .map(([k, v]) => `--orca-${k}:${v}`)
    .join(';')
  const boot = `<script>document.documentElement.classList.add('${isLight ? 'light' : 'dark'}');window.orca={on(){},plugin:{request:async(name,args)=>{const r=await fetch('/rpc',{method:'POST',body:JSON.stringify({name,args})});const d=await r.json();if(!r.ok)throw new Error(d.error);return d}}}</script><style>:root{${vars};--orca-font-sans:system-ui;--orca-font-mono:Consolas,monospace}</style>`
  r.setHeader('content-type', 'text/html; charset=utf-8')
  r.end(readFileSync(process.env.LOUPE_PANEL ?? join(repo, 'assets', 'mcp-app.html'), 'utf8').replace('<head>', () => '<head>' + boot))
}).listen(+port, '127.0.0.1')
console.log(`panel for ${project} on http://127.0.0.1:${port}/ (light theme at /light)`)
