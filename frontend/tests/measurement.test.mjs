import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyDeviceMetric,
  belongsToDevice,
  deviceAttentionReason,
  measurementFreshness,
} from '../src/utils/measurement.ts'
import { mergeMetrics } from '../src/utils/monitoringData.ts'

const now = Date.parse('2026-11-09T15:00:00Z')
const d = {
  id: 1,
  status: 'ONLINE',
  collectionMode: 'PING',
  updatedAt: new Date(now - 1000).toISOString(),
  lastRespondedAt: null,
}
const m = {
  deviceId: 1,
  deviceName: 'test',
  reachable: true,
  latencyMs: 0,
  packetLossPercent: 0,
  collectedAt: new Date(now).toISOString(),
  dataSource: 'PING',
  cpuPercent: null,
  memoryPercent: null,
  networkInMbps: null,
  networkOutMbps: null,
  deviceStatus: 'ONLINE',
}
test('연결 상태와 무관하게 표본 시각으로 갱신 중단을 판단한다', () => {
  assert.equal(measurementFreshness(undefined, now), 'EMPTY')
  assert.equal(measurementFreshness(m, now), 'FRESH')
  assert.equal(measurementFreshness(m, now + 30001), 'STALE')
  assert.equal(measurementFreshness({ ...m, collectionError: 'EXECUTION_ERROR' }, now), 'ERROR')
  assert.equal(measurementFreshness({ ...m, collectedAt: 'invalid' }, now), 'STALE')
})
test('상태가 바뀌지 않아도 마지막 응답은 갱신하고 오래된 상태는 무시한다', () => {
  assert.equal(applyDeviceMetric(d, m).lastRespondedAt, m.collectedAt)
  assert.equal(
    applyDeviceMetric({ ...d, status: 'OFFLINE', updatedAt: new Date(now + 1000).toISOString() }, m)
      .status,
    'OFFLINE',
  )
  assert.equal(
    applyDeviceMetric(d, { ...m, deviceStatus: 'COLLECTION_ERROR', reachable: false }).status,
    'COLLECTION_ERROR',
  )
})
test('다른 장비·수집 모드·이전 IP 측정 세션의 표본을 배제한다', () => {
  for (const device of [
    { ...d, id: 2 },
    { ...d, collectionMode: 'SIMULATION' },
    { ...d, monitoringStartedAt: new Date(now + 1000).toISOString() },
  ]) {
    assert.equal(belongsToDevice(m, device), false)
    assert.equal(applyDeviceMetric(device, m), device)
  }
})
test('소수초 표현만 다른 동일 시각 메트릭을 중복 저장하지 않는다', () => {
  assert.equal(
    mergeMetrics([m, { ...m, collectedAt: m.collectedAt.replace('.000Z', 'Z') }]).length,
    1,
  )
})
test('연속 실패·복구 판정과 최근 표본의 관측 결과를 구분한다', () => {
  assert.equal(deviceAttentionReason(d, m, now), null)
  assert.equal(deviceAttentionReason(d, { ...m, reachable: false }, now), '최근 ICMP 무응답')
  assert.equal(deviceAttentionReason({ ...d, status: 'OFFLINE' }, m, now), '응답 복구 확인 중')
  assert.equal(deviceAttentionReason(d, m, now + 30001), '갱신 중단')
  assert.equal(deviceAttentionReason(d, undefined, now), '미측정')
})
