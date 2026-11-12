import test from 'node:test'
import assert from 'node:assert/strict'
import { isMetric, isStatus } from '../src/utils/monitoringData.ts'
import { applyDeviceMetric, deviceAttentionReason } from '../src/utils/measurement.ts'
import { defaultTopologyPositions } from '../src/utils/topologyLayout.ts'

const stamp = '2026-11-09T00:00:00Z'
const metric = {
  deviceId: 2,
  deviceName: 'Local PC',
  reachable: true,
  latencyMs: null,
  packetLossPercent: null,
  collectedAt: stamp,
  cpuPercent: null,
  memoryPercent: null,
  networkInMbps: null,
  networkOutMbps: null,
  dataSource: 'LOCAL_INTERFACE',
  collectionError: null,
  deviceStatus: 'ONLINE',
  consecutiveFailures: 0,
  observationDetails: '실제 인터페이스',
  collectionGapSeconds: null,
}
const device = {
  id: 2,
  name: 'Local PC',
  type: 'COMPUTER',
  ipAddress: '192.0.2.102',
  collectionMode: 'LOCAL_INTERFACE',
  status: 'ONLINE',
  lastRespondedAt: null,
  updatedAt: stamp,
}
test('로컬 인터페이스의 미측정 지연·손실은 null로 허용하고 가짜 값을 거부한다', () => {
  assert.ok(isMetric(metric))
  assert.equal(isMetric({ ...metric, latencyMs: 0 }), false)
  assert.equal(isMetric({ ...metric, packetLossPercent: 0 }), false)
  assert.equal(isMetric({ ...metric, cpuPercent: 10 }), false)
})
test('인터페이스 상태 WebSocket은 ICMP 값 없이 수신한다', () => {
  assert.ok(
    isStatus({
      deviceId: 2,
      deviceName: 'Local PC',
      status: 'ONLINE',
      reachable: true,
      latencyMs: null,
      packetLossPercent: null,
      statusChangedAt: stamp,
      dataSource: 'LOCAL_INTERFACE',
    }),
  )
})
test('게이트웨이 매핑·경로 불명·로컬 연결 없음을 ICMP 실패와 구분한다', () => {
  assert.equal(
    deviceAttentionReason(
      device,
      { ...metric, collectionError: 'GATEWAY_MAPPING_CHANGED' },
      Date.parse(stamp),
    ),
    '게이트웨이 매핑 확인',
  )
  assert.equal(
    deviceAttentionReason(
      device,
      { ...metric, collectionError: 'ROUTE_UNKNOWN' },
      Date.parse(stamp),
    ),
    '기본 경로 확인 불가',
  )
  assert.equal(
    deviceAttentionReason(device, { ...metric, reachable: false }, Date.parse(stamp)),
    '로컬 연결 없음',
  )
})
test('실제 관측 실패 횟수는 최신 표본으로만 갱신한다', () => {
  assert.equal(
    applyDeviceMetric(device, { ...metric, consecutiveFailures: 3 }).consecutiveFailures,
    3,
  )
  assert.equal(
    applyDeviceMetric(
      { ...device, updatedAt: '2026-11-09T00:01:00Z', consecutiveFailures: 5 },
      metric,
    ).consecutiveFailures,
    5,
  )
})
test('실제 PC와 서버 노드가 같은 좌표에 겹치지 않는다', () => {
  const server = { ...device, id: 1, ipAddress: '192.0.2.2', type: 'SERVER' }
  const layout = defaultTopologyPositions([server, device])
  assert.notDeepEqual(layout['1@192.0.2.2'], layout['2@192.0.2.102'])
})
