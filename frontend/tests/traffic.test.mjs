import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isTraffic,
  mergeTraffic,
  latestInterfaces,
  isTrafficStale,
  trafficChartRows,
  formatBytes,
  formatMbps,
} from '../src/utils/traffic.ts'
const t = (id, seconds, overrides = {}) => ({
  id,
  deviceId: 1,
  interfaceId: 'nic',
  interfaceName: '실제 LAN',
  interfaceKind: 'ETHERNET',
  primaryInterface: true,
  connected: true,
  dataSource: 'LOCAL_OS',
  metricType: 'INTERFACE_TRAFFIC',
  rxBytes: '18446744073700000000',
  txBytes: '100',
  rxPackets: null,
  txPackets: null,
  errors: null,
  discards: null,
  rxBytesPerSecond: 125000,
  txBytesPerSecond: 0,
  rxMbps: 1,
  txMbps: 0,
  counterBits: 64,
  counterAt: new Date(seconds * 1000).toISOString(),
  collectedAt: new Date(seconds * 1000).toISOString(),
  status: 'OK',
  errorCode: null,
  ...overrides,
})
test('실측 카운터는 문자열 정밀도를 유지하고 실제 0 속도는 허용한다', () => {
  const s = t(1, 10)
  assert.ok(isTraffic(s))
  assert.equal(s.rxBytes, '18446744073700000000')
  assert.equal(s.txMbps, 0)
})
test('손상된 메시지와 가상 출처·음수 트래픽은 차단한다', () => {
  assert.equal(isTraffic(t(1, 10, { dataSource: 'SIMULATION' })), false)
  assert.equal(isTraffic(t(1, 10, { rxMbps: -1 })), false)
  assert.equal(isTraffic(t(1, 10, { rxBytes: 100 })), false)
})
test('첫 표본·리셋·수집 오류에 0 Mbps를 대입하지 않는다', () => {
  assert.equal(isTraffic(t(1, 10, { status: 'BASELINE' })), false)
  assert.ok(
    isTraffic(
      t(1, 10, {
        status: 'BASELINE',
        rxMbps: null,
        txMbps: null,
        rxBytesPerSecond: null,
        txBytesPerSecond: null,
      }),
    ),
  )
})
test('중복과 역순 수신을 병합해 최신 상태를 보존한다', () => {
  const rows = mergeTraffic([t(3, 30)], [t(2, 20), t(3, 30)])
  assert.equal(rows.length, 2)
  assert.equal(latestInterfaces(rows)[0].id, 3)
})
test('서로 다른 장비·인터페이스·프로토콜 카운터를 합치지 않는다', () => {
  assert.equal(
    latestInterfaces([
      t(1, 10),
      t(2, 20, { interfaceId: 'vpn' }),
      t(3, 30, { dataSource: 'SNMP' }),
      t(4, 40, { deviceId: 2 }),
    ]).length,
    4,
  )
})
test('30초 초과 공백은 차트에서 선을 끊고 현재 속도를 오래된 값으로 표시한다', () => {
  assert.equal(trafficChartRows([t(1, 10), t(2, 60)])[1].rx, null)
  assert.equal(isTrafficStale(t(1, 10), 45000), true)
  assert.equal(isTrafficStale(t(1, 10), 11000), false)
})
test('실시간 메모리는 전체 최대 4096개 표본으로 제한한다', () => {
  assert.equal(
    mergeTraffic(
      [],
      Array.from({ length: 4200 }, (_, i) => t(i + 1, i)),
    ).length,
    4096,
  )
})
test('미측정 누적량과 실제 0 바이트를 구분한다', () => {
  assert.equal(formatBytes(null), '데이터 없음')
  assert.equal(formatBytes('0'), '0 B')
  assert.equal(formatBytes('1048576'), '1.00 MiB')
})

test('작은 실측 트래픽을 반올림해 0 Mbps로 오인하지 않는다', () => {
  assert.equal(formatMbps(null), '데이터 없음')
  assert.equal(formatMbps(0), '0 Mbps')
  assert.equal(formatMbps(0.0001), '<0.001 Mbps')
  assert.equal(formatMbps(0.023), '0.023 Mbps')
})
