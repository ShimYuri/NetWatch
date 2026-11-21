import test from 'node:test'
import assert from 'node:assert/strict'
import { isMetric, isEvent, isStatus, mergeMetrics } from '../src/utils/monitoringData.ts'
import { mergeMonitoringEvents } from '../src/utils/monitoringEventUtils.ts'

const metric = (overrides = {}) => ({
  deviceId: 1,
  deviceName: 'Test',
  reachable: true,
  latencyMs: 3,
  packetLossPercent: 0,
  collectedAt: '2026-11-07T10:00:00',
  cpuPercent: 35,
  memoryPercent: 45,
  networkInMbps: 1,
  networkOutMbps: 2,
  dataSource: 'SIMULATION',
  ...overrides,
})
const event = (overrides = {}) => ({
  eventId: 1,
  deviceId: 1,
  deviceName: 'Test',
  eventType: 'CPU_HIGH',
  severity: 'WARNING',
  eventStatus: 'ACTIVE',
  message: 'CPU warning',
  startedAt: '2026-11-07T10:00:00',
  recoveredAt: null,
  durationSeconds: null,
  dataSource: 'SIMULATION',
  ...overrides,
})

test('잘못된 메트릭과 실제 Ping에 섞인 가짜 성능값을 거부한다', () => {
  assert.equal(isMetric(metric()), true)
  for (const value of [
    null,
    {},
    metric({ cpuPercent: 101 }),
    metric({ latencyMs: -1 }),
    metric({ packetLossPercent: NaN }),
    metric({ collectedAt: 'bad' }),
    metric({ dataSource: 'PING' }),
  ])
    assert.equal(isMetric(value), false)
  assert.equal(
    isMetric(
      metric({
        dataSource: 'PING',
        cpuPercent: null,
        memoryPercent: null,
        networkInMbps: null,
        networkOutMbps: null,
      }),
    ),
    true,
  )
})
test('알 수 없는 이벤트와 장비 상태를 거부한다', () => {
  assert.equal(isEvent(event()), true)
  assert.equal(isEvent(event({ eventType: 'MISSING' })), false)
  assert.equal(
    isStatus({
      deviceId: 1,
      deviceName: 'test',
      status: 'MISSING',
      reachable: false,
      latencyMs: null,
      packetLossPercent: 100,
      statusChangedAt: '2026-11-07T10:00:00',
    }),
    false,
  )
})

test('수집 오류에서는 미측정 손실률을 null로 받고 네트워크 손실과 구분한다', () => {
  assert.equal(
    isMetric(
      metric({
        collectionError: 'EXECUTION_ERROR',
        reachable: false,
        latencyMs: null,
        packetLossPercent: null,
      }),
    ),
    true,
  )
  assert.equal(
    isMetric(metric({ collectionError: 'EXECUTION_ERROR', packetLossPercent: 0 })),
    false,
  )
  assert.equal(isMetric(metric({ packetLossPercent: null })), false)
  assert.equal(isEvent(event({ eventType: 'COLLECTION_ERROR' })), true)
})
test('메트릭을 시간 순서로 병합하고 최근 60개로 제한한다', () => {
  const samples = Array.from({ length: 80 }, (_, n) =>
    metric({ collectedAt: new Date(1794000000000 + n * 1000).toISOString() }),
  )
  const result = mergeMetrics(samples.toReversed(), [samples.at(-1)])
  assert.equal(result.length, 60)
  assert.equal(result[0].collectedAt, samples[20].collectedAt)
  assert.equal(result.at(-1).collectedAt, samples.at(-1).collectedAt)
})
test('복구 이벤트를 중복 없이 반영하고 오래된 ACTIVE 응답을 무시한다', () => {
  const recovered = event({
    eventStatus: 'RECOVERED',
    recoveredAt: '2026-11-07T10:01:00',
    durationSeconds: 60,
  })
  const result = mergeMonitoringEvents([event()], [recovered], [event()])
  assert.equal(result.length, 1)
  assert.equal(result[0].eventStatus, 'RECOVERED')
})
test('이벤트 캐시가 무한 증가하지 않는다', () => {
  const result = mergeMonitoringEvents(
    Array.from({ length: 300 }, (_, n) => event({ eventId: n + 1 })),
  )
  assert.equal(result.length, 200)
  assert.equal(result[0].eventId, 300)
})
