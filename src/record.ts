import { liveView } from './live.ts'
import { rememberScene } from './siteKnowledge.ts'
import { showDisplayText } from './displayText.ts'
import { redactUrls, retryScene, SceneFailure } from './retry.ts'
import { createHash } from 'node:crypto'
import { readFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from 'playwright-core'
import type { Stage } from './stage.ts'
import type { Scene } from './index.ts'
import { type Project, type Take, isScene, takeDir } from './project.ts'
import type { ProgressReporter } from './progress.ts'
import { startRecorder } from './recorder.ts'
import { detectAuthRequired, load, openSession } from './session.ts'
import { type PointerState, createStage } from './stage.ts'

export interface RecordOptions {
  /** 찍을 장면 이름. 비면 타임라인의 모든 장면 */
  only: string[]
  headed: boolean
  speed?: number
  retries?: number
  review?: { dir: string; until?: number; onFrame?: (data: Buffer) => void }
  onProgress?: ProgressReporter
}

/** 실패한 순간의 화면과 요소 목록을 남겨, 다시 돌리지 않고도 어디서 막혔는지 알 수 있게 한다 */
async function saveFailure(page: Page, dir: string, site?: string): Promise<string> {
  mkdirSync(dir, { recursive: true })
  const shot = path.join(dir, 'failed.png')
  await page.screenshot({ path: shot }).catch(() => {})
  const authRequired = await detectAuthRequired(page, site).catch(() => false)
  if (authRequired) {
    console.error('@auth-required')
    console.error('Login required or session expired')
  }
  const snapshot = await page.locator('body').ariaSnapshot({ timeout: 3000 }).catch(() => null)
  if (snapshot !== null) {
    const header = authRequired ? '# auth-required: true\n' : ''
    writeFileSync(path.join(dir, 'failed.yml'), header + redactUrls(snapshot))
  }
  return shot
}

export async function runSteps(scene: Scene, stage: Stage, until?: number) {
  let index = 0
  const done = Symbol()
  const tracked = new Proxy(stage, {
    get(target, key) {
      const value = Reflect.get(target, key)
      if (typeof value !== 'function' || key === 'fileUrl') return value
      return (...args: unknown[]) => {
        console.log('@step ' + ++index)
        const result = value.apply(target, args)
        if (index !== until) return result
        if (result instanceof Promise) return result.then(() => { throw done })
        throw done
      }
    },
  })
  try { await scene.run(tracked) } catch (error) {
    if (error !== done) throw error
    return
  }
  if (until !== undefined) throw Error('Step unavailable')
}

/** 타임라인 순서대로 장면을 찍어 장면별 영상과 시점 기록을 남긴다 */
export async function record(project: Project, options: RecordOptions): Promise<void> {
  const names = project.timeline.filter(isScene).map((item) => item.scene)
  const unknown = options.only.filter((name) => !names.includes(name))
  if (unknown.length) {
    throw new Error(`unknown scene: ${unknown.join(', ')} (timeline has ${names.join(', ')})`)
  }
  const targets = [...new Set(names)].filter((name) => !options.only.length || options.only.includes(name))
  if (options.retries && options.only.length !== 1) throw new Error('Choose one replay-safe scene for retries')
  const speed = options.speed ?? project.speed

  const { browser, context, page, sceneContext, saveStore } = await openSession(project, { headed: options.headed })
  const live = options.review ? undefined : liveView(page, project.dir, 'record', project.site)
  let completed = false
  const { store } = sceneContext
  try {
    // 장면마다 포인터가 처음 자리로 돌아가지 않게 위치를 이어 준다
    const pointer: PointerState = { x: 0, y: 0, placed: false }

    for (let i = 0; i < targets.length; i++) {
      const name = targets[i]
      options.onProgress?.({ stage: 'record', current: i + 1, total: targets.length, scene: name })
      const file = path.join(project.dir, 'scenes', name + '.ts')
      const scriptHash = createHash('sha256').update(readFileSync(file)).digest('hex')
      const scene = await load<Scene>(file)
      const dir = options.review?.dir ?? takeDir(project, name)
      mkdirSync(dir, { recursive: true })
      console.log(`● ${name}`)
      const work = mkdtempSync(path.join(dir, '.record-'))
      const before = options.retries ? structuredClone(store) : null
      const originalPointer = { ...pointer }
      let take: Take
      try {
        take = await retryScene(async () => {
          try {
            await scene.prepare?.(sceneContext)
          } catch (error) {
            throw new SceneFailure(name, 'prepare', error, await saveFailure(page, takeDir(project, name), project.site))
          }

          const restoreText = scene.displayText?.length ? await showDisplayText(page, scene.displayText) : undefined
          try {
            const marks: Record<string, number> = {}
            const recorder = await startRecorder(page, path.join(work, 'take.mp4'), project.size, project.fps, options.review?.onFrame)
            const { stage, dispose } = createStage({ page, context, recorder, marks, store, projectDir: project.dir, speed, pointer })
            let duration = 0
            let sceneFailed = false
            try {
              // prepare가 다른 사이트로 넘어갔으면 새 화면은 포인터 위치를 모른다. 녹화를 켜기 전에 다시 놓는다
              if (pointer.placed) {
                await page.evaluate(([x, y]) => (window as any).__tvr?.restore(x, y), [pointer.x, pointer.y]).catch(() => {})
              }
              await recorder.resume()
              if (options.review) await runSteps(scene, stage, options.review.until)
              else await scene.run(stage)
            } catch (error) {
              sceneFailed = true
              throw new SceneFailure(name, 'run', error, await saveFailure(page, takeDir(project, name), project.site))
            } finally {
              dispose()
              if (sceneFailed) {
                await recorder.stop().catch(() => {})
              } else {
                duration = await recorder.stop()
              }
            }
            return { duration, marks, scriptHash, recordedAt: new Date().toISOString() }
          } finally { await restoreText?.() }
        }, options.retries ?? 0, (error, attempt) => {
          console.warn(`Retry ${attempt}/${options.retries}: ${error.message.split('\n')[0]}`)
          for (const key of Object.keys(store)) delete store[key]
          Object.assign(store, structuredClone(before))
          Object.assign(pointer, originalPointer)
        })
        writeFileSync(path.join(work, 'take.json'), JSON.stringify(take, null, 2))
        renameSync(path.join(work, 'take.mp4'), path.join(dir, 'take.mp4'))
        renameSync(path.join(work, 'take.json'), path.join(dir, 'take.json'))
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
      rmSync(path.join(dir, 'failed.png'), { force: true })
      rmSync(path.join(dir, 'failed.yml'), { force: true })
      if (!options.review) saveStore()
      await scene.cleanup?.(sceneContext)
      if (options.review) writeFileSync(path.join(dir, 'store.json'), JSON.stringify(store), { mode: 0o600 })
      else {
        saveStore()
        rememberScene(project, name)
      }
      console.log(`  ${take.duration.toFixed(1)}s  marks: ${Object.keys(take.marks).join(', ') || '-'}`)
    }
    completed = true
  } finally {
    live?.close(completed)
    await browser.close()
  }
}
