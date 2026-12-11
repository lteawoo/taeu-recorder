export type ProviderStatus = 'checking' | 'ready' | 'signed-out' | 'missing'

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
