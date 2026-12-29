// Loupe — the sizes a finding holds at: its own `viewport`, any in `alsoAt`,
// or every size when it has no viewport. A size is "390x844" or a bare width.

export interface FindingViewport {
  viewport?: string | number | null
  alsoAt?: (string | number)[] | null
}

export function foundAt(f: FindingViewport, size?: string | number | null): boolean {
  if (!size || !f.viewport) return true
  const width = String(size).split('x')[0]
  return [f.viewport, ...(Array.isArray(f.alsoAt) ? f.alsoAt : [])].some((v) =>
    String(v).includes('x') ? String(v) === String(size) : String(v) === width,
  )
}
