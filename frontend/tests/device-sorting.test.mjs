import test from 'node:test'
import assert from 'node:assert/strict'
import { sortDevices } from '../src/utils/deviceSorting.ts'
const devices = [
  { id: 1, name: 'Server 10', status: 'ONLINE', ipAddress: '192.0.2.100', lastRespondedAt: null },
  {
    id: 2,
    name: 'Server 2',
    status: 'OFFLINE',
    ipAddress: '192.0.2.9',
    lastRespondedAt: '2026-11-09T15:00:00Z',
  },
  {
    id: 3,
    name: 'Server 3',
    status: 'COLLECTION_ERROR',
    ipAddress: '192.0.2.10',
    lastRespondedAt: '2026-11-09T14:00:00Z',
  },
]
test('응답 이상 우선 정렬과 이름·IP·최근 응답 정렬을 제공하며 원본을 보존한다', () => {
  for (const sort of ['status', 'name', 'ip', 'response'])
    assert.deepEqual(
      sortDevices(devices, sort).map((d) => d.id),
      [2, 3, 1],
    )
  assert.deepEqual(
    devices.map((d) => d.id),
    [1, 2, 3],
  )
})
