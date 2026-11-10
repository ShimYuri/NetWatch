import type { SnmpView } from '../types/traffic.ts'

// 같은 LAN에서도 대상 IP나 서버 프로필이 바뀌면 이전 체크박스 동의를 재사용하지 않는다.
export const snmpApprovalKey = (view: SnmpView) => JSON.stringify([
  view.deviceId,
  view.expectedIp,
  view.profileId,
  view.protocol,
  view.networkFingerprint,
])

export function mergeSnmpView(current: SnmpView | null, incoming: SnmpView) {
  return current?.deviceId === incoming.deviceId && current.version > incoming.version
    ? current
    : incoming
}
