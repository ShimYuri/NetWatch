import type {
  ConnectedChange,
  ConnectedDevice,
  ConnectedDetail,
  ConnectedSnapshot,
  ObservationPolicy,
} from '../types/connected.ts'
import { isIPv4 } from './deviceValidation.ts'
import { discoveryMethodLabel, discoveryResponseLabel, discoveryStateLabel } from './discovery.ts'
export const connectedStatusLabel = {
  LOCAL: '실행 PC',
  RESPONDING: '최근 IP 응답',
  OBSERVED: '최근 관측',
  STALE: '오래된 관측',
  UNKNOWN: '현재 확인 불가',
}
export const connectionLabel = {
  UNKNOWN: '알 수 없음',
  WIRED: '유선',
  WIRELESS: '무선',
  OTHER: '기타',
}
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0
const id = (v: unknown): v is number => integer(v) && v > 0
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v))
const text = (v: unknown) => typeof v === 'string'
const nullableText = (v: unknown) => v === null || text(v)
const nullableDate = (v: unknown) => v === null || date(v)
const ip = (v: unknown) => typeof v === 'string' && isIPv4(v)
const mac = (v: unknown) =>
  v === null || (typeof v === 'string' && /^(?:[0-9A-F]{2}-){5}[0-9A-F]{2}$/.test(v))
