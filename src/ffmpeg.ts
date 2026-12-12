import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'

/** ffmpeg 실행 파일 위치. TVR_FFMPEG 환경 변수 → ffmpeg-static → PATH 순 */
export function ffmpegPath(): string {
  if (process.env.TVR_FFMPEG) {
    return process.env.TVR_FFMPEG
  }
  try {
    const bundled = createRequire(import.meta.url)('ffmpeg-static') as string | null
    if (bundled && existsSync(bundled)) {
      return bundled
    }
  } catch {
    // ffmpeg-static이 없으면 PATH의 ffmpeg를 쓴다
  }
  return 'ffmpeg'
}

/** ffmpeg를 끝까지 실행. 실패하면 오류 출력의 끝부분을 담아 예외 */
export function ffmpeg(args: string[], options?: { onStdoutLine?: (line: string) => void }): Promise<void> {
  return new Promise((resolve, reject) => {
    const onStdoutLine = options?.onStdoutLine
    const fullArgs = ['-hide_banner', '-loglevel', 'error', ...(onStdoutLine ? ['-progress', 'pipe:1', '-nostats'] : []), ...args]
    const child = spawn(ffmpegPath(), fullArgs, { stdio: ['ignore', onStdoutLine ? 'pipe' : 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr!.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-8192)
    })
    if (onStdoutLine && child.stdout) {
      let pending = ''
      child.stdout.on('data', (chunk) => {
        pending += String(chunk)
        const lines = pending.split(/\r?\n/)
        pending = lines.pop() ?? ''
        for (const line of lines) {
          onStdoutLine(line)
        }
      })
      child.stdout.on('end', () => {
        if (pending) {
          onStdoutLine(pending)
        }
      })
    }
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`ffmpeg exited with ${code}\n${stderr.slice(-2000)}`))
      }
    })
  })
}
