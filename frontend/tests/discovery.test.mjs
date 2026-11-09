import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseDiscoverySession,
  parseDiscoveryScope,
  mergeDiscovery,
  filterDiscoveryCandidates,
  discoveryProgress,
} from '../src/utils/discovery.ts'
import {
  defaultTopologyPositions,
  emptyTopology,
} from '../src/utils/topologyLayout.ts'

const time = '2026-11-09T00:00:00Z'
const candidate = (extra = {}) => ({
  id: 1,
  ipAddress: '192.168.50.2',
  macAddress: null,
  name: null,
  type: 'UNKNOWN',
  method: 'NEIGHBOR_CACHE',
  responseStatus: 'CACHE_ONLY',
  neighborState: 'STALE',
  latencyMs: null,
  discoveredAt: time,
  lastObservedAt: time,
  message: '캐시 조회 · 온라인 미확정',
  errorCode: null,
  monitoredDeviceId: null,
  registrationState: 'NONE',
  ...extra,
})
const session = (extra = {}) => ({
  id: 1,
  version: 2,
  mode: 'ACTIVE',
  state: 'RUNNING',
  startedAt: time,
  completedAt: null,
  deadlineAt: time,
  approvedAt: time,
  interfaceIndex: 12,
  interfaceName: 'Mock LAN',
  localIp: '192.168.50.4',
  gateway: '192.168.50.1',
  passiveCidr: '192.168.50.0/29',
  activeCidr: '192.168.50.0/29',
  fingerprint: 'a'.repeat(64),
  concurrency: 4,
  requestsPerSecond: 4,
  probeTimeoutMs: 2500,
  totalCount: 5,
  processedCount: 1,
  resultCount: 1,
  message: '진행 중',
  candidates: [candidate()],
  ...extra,
})
test('이웃 캐시·미확인 MAC·종류는 온라인 또는 허구의 값으로 바꾸지 않는다', () => {
  const parsed = parseDiscoverySession(session())
  assert.equal(parsed.candidates[0].responseStatus, 'CACHE_ONLY')
  assert.equal(parsed.candidates[0].macAddress, null)
  assert.equal(parsed.candidates[0].type, 'UNKNOWN')
})
test('IP가 같고 MAC이 다른 관측을 별도 행으로 유지한다', () => {
  const rows = [
    candidate({ macAddress: '02-11-22-33-44-55' }),
    candidate({ id: 2, macAddress: '02-11-22-33-44-56' }),
  ]
  assert.equal(
    parseDiscoverySession(session({ candidates: rows })).candidates.length,
    2,
  )
})
test('잘못된 IP·진행 상태·음수 수치와 중복 ID 응답을 거부한다', () => {
  for (const extra of [
    { state: 'ONLINE' },
    { processedCount: 6 },
    { candidates: [candidate({ ipAddress: '8.8.8.999' })] },
    { candidates: [candidate(), candidate()] },
    { candidates: [candidate({ latencyMs: -1 })] },
  ])
    assert.throws(() => parseDiscoverySession(session(extra)))
})
test('낮은 버전의 늦은 응답은 완료/취소 상태를 되돌리지 않는다', () => {
  const current = session({ version: 4, state: 'CANCELLED', completedAt: time })
  assert.equal(mergeDiscovery(current, session()).state, 'CANCELLED')
})
test('동일 버전이어도 관제 등록 연계의 새 상태를 반영한다', () => {
  const updated = session({
    candidates: [
      candidate({ monitoredDeviceId: 9, registrationState: 'EXISTING_IP' }),
    ],
  })
  assert.equal(
    mergeDiscovery(session(), updated).candidates[0].monitoredDeviceId,
    9,
  )
})
test('검색·응답 상태 필터와 취소된 부분 진행률을 정확히 표시한다', () => {
  const rows = [
    candidate(),
    candidate({
      id: 2,
      ipAddress: '192.168.50.3',
      method: 'ICMP',
      responseStatus: 'NO_RESPONSE',
    }),
  ]
  assert.equal(
    filterDiscoveryCandidates(rows, '.50.3', 'NO_RESPONSE').length,
    1,
  )
  assert.equal(
    discoveryProgress(session({ state: 'CANCELLED', processedCount: 2 })),
    40,
  )
})
test('동시성·요청 속도와 승인 식별자가 잘못된 범위 응답을 거부한다', () => {
  const options = {
    scope: {
      network: { checkedAt: time },
      passiveCidr: '192.168.50.0/24',
      activeCidr: '192.168.50.0/24',
      fingerprint: 'a'.repeat(64),
      passiveAllowed: true,
      activeAllowed: true,
      targetCount: 253,
      blockedReason: null,
    },
    concurrency: 4,
    requestsPerSecond: 4,
    probeTimeoutMs: 2500,
    totalTimeoutMs: 300000,
    cooldownMs: 30000,
  }
  assert.equal(parseDiscoveryScope(options).scope.targetCount, 253)
  assert.throws(() => parseDiscoveryScope({ ...options, concurrency: 5 }))
  assert.throws(() => parseDiscoveryScope({ ...options, requestsPerSecond: 5 }))
  assert.throws(() =>
    parseDiscoveryScope({
      ...options,
      scope: { ...options.scope, fingerprint: 'old' },
    }),
  )
})
test('종류 미확인 관제 장비도 배치하며 같은 서브넷의 링크를 생성하지 않는다', () => {
  const layout = defaultTopologyPositions([
    { id: 1, type: 'UNKNOWN', ipAddress: '192.168.50.2' },
  ])
  assert.ok(Number.isFinite(layout['1@192.168.50.2'].x))
  assert.deepEqual(emptyTopology().links, [])
})
