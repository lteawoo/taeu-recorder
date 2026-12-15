/** unknown은 점검 명령이 끝나지 않았거나 오류로 끝나, 설치·로그인 여부를 알 수 없는 상태 */
export type ProviderStatus = 'checking' | 'ready' | 'signed-out' | 'missing' | 'unknown'

export interface ProviderReadiness {
  status: ProviderStatus
  version: string
  authDetail?: string
}

export const CHECKING_READINESS: ProviderReadiness = { status: 'checking', version: '' }

/**
 * 사용자가 아직 프로바이더를 직접 고르지 않았을 때 기본으로 선택할 프로바이더 ID를 고른다.
 * 점검이 끝난 뒤에만 결정하며, 로그인되어 바로 쓸 수 있는(ready) CLI를 1순위로,
 * 없으면 설치된(signed-out) CLI를 2순위로 고른다. 아직 확인 중이거나 설치된 CLI가 없으면 null.
 * 확인에 실패한(unknown) CLI는 쓸 수 있는지 모르므로 고르지 않는다.
 */
export function pickDefaultProvider(enabledIds: readonly string[], readiness: Record<string, ProviderReadiness | undefined>): string | null {
  const states = enabledIds.map((id) => ({ id, status: readiness[id]?.status ?? 'checking' }))
  if (states.some((entry) => entry.status === 'checking')) {
    return null
  }
  const ready = states.find((entry) => entry.status === 'ready')
  if (ready) {
    return ready.id
  }
  const installed = states.find((entry) => entry.status === 'signed-out')
  return installed ? installed.id : null
}
