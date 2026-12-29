// Loupe — shared domain types and small error utilities used across Node scripts,
// the Antigravity MCP server, the Orca worker, and browser client bundles.

export type Severity = 'high' | 'medium' | 'low'

export type Axis =
  | 'layout'
  | 'typography'
  | 'colour'
  | 'responsive'
  | 'intent'
  | 'complexity'
  | 'dead'
  | 'system'
  | 'a11y'

export type FindingStatus = 'open' | 'approved' | 'fixed' | 'declined'

export type MarkKind = 'issue' | 'idea' | 'keep'

export type VerdictDecision = 'approve' | 'deny'

export interface MarkBox {
  x: number
  y: number
  w: number
  h: number
}

export interface UserMark {
  id: string
  screen: string
  viewport: string
  image: string
  box: MarkBox
  kind: MarkKind
  note: string
  at: string
}

export interface Verdict {
  decision: VerdictDecision
  note: string
  at: string
}

export interface FeedbackDoc {
  updated: string | null
  marks: UserMark[]
  verdicts: Record<string, Verdict>
  note?: string
  submittedAt?: string | null
  appliedAt?: string | null
}

export interface SaveFeedbackInput {
  root?: string | null
  run?: string | null
  marks?: unknown[]
  verdicts?: Record<string, unknown>
  note?: string
  submitted?: boolean
  submittedAt?: string | null
  appliedAt?: string | null
}

export interface SaveFeedbackResult {
  ok: true
  run: string
  marks: number
  verdicts: number
  updated: string
  submittedAt: string | null
  appliedAt: string | null
}

export interface FindingStandard {
  code?: string
  name: string
  level?: string
  plain?: string
  url?: string
}

export interface Finding {
  id: string
  screen: string
  viewport?: string
  alsoAt?: string[]
  severity: Severity
  axis: Axis
  rubric?: string
  title: string
  why?: string
  who?: string
  fix?: string
  selector?: string
  component?: string
  status?: FindingStatus
  confidence?: string
  standard?: FindingStandard | null
  [key: string]: unknown
}

export interface ScreenEntry {
  id: string
  name: string
  url?: string
  shots?: Record<string, string>
  [key: string]: unknown
}

export interface FindingsDoc {
  run?: string
  mode?: string
  request?: string
  created?: string
  screens: ScreenEntry[]
  findings: Finding[]
  [key: string]: unknown
}

export interface RunStep {
  id: string
  label?: string
  status?: string
  [key: string]: unknown
}

export interface RunMeta {
  run?: string
  mode?: string
  request?: string
  stage?: string
  created?: string
  updated?: string
  steps?: RunStep[]
  viewports?: {
    desktop?: string
    mobile?: string
    sizes?: string[]
    touch?: boolean
  }
  [key: string]: unknown
}

export interface RunCounts {
  high: number
  medium: number
  low: number
  total: number
}

export interface RunSummary {
  id: string
  request: string
  mode: string
  stage: string
  created: string | null
  counts: RunCounts
  decided: number
  sent: boolean
  feedbackCount: number
}

export interface ImageBox {
  id?: string
  x?: number
  y?: number
  w?: number
  h?: number
  [key: string]: unknown
}

export interface ImagePayload {
  rel: string
  viewport: string
  label: string
  marked: boolean
  clean?: boolean
  path: string
  v?: number
  dataUrl: string | null
  boxes: ImageBox[]
}

export interface ScreenPayload extends ScreenEntry {
  captured?: boolean
  images: ImagePayload[]
}

export interface ReferencePayload {
  slug: string
  name: string
  source: string
  viewports: string[]
  borrow: string[]
  avoid: string[]
  image: { path: string; v?: number; dataUrl: string | null } | null
}

export interface ProjectEntry {
  root: string
  name: string
  runs: number
  active: boolean
}

export interface RunPayload {
  root: string | null
  project: string
  projects: ProjectEntry[]
  runs: RunSummary[]
  run: {
    id: string
    meta: RunMeta
    screens: ScreenPayload[]
    findings: Finding[]
    feedback: FeedbackDoc
    waiting?: boolean
    [key: string]: unknown
  } | null
  refs: ReferencePayload[]
  app?: unknown
  book?: unknown
  version?: string
}

export interface LoupeProfile {
  cdp?: { port?: number; page?: string }
  viewports?: {
    desktop?: string
    mobile?: string
    sizes?: string[]
    touch?: boolean
  }
  safety?: { never?: string[] }
  [key: string]: unknown
}

export interface McpRequest {
  jsonrpc?: string
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
  result?: unknown
}

/** Extract a concise human-readable message from an unknown thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message)
  }
  return String(err)
}
