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
    return moveStep(code, index, index + (change === 'up' ? -1 : 1))
  } else if (change === 'delete') {
    if (steps.length < 2) return code
    rows.splice(at, 1)
  } else {
    const wait = rows[at].match(/^\s*/)?.[0] + 'await s.wait(500)' + (rows[at].endsWith('\r') ? '\r' : '')
    rows.splice(at + 1, 0, change === 'duplicate' ? rows[at] : wait)
  }
  return rows.join('\n')
}

export const additions = ['wait', 'zoomOut', 'spotOff', 'click', 'type', 'point', 'zoom', 'spot', 'press'] as const

export function sceneTargets(code: string) {
  const last = actionLines(code).at(-1)
  if (!last) return []
  return code.split('\n').slice(0, last.line).flatMap(line => {
    const match = /^\s*const (\w+) = s\.page\.(?:locator|getBy\w+)\(/.exec(line)
    return match ? [match[1]] : []
  })
}

export function addStep(code: string, kind: typeof additions[number], target: string) {
  const last = actionLines(code).at(-1)
  if (!last) return code
  const rows = code.split('\n')
  const base = rows[last.line]
  let args = ''
  if (kind === 'wait') args = '500'
  else if (kind !== 'zoomOut' && kind !== 'spotOff') {
    if (!sceneTargets(code).includes(target)) return code
    args = target + (kind === 'type' ? ', ""' : '')
  }
  const indent = base.match(/^\s*/)?.[0] ?? ''
  rows.splice(last.line + 1, 0, indent + 'await s.' + kind + '(' + args + ')' + (base.endsWith('\r') ? '\r' : ''))
  return rows.join('\n')
}

export function canMoveStep(steps: ActionLine[], from: number, to: number) {
  return from !== to && !!steps[from] && !!steps[to] && steps[to].line - steps[from].line === to - from
}

export function moveStep(code: string, from: number, to: number) {
  const steps = actionLines(code)
  if (!canMoveStep(steps, from, to)) return code
  const rows = code.split('\n')
  const values = steps.map(step => rows[step.line].replace(/\r$/, ''))
  values.splice(to, 0, ...values.splice(from, 1))
  steps.forEach(({ line }, index) => {
    rows[line] = values[index] + (rows[line].endsWith('\r') ? '\r' : '')
  })
  return rows.join('\n')
}

export interface ActionSetting {
  kind: 'scale' | 'delay' | 'waitTime'
  value: number
  start: number
  end: number
  min: number
  max: number
  step: number
}

export function actionSetting(action: ActionLine): ActionSetting | undefined {
  const { args, kind, field } = action
  if (kind === 'wait' && field) {
    return { kind: 'waitTime', value: Number(args), start: 0, end: args.length, min: 0, max: 10000, step: 50 }
  }
  const zoom = kind === 'zoom'
  if (!zoom && !(kind === 'type' && field)) return
  const match = zoom
    ? /^(\s*\w+)(?:\s*,\s*(\d+(?:\.\d+)?)(?=\s*(?:,|$))|\s*$)/d.exec(args)
    : /^(\w+,\s*(?:"(?:[^"\\]|\\["\\])*"|'[^'\\]*'))(?:,\s*(\d+))?$/d.exec(args)
  if (!match) return
  const [start, end] = match.indices![2] ?? [match[1].length, match[1].length]
  const value = match[2] === undefined ? (zoom ? 1.6 : 70) : Number(match[2])
  return zoom ? { kind: 'scale', value, start, end, min: 1, max: 4, step: 0.1 }
    : { kind: 'delay', value, start, end, min: 0, max: 500, step: 10 }
}

export function changeSetting(code: string, action: ActionLine, value: number) {
  const setting = actionSetting(action)
  if (!setting || !Number.isFinite(value) || value === setting.value || value < setting.min ||
    value > (setting.kind === 'scale' ? 100 : 9999999) || (setting.kind !== 'scale' && !Number.isInteger(value))) return code
  const rows = code.split('\n')
  const row = rows[action.line]
  const offset = row.indexOf('(') + 1
  if (row.slice(offset, offset + action.args.length) !== action.args) return code
  const insert = (setting.start === setting.end ? ', ' : '') + value
  rows[action.line] = row.slice(0, offset + setting.start) + insert + row.slice(offset + setting.end)
  return rows.join('\n')
}
