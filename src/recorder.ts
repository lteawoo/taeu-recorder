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

const HIGH_WATER_BYTES = 8 * 1024 * 1024
const FLUSH_INTERVAL_MS = 100

/**
 * 화면 프레임을 받아 일정한 프레임 수로 장면 영상에 쓰는 녹화기
 * <p>멈춘 채로 시작하므로 resume()을 불러야 담기기 시작함
 */
export async function startRecorder(page: Page, file: string, size: { width: number; height: number }, fps: number, onPreview?: (data: Buffer) => void): Promise<Recorder> {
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
    stderr = (stderr + chunk).slice(-8192)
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

  const stopController = new AbortController()
  const waitForDrain = () =>
    new Promise<void>((resolve) => {
      if (!child.stdin.writable || child.stdin.destroyed || stopController.signal.aborted) {
        resolve()
        return
      }
      const done = () => {
        child.stdin.off('drain', done)
        child.stdin.off('close', done)
        child.stdin.off('error', done)
        stopController.signal.removeEventListener('abort', done)
        resolve()
      }
      child.stdin.once('drain', done)
      child.stdin.once('close', done)
      child.stdin.once('error', done)
      stopController.signal.addEventListener('abort', done, { once: true })
    })

  try {
    await page.screencast.start({
      size,
      quality: 92,
      fps,
      onFrame: async ({ data }) => {
        flush()
        last = data
        if (!paused) onPreview?.(data)
        if (child.stdin.writable && !child.stdin.destroyed && child.stdin.writableLength > HIGH_WATER_BYTES) {
          await waitForDrain()
        }
      },
    })
  } catch (error) {
    stopController.abort()
    child.stdin.destroy()
    child.kill()
    await exited
    throw error
  }

  // 정지 화면이 길어도 파이프에 한꺼번에 몰리지 않게 반복 프레임을 조금씩 흘려 보낸다
  const flushTimer = setInterval(flush, FLUSH_INTERVAL_MS)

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
      onPreview?.(last)
      lastAt = Date.now()
    },
    time() {
      flush()
      return frames / fps
    },
    async stop() {
      clearInterval(flushTimer)
      flush()
      paused = true
      stopController.abort()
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
