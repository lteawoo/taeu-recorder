import { t } from '@/i18n'

/** 앱 버전. 저장소 루트 package.json의 version을 빌드할 때 새겨 넣는다 */
export const APP_VERSION = __APP_VERSION__

const REPO = 'lteawoo/taeu-recorder'
export const REPO_URL = `https://github.com/${REPO}`
export const RELEASES_URL = `${REPO_URL}/releases`
export const LICENSE = 'AGPL-3.0'
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`
const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`

/** 같이 배포하는 것들의 라이선스. 설정의 정보 화면에 보인다 */
export const NOTICES = [
  { name: 'Node.js', license: 'MIT' },
  { name: 'FFmpeg', license: 'GPL (ffmpeg-static)' },
  { name: 'Playwright', license: 'Apache-2.0' },
  { name: 'Tauri', license: 'MIT / Apache-2.0' },
]

/** a가 b보다 높은 버전이면 양수. 'v0.2.0'과 '0.2.0'을 같게 본다 */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) =>
    version
      .replace(/^v/, '')
      .split(/[.-]/)
      .map((part) => Number.parseInt(part, 10) || 0)
  const [left, right] = [parts(a), parts(b)]
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0)
    if (difference !== 0) {
      return difference
    }
  }
  return 0
}

export type UpdateCheck =
  | { kind: 'latest' }
  | { kind: 'none' }
  | { kind: 'available'; version: string; notes: string; url: string }

/** GitHub의 최신 배포본과 지금 버전을 비교한다 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const response = await fetch(LATEST_RELEASE_API, { headers: { accept: 'application/vnd.github+json' } })
  if (response.status === 404) {
    return { kind: 'none' }
  }
  if (!response.ok) {
    throw new Error(t('update.githubError', { status: response.status }))
  }
  const release = (await response.json()) as { tag_name?: string; body?: string; html_url?: string }
  const version = (release.tag_name ?? '').replace(/^v/, '')
  if (version === '' || compareVersions(version, APP_VERSION) <= 0) {
    return { kind: 'latest' }
  }
  return { kind: 'available', version, notes: release.body ?? '', url: release.html_url ?? RELEASES_URL }
}
