import type { BrowserContext, Page } from 'playwright-core'
import type { Stage } from './stage.ts'

export type { Stage, PointOptions, SpotOptions, ZoomOptions } from './stage.ts'
export type { Project, Take } from './project.ts'

/** 녹화 밖에서 도는 준비·정리 단계가 받는 것 */
export interface SceneContext {
  page: Page
  context: BrowserContext
  store: Record<string, unknown>
  projectDir: string
  /** 프로젝트 폴더 안 파일의 file:// 주소 */
  fileUrl(relative: string): string
}

/**
 * 장면 하나. scenes/<이름>.ts의 default export
 * <p>prepare와 cleanup은 영상에 담기지 않음. 장면 하나만 다시 찍을 수 있도록 prepare가 그 장면의 시작 화면을 스스로 만들어야 함
 */
export interface Scene {
  displayText?: import('./displayText.ts').DisplayText[]
  prepare?(context: SceneContext): Promise<void>
  run(stage: Stage): Promise<void>
  cleanup?(context: SceneContext): Promise<void>
}

/** 촬영 세션을 열 때 한 번 도는 준비(로그인 등). session.ts의 default export */
export type Session = (context: SceneContext) => Promise<void>
