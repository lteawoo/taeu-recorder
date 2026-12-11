import { spawn } from 'node:child_process'
import type { Page } from 'playwright-core'
import { ffmpegPath } from './ffmpeg.ts'

export interface Recorder {
  /** 지금부터 다시 켤 때까지의 화면은 영상에서 빠진다 */
  pause(): void
  resume(): Promise<void>
  /** 지금까지 영상에 담긴 길이(초) */
  time(): number
  /** 녹화를 끝내고 영상 길이(초)를 돌려준다 */
  stop(): Promise<number>
}

/**
 * 화면 프레임을 받아 일정한 프레임 수로 장면 영상에 쓰는 녹화기
 * <p>멈춘 채로 시작하므로 resume()을 불러야 담기기 시작함
 */
export async function startRecorder(page: Page, file: string, size: { width: number; height: number }, fps: number): Promise<Recorder> {
  const child = spawn(
    ffmpegPath(),
    ['-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0', '-an', '-r', String(fps)]
      // 장면 영상은 합성 때 한 번 더 인코딩되므로 화질 손실이 눈에 띄지 않게 넉넉히 둔다
      .concat(['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', '-y', file]),
    { stdio: ['pipe', 'ignore', 'pipe'] },
  )
  let stderr = ''
  let processError: Error | null = null
  child.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  child.on('error', (error) => {
    processError = error
  })
  child.stdin.on('error', (error) => {
    // ffmpeg가 먼저 종료돼 EPIPE가 나더라도 미처리 예외로 프로세스가 죽지 않게 기록만 둔다
    if (!processError) {
      processError = error
    }
  })
  const exited = new Promise<number | null>((resolve) => {
    child.once('close', resolve)
    child.once('error', () => resolve(null))
  })

  let last: Buffer | null = null
  let lastAt = 0
  let carry = 0
  let frames = 0
  let paused = true

  // 화면이 바뀔 때만 프레임이 오므로, 그 사이 시간은 직전 프레임을 되풀이해 채운다
  const flush = () => {
    if (!last || paused) {
      return
    }
    const now = Date.now()
    carry += ((now - lastAt) * fps) / 1000
    const count = Math.floor(carry)
    carry -= count
    lastAt = now
    for (let i = 0; i < count; i++) {
      if (!child.stdin.writable || child.stdin.destroyed) {
        break
      }
      child.stdin.write(last)
    }
    frames += count
  }

  try {
    await page.screencast.start({
      size,
      quality: 92,
      fps,
      onFrame: ({ data }) => {
        flush()
        last = data
      },
    })
  } catch (error) {
    child.stdin.destroy()
    child.kill()
    await exited
    throw error
  }

  return {
    pause() {
      flush()
      paused = true
    },
    async resume() {
      // 화면이 멈춰 있으면 프레임이 하나도 안 왔을 수 있다. 첫 프레임을 직접 찍어 채운다
      if (!last) {
        last = await page.screenshot({ type: 'jpeg', quality: 92 })
      }
      paused = false
      lastAt = Date.now()
    },
    time() {
      flush()
      return frames / fps
    },
    async stop() {
      flush()
      paused = true
      let stopError: unknown
      try {
        await page.screencast.stop()
      } catch (error) {
        stopError = error
      } finally {
        if (!child.stdin.destroyed) {
          child.stdin.end()
        }
      }
      const code = await exited
      if (stopError !== undefined) {
        throw stopError
      }
      if (code !== 0) {
        const detail = stderr.slice(-2000) || processError?.message || ''
        throw new Error(`scene encode failed (${code})\n${detail}`)
      }
      return frames / fps
    },
  }
}
