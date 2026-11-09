import type {
  DiscoveryCandidate,
  DiscoverySession,
  DiscoveryScopeResponse,
} from '../types/discovery.ts'
import { isIPv4 } from './deviceValidation.ts'

export const discoveryStateLabel = {
  RUNNING: '탐색 진행 중',
  CANCELLING: '취소 처리 중',
  COMPLETED: '관측 완료',
  CANCELLED: '사용자 취소',
  TIMED_OUT: '시간 제한',
  NETWORK_CHANGED: '네트워크 변경으로 중단',
  FAILED: '탐색 실패',
  INTERRUPTED: '실행 중단',
}
export const discoveryMethodLabel = {
  NEIGHBOR_CACHE: '이웃 캐시',
  LOCAL_INTERFACE: '로컬 인터페이스',
  GATEWAY: '기본 경로',
  ICMP: '승인 ICMP',
}
export const discoveryResponseLabel = {
  CACHE_ONLY: '캐시 · 응답 미검사',
  LOCAL_OBSERVED: '로컬 관측',
  UNTESTED: '응답 미검사',
  RESPONDED: 'ICMP 응답',
  NO_RESPONSE: 'ICMP 미응답 · 존재 미확인',
  ERROR: '수집 오류 · 확인 불가',
}
export const isDiscoveryRunning = (s: DiscoverySession | undefined | null) =>
  s?.state === 'RUNNING' || s?.state === 'CANCELLING'
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const integer = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const date = (v: unknown): v is string =>
  typeof v === 'string' && Number.isFinite(Date.parse(v))
const nullableDate = (v: unknown) => v === null || date(v)
const nullableString = (v: unknown) => v === null || typeof v === 'string'
function isCandidate(v: unknown): v is DiscoveryCandidate {
  return (
    record(v) &&
    integer(v.id) &&
    v.id > 0 &&
    typeof v.ipAddress === 'string' &&
    isIPv4(v.ipAddress) &&
    nullableString(v.macAddress) &&
    nullableString(v.name) &&
    ['ROUTER', 'SWITCH', 'SERVER', 'COMPUTER', 'UNKNOWN'].includes(
      String(v.type),
    ) &&
    Object.hasOwn(discoveryMethodLabel, String(v.method)) &&
    Object.hasOwn(discoveryResponseLabel, String(v.responseStatus)) &&
    nullableString(v.neighborState) &&
    nullableString(v.errorCode) &&
    typeof v.message === 'string' &&
    (v.latencyMs === null || integer(v.latencyMs)) &&
    date(v.discoveredAt) &&
    date(v.lastObservedAt) &&
    (v.monitoredDeviceId === null ||
      (integer(v.monitoredDeviceId) && v.monitoredDeviceId > 0)) &&
    ['NONE', 'EXISTING_IP', 'ARCHIVED_IP'].includes(String(v.registrationState))
  )
}
export function parseDiscoverySession(v: unknown): DiscoverySession {
  if (
    !record(v) ||
    !integer(v.id) ||
    v.id < 1 ||
    !integer(v.version) ||
    !['PASSIVE', 'ACTIVE'].includes(String(v.mode)) ||
    !Object.hasOwn(discoveryStateLabel, String(v.state)) ||
    !date(v.startedAt) ||
    !date(v.deadlineAt) ||
    !nullableDate(v.completedAt) ||
    !nullableDate(v.approvedAt) ||
    !integer(v.interfaceIndex) ||
    ![
      'interfaceName',
      'localIp',
      'gateway',
      'passiveCidr',
      'activeCidr',
      'fingerprint',
      'message',
    ].every((k) => typeof v[k] === 'string') ||
    ![
      'concurrency',
      'requestsPerSecond',
      'probeTimeoutMs',
      'totalCount',
      'processedCount',
      'resultCount',
    ].every((k) => integer(v[k])) ||
    (v.processedCount as number) > (v.totalCount as number) ||
    !Array.isArray(v.candidates) ||
    v.candidates.length > 600 ||
    !v.candidates.every(isCandidate) ||
    new Set(v.candidates.map((c) => c.id)).size !== v.candidates.length
  )
    throw new Error('탐색 결과 형식이 올바르지 않습니다. 다시 조회해 주세요.')
  return v as unknown as DiscoverySession
}
export function parseDiscoveryScope(v: unknown): DiscoveryScopeResponse {
  if (
    !record(v) ||
    !record(v.scope) ||
    !record(v.scope.network) ||
    !date(v.scope.network.checkedAt) ||
    typeof v.scope.fingerprint !== 'string' ||
    !/^[0-9a-f]{64}$/.test(v.scope.fingerprint) ||
    typeof v.scope.passiveAllowed !== 'boolean' ||
    typeof v.scope.activeAllowed !== 'boolean' ||
    !nullableString(v.scope.passiveCidr) ||
    !nullableString(v.scope.activeCidr) ||
    !nullableString(v.scope.blockedReason) ||
    !integer(v.scope.targetCount) ||
    v.scope.targetCount > 254 ||
    ![
      'concurrency',
      'requestsPerSecond',
      'probeTimeoutMs',
      'totalTimeoutMs',
      'cooldownMs',
    ].every((k) => integer(v[k])) ||
    (v.concurrency as number) < 1 ||
    (v.concurrency as number) > 4 ||
    (v.requestsPerSecond as number) < 1 ||
    (v.requestsPerSecond as number) > 4
  )
    throw new Error('탐색 범위와 제한 설정을 확인할 수 없습니다.')
  return v as unknown as DiscoveryScopeResponse
}
export function mergeDiscovery(
  current: DiscoverySession | null,
  incoming: DiscoverySession,
) {
  return current?.id === incoming.id && current.version > incoming.version
    ? current
    : incoming
}
export function filterDiscoveryCandidates(
  rows: DiscoveryCandidate[],
  query: string,
  status: string,
) {
  return rows.filter(
    (c) =>
      c.ipAddress.includes(query.trim()) &&
      (!status || c.responseStatus === status),
  )
}
export function discoveryProgress(session: DiscoverySession) {
  return session.totalCount
    ? Math.min(
        100,
        Math.floor((session.processedCount * 100) / session.totalCount),
      )
    : 0
}
