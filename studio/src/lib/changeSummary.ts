import { actionLines } from './actionLines.ts'

export function changeSummary(name: string, before: string | null, current: string | null) {
  if (before === null || current === null) return { kind: before === null ? 'added' as const : 'removed' as const }
  const a = before.split('\n')
  const b = current.split('\n')
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let end = 0
  while (start + end < Math.min(a.length, b.length) && a.at(-1 - end) === b.at(-1 - end)) end++
  if (start + end + 1 === a.length && a.length === b.length) {
    if (name.startsWith('scenes/')) {
      const old = actionLines(before).find(step => step.line === start)
      const next = actionLines(current).find(step => step.line === start)
      if (old?.field && next?.field && old.kind === next.kind &&
        a[start].slice(0, old.field.start) === b[start].slice(0, next.field.start) &&
        a[start].slice(old.field.end) === b[start].slice(next.field.end)) {
        const unit = old.field.type === 'ms' ? ' ms' : ''
        return { kind: 'value' as const, label: old.kind, values: [old.field.value + unit, next.field.value + unit] }
      }
    }
    if (name === 'project.yml') {
      const old = /^([\s\w-]+):\s*(.+)$/.exec(a[start])
      const next = /^([\s\w-]+):\s*(.+)$/.exec(b[start])
      if (old && next && old[1] === next[1]) return { kind: 'setting' as const, label: old[1].trim(), values: [old[2], next[2]] }
    }
  }
  return { kind: 'lines' as const, count: Math.max(a.length, b.length) - start - end }
}
