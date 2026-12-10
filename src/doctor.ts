import { existsSync } from 'node:fs'
import { launchBrowser, launchedWith } from './browser.ts'
import { ffmpegPath } from './ffmpeg.ts'

export interface DoctorReport {
  node: string
  /** 촬영에 쓸 브라우저. 띄워 보고 판단한다 */
  browser: { ok: boolean; name: string; error?: string }
  ffmpeg: { ok: boolean; path: string }
}

/** 촬영과 합성에 필요한 것이 이 PC에 갖춰졌는지 실제로 띄워 보고 알린다 */
export async function doctor(): Promise<DoctorReport> {
  const ffmpeg = ffmpegPath()
  const report: DoctorReport = {
    node: process.version,
    browser: { ok: false, name: '' },
    // PATH의 ffmpeg를 쓰는 경우는 파일 경로가 아니라서 있는 것으로 본다
    ffmpeg: { ok: ffmpeg === 'ffmpeg' || existsSync(ffmpeg), path: ffmpeg },
  }
  try {
    const browser = await launchBrowser({ headless: true })
    report.browser = { ok: true, name: `${launchedWith()} ${browser.version()}` }
    await browser.close()
  } catch (error) {
    report.browser.error = (error as Error).message.split('\n')[0]
  }
  return report
}
