// Loupe — Orca plugin worker. The panel (assets/mcp-app.html) calls these handlers
// with plugin.request, under the same names as the Antigravity MCP App's tools.
//
// Which project it shows: the one the panel asks for, else the focused workspace's — even
// when nothing was reviewed there yet. The last one Loupe ran on only when no workspace
// is focused.
// "Send feedback" goes to the agent session that ran Loupe there: a chat through
// `orca agent send`, a terminal agent by typing into its idle terminal.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  getRunPayload,
  isAwaited,
  isInside,
  projectName,
  readImage,
  rootIn,
  saveFeedback,
  versionOf,
} from '../scripts/lib/app-data.mjs'
import { appSummary } from '../scripts/lib/app-findings.mjs'
import { bookSummary } from '../scripts/lib/book-plan.mjs'
import { openBoard as startBoard } from '../scripts/lib/open-board.mjs'
import type { OpenBoardOptions } from '../scripts/lib/open-board.mjs'
import * as orcaLib from '../scripts/lib/orca.mjs'
import type { SaveFeedbackInput } from '../scripts/lib/types.mjs'

export interface OrcaHost {
  call: (method: string, params?: Record<string, unknown>) => Promise<any>
}

export interface OrcaPanels {
  handle: (name: string, handler: (input: Record<string, unknown> | null | undefined) => Promise<unknown>) => void
}

export interface OrcaWorkerHost {
  host: OrcaHost
  log?: (message: string) => void
}

export interface OrcaContext extends OrcaWorkerHost {
  panels: OrcaPanels
  log: (message: string) => void
}

export interface WorkerDeps {
  orcaCli: typeof orcaLib.orcaCli
  lastRoot: typeof orcaLib.lastRoot
  knownRoots: typeof orcaLib.knownRoots
  sessionFor: typeof orcaLib.sessionFor
  rootKey: typeof orcaLib.rootKey
  openBoard?: (root: string | null | undefined, options?: OpenBoardOptions) => Promise<{ url: string }>
}

interface WorkspaceInfo {
  id: string
  path: string
  hostId?: string
}

interface LocatedRoot {
  root: string | null
  recent: string[]
  all: WorkspaceInfo[]
}

interface ChatAgentRecord {
  kind?: string
  orcaSessionId?: string
  agent: string
  title?: string
  state: string
}

interface TerminalAgentRecord {
  terminalId?: string
  agent: string
  title?: string
  state: string
}

export interface AgentTarget {
  id: string
  agent: string
  title: string
  state: string
}

export type SendResult =
  | { delivered: true; via: 'waiting' }
  | { delivered: true; via: 'chat' | 'terminal'; title: string }
  | { delivered: false; choices: AgentTarget[] }
  | { delivered: false; reason: 'none' }
  | { delivered: false; reason: 'busy'; title: string }

const AGENTS = ['claude', 'antigravity'] // the agents Loupe is a plugin for

/** One line, no control characters: this text may be typed into a terminal. */
const oneLine = (s: unknown): string =>
  String(s ?? '')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 2000)

