export const actions = [
  'wait', 'click', 'type', 'keys', 'zoom', 'zoomOut',
  'mark', 'spot', 'spotOff', 'point', 'press', 'scrollTo', 'go', 'cut',
] as const
export type Action = typeof actions[number]
export type StepKind = Action | 'code'
export type CodeKind = 'waitFor' | 'selectOption' | 'keyPress' | 'dialog' | 'logic'
export interface ActionLine {
  kind: StepKind
  codeKind?: CodeKind
  hidden?: boolean
  label?: string
  line: number
  endLine?: number
  step?: number
  args: string
  field?: { line?: number; start: number; end: number; value: string; type: 'text' | 'ms' }
}

interface StringConst {
  line: number
  start: number
  end: number
  value: string
}

function parseStringLiteral(token: string): string | undefined {
  if (/[\u0000-\u001f]/.test(token)) return undefined
  if (token.startsWith('"')) {
    try { return JSON.parse(token) } catch { return undefined }
  }
  if (token.startsWith("'")) return token.slice(1, -1)
  return undefined
}

function updateBinding(map: Map<string, StringConst>, raw: string, line: number) {
  if (!/^\s*(?:const|let|var|function|class)\b/.test(raw)) return
  const name = /^\s*(?:const|let|var|function|class)\s+(\w+)\b/.exec(raw)?.[1]
  if (!name || /,\s*\w+\s*=/.test(raw)) {
    map.clear()
    return
  }
  map.delete(name)
  const match = /^\s*const\s+(\w+)\s*=\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*');?\s*$/.exec(raw)
  if (!match) return
  const value = parseStringLiteral(match[2])
  if (value === undefined) return
  const start = raw.indexOf(match[2])
  map.set(name, { line, start, end: start + match[2].length, value })
}

function moduleStrings(lines: string[], until: number) {
  const map = new Map<string, StringConst>()
  let depth = 0
  let comment = false
  for (let i = 0; i < until; i++) {
    const raw = lines[i]
    const delta = nestingDelta(raw, comment)
    if (!comment && depth === 0) updateBinding(map, raw, i)
    depth += delta.braces + delta.parens
    comment = delta.inComment
  }
  return map
}

function cleanRegex(pattern: string): string {
  return pattern
    .replace(/^\^|\$$/g, '')
    .replace(/\\W[*+?]?/g, '')
    .replace(/\\s[*+?]?/g, ' ')
    .replace(/\\([./\-()[\]{}?+*^$|])/g, '$1')
    .trim()
}

