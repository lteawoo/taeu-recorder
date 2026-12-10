import { stringify } from 'yaml'

export interface NewProject {
  name: string
  /** 첫 장면이 열 주소 */
  url: string
}

export const PROJECT_NAME = /^[\w-]+$/
export const FIRST_SCENE = 'main'

export const isWebUrl = (url: string) => /^https?:\/\/\S+$/.test(url)

/** 새 프로젝트 폴더에 둘 파일들. 경로는 프로젝트 폴더 기준 */
export function scaffold(engineRoot: string, { name, url }: NewProject): { path: string[]; content: string }[] {
  // 프로젝트 폴더는 엔진 밖 어디에나 둘 수 있어서 타입은 엔진의 절대 경로에서 가져온다
  const engine = engineRoot.replace(/\\/g, '/')
  const scene = `import type { Scene } from '${engine}/src/index.ts'

export default {
  async prepare({ page }) {
    await page.goto('${url.replace(/[\\']/g, '\\$&')}')
  },
  async run(s) {
    await s.wait(2000)
  },
} satisfies Scene
`
  const project = stringify({ name, site: url, timeline: [{ cover: { title: name, seconds: 2 } }, { scene: FIRST_SCENE }] })
  return [
    { path: ['package.json'], content: `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n` },
    { path: ['.gitignore'], content: '.takes/\n.cache/\nout/\n.studio/\n.auth/\n.probe/\n' },
    { path: ['project.yml'], content: project },
    { path: ['scenes', `${FIRST_SCENE}.ts`], content: scene },
  ]
}
