import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseDiagnostic,
  mergeDiagnostic,
  diagnosticLabel,
  parseDiagnosticConfig,
} from '../src/utils/diagnostics.ts'

const session = (overrides = {}) => ({
  id: 1,
  version: 2,
  startedAt: '2026-11-09T00:00:00Z',
  completedAt: null,
  deadlineAt: '2026-11-09T00:00:20Z',
  state: 'RUNNING',
  overallStatus: null,
  targetScope: 'BACKEND_HOST_IPV4',
  summary: '진행 중',
  currentCheck: 'INTERFACES',
  checkStartedAt: null,
  checks: [],
  findings: [],
  ...overrides,
})
test('진단은 백엔드 호스트 범위와 알려진 상태만 허용한다', () => {
  assert.equal(parseDiagnostic(session()).id, 1)
  for (const invalid of [
    { targetScope: 'BROWSER' },
    { state: 'FAKE' },
    { version: -1 },
    { startedAt: 'invalid' },
  ])
    assert.throws(() => parseDiagnostic(session(invalid)))
})
test('늦게 도착한 진행 응답이 완료 상태를 덮어쓰지 않는다', () => {
  const completed = session({ version: 5, state: 'COMPLETED', overallStatus: 'HEALTHY' })
  assert.equal(mergeDiagnostic(completed, session()).state, 'COMPLETED')
  assert.equal(mergeDiagnostic(completed, session({ id: 2 })).id, 2)
})
test('확인 불가와 미측정 지연을 가짜 성공 또는 0으로 만들지 않는다', () => {
  const check = {
    checkType: 'GATEWAY',
    target: '기본 경로',
    status: 'UNKNOWN',
    latencyMs: null,
    message: '경로 없음',
    errorCode: 'GATEWAY_UNKNOWN',
    details: '확인 불가',
    startedAt: '2026-11-09T00:00:00Z',
    completedAt: '2026-11-09T00:00:01Z',
  }
  assert.equal(parseDiagnostic(session({ checks: [check] })).checks[0].latencyMs, null)
  assert.throws(() => parseDiagnostic(session({ checks: [{ ...check, latencyMs: -1 }] })))
  assert.throws(() => parseDiagnostic(session({ checks: [check, check] })))
})
test('검사 중·중단·점검 필요의 표시를 구분한다', () => {
  assert.equal(diagnosticLabel(session()), '검사 진행 중')
  assert.equal(diagnosticLabel(session({ state: 'INTERRUPTED' })), '진단 중단')
  assert.equal(
    diagnosticLabel(session({ state: 'COMPLETED', overallStatus: 'ATTENTION' })),
    '점검 필요',
  )
})
test('진단 대상 설정의 포트와 범위를 검증한다', () => {
  const config = {
    targetScope: 'BACKEND_HOST_IPV4',
    externalIp: '1.1.1.1',
    externalPort: 443,
    dnsName: 'example.com',
    externalIcmp: false,
    checkTimeoutMs: 4000,
    totalTimeoutMs: 20000,
    cooldownMs: 30000,
  }
  assert.equal(parseDiagnosticConfig(config).externalPort, 443)
  assert.throws(() => parseDiagnosticConfig({ ...config, externalPort: 65536 }))
})
