import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeSnmpView, snmpApprovalKey } from '../src/utils/snmp.ts'

const view = {
  deviceId: 2,
  version: 3,
  expectedIp: '192.168.50.2',
  profileId: 'router',
  protocol: 'V3',
  networkFingerprint: 'test-lan',
}

test('동일 LAN의 다른 IP·프로필·프로토콜·장비에는 기존 SNMP 동의를 적용하지 않는다', () => {
  const approved = snmpApprovalKey(view)
  for (const changed of [
    { expectedIp: '192.168.50.3' },
    { profileId: 'replacement' },
    { protocol: 'V2C' },
    { deviceId: 3 },
    { networkFingerprint: 'different-lan' },
  ])
    assert.notEqual(snmpApprovalKey({ ...view, ...changed }), approved)
  assert.equal(snmpApprovalKey({ ...view, version: 4 }), approved)
})

test('SNMP 실행 응답과 주기 조회가 역순으로 도착해도 최신 장비 상태를 보존한다', () => {
  assert.equal(mergeSnmpView(view, { ...view, version: 2 }), view)
  const next = { ...view, version: 4 }
  assert.equal(mergeSnmpView(view, next), next)
  const other = { ...view, deviceId: 3, version: 0 }
  assert.equal(mergeSnmpView(view, other), other)
})