export function isConnectedDevice(v: unknown): v is ConnectedDevice {
  return (
    record(v) &&
    id(v.id) &&
    integer(v.version) &&
    integer(v.discoveryCount) &&
    ip(v.ipAddress) &&
    mac(v.macAddress) &&
    ['networkKey', 'networkCidr', 'notes'].every((k) => text(v[k])) &&
    ['hostname', 'userName', 'observedName', 'neighborState'].every((k) => nullableText(v[k])) &&
    ['ROUTER', 'SWITCH', 'SERVER', 'COMPUTER', 'UNKNOWN'].includes(String(v.deviceType)) &&
    ['USER', 'LOCAL_INTERFACE', 'UNKNOWN'].includes(String(v.typeSource)) &&
    ['USER', 'UNKNOWN'].includes(String(v.connectionSource)) &&
    Object.hasOwn(connectionLabel, String(v.connectionType)) &&
    Object.hasOwn(connectedStatusLabel, String(v.status)) &&
    Object.hasOwn(discoveryMethodLabel, String(v.discoveryMethod)) &&
    Object.hasOwn(discoveryResponseLabel, String(v.pingStatus)) &&
    ['DISCOVERY', 'PING_MONITORING'].includes(String(v.responseSource)) &&
    ['SAME_IP', 'NONE'].includes(String(v.registrationState)) &&
    ['confirmed', 'currentNetwork', 'identityUncertain'].every((k) => typeof v[k] === 'boolean') &&
    date(v.firstSeenAt) &&
    date(v.lastSeenAt) &&
    nullableDate(v.lastRespondedAt) &&
    nullableDate(v.lastCheckedAt) &&
    (v.monitoredDeviceId === null || id(v.monitoredDeviceId))
  )
}
export function parseConnectedSnapshot(v: unknown): ConnectedSnapshot {
  if (
    !record(v) ||
    !integer(v.revision) ||
    !date(v.generatedAt) ||
    !text(v.currentNetworkKey) ||
    !nullableText(v.networkCidr) ||
    typeof v.scopeAvailable !== 'boolean' ||
    !integer(v.totalStored) ||
    typeof v.truncated !== 'boolean' ||
    !nullableDate(v.lastScanAt) ||
    !(v.lastScanState === null || Object.hasOwn(discoveryStateLabel, String(v.lastScanState))) ||
    !isObservationPolicy(v.automaticObservation) ||
    !record(v.summary) ||
    !['discovered', 'responding', 'observed', 'newCandidates', 'monitored'].every((k) =>
      integer((v.summary as Record<string, unknown>)[k]),
    ) ||
    !Array.isArray(v.devices) ||
    v.devices.length > 1000 ||
    !v.devices.every(isConnectedDevice) ||
    new Set(v.devices.map((r) => r.id)).size !== v.devices.length ||
    !Array.isArray(v.events) ||
    v.events.length > 50 ||
    !v.events.every(
      (e) =>
        record(e) &&
        id(e.id) &&
        id(e.candidateId) &&
        ip(e.ipAddress) &&
        date(e.createdAt) &&
        text(e.message),
    )
  )
    throw new Error('발견 장비 응답 형식을 확인할 수 없습니다.')
  return v as unknown as ConnectedSnapshot
}
export function parseConnectedDetail(v: unknown): ConnectedDetail {
  if (
    !record(v) ||
    !isConnectedDevice(v.device) ||
    !Array.isArray(v.history) ||
    v.history.length > 100 ||
    !v.history.every(
      (h) =>
        record(h) &&
        id(h.id) &&
        (h.sessionId === null || id(h.sessionId)) &&
        ip(h.ipAddress) &&
        mac(h.macAddress) &&
        Object.hasOwn(discoveryMethodLabel, String(h.method)) &&
        Object.hasOwn(discoveryResponseLabel, String(h.responseStatus)) &&
        nullableText(h.neighborState) &&
        nullableText(h.errorCode) &&
        date(h.observedAt) &&
        date(h.lastObservedAt) &&
        id(h.occurrences) &&
        ['DISCOVERY', 'AUTOMATIC_PASSIVE'].includes(String(h.source)) &&
        (h.source !== 'DISCOVERY' || id(h.sessionId)) &&
        (h.latencyMs === null || integer(h.latencyMs)),
    ) ||
    !Array.isArray(v.addressHistory) ||
    !v.addressHistory.every(
      (a) =>
        record(a) &&
        ip(a.ipAddress) &&
        mac(a.macAddress) &&
        date(a.firstSeenAt) &&
        date(a.lastSeenAt) &&
        id(a.observations),
    ) ||
    !Array.isArray(v.possibleRelatedIds) ||
    v.possibleRelatedIds.length > 20 ||
    !v.possibleRelatedIds.every(id)
  )
    throw new Error('발견 장비 상세 응답 형식이 올바르지 않습니다.')
  return v as unknown as ConnectedDetail
}
export function isConnectedChange(v: unknown): v is ConnectedChange {
  return (
    record(v) &&
    v.type === 'CONNECTED_DEVICES_CHANGED' &&
    [
      'DISCOVERY',
      'DISCOVERY_FINISHED',
      'UPDATED',
      'REGISTERED',
      'PING',
      'AUTOMATIC_OBSERVATION',
      'OBSERVATION_POLICY',
      'DELETED',
      'RESET',
    ].includes(String(v.reason)) &&
    (v.candidateId === null || id(v.candidateId)) &&
    integer(v.revision) &&
    date(v.occurredAt)
  )
}
export function isObservationPolicy(v: unknown): v is ObservationPolicy {
  return (
    record(v) &&
    ['enabled', 'eligible', 'scopeAllowed'].every((k) => typeof v[k] === 'boolean') &&
    ['NOT_APPROVED', 'SUSPENDED', 'ERROR', 'READY'].includes(String(v.status)) &&
    text(v.currentFingerprint) &&
    nullableText(v.currentCidr) &&
    nullableText(v.approvedCidr) &&
    integer(v.intervalSeconds) &&
    Number(v.intervalSeconds) >= 30 &&
    Number(v.intervalSeconds) <= 900 &&
    ['approvedAt', 'lastAttemptAt', 'lastSuccessAt'].every((k) => nullableDate(v[k])) &&
    nullableText(v.lastError)
  )
}
export type ObservationTab = 'all' | 'responding' | 'past' | 'new'
export const observationTabs: Record<ObservationTab, string> = {
  all: '전체 기록',
  responding: '최근 응답',
  past: '과거 관측',
  new: '새 장비 후보',
}
export function filterObservationTab(rows: ConnectedDevice[], tab: ObservationTab, now: number) {
  return rows.filter(
    (r) =>
      tab === 'all' ||
      (tab === 'responding' &&
        r.status === 'RESPONDING' &&
        r.pingStatus === 'RESPONDED' &&
        r.lastRespondedAt !== null &&
        now - Date.parse(r.lastRespondedAt) <= 120000 &&
        Date.parse(r.lastRespondedAt) <= now + 5000) ||
      (tab === 'past' && (!r.currentNetwork || now - Date.parse(r.lastSeenAt) > 900000)) ||
      (tab === 'new' &&
        r.identityUncertain &&
        !r.confirmed &&
        now - Date.parse(r.firstSeenAt) <= 86400000),
  )
}
export function mergeConnectedSnapshot(
  current: ConnectedSnapshot | null,
  incoming: ConnectedSnapshot,
) {
  return current &&
    (current.revision > incoming.revision ||
      (current.revision === incoming.revision &&
        Date.parse(current.generatedAt) > Date.parse(incoming.generatedAt)))
    ? current
    : incoming
}
export const connectedName = (r: ConnectedDevice) =>
  r.userName || r.hostname || r.observedName || '알 수 없음'
export function filterConnected(
  rows: ConnectedDevice[],
  query: string,
  status: string,
  confirmed: string,
  currentOnly: boolean,
) {
  const q = query.trim().toLocaleLowerCase()
  return rows.filter(
    (r) =>
      (!currentOnly || r.currentNetwork) &&
      (!status || r.status === status) &&
      (!confirmed || r.confirmed === (confirmed === 'yes')) &&
      [connectedName(r), r.ipAddress, r.macAddress ?? '', r.notes].some((v) =>
        v.toLocaleLowerCase().includes(q),
      ),
  )
}
