import assert from 'node:assert/strict'
import { test } from 'node:test'
import { connectedName, filterConnected, isConnectedChange, mergeConnectedSnapshot, parseConnectedDetail, parseConnectedSnapshot } from '../src/utils/connected.ts'
const at = '2026-11-10T00:00:00Z'
const row = (id, extra = {}) => ({
  id, version: 0, networkKey: 'test-network', networkCidr: '192.168.50.0/24', ipAddress: `192.168.50.${id}`,
  macAddress: null, hostname: null, userName: null, observedName: null, deviceType: 'UNKNOWN', typeSource: 'UNKNOWN',
  connectionType: 'UNKNOWN', connectionSource: 'UNKNOWN', notes: '', confirmed: false, firstSeenAt: at, lastSeenAt: at,
  lastRespondedAt: null, lastCheckedAt: null, responseSource: 'DISCOVERY', pingStatus: 'UNTESTED', discoveryMethod: 'NEIGHBOR_CACHE', neighborState: 'STALE',
  status: 'OBSERVED', currentNetwork: true, monitoredDeviceId: null, registrationState: 'NONE', identityUncertain: true, ...extra,
})
const snapshot = (revision = 1, extra = {}) => ({ revision, generatedAt: at, currentNetworkKey: 'test-network', networkCidr: '192.168.50.0/24', scopeAvailable: true, totalStored: 2, truncated: false, lastScanAt: at, lastScanState: 'COMPLETED', summary: { discovered: 2, responding: 0, observed: 2, newCandidates: 2, monitored: 0 }, devices: [row(1), row(2)], events: [], ...extra })
test('캐시 관측과 미확인 호스트·MAC·연결 방식을 추정 값으로 대체하지 않는다', () => {
  const parsed = parseConnectedSnapshot(snapshot())
  assert.equal(connectedName(parsed.devices[0]), '알 수 없음')
  assert.equal(parsed.devices[0].status, 'OBSERVED')
  assert.equal(parsed.devices[0].macAddress, null)
  assert.equal(parsed.devices[0].connectionSource, 'UNKNOWN')
})
test('관측 상태·사용자 확인·현재 네트워크와 이름·MAC·메모로 검색한다', () => {
  const rows = [row(1, { userName: '내 전화', connectionType: 'WIRELESS', connectionSource: 'USER', confirmed: true }), row(2, { macAddress: '02-AA-BB-CC-DD-EE', notes: '거실' }), row(3, { status: 'STALE', currentNetwork: false })]
  assert.equal(filterConnected(rows, '전화', '', 'yes', true)[0].id, 1)
  assert.equal(filterConnected(rows, 'aa-bb', '', '', true)[0].id, 2)
  assert.equal(filterConnected(rows, '거실', 'OBSERVED', 'no', true)[0].id, 2)
  assert.equal(filterConnected(rows, '', 'STALE', '', false)[0].id, 3)
  assert.equal(filterConnected(rows, '', 'STALE', '', true).length, 0)
})
test('DHCP·MAC 변경 후보는 ID를 보존하며 IP 하나로 중복 제거하지 않는다', () => {
  const first = row(1, { ipAddress: '192.168.50.2', macAddress: '02-AA-BB-CC-DD-EE' })
  const second = row(2, { ipAddress: first.ipAddress, macAddress: '02-11-22-33-44-55' })
  assert.equal(parseConnectedSnapshot(snapshot(1, { devices: [first, second] })).devices.length, 2)
})
test('역순 조회는 저장 버전과 시각을 함께 확인한다', () => {
  const current = snapshot(3)
  assert.equal(mergeConnectedSnapshot(current, snapshot(2)), current)
  assert.equal(mergeConnectedSnapshot(current, snapshot(3, { generatedAt: '2026-11-09T23:00:00Z' })), current)
  const updated = snapshot(3, { generatedAt: '2026-11-10T00:00:15Z' })
  assert.equal(mergeConnectedSnapshot(current, updated), updated)
})
test('오프라인 추정 상태·음수 버전·중복 ID·손상된 응답을 거부한다', () => {
  for (const extra of [{ revision: -1 }, { devices: [row(1, { status: 'OFFLINE' })] }, { devices: [row(1), row(1)] }, { devices: [row(1, { notes: {} })] }, { devices: [row(1, { ipAddress: '8.8.8.999' })] }]) assert.throws(() => parseConnectedSnapshot(snapshot(1, extra)))
})
test('상세 이력의 미응답·수집 오류는 음수 지연 또는 허구의 응답으로 바꾸지 않는다', () => {
  const detail = { device: row(1), history: [{ id: 1, sessionId: 2, ipAddress: '192.168.50.1', macAddress: null, method: 'ICMP', responseStatus: 'NO_RESPONSE', neighborState: null, observedAt: at, latencyMs: null, errorCode: null }], possibleRelatedIds: [2] }
  assert.equal(parseConnectedDetail(detail).history[0].latencyMs, null)
  assert.throws(() => parseConnectedDetail({ ...detail, possibleRelatedIds: [-1] }))
})
test('기존 소켓의 발견 장비 무효화 메시지를 별도 검증한다', () => {
  const change = { type: 'CONNECTED_DEVICES_CHANGED', reason: 'DISCOVERY', candidateId: null, revision: 1, occurredAt: at }
  assert.equal(isConnectedChange(change), true)
  assert.equal(isConnectedChange({ ...change, reason: 'DISCONNECTED' }), false)
  assert.equal(isConnectedChange({ ...change, revision: -1 }), false)
})
