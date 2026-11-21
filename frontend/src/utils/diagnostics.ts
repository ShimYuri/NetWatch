import {
  checkTypes,
  type DiagnosticSession,
  type DiagnosticCheck,
  type DiagnosticConfig,
} from '../types/diagnostics.ts'

export const checkLabel = {
  INTERFACES: '네트워크 인터페이스',
  GATEWAY: '기본 게이트웨이',
  EXTERNAL_TCP: '외부 TCP 연결',
  EXTERNAL_ICMP: '외부 ICMP',
  DNS: 'DNS 이름 해석',
  MONITORING: '장비 관제 보조 분석',
}
export const checkStatusLabel = {
  PASS: '성공',
  FAIL: '응답 실패',
  UNKNOWN: '확인 불가',
  SKIPPED: '생략',
}
export const overallLabel = {
  HEALTHY: '실패 미관측',
  ATTENTION: '점검 필요',
  INCONCLUSIVE: '추가 확인 필요',
}
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const date = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))
const nullableDate = (v: unknown) => v === null || date(v)
const string = (v: unknown) => typeof v === 'string'
const integer = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
function isCheck(v: unknown): v is DiagnosticCheck {
  return (
    record(v) &&
    checkTypes.includes(v.checkType as DiagnosticCheck['checkType']) &&
    ['PASS', 'FAIL', 'UNKNOWN', 'SKIPPED'].includes(String(v.status)) &&
    string(v.target) &&
    string(v.message) &&
    (v.errorCode === null || string(v.errorCode)) &&
    string(v.details) &&
    date(v.startedAt) &&
    date(v.completedAt) &&
    (v.latencyMs === null || integer(v.latencyMs))
  )
}
export function isDiagnosticSession(v: unknown): v is DiagnosticSession {
  return (
    record(v) &&
    integer(v.id) &&
    v.id > 0 &&
    integer(v.version) &&
    date(v.startedAt) &&
    date(v.deadlineAt) &&
    nullableDate(v.completedAt) &&
    nullableDate(v.checkStartedAt) &&
    ['RUNNING', 'COMPLETED', 'INTERRUPTED'].includes(String(v.state)) &&
    (v.overallStatus === null ||
      ['HEALTHY', 'ATTENTION', 'INCONCLUSIVE'].includes(String(v.overallStatus))) &&
    v.targetScope === 'BACKEND_HOST_IPV4' &&
    string(v.summary) &&
    (v.currentCheck === null ||
      checkTypes.includes(v.currentCheck as DiagnosticCheck['checkType'])) &&
    Array.isArray(v.checks) &&
    v.checks.length <= checkTypes.length &&
    v.checks.every(isCheck) &&
    new Set(v.checks.map((c) => c.checkType)).size === v.checks.length &&
    Array.isArray(v.findings) &&
    v.findings.length <= 30 &&
    v.findings.every(
      (f) =>
        record(f) &&
        ['category', 'description', 'evidence', 'recommendation'].every((k) => string(f[k])),
    )
  )
}
export function parseDiagnostic(v: unknown): DiagnosticSession {
  if (!isDiagnosticSession(v))
    throw new Error('진단 응답 형식이 올바르지 않습니다. 다시 조회해 주세요.')
  return v
}
export function parseDiagnosticConfig(v: unknown): DiagnosticConfig {
  if (
    !record(v) ||
    v.targetScope !== 'BACKEND_HOST_IPV4' ||
    !string(v.externalIp) ||
    !string(v.dnsName) ||
    !integer(v.externalPort) ||
    v.externalPort < 1 ||
    v.externalPort > 65535 ||
    typeof v.externalIcmp !== 'boolean' ||
    !integer(v.checkTimeoutMs) ||
    !integer(v.totalTimeoutMs) ||
    !integer(v.cooldownMs)
  )
    throw new Error('진단 설정을 확인할 수 없습니다.')
  return v as unknown as DiagnosticConfig
}
export function mergeDiagnostic(
  current: DiagnosticSession | null,
  incoming: DiagnosticSession,
): DiagnosticSession {
  return current?.id === incoming.id && current.version > incoming.version ? current : incoming
}
export function diagnosticLabel(session: DiagnosticSession): string {
  return session.state === 'RUNNING'
    ? '검사 진행 중'
    : session.state === 'INTERRUPTED'
      ? '진단 중단'
      : session.overallStatus
        ? overallLabel[session.overallStatus]
        : '결과 확인 불가'
}
