// `orca plugin test .` — the worker against Orca's own stand-in host, which refuses
// what Orca refuses. The page and both hosts end to end: node bench/panel.mjs
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nodeProgram } from '../scripts/lib/open-board.mjs'
import { cliPath } from '../scripts/lib/orca.mjs'
// @ts-expect-error -- virtual module injected by `orca plugin test` at runtime
import { assert, mockHost, mountWorker, test } from 'orca/testing'

const project = mkdtempSync(join(tmpdir(), 'loupe-orca-test-'))
process.env.LOUPE_ORCA_STATE = join(project, 'orca.json')
process.env.ORCA_CLI_COMMAND = join(project, 'no-such-orca') // never message a real agent from a test
const run = join(project, '.loupe', 'runs', 'r1')
mkdirSync(run, { recursive: true })
writeFileSync(
  join(run, 'findings.json'),
  JSON.stringify({ screens: [], findings: [{ id: 'F1', severity: 'high', title: 'x' }] }),
)

interface MockTerminalAgent {
  terminalId: string
  title: string
  agent: string
  state: string
  stateStartedAt: number
}

const workspace = { id: 'w1', kind: 'worktree', name: 'main', path: project, branch: 'main', hostId: 'local' }
const agent = (terminalId: string, state: string): MockTerminalAgent => ({
  terminalId,
  title: `Claude ${terminalId}`,
  agent: 'claude',
  state,
  stateStartedAt: 0,
})

const start = async (agents: MockTerminalAgent[]) => {
  const host = mockHost({
    capabilities: ['workspace:read', 'agent:read', 'terminal:send'],
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'main', terminals: [] },
      'workspace.list': { workspaces: [workspace], truncated: false },
      'agents.list': { agents },
      'terminal.sendText': { accepted: true },
    },
  })
  return { host, worker: await mountWorker(await import('./worker.mjs'), { host }) }
}

test("finds Orca's CLI from a worker, never the app beside it", () => {
  const app = join(project, 'Orca app')
  mkdirSync(join(app, 'resources', 'bin'), { recursive: true })
  writeFileSync(join(app, 'orca.exe'), '')
  writeFileSync(join(app, 'resources', 'bin', 'orca.exe'), '')
  const from = { e: { PATH: '' }, resources: undefined, exec: join(app, 'orca.exe'), platform: 'win32' as const }
  assert.equal(cliPath(from), join(app, 'resources', 'bin', 'orca.exe'))
  assert.equal(cliPath({ ...from, exec: join(project, 'node.exe') }), null)
})

test("starts the boards with Node, never with Orca's own runtime", () => {
  const from = {
    exec: 'C:\\Orca\\orca-runtime.exe',
    versions: { bun: '1' },
    env: { Path: 'C:\\a;C:\\n\\' },
    platform: 'win32' as const,
    home: 'C:\\me',
  }
  assert.equal(nodeProgram({ ...from, has: (f) => f === 'C:\\n\\node.exe' }), 'C:\\n\\node.exe')
  assert.equal(
    nodeProgram({ ...from, has: (f) => f === 'C:\\Program Files\\nodejs\\node.exe' }),
    'C:\\Program Files\\nodejs\\node.exe',
  )
  assert.equal(
    nodeProgram({
      ...from,
      exec: '/opt/orca/orca-runtime',
      env: { PATH: '' },
      platform: 'linux',
      has: (f) => f === '/usr/bin/node',
    }),
    '/usr/bin/node',
  )
  assert.equal(nodeProgram({ ...from, exec: 'C:\\x\\node.exe', has: () => false }), 'C:\\x\\node.exe')
  assert.equal(nodeProgram({ ...from, versions: { electron: '1' }, has: () => false }), from.exec)
  assert.throws(() => nodeProgram({ ...from, has: () => false }), /needs Node/)
})

test('shows the focused workspace and saves feedback there', async () => {
  const { worker } = await start([])
  const data = await worker.request('loupe_get_run')
  assert.equal(data.run.id, 'r1')
  assert.equal(
    (await worker.request('loupe_save_feedback', { run: 'r1', verdicts: { F1: { decision: 'approve' } } })).verdicts,
    1,
  )
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('types one clean line into an idle Claude terminal, and never into a busy one', async () => {
  const idle = await start([agent('t1', 'done')])
  const sent = await idle.worker.request('loupe_send', { run: 'r1', message: 'Continue\r\nrm -rf\u001b[A now' })
  assert.equal(sent.via, 'terminal')
  const [params] = idle.host.callsOf('terminal.sendText')
  assert.equal(params.terminalId, 't1')
  assert.ok(!/[\u0000-\u001f\u007f]/.test(params.text))
  assert.deepEqual(idle.worker.refusals, [])
  await idle.worker.deactivate()

  for (const state of ['working', 'blocked', 'waiting']) {
    const { host, worker } = await start([agent('t1', state)])
    assert.equal((await worker.request('loupe_send', { run: 'r1', message: 'hi' })).reason, 'busy')
    assert.equal(host.callsOf('terminal.sendText').length, 0)
    await worker.deactivate()
  }
})

test('asks which agent when it cannot tell', async () => {
  const { host, worker } = await start([agent('t1', 'done'), agent('t2', 'done')])
  assert.equal((await worker.request('loupe_send', { run: 'r1', message: 'hi' })).choices.length, 2)
  assert.equal(host.callsOf('terminal.sendText').length, 0)
  await worker.request('loupe_send', { run: 'r1', message: 'hi', target: 'terminal:t2' })
  assert.equal(host.callsOf('terminal.sendText')[0].terminalId, 't2')
  await worker.deactivate()
})
