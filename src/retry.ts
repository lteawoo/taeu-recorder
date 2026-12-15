export function redactUrls(text: string) {
  return text.replace(/https?:\/\/[^\s<>"']+/gi, value => {
    try { return new URL(value).origin } catch { return '[URL]' }
  })
}

export function diagnose(message: string) {
  if (/sign.?in|login|unauthorized|forbidden|401\b|403\b|로그인/i.test(message))
    return { retryable: false, reason: 'authentication', hint: 'Check the saved login in Setup.' }
  if (/strict mode violation|resolved to \d+ elements/i.test(message))
    return { retryable: false, reason: 'ambiguous locator', hint: 'Choose a unique role and name from failed.yml.' }
  if (/timeout|timed out|net::ERR_(CONNECTION_RESET|TIMED_OUT|NETWORK_CHANGED)/i.test(message))
    return { retryable: true, reason: 'timeout or connection interruption', hint: 'Check page readiness, the locator and network.' }
  return { retryable: false, reason: 'scene error', hint: 'Compare the script with failed.png and failed.yml.' }
}

export class SceneFailure extends Error {
  retryable: boolean

  constructor(scene: string, phase: string, cause: unknown, shot: string) {
    const info = diagnose(String(cause))
    super(`scene "${scene}" ${phase} failed — ${info.reason}. ${info.hint} See ${shot}\n${redactUrls(cause instanceof Error ? cause.stack ?? cause.message : String(cause))}`)
    this.retryable = info.retryable
  }
}

export async function retryScene<T>(attempt: () => Promise<T>, retries: number, report: (error: Error, index: number) => void) {
  if (!Number.isInteger(retries) || retries < 0 || retries > 2) throw new Error('Retries must be 0, 1 or 2')
  for (let n = 0; ; n++) {
    try { return await attempt() } catch (error) {
      if (!(error instanceof SceneFailure) || !error.retryable || n >= retries) throw error
      report(error, n + 1)
    }
  }
}
