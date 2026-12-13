export type FrameProposal =
  | { kind: 'display'; before: string; after: string }
  | { kind: 'action'; target: string; action: string }
  | { kind: 'question'; question: string }

function label(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 240 && !/[\u0000-\u001f\u007f]/.test(value)
}

export function parseFrameProposal(raw: string): FrameProposal | undefined {
  try {
    const value = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ''))
    if (!value || typeof value !== 'object') return
    const keys = Object.keys(value).length
    if (value.kind === 'question' && keys === 2 && label(value.question)) return value
    if (keys !== 3) return
    if (value.kind === 'display' && label(value.before) && label(value.after) && value.before.trim() !== value.after.trim()) return value
    if (value.kind === 'action' && label(value.target) && label(value.action)) return value
  } catch { return }
}
