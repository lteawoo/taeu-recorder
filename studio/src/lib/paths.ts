export function joinPath(base: string, ...parts: string[]) {
  const separator = base.includes('\\') ? '\\' : '/'
  return [base.replace(/[\\/]+$/, ''), ...parts].join(separator)
}
