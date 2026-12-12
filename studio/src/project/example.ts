import { bridge } from '@/bridge'
import { getLanguage } from '@/i18n'
import { joinPath } from '@/lib/paths'

// 예제의 화면과 자막은 언어별로 따로 만들어 둔 것이다
const EXAMPLES = { en: 'hello', ko: 'hello-ko' }
const FOLDERS = ['scenes', 'site']

export function exampleProjectDir(parent: string) {
  return joinPath(parent, EXAMPLES[getLanguage()])
}

/**
 * 엔진에 든 예제를 사용자의 프로젝트 자리로 복사하고 그 폴더를 돌려준다. 이미 있으면 그대로 둔다
 * <p>설치 폴더의 예제를 직접 열면 업데이트 때 작업물이 덮어써지므로 복사본을 연다
 */
export async function prepareExample(engineRoot: string): Promise<string> {
  const example = EXAMPLES[getLanguage()]
  const source = joinPath(engineRoot, 'examples', example)
  const target = exampleProjectDir(await bridge.projectsDir())
  if (await bridge.exists(joinPath(target, 'project.yml'))) {
    return target
  }
  // 예제 장면은 엔진 안에서의 상대 경로로 타입을 가져온다. 밖으로 나오면 엔진의 절대 경로로 바꿔야 편집기가 타입을 찾는다
  const engineTypes = `${engineRoot.replace(/\\/g, '/')}/src/index.ts`
  for (const folder of FOLDERS) {
    for (const entry of await bridge.listDir(joinPath(source, folder))) {
      if (!entry.isDir) {
        const text = await bridge.readText(joinPath(source, folder, entry.name))
        await bridge.writeText(joinPath(target, folder, entry.name), text.replace("'../../../src/index.ts'", `'${engineTypes}'`))
      }
    }
  }
  await bridge.writeText(joinPath(target, 'package.json'), `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`)
  await bridge.writeText(joinPath(target, '.gitignore'), '.takes/\n.cache/\nout/\n.studio/\n.auth/\n.probe/\n')
  await bridge.writeText(joinPath(target, 'project.yml'), await bridge.readText(joinPath(source, 'project.yml')))
  return target
}
