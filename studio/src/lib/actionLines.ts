export const actions = ['wait', 'click', 'type', 'zoom', 'zoomOut', 'mark', 'spot', 'spotOff', 'point', 'press', 'scroll'] as const
type Action = typeof actions[number]
export interface ActionLine {
  kind: Action
  line: number
  args: string
  field?: { start: number; end: number; value: string; type: 'text' | 'ms' }
}

export function actionLines(code: string): ActionLine[] {
  const lines = code.split('\n')
  const start = lines.findIndex(line => /^\s*async run\(s\)\s*\{\s*$/.test(line))
  if (start < 0 || /\x60|\/\*/.test(code)) return []
  const result: ActionLine[] = []
  for (let line = start + 1; line < lines.length; line++) {
    const raw = lines[line]
    if (/^\s*\},?\s*$/.test(raw)) return result
    if (!raw.trim() || /^\s*(?:\/\/|const \w+ = s\.page\.)/.test(raw)) continue
    const match = /^\s*(?:await )?s\.(\w+)\((.*)\);?\s*$/.exec(raw)
    const kind = actions.find(key => key === match?.[1])
    if (!match || !kind) return []
    const args = match[2]
    const action: ActionLine = { kind, args, line }
    const literal = kind === 'type' && /^\w+,\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*')(?:,\s*\d+)?$/.exec(args)
    if (literal) {
      const token = literal[1]
      const from = raw.indexOf(token)
      if (/[\u0000-\u001f]/.test(token)) return []
      const value: string = token.startsWith('"') ? JSON.parse(token) : token.slice(1, -1)
      action.field = { start: from, end: from + token.length, value, type: 'text' }
    } else if (kind === 'wait' && /^\d+$/.test(args)) {
      const from = raw.indexOf('(') + 1
      action.field = { start: from, end: from + args.length, value: args, type: 'ms' }
    }
    result.push(action)
  }
  return []
}

export function changeAction(code: string, action: ActionLine, value: string) {
  const { field, line } = action
  if (!field || (field.type === 'ms' && !/^\d{1,7}$/.test(value))) return code
  const lines = code.split('\n')
  const token = field.type === 'ms' ? String(Number(value)) : JSON.stringify(value).replaceAll('\x60', '\\u0060')
  lines[line] = lines[line].slice(0, field.start) + token + lines[line].slice(field.end)
  return lines.join('\n')
}

export function arrange(code: string, index: number, change: 'up' | 'down' | 'duplicate' | 'delete' | 'wait') {
  const steps = actionLines(code)
  if (!steps[index]) return code
  const rows = code.split('\n')
  const at = steps[index].line
  if (change === 'up' || change === 'down') {
    const other = steps[index + (change === 'up' ? -1 : 1)]?.line
    if (other === undefined || Math.abs(at - other) !== 1) return code
    const temp = rows[at]
    rows[at] = rows[other]
    rows[other] = temp
  } else if (change === 'delete') {
    if (steps.length < 2) return code
    rows.splice(at, 1)
  } else {
    const wait = rows[at].match(/^\s*/)?.[0] + 'await s.wait(500)' + (rows[at].endsWith('\r') ? '\r' : '')
    rows.splice(at + 1, 0, change === 'duplicate' ? rows[at] : wait)
  }
  return rows.join('\n')
}