function extractLocatorLabel(expr: string, consts: Map<string, StringConst>): string | undefined {
  const nameStr = /name\s*:\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*')/.exec(expr)
  if (nameStr) return parseStringLiteral(nameStr[1])
  const nameRegex = /name\s*:\s*\/([^/]+)\/[gimsuy]*/.exec(expr)
  if (nameRegex) return cleanRegex(nameRegex[1]) || nameRegex[1]
  const nameNewRegex = /name\s*:\s*new RegExp\(\s*(\w+)\s*\)/.exec(expr)
  if (nameNewRegex) return consts.get(nameNewRegex[1])?.value
  const hasText = /hasText\s*:\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*')/.exec(expr)
  if (hasText) return parseStringLiteral(hasText[1])
  const textOrPlaceholder = /(?:getByText|getByPlaceholder|getByLabel)\(\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*'|\w+)/.exec(expr)
  if (textOrPlaceholder) {
    const tok = textOrPlaceholder[1]
    return parseStringLiteral(tok) ?? consts.get(tok)?.value
  }
  const roleOnly = /getByRole\(\s*['"](\w+)['"]/.exec(expr)
  if (roleOnly) return roleOnly[1]
  return undefined
}

function describeCodeBlock(
  lines: string[],
  start: number,
  end: number,
  targets: Map<string, string>,
  consts: Map<string, StringConst>,
): Pick<ActionLine, 'codeKind' | 'label' | 'hidden'> {
  const first = lines[start].trim()
  if (start === end) {
    const select = /^(?:await\s+)?(\w+)\.selectOption\(\s*(?:\{\s*label\s*:\s*([^}]+)\}|([^)]+))\)/.exec(first)
    if (select) {
      const target = targets.get(select[1]) ?? select[1]
      const rawVal = (select[2] ?? select[3]).trim()
      const val = parseStringLiteral(rawVal) ?? consts.get(rawVal)?.value ?? rawVal
      return { codeKind: 'selectOption', label: `${target} → ${val}` }
    }
    const keyPress = /^(?:await\s+)?(?:s\.)?page\.keyboard\.press\(\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*')\s*\)/.exec(first)
    if (keyPress) {
      return { codeKind: 'keyPress', label: parseStringLiteral(keyPress[1]) ?? keyPress[1] }
    }
    if (/^(?:s\.)?page\.on\(\s*['"]dialog['"]/.test(first)) {
      return { codeKind: 'dialog' }
    }
    if (/\.waitFor\s*\(/.test(first)) {
      const varWait = /^(?:await\s+)?(\w+)\.waitFor\s*\(/.exec(first)
      const hidden = /state\s*:\s*['"]hidden['"]/.test(first)
      const target = (varWait && targets.get(varWait[1])) ?? extractLocatorLabel(first, consts) ?? (varWait ? varWait[1] : undefined)
      return { codeKind: 'waitFor', label: target, hidden }
    }
  }
  if (/^(?:if|for|while|switch|try)\b/.test(first)) {
    const prev = start > 0 ? lines[start - 1].trim() : ''
    const comment = prev.startsWith('//') ? prev.replace(/^\/\/\s*/, '') : undefined
    return { codeKind: 'logic', label: comment }
  }
  return {}
}

function nestingDelta(raw: string, inComment = false) {
  let braces = 0
  let parens = 0
  let quote: string | null = null
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (inComment) {
      if (ch === '*' && raw[i + 1] === '/') { inComment = false; i++ }
      continue
    }
    if (quote) {
      if (ch === '\\') { i++; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '/' && raw[i + 1] === '/') break
    if (ch === '/' && raw[i + 1] === '*') { inComment = true; i++; continue }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue }
    if (ch === '{') braces++
    else if (ch === '}') braces--
    else if (ch === '(') parens++
    else if (ch === ')') parens--
  }
  return { braces, parens, inComment }
}

function codeSummary(lines: string[], start: number, end: number) {
  const first = lines[start].trim()
  const extra = end - start
  return extra > 0 ? `${first} … (+${extra})` : first
}

export function actionLines(code: string): ActionLine[] {
  return parseRun(code)
}

function parseRun(code: string, available?: Map<string, number>): ActionLine[] {
  const lines = code.split('\n')
  const start = lines.findIndex(line => /^\s*async run\(s\)\s*\{\s*$/.test(line))
  if (start < 0) return []
  const consts = moduleStrings(lines, start)
  const targets = new Map<string, string>()
  const result: ActionLine[] = []
  let braceDepth = 1
  let parenDepth = 0
  let inComment = false
  let stepIndex = 0
  let deterministic = true
  let hasAction = false

  for (let line = start + 1; line < lines.length; line++) {
    const raw = lines[line]
    if (!inComment && braceDepth === 1 && parenDepth === 0 && /^\s*\},?\s*$/.test(raw)) {
      return hasAction ? result : []
    }
    const delta = nestingDelta(raw, inComment)
    const { braces, parens } = delta
    const wasInComment = inComment
    inComment = delta.inComment
    if (wasInComment || inComment || /^\s*\/\*.*\*\/\s*$/.test(raw)) {
      braceDepth += braces
      parenDepth += parens
      continue
    }
    if (braceDepth === 1 && parenDepth === 0) {
      if (!raw.trim() || /^\s*\/\//.test(raw)) continue
      updateBinding(consts, raw, line)
      const decl = braces === 0 && parens === 0 ? /^\s*const\s+(\w+)\s*=\s*((?:s\.)?page\b.*)$/.exec(raw) : null
      if (decl) {
        if (/^(?:s\.)?page\.(?:locator|getBy\w+)\(/.test(decl[2])) available?.set(decl[1], line)
        const label = extractLocatorLabel(decl[2], consts)
        if (label) targets.set(decl[1], label)
        continue
      }
      const match = braces === 0 && parens === 0 ? /^\s*(?:await )?s\.(\w+)\((.*)\);?\s*$/.exec(raw) : null
      const kind = actions.find(key => key === match?.[1])
      if (match && kind) {
        const args = match[2]
        const step = deterministic ? ++stepIndex : undefined
        if (kind === 'cut' && /\bs\.\w+\s*\(/.test(args)) deterministic = false
        const firstArg = args.split(',')[0].trim()
        let label: string | undefined
        if (kind === 'mark' || kind === 'go') {
          label = parseStringLiteral(firstArg)
        } else if (firstArg && /^\w+$/.test(firstArg)) {
          label = targets.get(firstArg)
        }
        const action: ActionLine = { kind, label, line, step, args }
        const literal = kind === 'type' && /^\w+,\s*("(?:[^"\\]|\\["\\])*"|'[^'\\]*')(?:,\s*\d+)?$/.exec(args)
        const constRef = !literal && kind === 'type' && /^\w+,\s*(\w+)(?:,\s*\d+)?$/.exec(args)
        if (literal) {
          const token = literal[1]
          const from = raw.indexOf(token)
          const value = parseStringLiteral(token)
          if (value !== undefined) {
            action.field = { start: from, end: from + token.length, value, type: 'text' }
          }
        } else if (constRef) {
          const ref = consts.get(constRef[1])
          if (ref) {
            action.field = { line: ref.line, start: ref.start, end: ref.end, value: ref.value, type: 'text' }
          }
        } else if (kind === 'wait' && /^\d+$/.test(args)) {
          const from = raw.indexOf('(') + 1
          action.field = { start: from, end: from + args.length, value: args, type: 'ms' }
        }
        hasAction = true
        result.push(action)
        continue
      }
      const blockStart = line
      braceDepth += braces
      parenDepth += parens
      while ((braceDepth > 1 || parenDepth > 0 || inComment) && line + 1 < lines.length) {
        line++
        const next = nestingDelta(lines[line], inComment)
        braceDepth += next.braces
        parenDepth += next.parens
        inComment = next.inComment
      }
      if (braceDepth < 1 || parenDepth < 0) return []
      const blockText = lines.slice(blockStart, line + 1).join('\n')
      if (/\b(?:if|for|while|switch|try|return|throw)\b|\bs\.\w+\s*\(/.test(blockText)) {
        deterministic = false
      }
      const detail = describeCodeBlock(lines, blockStart, line, targets, consts)
      result.push({
        kind: 'code',
        ...detail,
        line: blockStart,
        endLine: line > blockStart ? line : undefined,
        args: codeSummary(lines, blockStart, line),
      })
      continue
    }
    braceDepth += braces
    parenDepth += parens
    if (braceDepth < 1) return []
  }
  return []
}

export function changeAction(code: string, action: ActionLine, value: string) {
  const { field, line } = action
  if (!field || (field.type === 'ms' && !/^\d{1,7}$/.test(value))) return code
  const lines = code.split('\n')
  const targetLine = field.line ?? line
  const token = field.type === 'ms' ? String(Number(value)) : JSON.stringify(value).replaceAll('\x60', '\\u0060')
  lines[targetLine] = lines[targetLine].slice(0, field.start) + token + lines[targetLine].slice(field.end)
  return lines.join('\n')
}

export function arrange(code: string, index: number, change: 'up' | 'down' | 'duplicate' | 'delete' | 'wait') {
  const steps = actionLines(code)
  if (!steps[index] || steps[index].kind === 'code') return code
  const rows = code.split('\n')
  const at = steps[index].line
  if (change === 'up' || change === 'down') {
    return moveStep(code, index, index + (change === 'up' ? -1 : 1))
  } else if (change === 'delete') {
    if (steps.filter(step => step.kind !== 'code').length < 2) return code
    rows.splice(at, 1)
  } else {
    const wait = rows[at].match(/^\s*/)?.[0] + 'await s.wait(500)' + (rows[at].endsWith('\r') ? '\r' : '')
    rows.splice(at + 1, 0, change === 'duplicate' ? rows[at] : wait)
  }
  return rows.join('\n')
}

export const additions = ['wait', 'zoomOut', 'spotOff', 'click', 'type', 'point', 'zoom', 'spot', 'press'] as const

export function sceneTargets(code: string) {
  const available = new Map<string, number>()
  const last = parseRun(code, available).at(-1)
  if (!last) return []
  const insertAfter = last.endLine ?? last.line
  return [...available].filter(([, line]) => line <= insertAfter).map(([name]) => name)
}

export function addStep(code: string, kind: typeof additions[number], target: string) {
  const last = actionLines(code).at(-1)
  if (!last) return code
  const rows = code.split('\n')
  const baseLine = last.endLine ?? last.line
  const base = rows[last.line]
  let args = ''
  if (kind === 'wait') args = '500'
  else if (kind !== 'zoomOut' && kind !== 'spotOff') {
    if (!sceneTargets(code).includes(target)) return code
    args = target + (kind === 'type' ? ', ""' : '')
  }
  const indent = base.match(/^\s*/)?.[0] ?? ''
  rows.splice(baseLine + 1, 0, indent + 'await s.' + kind + '(' + args + ')' + (base.endsWith('\r') ? '\r' : ''))
  return rows.join('\n')
}

export function canMoveStep(steps: ActionLine[], from: number, to: number) {
  if (from === to || !steps[from] || !steps[to]) return false
  if (steps[from].kind === 'code' || steps[to].kind === 'code') return false
  if (steps[to].line - steps[from].line !== to - from) return false
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  for (let i = lo; i <= hi; i++) {
    if (steps[i].kind === 'code') return false
  }
  return true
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
    : /^(\w+,\s*(?:"(?:[^"\\]|\\["\\])*"|'[^'\\]*'|\w+))(?:,\s*(\d+))?$/d.exec(args)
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