export function createHandlers(
  orca: OrcaWorkerHost,
  { orcaCli, lastRoot, knownRoots, sessionFor, rootKey, openBoard = startBoard }: WorkerDeps = orcaLib,
) {
  const call = (method: string, params: Record<string, unknown> = {}): Promise<any> =>
    orca.host.call(method, params)

  const workspaces = async (): Promise<WorkspaceInfo[]> => {
    const { workspaces: all } = (await call('workspace.list')) as { workspaces: WorkspaceInfo[] }
    return all.filter((w) => w.path && (!w.hostId || w.hostId === 'local'))
  }

  /** The workspace a .loupe belongs to: the deepest, as worktrees can sit inside their repo. */
  const workspaceOf = (root: string, all: WorkspaceInfo[]): WorkspaceInfo | undefined =>
    all
      .filter((w) => isInside(w.path, root))
      .sort((a, b) => rootKey(b.path).length - rootKey(a.path).length)[0]

  /** The root to show, and every project that has a .loupe. */
  const locate = async (asked?: string | null): Promise<LocatedRoot> => {
    const all = await workspaces().catch((): WorkspaceInfo[] => [])
    const known = [
      ...all.map((w) => join(w.path, '.loupe')),
      ...knownRoots(),
      lastRoot(),
    ].filter((p): p is string => typeof p === 'string' && p.length > 0 && existsSync(p))
    const recent = [...new Map(known.map((p) => [rootKey(p), resolve(p)])).values()]
    if (asked) {
      const root = recent.find((p) => rootKey(p) === rootKey(asked))
      if (!root) throw new Error('That project has no .loupe folder any more')
      return { root, recent, all }
    }
    const ctx = (await call('workspace.readContext').catch(() => null)) as { workspaceId?: string } | null
    if (!ctx?.workspaceId) {
      const last = lastRoot()
      return { root: (last ? recent.find((p) => rootKey(p) === rootKey(last)) : null) ?? null, recent, all }
    }
    const here = all.find((w) => w.id === ctx.workspaceId)
    // A workspace on another machine has no files here; showing some other project would mislead.
    return {
      root: here ? rootIn(here.path, recent.filter((p) => workspaceOf(p, all) === here)) : null,
      recent,
      all,
    }
  }

  /** Agents that could take the feedback, in the workspace that holds `root`. */
  const agentsFor = async (root: string, all: WorkspaceInfo[]): Promise<AgentTarget[]> => {
    const ws = workspaceOf(root, all)
    if (!ws) return []
    const none = (what: string) => (e: unknown): { agents: [] } => {
      const msg = e instanceof Error ? e.message : String(e)
      orca.log?.(`could not list ${what}: ${msg}`)
      return { agents: [] }
    }
    const [listed, open] = await Promise.all([
      orcaCli<{ agents: ChatAgentRecord[] }>(['agent', 'list', '--worktree', `path:${ws.path}`]).catch(none('chats')),
      (call('agents.list', { workspaceId: ws.id }) as Promise<{ agents: TerminalAgentRecord[] }>).catch(
        none('terminal agents'),
      ),
    ])
    const chats: AgentTarget[] = listed.agents
      .filter((a) => a.kind === 'chat' && a.orcaSessionId)
      .map((a) => ({
        id: `chat:${a.orcaSessionId}`,
        agent: a.agent,
        title: a.title || 'Chat',
        state: a.state,
      }))
    const terminals: AgentTarget[] = open.agents
      .filter((a) => a.terminalId)
      .map((a) => ({
        id: `terminal:${a.terminalId}`,
        agent: a.agent,
        title: a.title || 'Terminal',
        state: a.state,
      }))
    return [...chats, ...terminals].filter((a) => AGENTS.includes(a.agent))
  }

  return {
    async loupe_get_run({ root: asked, run }: { root?: string | null; run?: string | null } = {}) {
      const { root, recent } = await locate(asked)
      // Read first: what is written while the review is read must still count as new.
      const version = versionOf(root, run)
      return {
        ...getRunPayload({ root, run, recent, inline: false }),
        app: appSummary(root),
        book: bookSummary(root),
        version,
      }
    },

    async loupe_get_image({
      root: asked,
      path,
      offset,
    }: { root?: string | null; path?: string | null; offset?: number } = {}) {
      const { root } = await locate(asked)
      return readImage({ root, path, offset })
    },

    /** `focused` is the root the panel would show if nothing were picked. */
    async loupe_get_version({ root: asked, run }: { root?: string | null; run?: string | null } = {}) {
      const { root } = await locate(asked)
      return { root, version: versionOf(root, run) }
    },

    /** The whole app in the browser: live, or `page: 'book'` as the booklet, `at` one of its pages. */
    async loupe_open_board({
      root: asked,
      page,
      at,
    }: { root?: string | null; page?: 'app' | 'book'; at?: string } = {}) {
      const { root } = await locate(asked)
      return openBoard(root, { page, at })
    },

    async loupe_save_feedback(input: SaveFeedbackInput = {}) {
      const { root } = await locate(input.root)
      return saveFeedback({ ...input, root })
    },

    /** Tell the agent its feedback is in. Answers { delivered, via } or { choices } or { delivered: false, reason }. */
    async loupe_send({
      root: asked,
      run,
      message,
      target,
    }: { root?: string | null; run?: string | null; message?: string; target?: string } = {}): Promise<SendResult> {
      const { root, all } = await locate(asked)
      if (!root || !run || !/^[\w.-]+$/.test(run) || !existsSync(join(root, 'runs', run))) {
        throw new Error('No such run')
      }
      if (isAwaited(root, run)) return { delivered: true, via: 'waiting' }
      const agents = await agentsFor(root, all)
      const ran = sessionFor(root)
      const pick = target
        ? agents.find((a) => a.id === target)
        : (agents.find(
            (a) =>
              (ran?.chat && a.id === `chat:${ran.chat}`) ||
              (ran?.terminal && a.id === `terminal:${ran.terminal}`),
          ) ?? (agents.length === 1 ? agents[0] : null))
      if (!pick) {
        return agents.length && !target
          ? { delivered: false, choices: agents }
          : { delivered: false, reason: 'none' }
      }

      const text = oneLine(
        `${message} (saved in ${join(root, 'runs', run, 'feedback.json').replaceAll('\\', '/')})`,
      )
      const match = /^(chat|terminal):(.+)$/s.exec(pick.id)
      if (!match) return { delivered: false, reason: 'none' }
      const [, kind, id] = match
      if (kind === 'chat') {
        await orcaCli(['agent', 'send', `orca_session_id:${id}`, text], 20000) // a busy chat queues it
        return { delivered: true, via: 'chat', title: pick.title }
      }
      // Only an idle prompt may be typed into: Enter on a permission question would answer it.
      if (pick.state !== 'done') return { delivered: false, reason: 'busy', title: pick.title }
      const { accepted } = (await call('terminal.sendText', { terminalId: id, text, enter: true })) as {
        accepted?: boolean
      }
      return accepted
        ? { delivered: true, via: 'terminal', title: pick.title }
        : { delivered: false, reason: 'busy', title: pick.title }
    },
  }
}

export default function activate(orca: OrcaContext): void {
  for (const [name, handler] of Object.entries(createHandlers(orca))) {
    orca.panels.handle(name, async (input) => handler((input ?? {}) as any))
  }
  orca.log(`ready${lastRootName()}`)
}

const lastRootName = (): string => {
  const root = orcaLib.lastRoot()
  return root ? ` · last run on ${projectName(root)}` : ''
}
